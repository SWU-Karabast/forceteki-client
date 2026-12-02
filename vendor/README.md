# vendor/

## `swupgn-format-0.1.0.tgz`

The SWU-PGN 0.1 SDK, `@swupgn/format`: the reader the replay viewer is built on (`parse`,
`applyRecord`, `render`, `redact`, `validate`, the registries, the specification and the
conformance vectors). The package is not on npm, so it is installed from this tarball:
`package.json` names it as `file:vendor/swupgn-format-0.1.0.tgz`, and `npm ci` resolves it from
the repository, in CI as on a laptop, against the integrity hash in `package-lock.json`.

| | |
|---|---|
| Source | the `swupgn/` workspace of [forceteki](https://github.com/SWU-Karabast/forceteki) |
| Branch | `swupgn/writer-floor` |
| Commit | `581938a43683b3716362494f1b82f5e2aeb4fb7c` (the last change to `swupgn/` is `4321d0e93`, a merge) |
| Packed | 2026-12-02, from a clean `swupgn/` tree, after `npm run build -w @swupgn/format`, with `npm pack -w @swupgn/format --pack-destination <this folder>` |
| shasum | `d48466ce172aa7cf9443311db25b910e88a06a81` |

The package version did not change with the format (`0.1.0` both times), so the file name is the
same and only the shasum and `package-lock.json`'s integrity hash tell two tarballs apart. Four
have been installed:

| Packed from | shasum | What it added |
|---|---|---|
| `30fe00eb1` | `af7e52ff…` | `pos`, `deckOrder`, the `bad-pos` check, a `choice` block's `text` in every profile, the `zone-order` vector |
| `632d22461` | `0ca8ae19…` | the audit against Comprehensive Rules v9.0: block fields `by`, `how` and `ability`; `text` on `ability` and `trigger` blocks; block kinds `token`, `deck`, `plan` and `blast`; `g.lastPass`, `g.attacker`, `g.defender`, `g.plan`, `g.blast`; `inPlay` in the zone registry; `text` required on an effect; blocks added to five vectors |
| `581938a43` (this one) | `d48466ce…` | W-72: `src` optional on `trigger`, `heal`, `exhaust`, `ready`, `search` and `name` when the card had left the board; `targets` optional on `deck`; `keywords` outside play widened (exploit in a hand or the resource row, plot on a resource); the `real-game` vector, a whole game the engine played, with blocks, in four profiles |

### Updating it

1. In the forceteki checkout, on the commit to take: `npm run build -w @swupgn/format`, then
   `npm pack -w @swupgn/format --pack-destination <path to this folder>`.
2. Here: `npm install ./vendor/swupgn-format-<version>.tgz`, delete the old tarball, and update
   the table above.
3. `npm run test`: the conformance tests read the vectors out of the installed package, so a
   new tarball brings its own.
4. With `npm run dev` stopped, delete `.next/cache/webpack` before the next `npm run dev` or
   `npm run build`. Next keys its cache of a package by the package's version, which stays
   `0.1.0`, so without this both keep bundling the old SDK: on 2026-12-02 the dev server
   refused the `real-game` vector with the previous tarball's registry while the tests passed.

The viewer refuses a file the SDK's validator does not call valid, and the registries grow by
adding rows (SPEC §17). A file that uses a zone or a relation registered after this tarball was
packed is refused (`bad-zone`, `bad-relation`) until the tarball is updated, and so is a
perspective or public file that carries an attribute registered after it (`profile`): the
tarball of 2026-12-01 refused every such file of a writer that writes `pos`. The same holds for a
block: a registered kind whose `how` is a value its contract does not list is refused
(`block-fields`, an error), so a `how` value registered later needs a new tarball too, however
the viewer words a value it does not know. A block of a kind the registry does not list is
accepted.

Nothing in the client is copied from the SDK. Client-owned code that sits on top of it lives in
`src/app/_utils/` (`swupgnOpen.ts`, `swupgnTimeline.ts`, `replayRefusal.ts`, `displayText.ts`).
