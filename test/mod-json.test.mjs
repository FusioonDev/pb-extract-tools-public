// node --test test/mod-json.test.mjs. The merge vectors are the same as point-blank-webport scripts/test/modMerge.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { idKey, merge, prune, pruneDir } from '../lib/mod-json.mjs';

const MERGE = [
  ['objects key by key', { a: 1, b: { c: 2 } }, { b: { d: 3 }, e: 4 }, { a: 1, b: { c: 2, d: 3 }, e: 4 }],
  ['scalar: the mod wins', { a: 1 }, { a: 2 }, { a: 2 }],
  ['entries by id: merged, new ones appended', { list: [{ id: 'x', v: 1 }, { id: 'y', v: 2 }] }, { list: [{ id: 'y', w: 3 }, { id: 'z', v: 4 }] },
    { list: [{ id: 'x', v: 1 }, { id: 'y', v: 2, w: 3 }, { id: 'z', v: 4 }] }],
  ['entries by name when one lacks an id', [{ id: 1, name: 'a' }, { name: 'b' }], [{ name: 'b', v: 1 }], [{ id: 1, name: 'a' }, { name: 'b', v: 1 }]],
  ['primitives: the union', { ids: [1, 2] }, { ids: [2, 3] }, { ids: [1, 2, 3] }],
  ['objects without an id: appended unless present', [{ a: 1 }], [{ a: 1 }, { a: 2 }], [{ a: 1 }, { a: 2 }]],
  ['a repeated name is no identity: appended unless present', [{ name: 'r', p: [1, 2] }, { name: 'r', p: [3, 4] }], [{ name: 'r', p: [5, 6] }],
    [{ name: 'r', p: [1, 2] }, { name: 'r', p: [3, 4] }, { name: 'r', p: [5, 6] }]],
  ['type change: the mod wins', { a: [1] }, { a: { b: 1 } }, { a: { b: 1 } }],
  ['a "__proto__" key stays an own key', { a: 1 }, JSON.parse('{"__proto__":{"b":2}}'), JSON.parse('{"a":1,"__proto__":{"b":2}}')],
  ["\"$replace\": the mod's list replaces the base's", { pos: [1, 0, 3] }, { pos: { $replace: [4, 0, 3] } }, { pos: [4, 0, 3] }],
  ['"$replace" in a new key or entry is resolved', { a: 1, list: [{ id: 'x' }] }, { b: { $replace: [1] }, list: [{ id: 'y', p: { $replace: [2] } }] },
    { a: 1, b: [1], list: [{ id: 'x' }, { id: 'y', p: [2] }] }],
  ['a scalar over a list: the mod wins', { a: [1] }, { a: 2 }, { a: 2 }],
];

for (const [name, base, mod, want] of MERGE) test(`merge: ${name}`, () => assert.deepEqual(merge(base, mod), want));

test('idKey: first shared field, null for non-objects', () => {
  assert.equal(idKey([{ id: 1, name: 'a' }], [{ id: 2, name: 'b' }]), 'id');
  assert.equal(idKey([{ itemId: 1 }], [{ itemId: 2, id: 3 }]), 'itemId');
  assert.equal(idKey([1, 2], [3]), null);
  assert.equal(idKey([{ v: 1 }], [{ v: 2 }]), null);
  assert.equal(idKey([{ id: 1, name: 'a' }, { id: 1, name: 'b' }], [{ id: 2, name: 'c' }]), 'name');
  assert.equal(idKey([{ name: 'a' }], [{ name: 'b' }, { name: 'b' }]), null);
});

// full = the exporter's output: prune keeps what it adds or changes, merge gives `full` back
const ADDS = [
  ['a changed value is kept, an equal one goes', { generated: 'a', n: 1, m: 2 }, { generated: 'b', n: 1, m: 3 }, { generated: 'b', m: 3 }],
  ['a changed field of a matched entry', { chars: [{ id: 'x', hp: 100, f: 'm' }] }, { chars: [{ id: 'x', hp: 120, f: 'm' }] }, { chars: [{ id: 'x', hp: 120 }] }],
  ['type change', { a: [1] }, { a: { b: 1 } }, { a: { b: 1 } }],
  ['new entries and a new field on a kept one',
    { generated: 'a', chars: [{ id: 'x', hp: 100 }], equip: { charas: { x: { helmet: 'h' } } } },
    { generated: 'a', chars: [{ id: 'x', hp: 100, family: 'm' }, { id: 'y', hp: 120 }], equip: { charas: { x: { helmet: 'h' }, y: { helmet: null } } } },
    { chars: [{ id: 'x', family: 'm' }, { id: 'y', hp: 120 }], equip: { charas: { y: { helmet: null } } } }],
  ['primitives', { complete: [1, 2] }, { complete: [1, 2, 3] }, { complete: [3] }],
  ['nothing new', [{ id: 1 }], [{ id: 1 }], undefined],
  ['a changed list without an id is replaced whole', { pos: [1, 0, 3] }, { pos: [1, 2, 3] }, { pos: { $replace: [1, 2, 3] } }],
  ['a changed list inside a matched entry', { props: [{ name: 'a', pos: [1, 0] }] }, { props: [{ name: 'a', pos: [1, 2] }, { name: 'b', pos: [5, 6] }] },
    { props: [{ name: 'a', pos: { $replace: [1, 2] } }, { name: 'b', pos: [5, 6] }] }],
  ['repeated names are no identity: replaced whole', [{ name: 'r', pos: [1, 2] }, { name: 'r', pos: [3, 4] }], [{ name: 'r', pos: [5, 6] }, { name: 'r', pos: [3, 4] }],
    { $replace: [{ name: 'r', pos: [5, 6] }, { name: 'r', pos: [3, 4] }] }],
];
for (const [name, base, full, want] of ADDS) {
  test(`prune: ${name}`, () => {
    const p = prune(base, full);
    assert.deepEqual(p, want);
    assert.deepEqual(p === undefined ? base : merge(base, p), full);
  });
}

