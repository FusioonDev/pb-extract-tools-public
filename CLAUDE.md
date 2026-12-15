# CLAUDE.md — pb-extract-tools

`pbx extract <client> <out>` reads one Point Blank client folder the user owns and exports it to open formats (GLB, PNG, DDS, OGG, JSON). The web client in `point-blank-webport` consumes the output. Read `README.md` first: the command, the steps, mods, troubleshooting.

Nothing in this repository is game data. Keep it that way.

## Layout

| Path | What it is |
|---|---|
| `pbx.mjs` | CLI: `extract`, `run`, `unpack`. `STAGES` is the pipeline: stages in order, the steps of a stage side by side |
| `export-*.mjs`, `match-data.mjs`, `ui-export/`, `camera/`, `bloodtex/`, `wav-to-ogg.mjs` | the steps, one per output family |
| `lib/paths.mjs` | the only place that knows where the client, the output and the server live (`PB_CLIENT`, `PB_OUT`, `PB_SERVER`) |
| `lib/pef.mjs` | the client's PEF tables (`Script.i3Pack`), parsed in memory once per process |
| `lib/server.mjs` | server data reads (seed SQL rows, `MapStructure.xml`, item names) |
| `pef/`, `pef-cross.mjs`, `re/` | parsers of the client's PEF tables and binaries |
| `i3pack/`, `i3r2/`, `iia2/`, `i3gui/` | readers for the i3Engine container formats |

## Commands

```sh
npm install
node pbx.mjs extract <client> <out> --server <root>   # the whole pipeline into an empty <out>
node pbx.mjs run <step> <client> <out>                 # one step, into an existing export
node --test test/mod-json.test.mjs                     # mod pruning
node --test test/skin-anim.test.mjs                    # skinned animation reader (needs PB_CLIENT)
```

## Design

- **Extracting does one thing.** No caches, state, snapshots, verify or audit steps, reports or log files. Output goes to the console; every run writes a fresh, empty `<out>`.
- **One client per run.** Every step reads only `PB_CLIENT`. Never read a second client or the web app's source. The one exception: `batch` under `--mod --fallback` (`PB_FALLBACK`) takes a model pack the client lacks or holds as a stub from the base client, and prints a `warning:` line for each.
- **`--mod` runs the `content: true` steps only** (`STAGES`): the rest writes the base's own UI, strings and data tables.
- **Missing input = skipped.** A step that reads a client file the client lacks exits with `MISSING_INPUT` (`lib/paths.mjs`, through the `ENOENT` handler); `pbx` reports it as skipped. Do not add `existsSync` guards that hide a broken export, and do not add a list of needed files to `STAGES`.
- **Order lives in `STAGES`.** A step may read only what earlier stages wrote. When a step starts reading another step's output, move it to a later stage. Check with a run whose stages run in reverse (`--jobs 1`).
- **Data for the web app is JSON in `<out>/data/`**, never source code.

## Safety

- **Never run `extract` into the web app's `public/assets`, or any big run, without the user's go-ahead.**
- **Never delete through links or junctions.** Output folders can be linked to other drives. Remove files by their real path, and check the target first.
- **Never commit** game files, `out/`, or any copy of a client. They are git-ignored; keep it that way.
- **Only read the client.** Steps never write into a client folder.
- **Missing client file:** let it fail through `lib/paths.mjs` with one line that names the expected path. No stack traces.

## Fidelity

- **Export what the original client holds.** Do not invent values, names, ids or layouts.
- **Mark inferred code.** Anything inferred goes in a code comment as `[INFERIDO]`, and in the output's `source` or notes field.
- **Pair data by content, not by position.** Pack blobs are paired by their content. File order or index is not a pairing key.

## Paths

- **No absolute paths in what is shared.** Committed code and output never hardcode a machine path: build each one from `lib/paths.mjs`, the script's own folder or an env var.
- Keep every path in `lib/paths.mjs`. Do not hardcode `../..`, client folder names, or where a sibling project sits.
- Steps that need server data, or the output of a step that does, have `server: true` in `STAGES`.
- The server layouts differ. The public layout has `server/runtime` and `db/init/001_init.sql`. The older private layout also has `old/`. A step that reads server data must work with the public layout, and keep working with the older one when `old/` exists.

## Code rules

- **Runtime:** Node ≥ 22.7, ESM `.mjs`. Do not add a runtime dependency without asking.
- **Comments:** match the density and style of the file you edit.
- `lib/mod-json.mjs` has a twin in the web app (`scripts/modMerge.ts`): change both together, with the same test vectors (`node --test test/mod-json.test.mjs`).

## Other clients

The tools were built and tested against Point Blank Cross; the other clients use the same i3Engine formats. Run `extract` on the client and read the skip lines and failures. Compare its output with the Cross export before you trust it. Cross is the only client of the web app's base assets; any other client is exported as a theater mod (`--mod`, README "Theater mods").
