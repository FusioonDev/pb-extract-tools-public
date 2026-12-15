// JSON rules of a theater mod. The web app lays a mod's JSON files over its base ones with merge() (point-blank-webport
// scripts/modMerge.ts, the twin of this file: change both together, same vectors in test/mod-json.test.mjs and
// scripts/test/modMerge.test.ts there). prune() is the inverse pbx uses to make a mod: what the base already has comes out,
// so merge(base, prune(base, full)) gives back `full` and an exported mod holds only what it adds or changes.
import fs from 'node:fs';
import path from 'node:path';

/** fields that name an array element, in order of preference */
const IDS = ['id', 'itemId', 'name', 'key'];

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const canon = (v) => JSON.stringify(v);
// own keys only: "__proto__" is a key JSON.parse keeps, and a plain o[k] / `=` on it reaches the prototype instead
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const put = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); };

/** the first of IDS that every element of both arrays has as a string or number, unique within each array; null when there
 *  is none (an array without one is a list: a mod's adds its new members, unless the mod wraps it in REPLACE) */
export function idKey(a, b) {
  const all = [...a, ...b];
  if (!all.length || !all.every(isObj)) return null;
  const unique = (arr, k) => new Set(arr.map((e) => e[k])).size === arr.length;
  return IDS.find((k) => all.every((e) => typeof e[k] === 'string' || typeof e[k] === 'number') && unique(a, k) && unique(b, k)) ?? null;
}

/** a mod's { "$replace": v } puts v in place of the base's value whole: how a mod changes a list rather than adds to it */
export const REPLACE = '$replace';
const isReplace = (v) => isObj(v) && Object.keys(v).length === 1 && Object.hasOwn(v, REPLACE);

/** `mod` over `base` (undefined: none), the mod always winning: objects key by key, arrays of identified entries by identity,
 *  other arrays gain the mod's new members, REPLACE and anything else are the mod's value. The result holds no REPLACE. */
export function merge(base, mod) {
  if (isReplace(mod)) return merge(undefined, mod[REPLACE]);
  if (isObj(mod)) {
    const b = isObj(base) ? base : {};
    const out = { ...b };
    for (const [k, v] of Object.entries(mod)) put(out, k, merge(own(b, k), v));
    return out;
  }
  if (Array.isArray(mod)) {
    const b = Array.isArray(base) ? base : [];
    const k = idKey(b, mod);
    if (!k) {
      const seen = new Set(b.map(canon));
      return [...b, ...mod.filter((e) => !seen.has(canon(e))).map((e) => merge(undefined, e))];
    }
    const out = b.slice();
    const at = new Map(out.map((e, i) => [e[k], i]));
    for (const e of mod) {
      const i = at.get(e[k]);
      if (i === undefined) { at.set(e[k], out.length); out.push(merge(undefined, e)); } else out[i] = merge(out[i], e);
    }
    return out;
  }
  return mod;
}

/** What `full` adds to or changes in `base` (undefined: nothing): a mod wins where it differs, so merge(base, prune(base,
 *  full)) is `full`, except that a key or identified entry `full` lacks stays (a mod adds and changes, it never deletes).
 *  A matched array element keeps its identity field and what differs. Another array keeps its new members when adding them
 *  gives `full`, else it is wrapped in REPLACE (a changed position vector or spawn list). */
export function prune(base, full) {
  if (base === undefined) return full;
  if (canon(base) === canon(full)) return undefined;
  if (isObj(base) && isObj(full)) {
    const out = {};
    for (const [k, v] of Object.entries(full)) {
      const p = prune(own(base, k), v);
      if (p !== undefined) put(out, k, p);
    }
    return Object.keys(out).length ? out : undefined;
  }
  if (!Array.isArray(full)) return full;
  const b = Array.isArray(base) ? base : [];
  const k = idKey(b, full);
  if (k) {
    const have = new Map(b.map((e) => [e[k], e]));
    const out = [];
    for (const e of full) {
      const was = have.get(e[k]);
      if (was === undefined) { out.push(e); continue; }
      const p = prune(was, e);
      if (p !== undefined) out.push({ [k]: e[k], ...p });
    }
    return out.length ? out : undefined;
  }
  const seen = new Set(b.map(canon)), adds = full.filter((e) => !seen.has(canon(e)));
  return adds.length && canon(merge(base, adds)) === canon(full) ? adds : { [REPLACE]: full };
}

