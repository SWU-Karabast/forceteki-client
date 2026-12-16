"""End-to-end card image pipeline: download -> resize -> truncate -> fallback -> upload.

See README.md for usage. Run `python process_cards.py --help` for CLI reference.
"""

from __future__ import annotations

import argparse
import concurrent.futures as cf
import hashlib
import json
import os
import random
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Optional
from urllib.parse import urlencode

import boto3
import botocore
import cv2
import requests
from botocore.exceptions import (
    ClientError,
    NoCredentialsError,
    PartialCredentialsError,
    SSOTokenLoadError,
    TokenRetrievalError,
    UnauthorizedSSOTokenError,
)
from PIL import Image, ImageFilter
from tqdm import tqdm
import urllib3.util.connection

# Connect over IPv4 only. The FFG API host advertises IPv6 addresses that
# don't accept connections from every network, and urllib3 tries each one
# in turn before IPv4, stalling every new connection for minutes. Every
# host this script talks to (FFG, its image CDN, swudb, S3) serves IPv4.
urllib3.util.connection.HAS_IPV6 = False

# ─────────────────────────── Output verbosity ─────────────────────────────
#
# When False (the default), per-item status lines like "+ resize ...",
# "= skip ...", "+ upload ..." are suppressed and each stage shows a single
# tqdm progress bar instead. Stage headers, warnings (lines starting with
# "!"), and per-stage summaries are always shown. Set via --verbose on the
# command line; flipped once in main() before any stages run.
VERBOSE: bool = False


def vprint(*args, **kwargs) -> None:
    """Print only when --verbose is set. Use for per-item success/skip lines."""
    if VERBOSE:
        print(*args, **kwargs)


def _maybe_progress(iterable, *, total: int, desc: str, unit: str = "item"):
    """Wrap `iterable` in a tqdm bar unless verbose mode is on.

    In verbose mode we return the iterable unchanged so per-item prints can
    interleave normally. In quiet mode tqdm renders a single self-updating
    line per stage; we use leave=False so finished bars are removed and the
    final on-screen output is the always-on stage summary.
    """
    if VERBOSE:
        return iterable
    return tqdm(iterable, total=total, desc=desc, unit=unit, leave=False, dynamic_ncols=True)

# ─────────────────────────── Config / Defaults ────────────────────────────

# Bumped at set rotation. Override per-invocation with --set.
DEFAULT_SET_CODE = "IC27"

# swudb hosts only English images. Non-English locales are pulled from FFG.
DEFAULT_SOURCE_URL = "https://swudb.com/images/cards/{set}/{n}.png"
DEFAULT_TOKEN_SOURCE_URL = "https://swudb.com/images/cards/T{set}/{n}.png"

# FFG card database API (the backend of starwarsunlimited.com). Used to look
# up localized image URLs by (set, cardNumber) for non-English locales, and
# for English only with --ffg-en-fallback. It replaced the old
# admin.starwarsunlimited.com API in December 2026.
FFG_API_BASE = "https://back.starwarsunlimited.com/api/card-database"
# A set's listing can be several MB (each printing embeds its full card
# record), well beyond what HTTP_TIMEOUT allows for.
FFG_LISTING_TIMEOUT = 120
# The listing's largest page size; a set's standard printings fit in one page.
FFG_PAGE_SIZE = 1000

DEFAULT_BUCKET = "karabast-data"
# `{set}` and `{locale}` are filled in at job-collection time.
DEFAULT_KEY_PREFIX = "cards/{set}/{locale}/"
TOKEN_KEY_PREFIX = "cards/_tokens/{locale}/"

# Locales supported in S3. English is the canonical fallback for cards that
# are not yet present in FFG (preview cards lag FFG by weeks/months).
DEFAULT_LOCALES = ("en", "fr", "de", "es", "it")

# Pipeline stages, ordered. --to STAGE runs all stages up to and including STAGE.
# `fallback` copies any missing per-locale webps from the `en` working tree
# before upload, so the S3 layout is "complete" for every locale even when
# FFG has no localized image for a card yet.
# `check-exists` HEADs every candidate S3 key and diffs against local MD5,
# producing the upload plan without writing anything. The `upload` stage
# then PUTs only the new/changed files. Stopping at `check-exists` gives a
# preview; the default `--to upload` runs both back-to-back.
STAGES = ("download", "resize", "truncate", "fallback", "check-exists", "upload")

# Sizes / quality
LARGE_DIMENSION = 400
SMALL_DIMENSION = 200
TRUNC_LARGE_DIMENSION = 180
TRUNC_SMALL_DIMENSION = 100
TOP_CROP_HEIGHT = 255
BOTTOM_CROP_HEIGHT = 32
WEBP_QUALITY = 90

# Download tuning
MAX_ATTEMPTS = 265
LEADER_ATTEMPTS = 30
HTTP_TIMEOUT = 10

# Per-set override of MAX_ATTEMPTS: the set's highest card number.
# Applied only when the user did not pass --max-attempts on the command
# line. It must be exact: swudb numbers a set's alternate treatments
# (hyperspace, showcase, ...) on past its last card, so probing further
# downloads those as if they were cards of the set, and the fallback
# stage then copies them into every other locale. Each set's cards are
# numbered 1..N without gaps in FFG's listing; the download stage warns
# when FFG's N for a set differs from the number here.
PER_SET_MAX_ATTEMPTS: dict[str, int] = {
    "SOR": 252,
    "SHD": 262,
    "TWI": 257,
    "JTL": 262,
    "LOF": 264,
    "IBH": 104,
    "SEC": 264,
    "LAW": 264,
    "TS26": 84,
    "ASH": 264,
    "HMW": 272,  # Homeworlds has more cards due to additional common bases
    "IC27": 194,
    "SKY": 267,
}

# Per-set extra leader cardNumbers. Some sets have a leader whose number
# falls outside the default leader-probe range (1..leader_attempts). Each
# entry lists card numbers in that set that should ALSO be probed for
# `-portrait`/`-back` URLs on swudb. Numbers already inside the default
# range don't need to be listed.
#
# IBH has leaders at 001 and 053 — only 053 is
# outside the default range.
PER_SET_EXTRA_LEADERS: dict[str, set[int]] = {
    "IBH": {53},
}

# Per-set leaders whose BOTH faces are landscape-oriented (unlike normal
# leaders, which have a portrait front + landscape unit back). Because
# there is no "primary portrait" side, these cards are stored as
# `{NNN}-base.webp` and `{NNN}-base2.webp` rather than the usual
# `{NNN}.webp` (portrait) + `{NNN}-base.webp` (unit). The client URL
# builder in forceteki-client/src/app/_utils/s3Utils.ts knows to look for
# `-base2` for these specific cards.
#
# TWI #017 is the first such card.
PER_SET_LANDSCAPE_DOUBLE_LEADERS: dict[str, set[int]] = {
    "TWI": {17},
}

# Cache-Control headers applied at upload time.
#
# Default (stable sets): 1 year + immutable. Browsers never re-request
# these objects until the URL changes (the client's `?v=N` cache-buster
# in src/app/_utils/s3Utils.ts is the global escape hatch).
#
# Preview (sets in PREVIEW_SETS): 1 week + immutable. Browsers serve from
# cache for a week, then pick up any new bytes on the next request. Used
# during preview season when card images can still change (low-res
# upgrades, locale fill-ins as FFG catches up to swudb).
#
# Workflow: add a set to PREVIEW_SETS when it goes into preview; remove it
# once images have stabilized. The next pipeline run will detect the
# Cache-Control mismatch on S3 and rewrite each object's header in-place
# via S3 CopyObject (no body re-upload, no data-transfer cost).
CACHE_CONTROL_DEFAULT = "public, max-age=31536000, immutable"
CACHE_CONTROL_PREVIEW = "public, max-age=604800, immutable"
PREVIEW_SETS: set[str] = {
    "SKY",
}


# S3 metadata label that marks a card or token as corrected by hand. It sits
# on the card's main file (see _card_main_key) and covers every file of the
# card, in every locale: the upload stage leaves them all alone. The label is
# defined by the engine repo's card image tool, in forceteki's
# server/utils/cardImages/CardImageLabels.ts; keep the two in step.
PINNED_LABEL = "kb-pinned"


def cache_control_for(set_code: str) -> str:
    """Return the Cache-Control string to apply to objects for `set_code`."""
    return CACHE_CONTROL_PREVIEW if set_code in PREVIEW_SETS else CACHE_CONTROL_DEFAULT


# Retry tuning for flaky upstreams (matches fetchdata.js policy).
HTTP_RETRY_ATTEMPTS = 3
HTTP_RETRY_BASE_DELAY = 1.0  # seconds
HTTP_RETRY_JITTER = 2.0      # seconds

# Parallelism for download, resize, truncate, and upload stages.
# Override with --workers N. Default chosen to be friendly to swudb.com and
# to local CPU/disk while still being meaningfully faster than serial.
DEFAULT_WORKERS = 8

# Repo-relative working directory (this script's directory)
SCRIPT_DIR = Path(__file__).resolve().parent

# Single top-level cache root for everything the script reads/writes locally.
# Layout:
#   card-images/downloaded/{SET or T{SET}}/{locale}/...png   (raw PNGs)
#   card-images/processed/{SET}/{locale}/{standard,truncated}/{large,small}/...webp
#   card-images/processed/T{SET}/{locale}/{standard,truncated}/...webp
CACHE_ROOT = SCRIPT_DIR / "card-images"
DOWNLOADS_ROOT = CACHE_ROOT / "downloaded"
PROCESSED_ROOT = CACHE_ROOT / "processed"


# ───────────────────────────── Path helpers ───────────────────────────────
#
# Every helper takes a `locale`. Working tree shape:
#   card-images/downloaded/{SET}/{locale}/{NNN}.png
#   card-images/downloaded/T{SET}/{locale}/{id}.png
#   card-images/processed/{SET}/{locale}/standard/{large,small}/{NNN}.webp
#   card-images/processed/{SET}/{locale}/truncated/{large,small}/{NNN}.webp
#   card-images/processed/T{SET}/{locale}/{standard,truncated}/{id}.webp  (no size split)
#
# S3 keys mirror the processed shape:
#   cards/{SET}/{locale}/{standard,truncated}/{large,small}/{NNN}.webp
#   cards/_tokens/{locale}/{standard,truncated}/{id}.webp


def downloads_dir(set_code: str, locale: str, *, tokens: bool = False) -> Path:
    name = f"T{set_code}" if tokens else set_code
    return DOWNLOADS_ROOT / name / locale


def standard_dir(set_code: str, locale: str, size: str) -> Path:
    return PROCESSED_ROOT / set_code / locale / "standard" / size


def truncated_dir(set_code: str, locale: str, size: str) -> Path:
    return PROCESSED_ROOT / set_code / locale / "truncated" / size


def token_format_dir(set_code: str, locale: str, fmt: str) -> Path:
    """Tokens: cards/_tokens/{locale}/{standard,truncated}/{id}.webp — no size split."""
    return PROCESSED_ROOT / f"T{set_code}" / locale / fmt


# ─────────────────────── HTTP retry helper (FFG / swudb) ──────────────────