test("prune: a key or entry the export lacks stays the base's (a mod never deletes)", () => {
  const base = { chars: [{ id: 'x' }, { id: 'y' }], a: 1, b: 2 }, p = prune(base, { chars: [{ id: 'x', hp: 1 }], a: 3 });
  assert.deepEqual(merge(base, p), { chars: [{ id: 'x', hp: 1 }, { id: 'y' }], a: 3, b: 2 });
});

test('pruneDir: equal files go, different and new ones stay, JSON cut, emptied folders go', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjson-'));
  const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
  const base = path.join(tmp, 'base'), out = path.join(tmp, 'out');
  put(path.join(base, 'maps/a/visual.glb'), 'A');
  put(path.join(out, 'maps/a/visual.glb'), 'A');
  put(path.join(out, 'maps/b/visual.glb'), 'B');
  put(path.join(base, 'chars/m/anim.glb'), 'old');
  put(path.join(out, 'chars/m/anim.glb'), 'new');
  put(path.join(base, 'x/inside.txt'), 'a folder where the mod has a file');
  put(path.join(out, 'x'), 'file');
  put(path.join(base, 'maps/index.json'), [{ id: 'a' }]);
  put(path.join(out, 'maps/index.json'), [{ id: 'a' }, { id: 'b' }]);
  put(path.join(base, 'maps/a/spawn.json'), { red: [1, 0] });
  put(path.join(out, 'maps/a/spawn.json'), { red: [1, 2] });
  put(path.join(base, 'same/s.json'), { a: 1 });
  put(path.join(out, 'same/s.json'), { a: 1 });
  assert.deepEqual(pruneDir(out, base), { kept: 3, json: 2, same: 2, lists: [`${path.join('maps', 'a', 'spawn.json')} (1)`] });
  assert.ok(!fs.existsSync(path.join(out, 'maps/a/visual.glb')));
  assert.ok(!fs.existsSync(path.join(out, 'same')));
  assert.equal(fs.readFileSync(path.join(out, 'chars/m/anim.glb'), 'utf8'), 'new');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'maps/index.json'), 'utf8')), [{ id: 'b' }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'maps/a/spawn.json'), 'utf8')), { red: { $replace: [1, 2] } });
  fs.rmSync(tmp, { recursive: true });
});

test('pruneDir: a GLB equal but for provenance goes; an .ogg goes when its .wav equals the base\'s', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modjson-'));
  const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); };
  const glb = (extras, bin = 'BIN!') => {
    let j = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, extras }));
    j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
    const h = Buffer.alloc(20);
    h.write('glTF', 0, 'latin1'); h.writeUInt32LE(2, 4); h.writeUInt32LE(20 + j.length + bin.length, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16, 'latin1');
    return Buffer.concat([h, j, Buffer.from(bin)]);
  };
  const base = path.join(tmp, 'base'), out = path.join(tmp, 'out');
  put(path.join(base, 'm/a.glb'), glb({ source: 'PBCross/Pack/A.i3Pack', muzzle: 'FX' }));
  put(path.join(out, 'm/a.glb'), glb({ source: 'PB V3.24/Pack/A.i3Pack', muzzle: 'FX' }));
  put(path.join(base, 'm/b.glb'), glb({ source: 'PBCross/Pack/B.i3Pack' }));
  put(path.join(out, 'm/b.glb'), glb({ source: 'PB V3.24/Pack/B.i3Pack' }, 'BIN?'));
  put(path.join(base, 's/x.wav'), 'RIFF same'); put(path.join(out, 's/x.wav'), 'RIFF same');
  put(path.join(base, 's/x.ogg'), 'OggS serial 1'); put(path.join(out, 's/x.ogg'), 'OggS serial 2');
  put(path.join(base, 's/y.wav'), 'RIFF old'); put(path.join(out, 's/y.wav'), 'RIFF new');
  put(path.join(base, 's/y.ogg'), 'OggS serial 1'); put(path.join(out, 's/y.ogg'), 'OggS serial 2');
  assert.deepEqual(pruneDir(out, base), { kept: 3, json: 0, same: 3, lists: [] });
  assert.ok(!fs.existsSync(path.join(out, 'm/a.glb')) && !fs.existsSync(path.join(out, 's/x.ogg')) && !fs.existsSync(path.join(out, 's/x.wav')));
  assert.ok(fs.existsSync(path.join(out, 'm/b.glb')) && fs.existsSync(path.join(out, 's/y.ogg')) && fs.existsSync(path.join(out, 's/y.wav')));
  fs.rmSync(tmp, { recursive: true });
});
