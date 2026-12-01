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
| Commit | `58e176d06039450ab6f1c6947837e2ef8ec4fed3` (the last commit that touched `swupgn/` is `a8dcca5e6`) |
| Packed | 2026-12-01, from a clean tree, with `npm pack -w @swupgn/format --pack-destination <this folder>` |
| shasum | `63b119715d073c9e04c9279c6ec3be85ee322ed8` |

### Updating it

1. In the forceteki checkout, on the commit to take: `npm run build -w @swupgn/format`, then
   `npm pack -w @swupgn/format --pack-destination <path to this folder>`.
2. Here: `npm install ./vendor/swupgn-format-<version>.tgz`, delete the old tarball, and update
   the table above.
3. `npm run test`: the conformance tests read the vectors out of the installed package, so a
   new tarball brings its own.

The viewer refuses a file the SDK's validator does not call valid, and the registries grow by
adding rows (SPEC §17). A file that uses a zone or a relation registered after this tarball was
packed is refused (`bad-zone`, `bad-relation`) until the tarball is updated.

Nothing in the client is copied from the SDK. Client-owned code that sits on top of it lives in
`src/app/_utils/` (`swupgnOpen.ts`, `swupgnTimeline.ts`, `replayRefusal.ts`, `displayText.ts`).