def _get_with_retry(
    session: requests.Session,
    url: str,
    *,
    stream: bool = False,
    timeout: int = HTTP_TIMEOUT,
) -> Optional[requests.Response]:
    """GET with bounded retries on transient failures.

    Returns the final response (which may be non-2xx; caller inspects
    status_code) or None if every attempt raised. 5xx and connection errors
    are retried; 2xx/3xx/4xx are returned immediately.
    """
    last_exc: Optional[BaseException] = None
    for attempt in range(1, HTTP_RETRY_ATTEMPTS + 1):
        try:
            r = session.get(url, stream=stream, timeout=timeout)
            if r.status_code < 500:
                return r
            # 5xx: drain and retry
            r.close()
            last_exc = RuntimeError(f"HTTP {r.status_code}")
        except requests.RequestException as e:
            last_exc = e
        if attempt < HTTP_RETRY_ATTEMPTS:
            time.sleep(HTTP_RETRY_BASE_DELAY + random.random() * HTTP_RETRY_JITTER)
    if last_exc is not None:
        print(f"! giving up on {url} after {HTTP_RETRY_ATTEMPTS} attempts: {last_exc}")
    return None


# ──────────────────────── FFG localized image index ───────────────────────

# Ids the card database listing is queried with, read from its `/filters`
# endpoint and cached on disk (`_ffg_ids_path`), since they are stable and
# the lookups are slow. `_FFG_IDS["standard_variant"]` is the Standard
# variant type (no Hyperspace, Showcase, foils, prestige or promos);
# `_FFG_SET_IDS` maps set codes to set ids, as the listing filters sets by
# id only; `_FFG_FILTER_SET_IDS` lists every set id, newest first.
_FFG_IDS: dict[str, str] = {}
_FFG_SET_IDS: dict[str, str] = {}
_FFG_FILTER_SET_IDS: list[str] = []
_FFG_IDS_LOADED = False
_FFG_IDS_FROM_DISK = False

# {(set_code, locale): the set's Standard printings in that locale, as listed}.
_FFG_PRINTINGS_CACHE: dict[tuple[str, str], list[dict]] = {}

# Module-level cache: {(set_code, locale): {card_number: {"front_url", "back_url"}}}.
_FFG_INDEX_CACHE: dict[tuple[str, str], dict[int, dict[str, Any]]] = {}

# Printing types that are a set's own copy of a card. "Variant" printings
# (other treatments of the same set number) are excluded by the Standard
# variant-type filter, and checked again here in case the filter is dropped.
_FFG_SET_PRINTING_TYPES = ("standard", "reprint")  # printingType.slug of Original, Reprint
_FFG_LISTING_GROUPS = ("leaders", "bases", "other")

# Guards the caches above: token lookups can run from download worker
# threads, and each set listing should be fetched only once.
_FFG_LOCK = threading.RLock()


def _ffg_listing(
    session: requests.Session,
    params: dict[str, object],
) -> Optional[dict]:
    """GET one page of the card database listing; None (after logging) on failure."""
    url = f"{FFG_API_BASE}/cards?{urlencode(params)}"
    r = _get_with_retry(session, url, timeout=FFG_LISTING_TIMEOUT)
    if r is None or r.status_code != 200:
        print(f"! FFG listing request failed (status={getattr(r, 'status_code', '?')}): {url}")
        return None
    return r.json()


def _ffg_docs(body: dict) -> list[dict]:
    return [p for group in _FFG_LISTING_GROUPS for p in (body.get(group) or {}).get("docs", [])]


def _ffg_ids_path() -> Path:
    return CACHE_ROOT / "ffg-ids.json"


def _ffg_load_ids() -> None:
    """Load the cached ids from disk once per run (a missing or unreadable file is ignored)."""
    global _FFG_IDS_LOADED, _FFG_IDS_FROM_DISK
    if _FFG_IDS_LOADED:
        return
    _FFG_IDS_LOADED = True
    try:
        cached = json.loads(_ffg_ids_path().read_text())
        sets = {str(k): str(v) for k, v in (cached.get("sets") or {}).items()}
        variant = cached.get("standard_variant")
    except (OSError, ValueError, AttributeError):
        return
    if variant:
        _FFG_IDS["standard_variant"] = str(variant)
    _FFG_SET_IDS.update(sets)
    _FFG_IDS_FROM_DISK = bool(variant or sets)


def _ffg_save_ids() -> None:
    try:
        _ffg_ids_path().parent.mkdir(parents=True, exist_ok=True)
        _ffg_ids_path().write_text(json.dumps(
            {"standard_variant": _FFG_IDS.get("standard_variant"), "sets": _FFG_SET_IDS},
            indent=2, sort_keys=True,
        ))
    except OSError as e:
        print(f"! could not save FFG id cache {_ffg_ids_path()}: {e}")


def _ffg_forget_ids() -> None:
    """Drop the cached ids (memory and disk) so they are looked up afresh."""
    global _FFG_IDS_FROM_DISK
    _FFG_IDS.clear()
    _FFG_SET_IDS.clear()
    _FFG_FILTER_SET_IDS.clear()
    _FFG_IDS_FROM_DISK = False
    try:
        _ffg_ids_path().unlink()
    except OSError:
        pass


def _ffg_fetch_filters(session: requests.Session) -> None:
    """Read the listing's filter options: the Standard variant id and every set id."""
    url = f"{FFG_API_BASE}/filters?locale=en"
    r = _get_with_retry(session, url, timeout=FFG_LISTING_TIMEOUT)
    if r is None or r.status_code != 200:
        raise SystemExit(f"! FFG filter options unavailable (status={getattr(r, 'status_code', '?')}): {url}")
    body = r.json()
    standard = [v["id"] for v in body.get("variantTypes", []) if v.get("value") == "standard"]
    if len(standard) != 1:
        raise SystemExit("! FFG filter options list no single 'standard' variant type; "
                         "the API has changed and _ffg_set_printings needs updating")
    _FFG_IDS["standard_variant"] = standard[0]
    _FFG_FILTER_SET_IDS[:] = [s["id"] for s in body.get("sets", [])]
    _ffg_save_ids()


def _ffg_standard_variant(session: requests.Session) -> str:
    _ffg_load_ids()
    if "standard_variant" not in _FFG_IDS:
        _ffg_fetch_filters(session)
    return _FFG_IDS["standard_variant"]


def _ffg_set_id(session: requests.Session, set_code: str) -> Optional[str]:
    """Return the FFG ObjectId of the set with this code, or None if FFG has no such set.

    The filter options name sets but don't give their codes, so sets are
    looked up one at a time with a one-printing query (whose printing
    carries `set.code`) until the code matches. The options list sets
    newest first, so the usual target is found within a probe or two, and
    every code found is cached on disk (`_ffg_ids_path`), so later runs
    skip the lookup.
    """
    _ffg_load_ids()
    if set_code in _FFG_SET_IDS:
        return _FFG_SET_IDS[set_code]
    if not _FFG_FILTER_SET_IDS:
        _ffg_fetch_filters(session)
    for set_id in _FFG_FILTER_SET_IDS:
        if set_id in _FFG_SET_IDS.values():
            continue
        body = _ffg_listing(session, {
            "locale": "en", "limit": 1, "page": 1,
            "filters[sets]": set_id, "filters[printingType]": "all",
        })
        docs = _ffg_docs(body) if body is not None else []
        if not docs:
            continue
        code = docs[0]["set"]["code"]
        _FFG_SET_IDS[code] = set_id
        _ffg_save_ids()
        if code == set_code:
            return set_id
    print(f"! FFG has no set with code {set_code}; its non-English images will be English"
          f" copies from the fallback stage. Sets FFG has: {', '.join(sorted(_FFG_SET_IDS))}")
    return None


def _ffg_set_printings(session: requests.Session, set_code: str, locale: str) -> list[dict]:
    """Fetch (and cache) the set's Standard-variant printings in `locale`.

    Cards and tokens are both looked up in this list, so it is fetched once
    per (set, locale). Empty if FFG has no such set; partial (with a
    warning) if a page fails. If it comes back empty although the set's id
    came from the disk cache, the cache is dropped and the ids looked up
    again once, so a stale id can't silently turn a set into English copies.
    """
    with _FFG_LOCK:
        key = (set_code, locale)
        if key not in _FFG_PRINTINGS_CACHE:
            _ffg_load_ids()
            id_from_disk = _FFG_IDS_FROM_DISK and set_code in _FFG_SET_IDS
            printings = _ffg_fetch_set_printings(session, set_code, locale)
            if not printings and id_from_disk:
                print(f"  · FFG listing for set={set_code} locale={locale} is empty with cached ids;"
                      f" looking the ids up again")
                _ffg_forget_ids()
                printings = _ffg_fetch_set_printings(session, set_code, locale)
            _FFG_PRINTINGS_CACHE[key] = printings
        return _FFG_PRINTINGS_CACHE[key]


def _ffg_fetch_set_printings(session: requests.Session, set_code: str, locale: str) -> list[dict]:
    printings: list[dict] = []
    set_id = _ffg_set_id(session, set_code)
    page = 1
    while set_id is not None:
        body = _ffg_listing(session, {
            "locale": locale, "limit": FFG_PAGE_SIZE, "page": page,
            "filters[sets]": set_id, "filters[printingType]": "all",
            "filters[variantTypes]": _ffg_standard_variant(session),
        })
        if body is None:
            print(f"! FFG listing incomplete for set={set_code} locale={locale} (page {page} failed)")
            break
        printings.extend(_ffg_docs(body))
        page_count = max((body.get(group) or {}).get("totalPages", 1) for group in _FFG_LISTING_GROUPS)
        if page >= page_count:
            break
        page += 1
    return printings


def _ffg_type_slugs(printing: dict) -> list[str]:
    types = ((printing.get("card") or {}).get("types")) or []
    return [str(t.get("slug", "")).lower() for t in types if isinstance(t, dict)]


def _ffg_is_token(printing: dict) -> bool:
    return any("token" in slug for slug in _ffg_type_slugs(printing))


def _ffg_index(session: requests.Session, set_code: str, locale: str) -> dict[int, dict[str, Any]]:
    """Fetch (and cache) `{cardNumber -> {front_url, back_url, is_base}}` for (set, locale).

    Built from the set's Standard printings, originals and reprints alike.
    Normally called for non-English locales, but is also invoked with
    locale='en' when `--ffg-en-fallback` is set so swudb gaps can be filled
    from FFG.

    Reprints are included: a reprint is the set's own printing of a card,
    numbered in the set, and the engine gives a card its newest printing as
    its setId, so a reprint's slot is the image games show. Tokens are left
    out: their numbers can collide with a real card's in the same set, and
    they are downloaded by id in token mode (`_ffg_token_index`).

    `front_url` is the printing's `cardImage`, `back_url` its
    `reverse.cardImage` (only double-sided cards have one). For a leader the
    front is the leader side and the back the unit side;
    `_download_card_ffg` maps them onto the swudb-style file names and turns
    the landscape faces upright. `is_base` marks base cards, which are
    landscape too.
    """
    key = (set_code, locale)
    if key in _FFG_INDEX_CACHE:
        return _FFG_INDEX_CACHE[key]

    index: dict[int, dict[str, Any]] = {}
    for printing in _ffg_set_printings(session, set_code, locale):
        card_number = printing.get("cardNumber")
        if not isinstance(card_number, int) or _ffg_is_token(printing):
            continue
        if (printing.get("variantType") or {}).get("slug") != "standard":
            continue
        if (printing.get("printingType") or {}).get("slug") not in _FFG_SET_PRINTING_TYPES:
            continue
        front = (printing.get("cardImage") or {}).get("url")
        back = ((printing.get("reverse") or {}).get("cardImage") or {}).get("url")
        if not front:
            continue
        if card_number in index:
            print(f"! FFG lists two standard printings of {set_code} #{card_number}"
                  f" ({locale}); keeping the first")
            continue
        index[card_number] = {
            "front_url": front,
            "back_url": back,
            "is_base": "base" in _ffg_type_slugs(printing),
        }

    _FFG_INDEX_CACHE[key] = index
    print(f"… FFG index built: set={set_code} locale={locale} cards={len(index)}")
    return index