// GLB keys that only say where a file came from (the client folder, its version): two exports of the same model differ only there
const PROVENANCE = new Set(['source', 'sourceVersion', 'client', 'sourceStatus', 'tried']);
const glbParts = (buf) => {
  const n = buf.readUInt32LE(12);
  const strip = (o) => (Array.isArray(o) ? o.map(strip) : o && typeof o === 'object'
    ? Object.fromEntries(Object.entries(o).filter(([k]) => !PROVENANCE.has(k)).map(([k, v]) => [k, strip(v)])) : o);
  return { json: JSON.stringify(strip(JSON.parse(buf.toString('utf8', 20, 20 + n)))), bin: buf.subarray(20 + n) };
};
/** Whether a non-JSON file is the base's: the same bytes; a GLB the same apart from PROVENANCE; an .ogg whose .wav source equals
 *  the base's .wav (an encode is not byte-stable: the Ogg stream serial number is random). */
function sameFile(file, base) {
  if (/\.ogg$/i.test(file)) {
    const w = file.replace(/\.ogg$/i, '.wav'), bw = base.replace(/\.ogg$/i, '.wav');
    if (fs.existsSync(w) && fs.existsSync(bw)) return sameFile(w, bw);
  }
  const glb = /\.glb$/i.test(file);
  if (!glb && fs.statSync(file).size !== fs.statSync(base).size) return false;
  const a = fs.readFileSync(file), b = fs.readFileSync(base);
  if (a.equals(b)) return true;
  if (!glb || a.toString('latin1', 0, 4) !== 'glTF' || b.toString('latin1', 0, 4) !== 'glTF') return false;
  const x = glbParts(a), y = glbParts(b);
  return x.json === y.json && x.bin.equals(y.bin);
}

/**
 * Turn a full export in `root` into a mod of the base assets in `baseRoot`, in place: a file the base has with the same content
 * (sameFile) goes, a JSON file the base has keeps only what it adds or changes (prune), anything else stays. Folders left empty
 * go. Returns counts.
 */
export function pruneDir(root, baseRoot) {
  const counts = { kept: 0, json: 0, same: 0, lists: [] }; // lists: JSON files with REPLACE, and how many
  const walk = (rel) => {
    // .wav last: sameFile reads an .ogg's .wav twin, so the twin must still be there
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => /\.wav$/i.test(a.name) - /\.wav$/i.test(b.name))) {
      const r = path.join(rel, e.name), file = path.join(root, r), base = path.join(baseRoot, r);
      if (e.isDirectory()) { walk(r); if (!fs.readdirSync(file).length) fs.rmdirSync(file); continue; }
      if (!fs.statSync(base, { throwIfNoEntry: false })?.isFile()) { counts.kept++; continue; } // none, or a folder
      if (/\.json$/i.test(e.name)) {
        const p = prune(JSON.parse(fs.readFileSync(base, 'utf8')), JSON.parse(fs.readFileSync(file, 'utf8')));
        if (p === undefined) { fs.rmSync(file); counts.same++; continue; }
        const s = JSON.stringify(p), n = s.split(`"${REPLACE}":`).length - 1;
        fs.writeFileSync(file, s); counts.json++;
        if (n) counts.lists.push(`${r} (${n})`);
      } else if (sameFile(file, base)) { fs.rmSync(file); counts.same++; }
      else counts.kept++;
    }
  };
  walk('');
  return counts;
}
