# pb-extract-tools

`pbx` reads **your own copy** of a Point Blank client folder and exports its models, animations, maps, sounds, textures, UI and data tables to open formats (GLB, PNG, DDS, OGG, JSON). It is a private study tool. This repository contains no game files.

This is a fork of [jgenoss/pb-extract-tools-public](https://github.com/jgenoss/pb-extract-tools-public), used with [kruumy/point-blank-webport-mvm](https://github.com/kruumy/point-blank-webport-mvm). It adds the export of each map's sky scene (`sky/sky.glb`).

## Requirements

| Thing | Version |
|---|---|
| Node.js | **22.7 or newer** |
| npm | any recent |

`npm install` brings `three`, `sharp` and `ffmpeg-static` (ffmpeg 6.1.1, for the OGG twins). `FFMPEG` points at another ffmpeg 6 or newer.

## Install

```bash
git clone https://github.com/kruumy/pb-extract-tools-public.git pb-extract-tools
cd pb-extract-tools
npm install
```

## Extract

```bash
node pbx.mjs extract <client dir> <out dir> [--server <server root>] [--mod <base assets dir> [--fallback <base client dir>]] [--jobs N]
```

- **`<client dir>`**: the client folder, the one that holds `Pack/`, `Chara/`, `Gui/`... It is only read.
- **`<out dir>`**: where the export goes. It must be empty or not exist yet, so nothing from an older run is left in it.
- **`--server <root>`**: a server root (`server/runtime/Data`, `db/init/001_init.sql`; the web port's repo is one). The steps that need server data run only with it: weapons and characters with all that is made from them (models, animations, sounds, effects, headgear), titles, missions, match data and icons. Without it you get the maps, the UI and the other sounds.
- **`--mod <base assets>`**: export only the content steps, then keep only what this client adds to or changes in the base export (below).
- **`--fallback <base client>`** (with `--mod`): where this client lacks a model pack or holds it as an empty stub, take it from the base client. Each pack taken that way is printed as a `warning:` line, and listed again at the end.
- **`--jobs N`**: steps at once (default 2; each step's own worker pool gets cores / N).

Every step runs on every client. A step whose input the client does not have (another client's UI format, a pack only some versions ship) says `skipped: client has no "<file>"`, and the run goes on. The run ends with a table of each step's time and result, and exits 1 when a step failed.

Point Blank Cross takes about 2.5 minutes on a 12-core machine and writes about 5 GB.

One step again, into an existing export (to debug it):

```bash
node pbx.mjs run <step> <client dir> <out dir> [--server <root>] [args...]
```

The raw files of packs:

```bash
node pbx.mjs unpack <pack.i3Pack ...> --out <dir> [--raw]
```

## The steps

`STAGES` in `pbx.mjs` lists them. Stages run one after the other; the steps of a stage run side by side, so a step reads only what earlier stages wrote.

| Output | Format | Steps |
|---|---|---|
| characters, weapons, head gear | GLB + PNG and DDS textures + `index.json` | `batch`, `avatar`, `c5-bomb`, `headgear` |
| animations | GLB clip libraries + JSON indexes | `anim3pv`, `anim1pv`, `ui-idle`, `weapon-anim` |
| maps | `visual.glb`, `sky/sky.glb`, `collision.glb` + `.json`, `surfaces.json`, `lighting.json`, `props.json`, `ambient.json`, `env_ref.dds` | `maps`, `surfaces`, `lighting`, `props`, `ambient`, `map-dds`, `env-ref` |
| effects | `weapons/fx`, blood sprites, death ragdolls | `weaponfx`, `fxmesh`, `bloodtex`, `ragdoll` |
| sounds | `.wav` and its `.ogg` twin | `sfx`, `charsfx`, `announce`, `c4-sfx`, `break-sfx`, `radio-voice`, `cross-bgm`, `ogg` |
| UI | PNG atlases + JSON (scenes, templates, strings, windows, icons, HUD, fonts) | `ui-*`, `cross-*`, `classic-ui`, `hud-*`, `loading`, `respawn-result`, `hyper-rank`, `clanmark`, `epic-brand`, `fonts` |
| weapon catalog, character config, bomb sites | `cross/weapons/weapons.json`, `cross/config/character.json`, `cross/maps/bombsites.json` | `weapons`, `weapons-anim`, `character`, `bombsites` |
| data tables | `data/*.json`: `titles`, `missions`, `familyDefaults`, `fpsCam`, `aiCharacter`, `soundRsc`, `matchData` | `titles`, `missions`, `family-defaults`, `fpscam`, `ai`, `sound-rsc`, `match-data` |

The `cross/` folder names and `client` fields keep the layout the web port reads. A `client` field holds the client folder's name.

## Theater mods (`--mod`)

The web port's theater loads other clients as mods over the Cross base. `--mod <base assets>` makes one: the client's content steps run (models, animations, maps, sounds, icons; not the UI, strings or `data/` tables, which stay the base's), then every file equal to the base's is deleted, and every JSON file is cut to the values it adds or changes (`lib/mod-json.mjs`). A file that differs from the base stays whole and replaces the base's in the theater.

```bash
node pbx.mjs extract "Clients/PB V3.24" ../point-blank-webport/mvm/mods/pb324/assets --mod ../point-blank-webport/public/assets --server ../point-blank-webport --fallback ../point-blank-webport/Clients/PBCross
```

V3.24 holds some character packs as empty stubs (`Chara_SWAT_Female`), so it needs `--fallback`. A pack taken from the base client exports the same files as the base, so the prune removes them again: they are not copied into the mod. Without `--fallback`, `batch` fails on such a client and the run stops before pruning.

A weapon whose own `Weapon.pef` ITEMID is already taken (by another weapon of the client or a server item) gets the first free number from 900 up in its class (`lib/cross-weapons.mjs` contentWeapons).

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `pbx: <out> is not empty` | the out folder holds an older export. Move or delete it, or give another folder |
| `skipped: client has no "..."` | that client does not ship the step's input. Not an error |
| `skipped: --server not given` | the step reads server data, or the output of a step that does. Pass `--server <root>` |
| `FAILED (exit N)` | the step's own lines (prefixed `[step]`) above the table say why. Rerun it alone with `pbx run` |
| PFN1 packs are skipped | some 2017 packs use a format this tool does not decode (PFN1) |
| `ffmpeg 5.x refused` / `needs >= 6` | the ffmpeg binary is too old. Run `npm install` (bundled 6.1.1), or point `FFMPEG` at a newer one |
| Node errors on `.mjs` | update Node to 22.7 or newer |

## Legal

This repository contains **no game assets, no game executables and no decompiled game code**. The tools only read copies of the game folders that you own. Point Blank, its formats and its assets belong to their rights holders (Zepetto). Use the output for private study and testing. Do not redistribute exported assets.