def _ffg_token_index(session: requests.Session, set_code: str, locale: str) -> dict[str, str]:
    """`{cardUID -> image url}` for every printing in the set's listing, tokens included.

    A token's S3 id is its FFG `cardUID`, so token mode looks each token up
    here by the s3Id on the right of its `--tokens` entry. Only the set
    given by --set is searched: a token appears under the set that
    introduced it.
    """
    index: dict[str, str] = {}
    for printing in _ffg_set_printings(session, set_code, locale):
        uid = str((printing.get("card") or {}).get("cardUID") or "")
        url = (printing.get("cardImage") or {}).get("url")
        if uid and url:
            index.setdefault(uid, url)
    return index


# ──────────────────────────── Stage: Download ─────────────────────────────

def _ffg_make_landscape(path: Path, locale: str) -> None:
    """Turn a saved FFG image of a landscape face upright, if it is sideways.

    FFG stores many leader sides and bases as portrait images, the card
    turned a quarter turn anticlockwise, where swudb serves them landscape.
    Any of those faces saved portrait is turned clockwise in place. The
    resize and truncate stages tell a landscape face by its shape, and the
    client shows it as is, so it must be saved the right way up. An image
    that is already landscape is left untouched.
    """
    with Image.open(path) as im:
        if im.height <= im.width:
            return
        upright = im.transpose(Image.Transpose.ROTATE_270)  # quarter turn clockwise
    upright.save(path, format="PNG")
    vprint(f"↻ turned upright: {locale}/{path.name}")


