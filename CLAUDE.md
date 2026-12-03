# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

The web client for **Karabast**, a Star Wars: Unlimited game engine. It is a Next.js 14 App Router
frontend that is nearly useless on its own: essentially all game logic, matchmaking, user records and
deck storage live in the separate [forceteki](https://github.com/SWU-Karabast/forceteki) backend, which
this client talks to over a socket.io websocket plus a REST API. `NEXT_PUBLIC_ROOT_URL` (default
`http://localhost:9500`, see `.env.development`) points at that server.

## Commands

```bash
npm run dev          # dev server on :3000
npm run lint         # tsc --noemit && next lint   <- what CI runs; run this before finishing
npm run lint:fix     # same, with --fix
npm run build        # next build (does NOT lint: eslint.ignoreDuringBuilds is true in next.config.mjs)
npm run storybook    # component workbench on :6006
npm run test:run     # vitest, once (`npm test` watches); see "Tests" below
npm run states -- --ref pr/<number>   # test against a backend PR's game states instead of backend main
docker compose up    # Adobe S3Mock on :9090, only needed for local cosmetics upload work
```

Node 22.x. Verification is `npm run lint`, `npm run build`, `npm run test:run`, and manual play against a
local backend. CI (`.github/workflows/pullrequest.yml`) runs lint and build; `.github/workflows/tests.yml`
runs the tests. `vitest.config.mts` has two projects: `gameboard` (jsdom, `test/`, see "Tests" below) and
`replay` (node, no DOM: the replay viewer's pure utils under `src/app/_utils/__tests__`, including the
SWU-PGN conformance suite, which they read out of the installed SDK package).

### The SWU-PGN reader is a package, not vendored source

The replay viewer reads **SWU-PGN 0.1** through `@swupgn/format`, the SDK that lives in the server
repo's `swupgn/` workspace. It is not on npm: it is installed from `vendor/swupgn-format-0.1.0.tgz`
(`file:` dependency, resolved by `npm ci` everywhere), and `vendor/README.md` records the server
commit it was packed from and how to update it. Rules that follow from the format:

- The main entry (`parse`, `applyRecord`, `render`, registries) is browser-safe.
  `@swupgn/format/validate` loads `ajv`: it is imported in one place, lazily, by
  `_utils/swupgnOpen.ts`. `@swupgn/format/writer` holds `redact` and `serialize`.
- `openReplay()` in `_utils/swupgnOpen.ts` is the only way a file is opened. It refuses anything the
  validator does not call `valid`, and a 1.0 pilot file with its own message (`replayRefusal.ts`).
  There is no converter and no 1.0 reader left in the repo.
- A frame is a `step`. Only the board at a step is normative, so nothing is shown between two
  records (`_utils/swupgnTimeline.ts`). Entity ids are opaque and per file: never read meaning into
  one, and never join two files.
- Files reach the viewer by upload only. The server serves none, and `gameLogRequest.ts` fails with
  a message that says so (`GAME_FILE_SERVING`); the `getGameLog` lobby message has no handler.

### Replay viewer (`/Replay`)

`openReplay` → `StepTimeline` (one frame per step, boards by checkpoint) → `adaptBoard`
(`_utils/swupgnBoardAdapter.ts`), which turns a `Board` into the game-state shape the live board
components read. `Replay.context.tsx` owns the playhead and hands that state to `useGame()`.

- **Blocks when present, boards otherwise.** A file's story is in `block` records, and a writer may
  write none (Karabast's writes none yet). `_utils/swupgnChanges.ts` is the difference between two
  consecutive boards; the story (`swupgnStory.ts`), the animator's transitions
  (`replayTransitions.ts`) and the review tabs (`replayInsights.ts`) all use blocks when a step has
  them and that difference when it does not. Board-derived text says what changed, never why.
- **What a block says beyond its render line.** The SDK's `render` does not word a block's `by`
  (the seat that chose), its `how` (the way it happened), an `ability` or `trigger` block's `text`
  (the ability's name) or who won. `swupgnBlockWords.ts` adds them to that block's own line
  (`renderedLines` in `swupgnStory.ts`). A `how` value or a block kind the viewer does not know is
  shown as written, never dropped. A block's `ability` id is opaque: it only ties a block to an
  `abilityUses` entry or an effect by equality (`abilityNames` in `swupgnEffects.ts`), and is never
  shown or branched on. A block of a kind whose `src` is optional (W-72) has none when its card
  had left the board: its `parent` leads to the block that last named it, and `sourcesThatLeft`
  names the card from there ("which had left the board"), or names nothing rather than guess. A
  `deck` block names only the cards still entities; `amount` counts them all ("3 cards in all").
  `render` nests a block under its parent and marks one of a later step; the story files it, and
  the lines under it, under that later step.
- **Read the board, do not derive it.** A pass is `g.lastPass`. The attack arrow is `g.attacker`
  and `g.defender`, which a board holds only while an attack is being resolved at that step: no
  arrow is worked out from blocks or from damage. In play is the zone registry's `inPlay` flag
  (`swupgnZones.ts`), never a list of zone names. Credits and the Force are seat attributes, never
  entities. `power` and `hp` on an attached card are what it gives its host and are shown as a
  modifier (`statModifierOf`), never as a card's own numbers. `keywords`, `traits` and `blank` may
  be on any card: `cardFacts` puts them in one line under the hover preview every card has
  (`data-card-facts`), and a change to them on a card where it lies is a line of the story. A
  card carries the keywords that work where it is, so a move is never read as a gain or a loss.
  `g.plan` and `g.blast` name the seat that took a counter this round (`counterRows`); a board
  does not say a counter is available, or that a game has counters at all.
- **Count blocks, never moves into a zone.** Plays, draws, discards and resources paid are counted
  from blocks only. A file with no blocks shows "not recorded", never zero.
- **Order is `pos`, never record order.** Each row and pile is sorted by the place the file gives
  each card (`byPlace` in `swupgnBoardAdapter.ts`); in a pile place 0 is the bottom. A file gives no
  place to a card in a hand its viewer cannot see into, and a writer may write none at all: those
  cards are in a fixed order, and file health says so (`timeline.hasPlaces`).
- **Decks.** What is left in a deck is the complete `DECKS` line less the seat's entities outside
  zone `deck` (`swupgnDeck.ts`). Next draws are the seat's `deckOrder` on the board, in a `full`
  file whose writer wrote it, and are worked out from nothing else. In a file with no `deckOrder`,
  the known top and bottom of a deck come from `deck` blocks only, until a `shuffle`
  (`deckKnowledge`): never from board state, and it forgets whenever the blocks stop accounting
  for the deck's count.
- **Effects are required of a writer**, with `text`, so a board with no effect entity has none in
  force and the viewer says "No active effects". An effect can come onto a seat's board later than
  it began (a `reveal` with no `card`), so the story says it "appears", not that it begins. A
  `choice` block's `text` is the option chosen and is in every view.
- **Views.** A perspective file opens from its seat. A `full` file can be shown as either seat or
  the public through the SDK's `redact`; the viewer never decides what a seat could see. Entity
  ids differ per view, so nothing keyed by one crosses a change of view. Two stored files of one
  game are never merged.
- **Never shown or looked for:** the `Match` hash (it only groups games; the game number is shown),
  a deck's name or id, a lobby id. None is in a file.
- **Tests** read the conformance vectors out of the installed package
  (`__tests__/vectors.ts`), plus two real blockless lobby games in all four views, described in
  `__tests__/files.ts`: `fixtures/real-game.*.swupgn` (an older writer: no `pos`, no effect text)
  and `fixtures/current-game.*.swupgn` (places, deck order, upgrade modifiers, effect text, passes
  and attacks). The `real-game` vector is a whole game with blocks: `swupgnRealGameVector.test.ts`
  drives everything the viewer shows through its 114 steps in four profiles, and checks that a
  seat's or the public file names no card its `CARDS` section does not hold. A field no vector carries yet is tested on a vector with lines rewritten
  (`editedVectorText`), opened through `openReplay` so the validator has passed it.
- Do not run `npm run build` while `npm run dev` is running: both write `.next`, and the dev server
  then serves 404s for its own chunks until it is restarted.

## Architecture

### Provider stack and the websocket boundary

`src/app/layout.tsx` → `ClientLayout.tsx` decides the shape of the tree by pathname:

- `/GameBoard`, `/lobby`, `/quickGame` get `ClientProviders` **+ `GameProvider`** and **no navbar**.
- Everything else gets `ClientProviders` + navbar, and therefore has no socket.

`ClientProviders` is `dynamic(..., { ssr: false })`, so effectively the whole app is client-rendered;
nearly every component carries `'use client'`. Nesting order (outermost first): `SessionProvider` →
`ServerSettings` → `User` → `CardImageLocale` → `TimerVisibility` → `Popup` → `OngoingEffectHighlight` →
`Cosmetics` → `Theme`.

### Game.context.tsx is the hub

`src/app/_contexts/Game.context.tsx` owns the single socket.io connection (`path: '/ws'`) and is the only
place server state enters the app. It re-creates the socket whenever user/session identity changes.
Everything on a game page reads `useGame()`. Outside a `GameProvider` (the `/Replay` viewer), `useGame()`
returns an inert spectator value built from `ReplayContext` (`ReplayContextCore.ts`); with neither provider
it throws.

It is two layers. `GameProvider` is the connection: the socket, the session, sounds, and turning incoming
prompt states into popups. It renders `GameStateProvider`, which builds what `useGame()` returns from a game
state (`connectedPlayer`, `getOpponent`, `getConnectedPlayerPrompt`, the distribution prompt, …) and has no
socket. Tests render `GameStateProvider` directly. Keep socket and session code out of it.

Three outbound channels:

- `sendGameMessage([command, ...args])` → `socket.emit('game', ...)` — in-game actions. Commands are
  usually not hardcoded; the server sends `promptState.buttons` with `{ command, arg, uuid }` and the UI
  echoes them back.
- `sendLobbyMessage([command, ...args], timeoutMs?)` → `socket.emit('lobby', ...)` — `setReadyStatus`, `updateDeck`,
  `startGameAsync`, `rematch`, `sendChatMessage`, `submitReport`, `updateSetting`, `getGameLog`, … With
  `timeoutMs`, `emitLobby` (`_utils/gameLogRequest.ts`) uses socket.io's ack timeout, so the trailing ack
  always answers (an error on timeout or with no connected socket).
- `sendMessage(event, args)` — raw emit.

Inbound: `gamestate`, `lobbystate`, `queueHeartbeat`, `retransmitResponse`, `bugReportResult`,
`playerReportResult`, `statsSubmitNotification`, `requestScreenResolution`, `connection_error`,
`matchmakingFailed`.

`gameState` / `lobbyState` are intentionally typed `any` (the file disables `no-explicit-any`) — they are
whatever the backend sends. Chat is delta-encoded: `useGameMessages` detects gaps and asks for a
`retransmitGameMessages` range.

### Popups are driven by game state, not by clicks

`Popup.context.tsx` holds a stack of discriminated-union `PopupData`. `Game.context`'s
`handleGameStatePopups` translates the connected player's `promptState` into popups on every gamestate,
and `prunePromptStatePopups(promptUuid)` drops stale server-sourced popups while leaving
`PopupSource.User` ones alone. Add a popup kind by extending the union in `Popup.types.ts` and adding a
variant component under `Popup/PopupVariant/`.

### Deck providers

`src/app/_utils/deckProviders/` imports decklists from ~16 third-party deckbuilder sites. Each is a
`DeckProviderBase` subclass declaring host match, API URL, tag color, and error overrides; the base class
handles fetching and error mapping. **Adding a provider = one subclass + one entry in
`core/registry.ts`** — `determineDeckSource`, `supportedDeckHosts`, the public supported-sites list, and
DeckPage tag styling all derive from that array. Order matters (first `matches` wins). Errors are always
`DeckFetchError` with a `reason` callers switch on.

In dev, `src/app/api/deck-proxy/route.ts` forwards these requests server-side because provider CORS
allowlists only accept `https://karabast.net`. It deliberately re-checks CORS as prod would, so a
genuinely broken provider still fails locally.

### Card images

All card art is on S3 under `cards/{SET}/{locale}/{format}/{size}/`. Build URLs with
`s3CardImageURL()` / `s3ImageURL()` from `_utils/s3Utils.ts` — never hand-assemble one. Bump
`CARD_IMAGE_CACHE_VERSION` in `_constants/constants.ts` to bust browser caches. `images-scripts/process_cards.py`
is the Python pipeline that produces and uploads them (see its README).

### Auth and roles

NextAuth (Google + Discord) with a custom JWT encode/decode in `_utils/auth.ts`, so the same token can be
handed to the backend as `auth: { token }` on the socket. Anonymous play is first-class: `User.context`
mints a uuid into `localStorage.anonymousUserId` when there is no session, and deck storage forks on this
(`ServerAndLocalStorageUtils.ts`: server for logged-in users, localStorage for anonymous). Admin API routes
wrap handlers in `withAdminAuth(role, handler)`, which delegates the role check to the backend and is a
no-op in development.

### Server settings / maintenance

`ServerSettings.context` polls the backend every 20s. `gamesEnabled` defaults to **false**, so an
unreachable backend reads as maintenance; gate maintenance UI on `hasLoaded` too, or every page load
flashes it. The client-side gate is presentation only — the server 503s anyway.

### Tests

The tests render the board from the game states forceteki really sends. forceteki captures and commits them
in its `test/stateCaptures/`; this repo does not keep a copy. `npm run states` downloads them into this repo's
`test/stateCaptures/` (gitignored), and the first test run does that on its own, from backend main.
`manifest.json` there says which backend ref and commit they came from and when they were downloaded, and
every test run prints it.

Everything for testing lives in the root `test/` directory, never beside the code under `src/`. The one exception is the
replay viewer's tests (`src/app/_utils/__tests__`, the `replay` project), which were written before this rule and
have not moved. Helpers and setup
are in `test/helpers/`; import app code with the `@/` alias. Board tests are split the way the backend splits its
captured states, one file per capture, named after it:

- **Render** tests (`test/gameboard/render/<Name>.<participant>.test.tsx`) check one board is drawn correctly,
  from the capture `render/<name>.<participant>.json`, e.g. `Board.player1.test.tsx` and `Board.spectator.test.tsx`.
- **Control** tests (`test/gameboard/controls/<Name>.test.tsx`) walk a chain from `controls/<name>.json`: a series
  of states for one participant, each step's `send` being the messages they sent to reach the next, exactly as
  `sendGameMessage` emits them. `Attack.test.tsx` checks each click sends the recorded message.
- `test/helpers/gameState.tsx` has the helpers: `loadRenderCapture`, `loadControlChain`, and `renderGameState`,
  which renders a component as a participant sees a state, records what it sends (`sent`), and delivers the next
  state (`receive`). `findCard` / `clickCard` find a card in play by its uuid (`data-card-uuid`), and `unitsInPlay`
  lists the units a state has in both arenas. Nothing is mocked: it renders the real `GameStateProvider` and the
  other providers the board needs, so it is the one place to update when a context moves to a store.
- `npm run states -- --ref main|<branch>|pr/<number>` picks which backend states to test against. A `pr/<number>`
  ref is GitHub's merge of that backend PR into current main. `--local [path]` copies a forceteki working tree
  (default `../forceteki`) to try changes before pushing.
- **Paired PRs:** a client PR that needs a backend PR's states makes the first line of its description
  `Backend PR: https://github.com/SWU-Karabast/forceteki/pull/<number>`, and the `test` check runs against
  that PR's states (editing the description re-runs it). It must be the first line and a link: the check fails on a
  `Backend PR:` line anywhere else or one without the link, rather than quietly testing against main. The merge queue
  tests against backend main, so merge the backend PR first. A PR that links nothing is tested against backend main.
- A game state a test needs that the backend does not capture yet belongs in the backend PR (see forceteki's
  CLAUDE.md, "Captured states"); never hand-write a game state here.

## Conventions

- **Directory naming**: `_`-prefixed dirs under `src/app` (`_components`, `_contexts`, `_hooks`,
  `_utils`, `_services`, `_constants`, `_theme`, `_validators`) are App Router private folders — not routes.
  Shared UI goes in `_components/_sharedcomponents/`, feature UI in `_components/<Feature>/_subcomponents/`.
- **Path alias**: `@/*` → `./src/*`.
- **Styling**: MUI v7 with Emotion. The house pattern is a local `const styles = { ... }` object under a
  `// ----------------Styles----------------//` comment, spread into `sx`. No CSS modules, no Tailwind.
  The theme (`_theme/theme.ts`) is dark-only and adds custom device breakpoints (`iphoneSE`, `ipadMini`,
  `desktopHD`, `xxl`, …) and custom typography variants — extend it rather than hardcoding sizes.
- **Types**: interfaces are `I`-prefixed (`IGameContextType`, `IDeckData`, `IBoardProps`). Component prop
  types live in a sibling `*Types.ts` / `*.types.ts` file.
- **Lint style is enforced, not advisory** (`@stylistic`): 4-space indent, single quotes, no padded blocks,
  `{ spaced: true }` object curlies, blank line before block comments. `npm run lint` gates PRs.
- **SVGs** import as React components via SVGR (`src/assets/**`), with `fill` rewritten to `currentColor`.
- **Debug flags** are env-driven and read through `_utils/debug.ts` (`debugBorder()`, breakpoint overlay,
  hand-scaling info) — see `.env.local.example`.
- **Storybook** stories live in `src/stories/` as `ComponentName.stories.tsx`.
