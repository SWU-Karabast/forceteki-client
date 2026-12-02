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
| Commit | `30fe00eb1a5f797298bc84ff326985625f516539` (a merge; the last change to `swupgn/` is `8bc3002de`) |
| Packed | 2026-12-02, from a clean tree, after `npm run build -w @swupgn/format`, with `npm pack -w @swupgn/format --pack-destination <this folder>` |
| shasum | `af7e52ffa6ff4628213e4bd51a66a654fc97d4df` |

The package version did not change with the format (`0.1.0` both times), so the file name is the
same and only the shasum and `package-lock.json`'s integrity hash tell two tarballs apart. This
one adds `pos`, `deckOrder`, the `bad-pos` check, a `choice` block's `text` in every profile, and
the `zone-order` vector.

### Updating it

1. In the forceteki checkout, on the commit to take: `npm run build -w @swupgn/format`, then
   `npm pack -w @swupgn/format --pack-destination <path to this folder>`.
2. Here: `npm install ./vendor/swupgn-format-<version>.tgz`, delete the old tarball, and update
   the table above.
3. `npm run test`: the conformance tests read the vectors out of the installed package, so a
   new tarball brings its own.

The viewer refuses a file the SDK's validator does not call valid, and the registries grow by
adding rows (SPEC §17). A file that uses a zone or a relation registered after this tarball was
packed is refused (`bad-zone`, `bad-relation`) until the tarball is updated, and so is a
perspective or public file that carries an attribute registered after it (`profile`): the
tarball of 2026-12-01 refused every such file of a writer that writes `pos`.

Nothing in the client is copied from the SDK. Client-owned code that sits on top of it lives in
`src/app/_utils/` (`swupgnOpen.ts`, `swupgnTimeline.ts`, `replayRefusal.ts`, `displayText.ts`).
