// PEF tables of the client (Script.i3Pack Config/*.pef), read in memory once per process: pef('Weapon') -> the nation-resolved tree.
import fs from 'node:fs';
import { parsePack, decodeContent } from '../i3pack/unpack.mjs';
import { parsePef, readScriptPack, resolveNation } from '../pef/extract-config.mjs';
import { clientPath, packFile } from './paths.mjs';

const NATION = 1; // [INFERIDO] Brazil, the nation every export so far used

// Config node of the pack (V3.24 names them config/*.Pef); a pack without one is the 2017 layout (PFN3 table, readScriptPack).
function configFiles(pack, file) {
  let cfg = null;
  try { cfg = parsePack(pack).nodes.find((n) => n.name.toLowerCase() === 'config'); } catch { /* not the i3PackNode layout */ }
  if (!cfg) return readScriptPack(pack);
  return cfg.files.map((f) => {
    const data = decodeContent(pack.subarray(f.offset, f.offset + f.size), f.attr);
    if (!data) throw new Error(`cannot decode ${f.name} in ${file}`);
    return { name: f.name, data };
  });
}

let tables = null;
/** Config/*.pef of the client's Script pack: name (no extension) -> tree. */
export function pefTables() {
  if (tables) return tables;
  const file = packFile(clientPath('Pack'), 'Script.i3Pack') ?? clientPath('Pack', 'Script.i3Pack');
  const pack = fs.readFileSync(file);
  tables = new Map();
  for (const { name, data } of configFiles(pack, file)) {
    if (!/\.pef$/i.test(name)) continue;
    const tree = parsePef(data);
    tables.set(name.replace(/\.pef$/i, ''), resolveNation(tree.RegistryRoot ?? tree, NATION));
  }
  return tables;
}

/** One table, e.g. pef('Weapon'). Fails with its name when the client has no such pef. */
export function pef(name) {
  const t = pefTables().get(name);
  if (!t) throw new Error(`client Script.i3Pack has no Config/${name}.pef`);
  return t;
}
