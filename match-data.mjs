// Server.Match static data -> data/matchData.json for the P2P match core (src/host/matchCore.ts).
// Reads the same two files Server.Match loads (CharaStructureXML / MapStructureXML): CharaHealth.xml (character HP)
// and MapStructure.xml (per map: destroyable/animated objects, bomb spots, lib/server.mjs). Attribute names as the XML loaders read them.
// Plus the anti-cheat tables (itemStats, weaponGroup, propBlast) from the weapons and props this run exported, see below.
import { assetPath, dataPath, serverPath } from './lib/paths.mjs';
import { mapStructure } from './lib/server.mjs';
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const charaHp = {};
for (const m of readFileSync(serverPath('runtime', 'Data', 'Match', 'CharaHealth.xml'), "utf8").replace(/<!--[\s\S]*?-->/g, "").matchAll(/<Chara\b([^>]*)\/?>/g)) {
  const a = attrs(m[1]);
  if (a.Id !== undefined && a.HP !== undefined) charaHp[a.Id] = Number(a.HP);
}
const maps = mapStructure();

// ---- P2P-3 anti-cheat (docs/SECURITY.md, docs/P2P.md "Anti-cheat no núcleo"): what matchCore checks a hit against.
// The per-weapon numbers come from cross/weapons/weapons.json (ItemStatistics.xml ids + the pef the client plays with) and
// the map props, both exported earlier in this run.
const assets = assetPath();
const itemStats = {}, weaponGroup = {}, propBlast = {};
let defaultLoadout;
const groupByName = {};
{
  const json = JSON.parse(readFileSync(resolve(assets, "cross/weapons/weapons.json"), "utf8"));
  const weapons = json.weapons;
  // what WeaponSystem.setLoadout puts in a slot the RESPAWN left at 0 (and the knife a spent Ballistic Knife becomes)
  const d = json.defaultLoadout ?? {};
  defaultLoadout = { primary: d.primary, secondary: d.secondary, melee: d.melee, explosive: d.grenade };
  // the client sends a hit's weapon by NAME (src/net/battle.ts weaponIdOfName): WEAPON_IDS first, then the FIRST weapons.json
  // id with that name; the core matches a hit to the slot's own item through the same name group (groupByName: the web app
  // adds its WEAPON_IDS to weaponGroup with it)
  for (const w of weapons) groupByName[w.name] ??= w.id;
  const idBySrc = new Map(weapons.map((w) => [w.pb?.src, w.id]));
  for (const w of weapons) {
    const pb = w.pb ?? {}, m = pb.melee ?? {};
    const melee = w.fireMode === "melee", thrown = w.fireMode === "throw";
    const blast = /GrenadeShell|RocketLauncher/.test(w.className) || /GrenadeLauncher|ThrowShell/.test(pb.extType ?? "");
    // highest base a hit of this item can carry (WeaponSystem.bulletDamage: pef Damage, or AttackDamageA1/A2/B1/B2 for a blade)
    const damageMax = Math.max(w.damage, pb.damage ?? 0, pb.damageMax ?? 0, ...(melee ? [m.damageA1, m.damageA2, m.damageB1, m.damageB2].map((x) => x ?? 0) : []));
    // shortest time between two shots / swings / throws (WeaponSystem updateGun / updateMelee / startThrow). Bolt / pump
    // LoadBulletTime is left out: a weapon swap drops it (0xa1383c)
    const fireDelay = melee
      ? Math.min(Math.max(w.fireDelay, m.timeA1 ?? 0.1), Math.max(m.fireDelay2 ?? 1, m.timeB1 ?? ((m.timeB2 ?? 0) > 0 ? m.timeB2 : 0.3)))
      : w.fireDelay;
    // most hits one shot lands on one victim: pellets x guns (DualSMG fires both), the 2nd blade of a swing, the head + body
    // lines of a blast (x every round a throwable can have out, C5 / K-413 / extra grenade)
    const hits = melee ? ((m.timeA2 ?? 0) > 0 || (m.timeB2 ?? 0) > 0 ? 2 : 1)
      : thrown ? 2 * (Math.max(1, w.loadedBullet ?? 1) + 1)
      : Math.max(1, pb.fireBulletCount ?? 1) * (w.className === "DualSMG" ? 2 : 1) * (blast ? 2 : 1);
    const s = { damage: w.damage, range: Math.max(w.range, pb.range ?? 0), fireDelay: Math.round(fireDelay * 1e4) / 1e4 };
    if (damageMax !== w.damage) s.damageMax = damageMax;
    if (hits !== 1) s.hits = hits;
    // RMB extension hits (CrossFire Ext_Damage, DirectMelee stock blow; WeaponSystem.shoot / stockBlow): their own cap, valid
    // only within the extension's range, so the item's normal hits keep theirs
    const extDamage = Math.max(pb.ext?.damage ?? 0, pb.ext?.meleeDamage ?? 0);
    if (extDamage > damageMax) s.ext = { damage: extDamage, range: pb.ext.range ?? s.range };
    if (w.className === "Sniper" || thrown || blast) s.multi = true; // a sniper bullet goes through every character on its line
    if (w.className === "Mission") s.mission = true;
    // Extension2 "Dual": the extension key swaps the item in hand for its dual one and back (WeaponSystem.toggleDual)
    if (pb.dualId ?? pb.dualOf) s.alt = pb.dualId ?? pb.dualOf;
    // GrenadeLauncher: the shell item its raised launcher fires (the client names the blast's hit by it)
    const shell = idBySrc.get(pb.ext?.shell?.src);
    if (shell) s.shell = shell;
    itemStats[w.id] = s;
    if (groupByName[w.name] !== w.id) weaponGroup[w.id] = groupByName[w.name];
  }
  // breakable props that explode (car / drum, i3ActionExplosion): the web sends their blast as a hit of the breaker's weapon
  // (game.ts propExplosionHurt), so a record that breaks a prop may carry up to this much damage per hit
  for (const map of JSON.parse(readFileSync(resolve(assets, "maps/index.json"), "utf8"))) {
    const props = resolve(assets, "maps", map.id, "props.json");
    if (map.mapId == null) continue;
    if (!existsSync(props)) continue;
    const max = Math.max(0, ...Object.values(JSON.parse(readFileSync(props, "utf8")).objects ?? {}).map((o) => o.explosion?.damage ?? 0));
    if (max > 0) propBlast[map.mapId] = Math.max(propBlast[map.mapId] ?? 0, max);
  }
}

writeFileSync(dataPath("matchData.json"), JSON.stringify({ charaHp, maps, itemStats, weaponGroup, groupByName, propBlast, defaultLoadout }));
console.log(`matchData.json: ${Object.keys(charaHp).length} charas, ${Object.keys(maps).length} maps, ${Object.values(maps).reduce((n, m) => n + m.objects.length, 0)} objects, ${Object.keys(itemStats).length} item stats, ${Object.keys(weaponGroup).length} weapon aliases, ${Object.keys(propBlast).length} maps with exploding props`);
