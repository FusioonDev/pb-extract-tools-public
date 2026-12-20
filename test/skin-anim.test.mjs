// PB_CLIENT=<client> node --test test/skin-anim.test.mjs. Skipped without a client, or one without the pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { CLIENT, clientPathOpt } from '../lib/paths.mjs';
import { readAnimPack, readI3Animations } from '../i3r2/skin-anim.mjs';

// SniperRifle4 packs have header +0x10 = 2 in V3.24: without the extra 24 bytes every f16 key was misread (clavicles ~1.9 m off)
const pack = clientPathOpt('Chara', 'SWAT_Male', 'Chara_SWAT_Male_SniperRifle4.i3AnimPack');
test(`${CLIENT ? path.basename(CLIENT) : 'PB_CLIENT'}: Cheytac Up_Change keeps the R Clavicle at its rest offset`, { skip: !pack && 'no client with this pack (PB_CLIENT)' }, () => {
  const P = readAnimPack(pack);
  const [i] = P.find(/cheytac_m200\/up_change\.i3a$/i);
  const T = P.clip(i).tracks.find((t) => t.bone === 'R Clavicle').T[0];
  [-0.0217, -0.0057, -0.043].forEach((v, k) => assert.ok(Math.abs(T[k] - v) < 1e-3, `T = ${T}`));
});

// i3TransformSequence, the Object .i3a layout (Uh60_Idle01: flags 0x13 = constant T + per-key R, keys every 1/30 s, no times)
test('i3Animation + i3TransformSequence: constant translation, uniform key times, bone named by the animation', () => {
  const f32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
  const u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  const seq = Buffer.concat([Buffer.from([0, 2, 0, 0x13, 1, 1, 1]), f32(0.5), u32(3, 0), f32(1), f32(1, 2, 3), f32(0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0)]);
  const name = Buffer.from('Object/a.i3a', 'latin1'), bone = Buffer.alloc(32);
  bone.write('Bone01', 'latin1');
  const anim = Buffer.concat([Buffer.from([name.length]), name, u32(1, 1), bone]);
  const d = Buffer.concat([seq, anim]);
  const objects = [{ id: 1, cls: 'i3TransformSequence', off: 0, size: seq.length }, { id: 2, cls: 'i3Animation', off: seq.length, size: anim.length }];
  const [clip] = readI3Animations(d, { objects, byId: new Map(objects.map((o) => [o.id, o])) });
  assert.equal(clip.name, 'Object/a.i3a');
  assert.equal(clip.duration, 1);
  const [t] = clip.tracks;
  assert.equal(t.bone, 'Bone01');
  assert.deepEqual(t.times, [0, 0.5, 1]);
  assert.deepEqual(t.T, [[1, 2, 3]]);
  assert.deepEqual(t.R[2], [0, 1, 0, 0]);
  assert.equal(t.S, null);
});