def _save_response(response: requests.Response, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as f:
        for chunk in response.iter_content(1024):
            f.write(chunk)


# TS26 (2026 Twin Suns) is the only set whose swudb image filenames don't
# follow the standard 3-digit zero-padding convention. Most TS26 cards use
# 2 digits (e.g. "03.png", "84.png"), but leaders #01 and #02 are uploaded
# with NO padding at all ("1.png", "2.png"). Page URLs on swudb are
# uniformly 2-digit for TS26. The local filename and S3 key are ALWAYS
# 3-digit padded (the client URL builder at
# forceteki-client/src/app/_utils/s3Utils.ts L64 calls padStart(3,'0')),
# so this only affects the GET URL — never where the file is saved.
#
# Order: 2-digit first because it covers ~99% of TS26; 1-digit handles
# leaders #1 and #2 (and any future single-digit anomalies in the set).
_TS26_SWUDB_WIDTHS: tuple[int, ...] = (2, 1)


def _is_leader_candidate(cfg: "Config", card_number: int) -> bool:
    """True if the swudb branch should probe `-portrait`/`-back` for this card.

    Leaders are normally numbered within the first `leader_attempts` cards of
    a set, but some sets (e.g. IBH #053) place a leader at a much higher
    number. `PER_SET_EXTRA_LEADERS` lists those out-of-range numbers per set.
    """
    if card_number <= cfg.leader_attempts:
        return True
    return card_number in PER_SET_EXTRA_LEADERS.get(cfg.set_code, frozenset())


def _is_landscape_double_leader(cfg: "Config", card_number: int) -> bool:
    """True if this leader has two landscape faces (no portrait side).

    Such cards are saved as `{NNN}-base.png` + `{NNN}-base2.png` rather
    than the usual `{NNN}.png` (portrait) + `{NNN}-base.png` (unit). See
    `PER_SET_LANDSCAPE_DOUBLE_LEADERS` for the list.
    """
    return card_number in PER_SET_LANDSCAPE_DOUBLE_LEADERS.get(cfg.set_code, frozenset())


def _download_card_swudb_ts26(
    session: requests.Session,
    cfg: "Config",
    card_number: int,
    save_path: Path,
    leader_save_path: Path,
) -> bool:
    """TS26-only swudb fetch with per-card padding fallback.

    Branched into from `_download_card_swudb` when `cfg.set_code == 'TS26'`;
    every other set follows the standard single-width 3-digit path below
    unchanged. See `_TS26_SWUDB_WIDTHS` for the rationale.
    """
    response: Optional[requests.Response] = None
    chosen_width: Optional[int] = None
    for w in _TS26_SWUDB_WIDTHS:
        n_url = str(card_number).zfill(w)
        url = cfg.source_url.format(set=cfg.set_code, n=n_url)
        r = session.get(url, stream=True, timeout=HTTP_TIMEOUT)
        if r.status_code == 200:
            response = r
            chosen_width = w
            break
        r.close()

    if response is None:
        vprint(f"- 404 (TS26 widths {list(_TS26_SWUDB_WIDTHS)}): card {card_number}")
        return False

    leader_response: Optional[requests.Response] = None
    if _is_leader_candidate(cfg, card_number):
        # Probe the width that worked for the front first, then the other
        # width — TS26 mixes widths even within its leader range. Suffix
        # order matches the standard path: -portrait, then -back.
        widths_in_order = (
            chosen_width,
            *(w for w in _TS26_SWUDB_WIDTHS if w != chosen_width),
        )
        for w in widths_in_order:
            n_url = str(card_number).zfill(w)
            for suffix in ("-portrait", "-back"):
                leader_url = cfg.source_url.format(set=cfg.set_code, n=f"{n_url}{suffix}")
                lr = session.get(leader_url, stream=True, timeout=HTTP_TIMEOUT)
                if lr.status_code == 200:
                    _save_response(lr, save_path)
                    vprint(f"+ leader {suffix.lstrip('-')}: en/{save_path.name}")
                    leader_response = lr
                    break
                lr.close()
            if leader_response is not None:
                break

    if leader_response is not None:
        _save_response(response, leader_save_path)
        vprint(f"+ leader base: en/{leader_save_path.name}")
    else:
        _save_response(response, save_path)
        vprint(f"+ en/{save_path.name}")
    return True


def _download_card_swudb(
    session: requests.Session,
    cfg: "Config",
    card_number: int,
) -> bool:
    """English: download from swudb.com. Returns True if any file was written."""
    n = str(card_number).zfill(3)
    out = downloads_dir(cfg.set_code, "en")
    save_path = out / f"{n}.png"
    leader_save_path = out / f"{n}-base.png"
    # Landscape-double leaders never write NNN.png; their two faces are
    # NNN-base.png (front/unit URL) and NNN-base2.png (portrait/back URL).
    landscape_double = _is_landscape_double_leader(cfg, card_number)
    leader_secondary_path = out / f"{n}-base2.png"
    existence_sentinel = leader_save_path if landscape_double else save_path

    if existence_sentinel.exists() and not cfg.overwrite_downloads:
        vprint(f"= exists: en/{existence_sentinel.name}")
        return True

    if cfg.set_code == "TS26":
        try:
            return _download_card_swudb_ts26(
                session, cfg, card_number, save_path, leader_save_path,
            )
        except requests.RequestException as e:
            print(f"! download error TS26/{card_number}: {e}")
            return False

    url = cfg.source_url.format(set=cfg.set_code, n=n)
    leader_url = cfg.source_url.format(set=cfg.set_code, n=f"{n}-portrait")
    leader_url_alt = cfg.source_url.format(set=cfg.set_code, n=f"{n}-back")

    try:
        response = session.get(url, stream=True, timeout=HTTP_TIMEOUT)
        leader_response: Optional[requests.Response] = None
        # Where the portrait/back side gets saved. For normal leaders this
        # is NNN.png (the primary file); for landscape-double leaders it's
        # NNN-base2.png and NNN.png is never written.
        leader_primary_path = leader_secondary_path if landscape_double else save_path

        if _is_leader_candidate(cfg, card_number):
            # Try -portrait first, then -back. For normal leaders the
            # portrait/back is saved as the primary file (NNN.png) and the
            # regular card image is saved as the "base" file (NNN-base.png).
            # Do not "fix" this without also updating the site's URL
            # builder (s3Utils.ts). For landscape-double leaders both faces
            # are saved with -base/-base2 suffixes instead.
            leader_response = session.get(leader_url, stream=True, timeout=HTTP_TIMEOUT)
            if leader_response.status_code == 200:
                _save_response(leader_response, leader_primary_path)
                vprint(f"+ leader portrait: en/{leader_primary_path.name}")
            else:
                leader_response = session.get(leader_url_alt, stream=True, timeout=HTTP_TIMEOUT)
                if leader_response.status_code == 200:
                    _save_response(leader_response, leader_primary_path)
                    vprint(f"+ leader back: en/{leader_primary_path.name}")
                else:
                    leader_response = None

        if response.status_code == 200:
            if leader_response is not None:
                _save_response(response, leader_save_path)
                vprint(f"+ leader base: en/{leader_save_path.name}")
            else:
                _save_response(response, save_path)
                vprint(f"+ en/{save_path.name}")
            return True

        vprint(f"- 404: {url}")
        return False

    except requests.RequestException as e:
        print(f"! download error {url}: {e}")
        return False


def _download_card_ffg(
    session: requests.Session,
    cfg: "Config",
    locale: str,
    card_number: int,
    ffg_index: dict[int, dict[str, Any]],
) -> bool:
    """Non-English: download from FFG using the prebuilt locale index.

    Returns False (silently) if FFG doesn't have this card yet; the fallback
    stage will copy the English webp into the locale folder.
    """
    n = str(card_number).zfill(3)
    out = downloads_dir(cfg.set_code, locale)
    save_path = out / f"{n}.png"
    leader_save_path = out / f"{n}-base.png"
    # See `_download_card_swudb` for the landscape-double-leader contract.
    landscape_double = _is_landscape_double_leader(cfg, card_number)
    leader_secondary_path = out / f"{n}-base2.png"
    existence_sentinel = leader_save_path if landscape_double else save_path

    if existence_sentinel.exists() and not cfg.overwrite_downloads:
        vprint(f"= exists: {locale}/{existence_sentinel.name}")
        return True

    entry = ffg_index.get(card_number)
    if entry is None:
        # No FFG image yet for this card in this locale; fallback handles it.
        return False

    front_url = entry.get("front_url")
    back_url = entry.get("back_url")
    if not front_url:
        return False

    try:
        front_resp = _get_with_retry(session, front_url, stream=True)
        if front_resp is None or front_resp.status_code != 200:
            print(f"! FFG front fetch failed {locale}/{n}: status="
                  f"{getattr(front_resp, 'status_code', '?')}")
            return False

        if back_url:
            # Leader: FFG's front (cardImage) is the landscape leader side
            # and its back (reverse.cardImage) the portrait deployed-unit
            # side; `_ffg_make_landscape` turns the leader side upright if
            # FFG stores it sideways. The S3 contract (which the client URL
            # builder in forceteki-client/src/app/_utils/s3Utils.ts depends on) follows
            # swudb: NNN.webp = portrait side (swudb's -portrait/-back URL),
            # NNN-base.webp = landscape leader side (shown while the leader
            # is in the base zone). So the back goes to NNN and the front
            # to NNN-base. For landscape-double leaders both faces are
            # landscape and the client expects NNN-base.webp +
            # NNN-base2.webp; the front still goes on -base for
            # cross-locale consistency.
            back_resp = _get_with_retry(session, back_url, stream=True)
            if back_resp is None or back_resp.status_code != 200:
                print(f"! FFG back fetch failed {locale}/{n}: status="
                      f"{getattr(back_resp, 'status_code', '?')}; skipping card")
                front_resp.close()
                return False
            leader_primary_path = leader_secondary_path if landscape_double else save_path
            _save_response(back_resp, leader_primary_path)   # portrait (or 2nd landscape)
            _save_response(front_resp, leader_save_path)     # NNN-base.png <- front (leader side)
            _ffg_make_landscape(leader_save_path, locale)
            if landscape_double:
                _ffg_make_landscape(leader_primary_path, locale)
            vprint(f"+ leader portrait: {locale}/{leader_primary_path.name}")
            vprint(f"+ leader base:     {locale}/{leader_save_path.name}")
        else:
            _save_response(front_resp, save_path)
            if entry.get("is_base"):
                _ffg_make_landscape(save_path, locale)
            vprint(f"+ {locale}/{save_path.name}")
        return True

    except requests.RequestException as e:
        print(f"! download error {locale}/{n}: {e}")
        return False


def _ffg_en_fallback_fill(
    session: requests.Session,
    cfg: "Config",
    numbers: list[int],
) -> None:
    """For each card swudb didn't supply an English image for, try the FFG en API.

    Runs only when `--ffg-en-fallback` is set. Quality caveat: FFG English
    artwork is typically lower resolution than swudb's, so this is a
    'make do' substitute used while swudb catches up on preview cards.
    """
    en_dir = downloads_dir(cfg.set_code, "en")
    # Landscape-double leaders never write NNN.png — their primary sentinel
    # is NNN-base.png. For every other card NNN.png is the sentinel.
    def is_missing(n: int) -> bool:
        nn = str(n).zfill(3)
        if _is_landscape_double_leader(cfg, n):
            return not (en_dir / f"{nn}-base.png").exists()
        return not (en_dir / f"{nn}.png").exists()

    missing = [n for n in numbers if is_missing(n)]
    if not missing:
        return

    print(f"  · FFG-en fallback: {len(missing)} card(s) missing from swudb; querying FFG…")
    index = _ffg_index(session, cfg.set_code, "en")
    if not index:
        print("  · FFG-en index is empty; nothing to substitute")
        return

    filled: list[int] = []
    with cf.ThreadPoolExecutor(max_workers=cfg.workers) as ex:
        futures = {
            ex.submit(_download_card_ffg, session, cfg, "en", n, index): n
            for n in missing
        }
        iterator = _maybe_progress(
            cf.as_completed(futures), total=len(futures),
            desc=f"FFG-en fallback {cfg.set_code}", unit="card",
        )
        for fut in iterator:
            n = futures[fut]
            if fut.result():
                filled.append(n)
                print(f"+ FFG-en fallback: en/{str(n).zfill(3)}.png")

    still_missing = sorted(set(missing) - set(filled))
    summary = f"… FFG-en fallback: substituted {len(filled)}/{len(missing)} card(s) (set={cfg.set_code})"
    if filled:
        summary += f"; numbers={sorted(filled)}"
    if still_missing:
        summary += f"; still missing={still_missing}"
    print(summary)


def stage_download(cfg: "Config") -> None:
    print(f"\n── Stage: Download (set={cfg.set_code}, locales={','.join(cfg.locales)}, "
          f"max={cfg.max_attempts}) ──")
    session = requests.Session()
    try:
        numbers = list(range(1, cfg.max_attempts + 1))
        warned_last_number = False
        for locale in cfg.locales:
            out = downloads_dir(cfg.set_code, locale)
            out.mkdir(parents=True, exist_ok=True)
            if locale == "en":
                print(f"  · Downloading en from swudb ({len(numbers)} candidates)")
                with cf.ThreadPoolExecutor(max_workers=cfg.workers) as ex:
                    futures = [ex.submit(_download_card_swudb, session, cfg, n) for n in numbers]
                    iterator = _maybe_progress(
                        cf.as_completed(futures), total=len(futures),
                        desc=f"download {cfg.set_code}/en", unit="card",
                    )
                    for fut in iterator:
                        fut.result()
                if cfg.ffg_en_fallback:
                    _ffg_en_fallback_fill(session, cfg, numbers)
            else:
                print(f"  · Downloading {locale} from FFG (building index…)")
                index = _ffg_index(session, cfg.set_code, locale)
                if not index:
                    print(f"  · FFG index for {locale} is empty; relying on fallback stage")
                    continue
                last_number = max(index)
                if last_number != cfg.max_attempts and not warned_last_number:
                    warned_last_number = True
                    print(f"! FFG's {cfg.set_code} ({locale}) runs to #{last_number}, but this run "
                          f"probes up to #{cfg.max_attempts}. If the set is complete on FFG, set "
                          f"PER_SET_MAX_ATTEMPTS[{cfg.set_code!r}] = {last_number}: numbers past a "
                          f"set's last card are alternate treatments on swudb.")
                with cf.ThreadPoolExecutor(max_workers=cfg.workers) as ex:
                    futures = [
                        ex.submit(_download_card_ffg, session, cfg, locale, n, index)
                        for n in numbers
                    ]
                    iterator = _maybe_progress(
                        cf.as_completed(futures), total=len(futures),
                        desc=f"download {cfg.set_code}/{locale}", unit="card",
                    )
                    for fut in iterator:
                        fut.result()
    finally:
        session.close()


# ───────────────────────── Stage: Resize (standard) ───────────────────────

def _resize_to_max(img: Image.Image, max_dim: int) -> Image.Image:
    w, h = img.size
    scale = max_dim / max(w, h)
    return img.resize((int(w * scale), int(h * scale)), Image.LANCZOS)


def _load_as_pil(path: Path) -> Optional[Image.Image]:
    raw = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if raw is None:
        print(f"! cannot open: {path}")
        return None
    return Image.fromarray(cv2.cvtColor(raw, cv2.COLOR_BGR2RGB))


def _resize_one(src: Path, dest_large: Path, dest_small: Path, cfg: "Config") -> None:
    pil = _load_as_pil(src)
    if pil is None:
        return
    sharpen = ImageFilter.UnsharpMask(radius=1, percent=50, threshold=10)

    large = _resize_to_max(pil, cfg.large_dimension).filter(sharpen)
    dest_large.parent.mkdir(parents=True, exist_ok=True)
    large.save(dest_large, "WEBP", quality=cfg.webp_quality)

    small = _resize_to_max(pil, cfg.small_dimension).filter(sharpen)
    dest_small.parent.mkdir(parents=True, exist_ok=True)
    small.save(dest_small, "WEBP", quality=cfg.webp_quality)

    vprint(f"+ resize {src.parent.name}/{src.name} -> {large.size}, {small.size}")


def _run_in_parallel(fn, items: list, *, workers: int, desc: Optional[str] = None) -> None:
    """Run fn(item) for each item in a thread pool, surfacing any exception.

    Prints results in completion order (so logs may interleave between files,
    but each line is atomic). Fast-fails on the first unhandled exception.

    When `desc` is provided and we're not in verbose mode, a tqdm progress
    bar labeled `desc` is shown for completion of these futures.
    """
    if not items:
        return
    with cf.ThreadPoolExecutor(max_workers=workers) as ex:
        futures = [ex.submit(fn, item) for item in items]
        iterator = _maybe_progress(cf.as_completed(futures), total=len(futures),
                                   desc=desc or "working")
        for fut in iterator:
            fut.result()


def stage_resize(cfg: "Config") -> None:
    print(f"\n── Stage: Resize (set={cfg.set_code}, locales={','.join(cfg.locales)}) ──")
    for locale in cfg.locales:
        src_dir = downloads_dir(cfg.set_code, locale)
        if not src_dir.exists():
            print(f"  · {locale}: no source dir ({src_dir}); skipping")
            continue
        large_dir = standard_dir(cfg.set_code, locale, "large")
        small_dir = standard_dir(cfg.set_code, locale, "small")
        large_dir.mkdir(parents=True, exist_ok=True)
        small_dir.mkdir(parents=True, exist_ok=True)
        entries = [e for e in sorted(src_dir.iterdir())
                   if e.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")]
        _run_in_parallel(
            lambda e: _resize_one(e, large_dir / (e.stem + ".webp"), small_dir / (e.stem + ".webp"), cfg),
            entries,
            workers=cfg.workers,
            desc=f"resize {cfg.set_code}/{locale}",
        )


def _resize_token_one(src: Path, dest: Path, cfg: "Config") -> None:
    """Token standard variant: single resized WebP at the large dimension."""
    pil = _load_as_pil(src)
    if pil is None:
        return
    sharpen = ImageFilter.UnsharpMask(radius=1, percent=50, threshold=10)
    out = _resize_to_max(pil, cfg.large_dimension).filter(sharpen)
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest, "WEBP", quality=cfg.webp_quality)
    vprint(f"+ token resize {src.parent.name}/{src.name} -> {out.size}")


def stage_resize_tokens(cfg: "Config") -> None:
    print(f"\n── Stage: Resize tokens (set=T{cfg.set_code}, locales={','.join(cfg.locales)}) ──")
    for locale in cfg.locales:
        src_dir = downloads_dir(cfg.set_code, locale, tokens=True)
        if not src_dir.exists():
            print(f"  · {locale}: no source dir ({src_dir}); skipping")
            continue
        out_dir = token_format_dir(cfg.set_code, locale, "standard")
        out_dir.mkdir(parents=True, exist_ok=True)
        entries = [e for e in sorted(src_dir.iterdir())
                   if e.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")]
        _run_in_parallel(
            lambda e: _resize_token_one(e, out_dir / (e.stem + ".webp"), cfg),
            entries,
            workers=cfg.workers,
            desc=f"resize T{cfg.set_code}/{locale}",
        )


# ──────────────────────── Stage: Truncate (cards) ─────────────────────────

def _truncate_one(src: Path, dest_large: Path, dest_small: Path, cfg: "Config") -> None:
    img = Image.open(src)
    w, h = img.size

    if w > h:
        vprint(f"= skip wide: {src.parent.name}/{src.name} ({w}x{h})")
        return
    if h < cfg.top_crop + cfg.bottom_crop:
        vprint(f"= skip short: {src.parent.name}/{src.name} (h={h})")
        return

    top = img.crop((0, 0, w, cfg.top_crop))
    bottom = img.crop((0, h - cfg.bottom_crop, w, h))
    new_h = cfg.top_crop + cfg.bottom_crop
    composite = Image.new(img.mode, (w, new_h))
    composite.paste(top, (0, 0))
    composite.paste(bottom, (0, cfg.top_crop))

    large = _resize_to_max(composite, cfg.trunc_large_dimension)
    dest_large.parent.mkdir(parents=True, exist_ok=True)
    large.save(dest_large, "WEBP", quality=cfg.webp_quality)

    small = _resize_to_max(composite, cfg.trunc_small_dimension)
    dest_small.parent.mkdir(parents=True, exist_ok=True)
    small.save(dest_small, "WEBP", quality=cfg.webp_quality)

    vprint(f"+ truncate {src.parent.name}/{src.name} -> {large.size}, {small.size}")


def stage_truncate(cfg: "Config") -> None:
    print(f"\n── Stage: Truncate (set={cfg.set_code}, locales={','.join(cfg.locales)}) ──")
    for locale in cfg.locales:
        src_dir = standard_dir(cfg.set_code, locale, "large")
        if not src_dir.exists():
            print(f"  · {locale}: no source dir ({src_dir}); skipping")
            continue
        large_dir = truncated_dir(cfg.set_code, locale, "large")
        small_dir = truncated_dir(cfg.set_code, locale, "small")
        large_dir.mkdir(parents=True, exist_ok=True)
        small_dir.mkdir(parents=True, exist_ok=True)
        entries = [e for e in sorted(src_dir.iterdir()) if e.suffix.lower() == ".webp"]
        _run_in_parallel(
            lambda e: _truncate_one(e, large_dir / e.name, small_dir / e.name, cfg),
            entries,
            workers=cfg.workers,
            desc=f"truncate {cfg.set_code}/{locale}",
        )


def _truncate_token_one(src: Path, dest: Path, cfg: "Config") -> None:
    """Token truncated variant: single cropped+resized WebP at trunc-large dimension."""
    img = Image.open(src)
    w, h = img.size
    if w > h:
        vprint(f"= skip wide token: {src.parent.name}/{src.name} ({w}x{h})")
        return
    if h < cfg.top_crop + cfg.bottom_crop:
        vprint(f"= skip short token: {src.parent.name}/{src.name} (h={h})")
        return
    top = img.crop((0, 0, w, cfg.top_crop))
    bottom = img.crop((0, h - cfg.bottom_crop, w, h))
    composite = Image.new(img.mode, (w, cfg.top_crop + cfg.bottom_crop))
    composite.paste(top, (0, 0))
    composite.paste(bottom, (0, cfg.top_crop))
    out = _resize_to_max(composite, cfg.trunc_large_dimension)
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest, "WEBP", quality=cfg.webp_quality)
    vprint(f"+ token truncate {src.parent.name}/{src.name} -> {out.size}")


def stage_truncate_tokens(cfg: "Config") -> None:
    print(f"\n── Stage: Truncate tokens (set=T{cfg.set_code}, locales={','.join(cfg.locales)}) ──")
    for locale in cfg.locales:
        src_dir = token_format_dir(cfg.set_code, locale, "standard")
        if not src_dir.exists():
            print(f"  · {locale}: no source dir ({src_dir}); skipping")
            continue
        out_dir = token_format_dir(cfg.set_code, locale, "truncated")
        out_dir.mkdir(parents=True, exist_ok=True)
        entries = [e for e in sorted(src_dir.iterdir()) if e.suffix.lower() == ".webp"]
        _run_in_parallel(
            lambda e: _truncate_token_one(e, out_dir / e.name, cfg),
            entries,
            workers=cfg.workers,
            desc=f"truncate T{cfg.set_code}/{locale}",
        )


# ─────────────────── Stage: Fallback (English fill for locales) ───────────
#
# For each non-`en` locale being processed, copy any English webp that has no
# corresponding locale webp on disk into the locale's working tree. Existing
# locale webps are NEVER overwritten — a real FFG-sourced image always wins,
# and so does a previous run's fallback copy (which the next download cycle
# will replace if FFG catches up and the md5 changes).

def _fallback_fill_dir(
    en_dir: Path,
    locale_dir: Path,
    *,
    allowed: Optional[set[str]] = None,
    filled_names: Optional[set[str]] = None,
) -> int:
    """Copy any .webp present in `en_dir` but missing in `locale_dir`. Returns count copied.

    If `filled_names` is provided, the basenames of files copied are added
    to it — used by the caller to count unique cards/tokens across the
    multiple format/size axes that share a basename.
    """
    if not en_dir.exists():
        return 0
    copied = 0
    locale_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(en_dir.iterdir()):
        if src.suffix.lower() != ".webp":
            continue
        if allowed is not None and src.name not in allowed:
            continue
        dest = locale_dir / src.name
        if dest.exists():
            continue
        shutil.copy2(src, dest)
        try:
            rel = dest.relative_to(CACHE_ROOT)
        except ValueError:
            rel = dest
        vprint(f"+ fallback copy en -> {rel}")
        copied += 1
        if filled_names is not None:
            filled_names.add(src.name)
    return copied


def stage_fill_locale_fallbacks(cfg: "Config") -> None:
    non_en = [l for l in cfg.locales if l != "en"]
    if not non_en:
        print(f"\n── Stage: Fallback (skipped: only en in --locales) ──")
        return
    print(f"\n── Stage: Fallback (set={cfg.set_code}, locales={','.join(non_en)}) ──")

    # Per-locale set of unique basenames that received an en fallback copy.
    # A card has 4 webps (standard/truncated × large/small), a token has 2
    # (standard/truncated), so file counts overstate the number of distinct
    # cards/tokens that fell back. Dedup by basename for the summary.
    per_locale_filled: dict[str, set[str]] = {locale: set() for locale in non_en}

    if cfg.tokens is not None:
        # Token mode: 2 axes, no size split, restricted to the s3Ids in the
        # current --tokens mapping (mirrors _collect_token_jobs filtering).
        allowed = {f"{s3_id}.webp" for _, s3_id in cfg.tokens}
        total = 0
        for fmt in ("standard", "truncated"):
            en_dir = token_format_dir(cfg.set_code, "en", fmt)
            for locale in non_en:
                total += _fallback_fill_dir(
                    en_dir,
                    token_format_dir(cfg.set_code, locale, fmt),
                    allowed=allowed,
                    filled_names=per_locale_filled[locale],
                )
        print(f"  · {total} token webps copied from en")
        _print_fallback_summary(per_locale_filled, kind="token", denom_label="(standard+truncated)")
        _enforce_strict_locales(cfg, per_locale_filled, kind="token")
        return

    # Card mode: 4 axes (standard/truncated × large/small).
    total = 0
    for fmt, size_fn in (
        ("standard", standard_dir),
        ("truncated", truncated_dir),
    ):
        for size in ("large", "small"):
            en_dir = size_fn(cfg.set_code, "en", size)
            for locale in non_en:
                total += _fallback_fill_dir(
                    en_dir,
                    size_fn(cfg.set_code, locale, size),
                    filled_names=per_locale_filled[locale],
                )
    print(f"  · {total} card webps copied from en")
    _print_fallback_summary(per_locale_filled, kind="card", denom_label="(standard+truncated × large+small)")
    _enforce_strict_locales(cfg, per_locale_filled, kind="card")


def _print_fallback_summary(
    per_locale_filled: dict[str, set[str]],
    *,
    kind: str,
    denom_label: str,
) -> None:
    """Emit a per-locale breakdown of how many distinct cards/tokens received
    an English fallback copy. Run at the end of the fallback stage so it's
    easy to see at a glance how much localized data FFG is currently
    missing.
    """
    total_filled = sum(len(names) for names in per_locale_filled.values())
    print(f"\n  Fallback summary — {kind}s temporarily served with EN variant:")
    if total_filled == 0:
        print(f"    (none — all locales fully populated)")
        return
    for locale in sorted(per_locale_filled):
        names = per_locale_filled[locale]
        if not names:
            print(f"    {locale}: 0")
            continue
        print(f"    {locale}: {len(names)} {kind}{'s' if len(names) != 1 else ''}"
              f" filled with EN copy {denom_label}")
        # List each basename so the operator can see exactly which cards or
        # tokens FFG is still missing in this locale. Always shown, even in
        # non-verbose mode.
        for name in sorted(names):
            print(f"      - {name}")


def _enforce_strict_locales(
    cfg: "Config",
    per_locale_filled: dict[str, set[str]],
    *,
    kind: str,
) -> None:
    """Abort with a non-zero exit if --strict-locales is set and any locale
    fell back to the English variant. Run at the end of the fallback stage
    so the operator gets the full per-locale list of missing items printed
    above before the process halts (and before the upload stage runs).
    """
    if not cfg.strict_locales:
        return
    deficient = {loc: names for loc, names in per_locale_filled.items() if names}
    if not deficient:
        return
    total_missing = sum(len(n) for n in deficient.values())
    print(
        f"\n! --strict-locales: aborting before upload — {len(deficient)} locale(s) "
        f"missing {total_missing} unique {kind}(s) that would be substituted with EN."
    )
    for locale in sorted(deficient):
        print(f"    {locale}: {len(deficient[locale])} missing {kind}(s)")
    raise SystemExit(3)


# ───────────────────────────── Stage: Upload ──────────────────────────────

@dataclass
class UploadJob:
    local_path: Path
    s3_key: str
    # The Cache-Control string this object should have on S3. Determined
    # at job-collection time from PREVIEW_SETS (see cache_control_for).
    # Compared to the live S3 header in _classify_one so that flipping a
    # set in or out of PREVIEW_SETS triggers a header refresh.
    cache_control: str
    # Locale this job belongs to. Set at job-collection time so the
    # check-exists / upload summaries can break their counts down per
    # locale without re-parsing the s3_key.
    locale: str
    # S3 key of the card's (or token's) main file, whose labels say whether
    # the card is pinned. The same for all of the card's files and locales.
    main_key: str
    # Upload only if S3 has no object at this key yet; never replace one.
    # Set for a non-English token webp that is an English fallback copy (no
    # localized PNG was downloaded for it), so a run in which FFG has no
    # localized art for a token never overwrites localized art already on S3.
    keep_existing: bool = False


def _md5_hex(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _s3_head_object(client, bucket: str, key: str) -> Optional[dict[str, Any]]:
    """HEAD an S3 object. Returns None if it does not exist."""
    try:
        return client.head_object(Bucket=bucket, Key=key)
    except botocore.exceptions.ClientError as e:
        if e.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return None
        raise


def _is_pinned(client, bucket: str, main_key: str) -> bool:
    """True if the card or token whose main file is `main_key` is pinned."""
    head = _s3_head_object(client, bucket, main_key)
    return head is not None and head.get("Metadata", {}).get(PINNED_LABEL) == "true"


def _s3_head(client, bucket: str, key: str) -> tuple[Optional[str], Optional[str]]:
    """Return `(etag_md5, cache_control)` for the S3 object.

    `etag_md5` is the local-md5 equivalent of the S3 object ETag (None if
    the object is missing OR if it's a multipart upload, since multipart
    ETags have the form `"hex-N"` and cannot be compared to a local md5).
    `cache_control` is the value of the object's `Cache-Control` header,
    or None if the object is missing (or the header was never set).

    The two return slots are independent: a missing object yields
    `(None, None)`, while a multipart object yields `(None, cc)`. The
    classifier uses this distinction to tell `new` apart from `changed`.
    """
    head = _s3_head_object(client, bucket, key)
    if head is None:
        return None, None
    etag = head.get("ETag", "").strip('"')
    md5 = None if "-" in etag else etag
    return md5, head.get("CacheControl")


def _upload_one(client, bucket: str, classified: "ClassifiedJob") -> tuple[str, str]:
    """Apply a previously-classified job's intended state to S3.

    Status is one of: 'uploaded_new', 'uploaded_changed', 'rewrote_header',
    'failed'. Only called for `classified.status in ('new', 'changed',
    'header_changed')` — up-to-date and check-failed entries are filtered
    out before this runs.

    For 'new' and 'changed' we PUT the local body with the desired headers.
    For 'header_changed' (bytes already match S3) we use a server-side
    CopyObject with MetadataDirective=REPLACE to rewrite Cache-Control in
    place — no body transfer, no bandwidth cost.
    """
    job = classified.job
    try:
        if classified.status == "header_changed":
            client.copy_object(
                Bucket=bucket,
                Key=job.s3_key,
                CopySource={"Bucket": bucket, "Key": job.s3_key},
                MetadataDirective="REPLACE",
                ContentType="image/webp",
                CacheControl=job.cache_control,
            )
            return ("rewrote_header", f"+ header: {job.s3_key} -> {job.cache_control!r}")

        detail = classified.status  # 'new' or 'changed'
        with job.local_path.open("rb") as body:
            client.put_object(
                Bucket=bucket,
                Key=job.s3_key,
                Body=body,
                ContentType="image/webp",
                CacheControl=job.cache_control,
            )
    except Exception as e:
        return ("failed", f"! upload failed {job.s3_key}: {e}")
    return (f"uploaded_{detail}", f"+ upload {detail}: {job.s3_key}")


@dataclass
class ClassifiedJob:
    """Result of HEAD-ing a candidate UploadJob against S3.

    Produced by `stage_check_exists`; consumed by `stage_upload`. Status
    determines what the upload stage will do with this file:
      'up_to_date'     — remote ETag matches local MD5 AND Cache-Control
                         matches the desired value; skip. Also any existing
                         object for a `keep_existing` job, whatever its bytes.
      'new'            — no remote object exists yet; PUT.
      'changed'        — remote ETag differs from local MD5 (or the
                         object was uploaded multipart); PUT (overwrite).
                         Bytes ALWAYS take priority over header — any md5
                         mismatch is classified here, never as
                         'header_changed', so a content change is
                         guaranteed to do a full PUT.
      'header_changed' — bytes match S3, but Cache-Control differs from
                         the desired value; rewrite headers in place via
                         CopyObject (no body transfer).
      'pinned'         — the card or token is pinned (PINNED_LABEL), so
                         its files are left alone, whatever they hold.
      'check_failed'   — HEAD or local MD5 raised, or the pin could not be
                         read; skip and report.
    """
    job: UploadJob
    status: str
    local_md5: Optional[str]
    remote_md5: Optional[str]
    message: str


def _classify_one(
    client, bucket: str, job: UploadJob, pins: dict[str, "cf.Future[bool]"],
) -> ClassifiedJob:
    """Pin check, then HEAD + local-MD5 + Cache-Control compare for a single
    job. `pins` holds each main file's pin lookup by key. No S3 writes."""
    try:
        if pins[job.main_key].result():
            return ClassifiedJob(job, "pinned", None, None,
                                 f"= pinned (left alone): {job.s3_key}")
        local_md5 = _md5_hex(job.local_path)
        remote_md5, remote_cc = _s3_head(client, bucket, job.s3_key)
    except Exception as e:
        return ClassifiedJob(job, "check_failed", None, None,
                             f"! error checking {job.s3_key}: {e}")
    # Missing object: HEAD returned 404. _s3_head signals this with both
    # slots None (a multipart object would yield (None, cc)).
    if remote_md5 is None and remote_cc is None:
        return ClassifiedJob(job, "new", local_md5, None,
                             f"~ new: {job.s3_key}")
    if job.keep_existing:
        return ClassifiedJob(job, "up_to_date", local_md5, remote_md5,
                             f"= kept (already on S3, not replaced): {job.s3_key}")
    # Bytes don't match (or remote is multipart and we can't tell): full
    # re-upload. This branch fires BEFORE the header check so any byte
    # change is guaranteed to do a full PUT regardless of header state.
    if remote_md5 != local_md5:
        return ClassifiedJob(job, "changed", local_md5, remote_md5,
                             f"~ changed (bytes): {job.s3_key}")
    # Bytes match. Compare headers; if they differ, schedule an in-place
    # CopyObject header rewrite (cheap — no body transfer).
    if remote_cc != job.cache_control:
        return ClassifiedJob(job, "header_changed", local_md5, remote_md5,
                             f"~ header: {job.s3_key} "
                             f"({remote_cc!r} -> {job.cache_control!r})")
    return ClassifiedJob(job, "up_to_date", local_md5, remote_md5,
                         f"= up-to-date: {job.s3_key}")


def _card_main_key(cfg: "Config", stem: str) -> str:
    """S3 key of the main file of the card that the file `stem` belongs to.

    That is the card's English standard/large `NNN.webp`, or `NNN-base.webp`
    for a leader with two landscape faces, which has no `NNN.webp`.
    """
    number = stem.partition("-")[0]
    if number.isdigit() and _is_landscape_double_leader(cfg, int(number)):
        number += "-base"
    prefix = cfg.key_prefix.format(set=cfg.set_code, locale="en").rstrip("/")
    return f"{prefix}/standard/large/{number}.webp"


def _collect_set_jobs(cfg: "Config") -> list[UploadJob]:
    # Tokens of a preview set inherit the preview header: they're just as
    # volatile during preview season as the cards themselves.
    cc = cache_control_for(cfg.set_code)
    jobs: list[UploadJob] = []
    for locale in cfg.locales:
        prefix = cfg.key_prefix.format(set=cfg.set_code, locale=locale).rstrip("/")
        for fmt, size_fn in (
            ("standard", standard_dir),
            ("truncated", truncated_dir),
        ):
            for size in ("large", "small"):
                d = size_fn(cfg.set_code, locale, size)
                if not d.exists():
                    continue
                for entry in sorted(d.iterdir()):
                    if entry.suffix.lower() != ".webp":
                        continue
                    key = f"{prefix}/{fmt}/{size}/{entry.name}"
                    jobs.append(UploadJob(entry, key, cc, locale,
                                          main_key=_card_main_key(cfg, entry.stem)))
    return jobs


def _collect_token_jobs(cfg: "Config") -> list[UploadJob]:
    """Token files upload to cards/_tokens/{locale}/{standard,truncated}/{s3Id}.webp.

    The on-disk filename is already the desired numeric S3 id (per the
    swudbId=s3Id mapping resolved at download time). Only files matching the
    s3Ids in the current --tokens mapping are uploaded; previously-processed
    tokens left over in the local folder are ignored.
    """
    allowed = {f"{s3_id}.webp" for _, s3_id in (cfg.tokens or [])}
    cc = cache_control_for(cfg.set_code)
    jobs: list[UploadJob] = []
    for locale in cfg.locales:
        prefix = TOKEN_KEY_PREFIX.format(locale=locale).rstrip("/")
        for fmt in ("standard", "truncated"):
            d = token_format_dir(cfg.set_code, locale, fmt)
            if not d.exists():
                continue
            for entry in sorted(d.iterdir()):
                if entry.suffix.lower() != ".webp":
                    continue
                if entry.name not in allowed:
                    continue
                key = f"{prefix}/{fmt}/{entry.name}"
                is_en_copy = (locale != "en" and not (
                    downloads_dir(cfg.set_code, locale, tokens=True) / f"{Path(entry.name).stem}.png"
                ).exists())
                main_key = f"{TOKEN_KEY_PREFIX.format(locale='en')}standard/{entry.name}"
                jobs.append(UploadJob(entry, key, cc, locale, main_key=main_key,
                                      keep_existing=is_en_copy))
    return jobs


# ─── AWS credential preflight (with optional inline SSO re-login) ──

_SSO_ERRORS = (TokenRetrievalError, UnauthorizedSSOTokenError, SSOTokenLoadError)


def _build_session(profile: Optional[str]) -> boto3.Session:
    return boto3.Session(profile_name=profile) if profile else boto3.Session()


def _profile_is_sso(session: boto3.Session) -> bool:
    """True if the active profile is configured for SSO (sso_session or sso_start_url)."""
    try:
        scoped = session._session.get_scoped_config()  # type: ignore[attr-defined]
    except Exception:
        return False
    return any(k in scoped for k in ("sso_session", "sso_start_url"))


def _try_sso_login(profile: Optional[str]) -> bool:
    """Run `aws sso login [--profile X]`. Returns True if it appears to succeed."""
    aws_cli = shutil.which("aws")
    if not aws_cli:
        print("! Cannot auto-login: `aws` CLI not found on PATH.")
        print("  Install the AWS CLI v2 or run `aws sso login` manually, then retry.")
        return False
    cmd = [aws_cli, "sso", "login"] + (["--profile", profile] if profile else [])
    print(f"\n! AWS SSO token expired. Launching: {' '.join(cmd)}")
    print("  (a browser window will open for you to confirm)")
    try:
        result = subprocess.run(cmd, check=False)
    except OSError as e:
        print(f"! Failed to invoke aws CLI: {e}")
        return False
    if result.returncode != 0:
        print(f"! aws sso login exited with code {result.returncode}.")
        return False
    return True


def _explain_and_exit(err: Exception, cfg: "Config") -> None:
    profile_note = f" (profile: {cfg.aws_profile})" if cfg.aws_profile else ""
    if isinstance(err, NoCredentialsError):
        print("! No AWS credentials found.")
        print("  Searched: env vars (AWS_ACCESS_KEY_ID/...), ~/.aws/credentials, IAM role.")
        print("  Set credentials, run `aws sso login`, or pass --aws-profile NAME.")
    elif isinstance(err, PartialCredentialsError):
        print(f"! Incomplete AWS credentials{profile_note}: {err}")
    elif isinstance(err, _SSO_ERRORS):
        print(f"! AWS SSO token unavailable or expired{profile_note}: {err}")
        print("  Run `aws sso login` and retry, or pass --no-auto-login if you")
        print("  prefer to handle this yourself.")
    elif isinstance(err, ClientError):
        code = err.response.get("Error", {}).get("Code", "?")
        print(f"! AWS auth failed{profile_note} (code: {code}): {err}")
        if code in ("ExpiredToken", "ExpiredTokenException"):
            print("  Your STS session token has expired. Refresh it and retry.")
        elif code in ("InvalidClientTokenId", "SignatureDoesNotMatch", "AuthFailure"):
            print("  Credentials appear invalid. Check ~/.aws/credentials.")
        elif code in ("AccessDenied", "AccessDeniedException"):
            print(f"  Authenticated but lacks permission to call sts:GetCallerIdentity")
            print(f"  (or to access s3://{cfg.bucket}/). Check IAM policy.")
    else:
        print(f"! AWS preflight failed{profile_note}: {err}")
    sys.exit(2)


def ensure_aws_credentials(cfg: "Config") -> boto3.Session:
    """Verify credentials work; offer inline SSO re-login on expiry.

    Returns a usable boto3 Session. Exits with code 2 on unrecoverable failure.
    """
    session = _build_session(cfg.aws_profile)
    try:
        session.client("sts").get_caller_identity()
        return session
    except _SSO_ERRORS as e:
        if cfg.no_auto_login:
            _explain_and_exit(e, cfg)
        if not _profile_is_sso(session):
            _explain_and_exit(e, cfg)
        if not _try_sso_login(cfg.aws_profile):
            _explain_and_exit(e, cfg)
        # Rebuild after login so the refreshed token is picked up.
        session = _build_session(cfg.aws_profile)
        try:
            session.client("sts").get_caller_identity()
            print("✓ AWS SSO login succeeded.")
            return session
        except Exception as e2:
            _explain_and_exit(e2, cfg)
    except (NoCredentialsError, PartialCredentialsError, ClientError) as e:
        _explain_and_exit(e, cfg)
    # Unreachable, but satisfies type checkers.
    raise SystemExit(2)


def _print_per_locale_summary(
    locales: Iterable[str],
    columns: list[tuple[tuple[str, ...], str, bool]],
    counts_by_locale: dict[str, dict[str, int]],
) -> None:
    """Render a per-locale breakdown table.

    `columns` is an ordered list of (status_keys, header_label, always_show)
    tuples. Each column sums the counts of every status key in its tuple
    (used to fold related statuses like 'changed' + 'header_changed' into
    one column). A column with always_show=False is omitted entirely when
    every locale reports zero across all its keys — matches the prior
    behavior of hiding `check-failed` / `failed` when unused. A `TOTAL`
    row sums each visible column across locales.
    """
    locales = list(locales)

    def cell(loc: str, keys: tuple[str, ...]) -> int:
        row = counts_by_locale.get(loc, {})
        return sum(row.get(k, 0) for k in keys)

    visible = [
        (keys, label) for keys, label, always in columns
        if always or any(cell(loc, keys) for loc in locales)
    ]

    totals = {label: sum(cell(loc, keys) for loc in locales)
              for keys, label in visible}
    grand_total = sum(totals.values())

    rows: list[list[str]] = []
    header = ["locale"] + [label for _, label in visible] + ["total"]
    rows.append(header)
    for loc in locales:
        row_total = sum(cell(loc, keys) for keys, _ in visible)
        rows.append([loc] + [str(cell(loc, keys)) for keys, _ in visible]
                    + [str(row_total)])
    rows.append(["TOTAL"] + [str(totals[label]) for _, label in visible]
                + [str(grand_total)])

    widths = [max(len(r[i]) for r in rows) for i in range(len(header))]

    def fmt_row(r: list[str]) -> str:
        # First column left-aligned, numeric columns right-aligned.
        cells = [r[0].ljust(widths[0])]
        cells += [r[i].rjust(widths[i]) for i in range(1, len(r))]
        return "  " + "  ".join(cells)

    print(fmt_row(rows[0]))
    print("  " + "  ".join("-" * w for w in widths))
    for r in rows[1:-1]:
        print(fmt_row(r))
    print("  " + "  ".join("-" * w for w in widths))
    print(fmt_row(rows[-1]))


def stage_check_exists(cfg: "Config", *, tokens: bool = False) -> list[ClassifiedJob]:
    """HEAD every candidate S3 key and diff against local MD5.

    Returns the full classified list (including up-to-date entries) so the
    caller can pass it directly to `stage_upload`. Never writes to S3.
    """
    label = "tokens" if tokens else f"set={cfg.set_code}"
    print(f"\n── Stage: Check S3 ({label}, locales={','.join(cfg.locales)}) ──")

    session = ensure_aws_credentials(cfg)
    client = session.client("s3")

    jobs = _collect_token_jobs(cfg) if tokens else _collect_set_jobs(cfg)
    if not jobs:
        print("! nothing to check")
        return []
    print(f"… {len(jobs)} candidate files in s3://{cfg.bucket}/")

    classified: list[ClassifiedJob] = []
    counts_by_locale: dict[str, dict[str, int]] = {loc: {} for loc in cfg.locales}
    with cf.ThreadPoolExecutor(max_workers=cfg.workers) as ex:
        # One lookup per card, however many files it has. These are queued
        # ahead of the jobs that wait on them, so the pool can't deadlock.
        pins = {key: ex.submit(_is_pinned, client, cfg.bucket, key)
                for key in sorted({j.main_key for j in jobs})}
        futures = [ex.submit(_classify_one, client, cfg.bucket, j, pins) for j in jobs]
        iterator = _maybe_progress(
            cf.as_completed(futures), total=len(futures),
            desc=f"check-exists {label}", unit="file",
        )
        for fut in iterator:
            c = fut.result()
            classified.append(c)
            bucket_counts = counts_by_locale.setdefault(c.job.locale, {})
            bucket_counts[c.status] = bucket_counts.get(c.status, 0) + 1
            vprint(c.message)

    print(f"\n── Check summary ({label}) ──")
    _print_per_locale_summary(
        cfg.locales,
        [
            (("up_to_date",), "up-to-date", True),
            (("new",), "new", True),
            # `header_changed` is a strict subset of "the object on S3
            # differs from what we want", so report it under the same
            # column as byte-level `changed`. The upload stage still
            # handles the two distinctly (PUT vs CopyObject).
            (("changed", "header_changed"), "changed", True),
            (("pinned",), "pinned", False),
            (("check_failed",), "check-failed", False),
        ],
        counts_by_locale,
    )
    pinned = sorted({Path(c.job.main_key).stem.partition("-")[0]
                     for c in classified if c.status == "pinned"})
    if pinned:
        print(f"  · pinned, so left alone: {', '.join(pinned)}")
    return classified


def stage_upload(
    cfg: "Config",
    classified: list[ClassifiedJob],
    *,
    tokens: bool = False,
) -> None:
    """PUT every 'new' or 'changed' entry from a prior check-exists pass.

    In `--dry-run` mode this is a single informational line — no PUTs.
    """
    label = "tokens" if tokens else f"set={cfg.set_code}"
    to_upload = [c for c in classified if c.status in ("new", "changed", "header_changed")]
    n_new = sum(1 for c in to_upload if c.status == "new")
    n_changed = sum(1 for c in to_upload if c.status == "changed")
    n_header = sum(1 for c in to_upload if c.status == "header_changed")

    print(f"\n── Stage: Upload ({label}, dry_run={cfg.dry_run}, "
          f"files={len(to_upload)}) ──")

    if not to_upload:
        print("  · nothing to upload")
        return

    if cfg.dry_run:
        print(f"  · dry-run: would write {len(to_upload)} objects "
              f"({n_new} new + {n_changed} changed + {n_header} header-only) "
              "— no S3 writes")
        return

    session = ensure_aws_credentials(cfg)
    client = session.client("s3")

    counts_by_locale: dict[str, dict[str, int]] = {loc: {} for loc in cfg.locales}
    # Map each in-flight future back to its classified job so we can
    # attribute the result to the right locale even though _upload_one
    # returns only (status, msg).
    with cf.ThreadPoolExecutor(max_workers=cfg.workers) as ex:
        future_to_job = {
            ex.submit(_upload_one, client, cfg.bucket, c): c for c in to_upload
        }
        iterator = _maybe_progress(
            cf.as_completed(future_to_job), total=len(future_to_job),
            desc=f"upload {label}", unit="file",
        )
        for fut in iterator:
            status, msg = fut.result()
            locale = future_to_job[fut].job.locale
            bucket_counts = counts_by_locale.setdefault(locale, {})
            bucket_counts[status] = bucket_counts.get(status, 0) + 1
            vprint(msg)

    print(f"\n── Upload summary ({label}) ──")
    _print_per_locale_summary(
        cfg.locales,
        [
            (("uploaded_new",), "uploaded-new", True),
            # Mirror the check summary: header-only rewrites fold into
            # the same "changed" column as full byte re-uploads.
            (("uploaded_changed", "rewrote_header"), "uploaded-changed", True),
            (("failed",), "failed", False),
        ],
        counts_by_locale,
    )


# ──────────────────────────────── Tokens ──────────────────────────────────

def parse_token_mapping(raw: str) -> list[tuple[str, str]]:
    """Parse 'T01=3941784506,T03=7268926664' -> [('T01','3941784506'), ...]."""
    out: list[tuple[str, str]] = []
    for piece in raw.split(","):
        piece = piece.strip()
        if not piece:
            continue
        if "=" not in piece:
            raise ValueError(f"--tokens entry must be 'swudbId=s3Id', got '{piece}'")
        swu, s3 = (p.strip() for p in piece.split("=", 1))
        if not swu or not s3:
            raise ValueError(f"--tokens entry has empty side: '{piece}'")
        out.append((swu, s3))
    if not out:
        raise ValueError("--tokens requires at least one mapping")
    return out


def _download_token_ffg(
    session: requests.Session,
    cfg: "Config",
    numeric_id: str,
    locale: str,
    dest_dir: Path,
) -> bool:
    """Download a single token's art in `locale` from the FFG card database.

    The token is found by its `cardUID` (the S3 numeric id) among the
    printings of --set (see `_ffg_token_index`). Returns True if the file
    was downloaded (or already exists), False if FFG has no art for this
    token in this locale; the fallback stage then copies the English webp
    into the locale.
    """
    dest = dest_dir / f"{numeric_id}.png"
    if dest.exists() and not cfg.overwrite_downloads:
        vprint(f"= exists: {locale}/{dest.name}")
        return True

    url = _ffg_token_index(session, cfg.set_code, locale).get(numeric_id)
    if not url:
        return False
    art_resp = _get_with_retry(session, url, stream=True)
    if art_resp is None or art_resp.status_code != 200:
        print(f"! FFG token art download failed: id={numeric_id} locale={locale} url={url}")
        return False
    _save_response(art_resp, dest)
    vprint(f"+ {numeric_id} ({locale}) -> {locale}/{dest.name}")
    return True


def stage_tokens_download(cfg: "Config", mapping: list[tuple[str, str]]) -> None:
    """Download tokens.

    - English: from swudb (the only token source swudb exposes), keyed by
      the swudb id on the left of each `--tokens` entry.
    - Non-English locales: from the FFG card database, keyed by the S3
      numeric id (which equals the FFG `cardUID`), among the printings of
      --set.

    A token FFG has no art for in a locale is left absent here; the
    fallback stage copies the English webp into that locale, and the
    upload stage uploads such a copy only where S3 has no image for the
    token yet (see `UploadJob.keep_existing`).
    """
    print(f"\n── Stage: Download tokens (set=T{cfg.set_code}, count={len(mapping)},"
          f" locales={','.join(cfg.locales)}) ──")
    session = requests.Session()

    en_out = downloads_dir(cfg.set_code, "en", tokens=True)
    en_out.mkdir(parents=True, exist_ok=True)

    def fetch_en(pair: tuple[str, str]) -> None:
        swu_id, s3_id = pair
        # Local filename uses the S3 id so the resize stage produces output
        # already named correctly for upload.
        dest = en_out / f"{s3_id}.png"
        if dest.exists() and not cfg.overwrite_downloads:
            vprint(f"= exists: en/{dest.name}")
            return

        # swudb is inconsistent about where token PNGs live: some sets
        # publish them at `T{SET}/{T01}.png` (matching the swudb id used in
        # README.md / --tokens), others omit the leading 'T' on the
        # filename and publish at `T{SET}/{01}.png`. Try the T-prefixed
        # form first (the documented convention) and fall back to the
        # un-prefixed numeric portion only if it 404s. Both attempts go
        # through `_get_with_retry` so transient 5xx / connection errors
        # don't get mistaken for an inconsistency.
        candidates: list[str] = [cfg.token_source_url.format(set=cfg.set_code, n=swu_id)]
        stripped = swu_id.lstrip("Tt")
        if stripped and stripped != swu_id:
            candidates.append(cfg.token_source_url.format(set=cfg.set_code, n=stripped))

        tried: list[str] = []
        for url in candidates:
            tried.append(url)
            r = _get_with_retry(session, url, stream=True)
            if r is None:
                # _get_with_retry already logged a giving-up message for
                # exhausted retries; treat as a miss and try the next
                # candidate.
                continue
            if r.status_code == 200:
                _save_response(r, dest)
                vprint(f"+ {swu_id} -> en/{dest.name} ({url})")
                return
            r.close()
            vprint(f"- HTTP {r.status_code} {url}")

        # Tokens are expected to always exist on swudb, so a complete
        # miss is normally a hard error. `--ffg-en-fallback` opts into
        # substituting FFG's English token art when swudb has none (e.g.
        # brand-new spoiler tokens).
        if cfg.ffg_en_fallback:
            if _download_token_ffg(session, cfg, s3_id, "en", en_out):
                print(f"+ FFG-en fallback: en/{dest.name} (swu={swu_id})")
                return
            print(f"! FFG-en fallback also missing for token swudbId={swu_id} (s3Id={s3_id})")

        tried_lines = "\n      ".join(tried)
        raise SystemExit(
            f"\n! Token swudbId={swu_id} (s3Id={s3_id}) not found on swudb.\n"
            f"  Tried:\n      {tried_lines}\n"
            f"  Check that the swudbId is correct and that the token exists "
            f"on swudb.com. If swudb publishes it at a path that doesn't "
            f"match either form above, update DEFAULT_TOKEN_SOURCE_URL or "
            f"the fetch_en candidate list in process_cards.py."
        )

    non_en_locales = [loc for loc in cfg.locales if loc != "en"]

    def fetch_locale(locale: str) -> None:
        out = downloads_dir(cfg.set_code, locale, tokens=True)
        out.mkdir(parents=True, exist_ok=True)
        missing = [s3_id for _, s3_id in mapping
                   if not _download_token_ffg(session, cfg, s3_id, locale, out)]
        if missing:
            print(f"  · FFG has no {locale} art for {len(missing)}/{len(mapping)} token(s)"
                  f" ({', '.join(missing)}); English copies go only where S3 has none yet")

    try:
        if "en" in cfg.locales:
            _run_in_parallel(
                fetch_en,
                mapping,
                workers=min(cfg.workers, len(mapping)),
                desc=f"download T{cfg.set_code}/en",
            )
        for locale in non_en_locales:
            fetch_locale(locale)
    finally:
        session.close()


# ───────────────────────────────── CLI ────────────────────────────────────

@dataclass
class Config:
    set_code: str
    locales: list[str]
    from_stage: str
    to_stage: str
    source_url: str
    token_source_url: str
    bucket: str
    key_prefix: str
    aws_profile: Optional[str]
    no_auto_login: bool
    dry_run: bool
    overwrite_downloads: bool
    max_attempts: int
    leader_attempts: int
    workers: int
    large_dimension: int
    small_dimension: int
    trunc_large_dimension: int
    trunc_small_dimension: int
    top_crop: int
    bottom_crop: int
    webp_quality: int
    tokens: Optional[list[tuple[str, str]]]
    strict_locales: bool
    ffg_en_fallback: bool


def parse_locales(raw: str) -> list[str]:
    """Parse '--locales' value: 'all' or comma-separated list."""
    raw = (raw or "").strip().lower()
    if not raw or raw == "all":
        return list(DEFAULT_LOCALES)
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if not parts:
        raise ValueError("--locales requires at least one locale")
    unknown = [p for p in parts if p not in DEFAULT_LOCALES]
    if unknown:
        raise ValueError(f"--locales has unknown value(s): {','.join(unknown)} "
                         f"(allowed: {','.join(DEFAULT_LOCALES)} or 'all')")
    # Preserve order but dedupe; ensure 'en' is first when present so
    # the fallback stage's English source exists before non-en locales
    # are checked.
    seen: set[str] = set()
    deduped: list[str] = []
    for p in parts:
        if p in seen:
            continue
        seen.add(p)
        deduped.append(p)
    if "en" in deduped and deduped[0] != "en":
        deduped.remove("en")
        deduped.insert(0, "en")
    return deduped


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Download, process, and upload SWU card images.")
    p.add_argument("--set", default=DEFAULT_SET_CODE,
                   help=(f"3-letter set code, or comma-separated list of set codes to process "
                         f"sequentially (default: {DEFAULT_SET_CODE})."))
    p.add_argument("--locales", default="all",
                   help=(f"Locales to process. 'all' (default) = {','.join(DEFAULT_LOCALES)}, "
                         "or a comma-separated subset like 'en,fr'."))
    p.add_argument("--from", dest="from_stage", choices=STAGES, default="download",
                   help="Run stages starting from this one (default: download).")
    p.add_argument("--to", choices=STAGES, default="upload",
                   help=("Run stages up to and including this one (default: upload). "
                         "Use --to check-exists to preview the S3 diff without uploading."))
    p.add_argument("--source-url", default=DEFAULT_SOURCE_URL,
                   help="URL template for English (swudb); supports {set} and {n}.")
    p.add_argument("--token-source-url", default=DEFAULT_TOKEN_SOURCE_URL,
                   help="Token URL template; supports {set} and {n}.")
    p.add_argument("--bucket", default=DEFAULT_BUCKET)
    p.add_argument("--key-prefix", default=DEFAULT_KEY_PREFIX,
                   help="S3 key prefix; supports {set} and {locale}.")
    p.add_argument("--aws-profile", default=None, help="boto3 profile name (optional).")
    p.add_argument("--no-auto-login", action="store_true",
                   help="Disable automatic 'aws sso login' if the SSO token has expired.")
    p.add_argument("--dry-run", action="store_true",
                   help="Plan uploads but do not write to S3.")
    p.add_argument("--overwrite-downloads", action="store_true",
                   help=("Ignore the local download cache and re-fetch every source "
                         "image, as if the on-disk copies did not exist. "
                         "(Resize/truncate stages always overwrite their outputs, "
                         "so this also causes the full pipeline to regenerate "
                         "every processed webp.)"))
    p.add_argument("--max-attempts", type=int, default=MAX_ATTEMPTS)
    p.add_argument("--leader-attempts", type=int, default=LEADER_ATTEMPTS)
    p.add_argument("--workers", type=int, default=DEFAULT_WORKERS,
                   help=f"Parallelism for download / resize / truncate / upload stages (default: {DEFAULT_WORKERS}).")
    p.add_argument("--large-dimension", type=int, default=LARGE_DIMENSION)
    p.add_argument("--small-dimension", type=int, default=SMALL_DIMENSION)
    p.add_argument("--trunc-large-dimension", type=int, default=TRUNC_LARGE_DIMENSION)
    p.add_argument("--trunc-small-dimension", type=int, default=TRUNC_SMALL_DIMENSION)
    p.add_argument("--top-crop", type=int, default=TOP_CROP_HEIGHT)
    p.add_argument("--bottom-crop", type=int, default=BOTTOM_CROP_HEIGHT)
    p.add_argument("--webp-quality", type=int, default=WEBP_QUALITY)
    p.add_argument("--tokens", default=None,
                   help="Token mode. Comma-separated swudbId=s3Id pairs, e.g. 'T01=3941784506,T03=7268926664'.")
    p.add_argument("--strict-locales", action="store_true",
                   help=("Halt with a non-zero exit code before upload if any non-en locale "
                         "is missing card/token images that would otherwise be substituted "
                         "with the English variant by the fallback stage. Useful for CI / "
                         "release runs where you want to guarantee fully-localized coverage."))
    p.add_argument("--ffg-en-fallback", action="store_true",
                   help=("For English only: if swudb is missing a card (or token, when "
                         "--tokens is used), substitute the FFG API's English image. Off by "
                         "default; FFG English images are typically lower resolution than "
                         "swudb's, so this is a 'make do' substitute for preview cards "
                         "that swudb has not yet ingested. Substitutions are logged and "
                         "summarized at the end of the download stage. The resulting PNG "
                         "is cached on disk like any other download; re-run with "
                         "--overwrite-downloads once swudb publishes the real image."))
    p.add_argument("--verbose", action="store_true",
                   help="Show per-item logs (default: stage headers + progress bars only).")
    return p


def parse_set_codes(raw: str) -> list[str]:
    seen: list[str] = []
    for part in raw.split(","):
        code = part.strip().upper()
        if not code or code in seen:
            continue
        seen.append(code)
    if not seen:
        raise ValueError("--set must contain at least one non-empty set code")
    return seen


def cfg_from_args(args: argparse.Namespace, set_code: str) -> Config:
    tokens = parse_token_mapping(args.tokens) if args.tokens else None
    locales = parse_locales(args.locales)
    # Honor a per-set max-attempts override only when the user hasn't
    # explicitly passed --max-attempts (i.e. it's still the default).
    max_attempts = args.max_attempts
    if max_attempts == MAX_ATTEMPTS and set_code in PER_SET_MAX_ATTEMPTS:
        max_attempts = PER_SET_MAX_ATTEMPTS[set_code]
    extra_leaders = PER_SET_EXTRA_LEADERS.get(set_code, frozenset())
    if extra_leaders:
        out_of_range = sorted(n for n in extra_leaders if n > max_attempts)
        if out_of_range:
            raise SystemExit(
                f"PER_SET_EXTRA_LEADERS[{set_code!r}] contains leader number(s) "
                f"{out_of_range} > max_attempts={max_attempts}. Raise "
                f"PER_SET_MAX_ATTEMPTS[{set_code!r}] or pass --max-attempts."
            )
    return Config(
        set_code=set_code,
        locales=locales,
        from_stage=args.from_stage,
        to_stage=args.to,
        source_url=args.source_url,
        token_source_url=args.token_source_url,
        bucket=args.bucket,
        key_prefix=args.key_prefix,
        aws_profile=args.aws_profile,
        no_auto_login=args.no_auto_login,
        dry_run=args.dry_run,
        overwrite_downloads=args.overwrite_downloads,
        max_attempts=max_attempts,
        leader_attempts=args.leader_attempts,
        workers=args.workers,
        large_dimension=args.large_dimension,
        small_dimension=args.small_dimension,
        trunc_large_dimension=args.trunc_large_dimension,
        trunc_small_dimension=args.trunc_small_dimension,
        top_crop=args.top_crop,
        bottom_crop=args.bottom_crop,
        webp_quality=args.webp_quality,
        tokens=tokens,
        strict_locales=bool(args.strict_locales),
        ffg_en_fallback=bool(args.ffg_en_fallback),
    )


def stage_index(name: str) -> int:
    return STAGES.index(name)


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    global VERBOSE
    VERBOSE = bool(args.verbose)
    set_codes = parse_set_codes(args.set)

    overall_rc = 0
    for i, set_code in enumerate(set_codes):
        if len(set_codes) > 1:
            banner = f" SET {i + 1}/{len(set_codes)}: {set_code} "
            bar = "=" * max(8, (60 - len(banner)) // 2)
            print(f"\n{bar}{banner}{bar}")
        rc = run_one_set(args, set_code)
        if rc != 0:
            overall_rc = rc
    return overall_rc


def run_one_set(args: argparse.Namespace, set_code: str) -> int:
    cfg = cfg_from_args(args, set_code)

    first = stage_index(cfg.from_stage)
    last = stage_index(cfg.to_stage)
    if first > last:
        print(f"! --from {cfg.from_stage} comes after --to {cfg.to_stage}; nothing to do.")
        return 2

    def should_run(stage: str) -> bool:
        idx = stage_index(stage)
        return first <= idx <= last

    if cfg.tokens is not None:
        # Token pipeline: download -> resize (standard) -> truncate -> fallback
        # -> check-exists -> upload. Produces cards/_tokens/{locale}/standard/{id}.webp
        # and cards/_tokens/{locale}/truncated/{id}.webp.
        if should_run("download"):
            stage_tokens_download(cfg, cfg.tokens)
        if should_run("resize"):
            stage_resize_tokens(cfg)
        if should_run("truncate"):
            stage_truncate_tokens(cfg)
        if should_run("fallback"):
            stage_fill_locale_fallbacks(cfg)
        # check-exists feeds upload. When upload runs without check-exists
        # in this invocation (e.g. --from upload), we still need the diff;
        # silently run check-exists first so both stages are always paired.
        classified_tokens: Optional[list[ClassifiedJob]] = None
        if should_run("check-exists") or should_run("upload"):
            classified_tokens = stage_check_exists(cfg, tokens=True)
        if should_run("upload") and classified_tokens is not None:
            stage_upload(cfg, classified_tokens, tokens=True)
        return 0

    if should_run("download"):
        stage_download(cfg)
    if should_run("resize"):
        stage_resize(cfg)
    if should_run("truncate"):
        stage_truncate(cfg)
    if should_run("fallback"):
        stage_fill_locale_fallbacks(cfg)
    classified_cards: Optional[list[ClassifiedJob]] = None
    if should_run("check-exists") or should_run("upload"):
        classified_cards = stage_check_exists(cfg)
    if should_run("upload") and classified_cards is not None:
        stage_upload(cfg, classified_cards)
    return 0


if __name__ == "__main__":
    sys.exit(main())
