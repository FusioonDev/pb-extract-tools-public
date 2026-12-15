// The client's Chara/<Name> folder, for the animation exporters.
import { CLIENT, clientPathOpt } from './paths.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readCharAI2017 } from '../i3r2/charai-i3r2.mjs';

/** [{ key, dir }] with the client's Chara/<name> folder when it has <name>.I3CHR, else []. key: the client folder name. */
export function charaDirs(name) {
  const dir = clientPathOpt('Chara', name);
  return dir && fs.existsSync(path.join(dir, `${name}.I3CHR`)) ? [{ key: path.basename(CLIENT), dir }] : [];
}

const normAI = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const aiNames = new WeakMap(); // mergedCharAI result -> view -> Set of normalised weapon AI names

/** The weapon AI a pef block plays in both views: the first of its links (pef-cross.mjs pefById, preferred first) that names a
 *  tree in both the 1PV and the 3PV trees of T (mergedCharAI), else in either, else its first link. */
export function linkOf(p, T) {
  if (!p) return null;
  if (!aiNames.has(T)) aiNames.set(T, Object.fromEntries(['1pv', '3pv'].map((v) => [v, new Set(Object.values(T[v]?.upper ?? {}).map((u) => normAI(u.weapon)))])));
  const n = aiNames.get(T), has = (l, v) => n[v].has(normAI(l));
  return p.links.find((l) => has(l, '1pv') && has(l, '3pv')) ?? p.links.find((l) => has(l, '1pv') || has(l, '3pv')) ?? p.linked;
}

/**
 * readCharAI2017 of the client's I3CHR, per view. aiSource[view][AI] = the client folder name its tree came from.
 */
export function mergedCharAI(name) {
  const dirs = charaDirs(name);
  if (!dirs.length) throw new Error(`client has no Chara/${name}/${name}.I3CHR`);
  const out = {}, aiSource = {};
  for (const { key, dir } of [...dirs].reverse()) { // loser first, so the winner's keys land last
    const t = readCharAI2017(path.join(dir, `${name}.I3CHR`));
    for (const [view, v] of Object.entries(t)) {
      const o = (out[view] ??= { lower: {}, upper: {} });
      const src = (aiSource[view] ??= {});
      for (const [k, u] of Object.entries(v.upper)) { o.upper[k] = u; src[k] = key; }
      for (const [s, S] of Object.entries(v.lower)) o.lower[s] = { ...o.lower[s], ...S };
    }
  }
  return { ...out, aiSource };
}
