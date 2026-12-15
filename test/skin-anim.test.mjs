// PB_CLIENT=<client> node --test test/skin-anim.test.mjs. Skipped without a client, or one without the pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { CLIENT, clientPathOpt } from '../lib/paths.mjs';
import { readAnimPack } from '../i3r2/skin-anim.mjs';

// SniperRifle4 packs have header +0x10 = 2 in V3.24: without the extra 24 bytes every f16 key was misread (clavicles ~1.9 m off)
const pack = clientPathOpt('Chara', 'SWAT_Male', 'Chara_SWAT_Male_SniperRifle4.i3AnimPack');
test(`${CLIENT ? path.basename(CLIENT) : 'PB_CLIENT'}: Cheytac Up_Change keeps the R Clavicle at its rest offset`, { skip: !pack && 'no client with this pack (PB_CLIENT)' }, () => {
  const P = readAnimPack(pack);
  const [i] = P.find(/cheytac_m200\/up_change\.i3a$/i);
  const T = P.clip(i).tracks.find((t) => t.bone === 'R Clavicle').T[0];
  [-0.0217, -0.0057, -0.043].forEach((v, k) => assert.ok(Math.abs(T[k] - v) < 1e-3, `T = ${T}`));
});
