// Static file server + WebSocket multiplayer for DUST PROTOCOL.
// Run: npm start  ->  http://localhost:8137
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  WEAPON_STATS, PLAYER_PART_MULT, ZOMBIE_PART_MULT, MELEE_HEAD_MULT, GRENADE_LOADOUT, bulletDamage,
} from './src/weaponStats.js';
import { DAMAGE_MUL, PICKUPS, PICKUP_RADIUS } from './src/powerups.js';
import { MAPS, pickMap } from './src/maps/index.js';
import { ZombieGame } from './zombie-game.mjs';
import { createZombieNav } from './zombie-nav.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_PORT = 8137;
const PORT_ENV = process.env.PORT ? Number(process.env.PORT) : null;
const MAX_PORT_TRIES = 10;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
};

const MATCH_TIME = 600;
const FRAG_LIMIT = 30;
const MAX_PLAYERS = 8;
const TICK_MS = 50;
let lastTick = 0; // timers can run late (on Windows by a quarter), so clocks go by the real time
// Grenades (mirrors src/grenades.js)
const FRAG_RADIUS = 270, FRAG_DMG = 160;
const MOLOTOV_RADIUS = 190, MOLOTOV_DUR = 5, MOLOTOV_DPS = 32;
// Hit validation: how much shots may bunch up on the network before they count as too fast,
// and how far a melee hit may land once both sides' lag is allowed for.
const SHOT_JITTER_MS = 1000, MELEE_INTERVAL_MS = 250, MELEE_RANGE = 200;
const MAX_MESSAGE_BYTES = 16 * 1024;

const players = new Map();
const fireZones = []; // molotov fire: { x, y, z, radius, ttl, dps, ownerId, acc }
// The map being played: its spawn points and its power-ups, with the seconds until each is back (0 = there).
let map = MAPS.dustette, mapVariant = false, spawns = [], pickups = [];
let nextId = 1;
let matchTimeLeft = MATCH_TIME;
let matchActive = false;
let matchMode = 'deathmatch';
let tickTimer = null;

const zgame = new ZombieGame({
  squad: joinedPlayers,
  broadcast,
  send: (p, msg) => send(p.ws, msg),
  over: () => endZombieMatch('overrun'),
});

const navs = new Map(); // working out the routes takes a moment, so each layout is kept
function useMap({ id, variant }) {
  map = MAPS[id];
  mapVariant = variant;
  spawns = map.spawns.map(([x, y, z]) => ({ x, y: y + 1, z }));
  pickups = map.pickups.map(spot => ({ ...spot, away: 0 }));
  const key = `${id}/${variant}`;
  if (matchMode === 'zombies' && !navs.has(key)) navs.set(key, createZombieNav(variant ? map.solids.concat(map.extras) : map.solids));
  if (navs.has(key)) zgame.setMap(map, navs.get(key));
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function boundedPosition(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(-20000, Math.min(20000, value));
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
}

// Per-match loadout the server keeps track of so it can reject impossible hits.
function resetLoadout(p) {
  p.owned = new Set(['knife', 'usp', 'ak']);
  p.nades = { ...GRENADE_LOADOUT };
  p.damageUntil = 0; // double damage power-up
}

// Record a shot. Returns the weapon stats, or null when the gun can't fire (not owned,
// or faster than its fire rate). Each accepted shot pays for one hit per pellet.
function registerShot(p, weapon) {
  const stats = Object.hasOwn(WEAPON_STATS, weapon) ? WEAPON_STATS[weapon] : null;
  if (!stats || stats.melee || !p.alive) return null;
  if (matchMode === 'zombies' && !p.owned.has(weapon)) return null;
  const now = Date.now();
  // Swapping weapons cancels the bolt/pump cycle, so the draw time is the true lower bound.
  const interval = Math.min(60000 / stats.rpm, stats.drawT * 700);
  const next = p.nextShot[weapon] ?? 0;
  if (next - now > SHOT_JITTER_MS) return null;
  p.nextShot[weapon] = Math.max(now, next) + interval;
  p.lastWeapon = weapon;
  p.hitsLeft = stats.pellets ?? 1;
  return stats;
}

// Stats of the shot a reported hit belongs to, or null if there is no such shot.
function claimHit(p) {
  if (!(p.hitsLeft > 0)) return null;
  p.hitsLeft--;
  return WEAPON_STATS[p.lastWeapon];
}

function claimMelee(p) {
  const now = Date.now();
  if (!p.alive || p.nextMelee - now > SHOT_JITTER_MS) return false;
  p.nextMelee = Math.max(now, p.nextMelee) + MELEE_INTERVAL_MS;
  return true;
}

function ensureTickTimer() {
  if (tickTimer) return;
  lastTick = performance.now();
  tickTimer = setInterval(gameTick, TICK_MS);
}

function pickSpawn(excludeId = null) {
  const alive = [...players.values()].filter(p => p.alive && p.id !== excludeId);
  const scored = spawns.map(s => {
    let minD = Infinity;
    for (const p of alive) {
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      minD = Math.min(minD, d);
    }
    return { s, score: minD + Math.random() * 200 };
  }).sort((a, b) => b.score - a.score);
  return scored[0].s;
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    mode: p.mode,
    x: p.x, y: p.y, z: p.z,
    yaw: p.yaw, pitch: p.pitch,
    hp: p.hp, armor: p.armor,
    alive: p.alive,
    kills: p.kills,
    deaths: p.deaths,
    weapon: p.weapon,
    ping: p.ping,
    points: p.points || 0,
    down: !!p.down,
    duck: !!p.duck,
  };
}

function broadcast(msg, except = null) {
  const data = JSON.stringify(msg);
  for (const p of players.values()) {
    if (p.ws.readyState === 1 && p !== except) p.ws.send(data);
  }
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function joinedPlayers() {
  return [...players.values()].filter(p => p.joined);
}

function startZombieMatch() {
  matchActive = true;
  ensureTickTimer();
  zgame.start();
  broadcast({
    t: 'match_start',
    mode: 'zombies',
    map: map.id,
    mapVariant,
    players: joinedPlayers().map(publicPlayer),
    zombies: [],
    barricades: zgame.publicBarricades(),
    zombieState: zgame.state(),
  });
  for (const p of joinedPlayers()) zgame.sendLoadout(p);
}

function endZombieMatch(reason) {
  if (!matchActive || matchMode !== 'zombies') return;
  matchActive = false;
  const rows = joinedPlayers()
    .map(publicPlayer)
    .sort((a, b) => b.kills - a.kills);
  broadcast({ t: 'match_end', mode: 'zombies', reason, board: rows, zombieState: zgame.state() });
}

function startMatchIfNeeded() {
  if (matchActive) return;
  const humans = joinedPlayers();
  if (humans.length < 1) return;
  if (matchMode === 'zombies') {
    startZombieMatch();
    return;
  }
  matchActive = true;
  matchMode = 'deathmatch';
  fireZones.length = 0;
  ensureTickTimer();
  matchTimeLeft = MATCH_TIME;
  for (const p of humans) {
    p.kills = 0;
    p.deaths = 0;
    p.hp = 100;
    p.armor = 100;
    p.alive = true;
    const sp = pickSpawn(p.id);
    p.x = sp.x; p.y = sp.y; p.z = sp.z;
    p.yaw = Math.PI;
    p.pitch = 0;
    p.weapon = 'ak';
    resetLoadout(p);
  }
  broadcast({ t: 'match_start', mode: 'deathmatch', map: map.id, mapVariant, timeLeft: matchTimeLeft, players: humans.map(publicPlayer) });
}

function endMatch(reason = 'time') {
  if (!matchActive) return;
  matchActive = false;
  const rows = joinedPlayers()
    .map(publicPlayer)
    .sort((a, b) => b.kills - a.kills);
  broadcast({ t: 'match_end', mode: 'deathmatch', reason, board: rows });
}

function removePlayer(id) {
  const p = players.get(id);
  if (!p) return;
  players.delete(id);
  broadcast({ t: 'player_leave', id });
  if (joinedPlayers().length < 1) {
    matchActive = false;
    matchMode = 'deathmatch';
    zgame.reset();
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
  } else if (matchActive && matchMode === 'zombies' && zgame.wiped) {
    zgame.end('overrun');
  }
}

function applyDamage(victim, dmg, killer, kind = 'body', armorPen = 0.6, weapon = killer?.lastWeapon) {
  if (!victim.alive || victim.hp <= 0) return;
  let hDmg = dmg;
  if (kind !== 'fall' && victim.armor > 0) {
    hDmg = dmg * armorPen;
    const aDmg = (dmg - hDmg) * 0.5;
    if (aDmg > victim.armor) { hDmg += (aDmg - victim.armor); victim.armor = 0; }
    else victim.armor -= aDmg;
  }
  victim.hp -= hDmg;
  send(victim.ws, { t: 'damage', dmg: hDmg, armor: victim.armor, hp: victim.hp, fromId: killer?.id ?? null, kind });
  broadcast({ t: 'player_hit', id: victim.id, hp: victim.hp, armor: victim.armor }, victim);

  if (victim.hp <= 0) {
    victim.alive = false;
    victim.damageUntil = 0;
    victim.deaths++;
    if (killer) killer.kills++;
    const hs = kind === 'head';
    broadcast({
      t: 'kill',
      killerId: killer?.id ?? null,
      killerName: killer?.name ?? 'World',
      victimId: victim.id,
      victimName: victim.name,
      weapon: weapon ?? 'fall',
      hs,
      kills: killer?.kills ?? 0,
    });
    send(victim.ws, { t: 'you_died', killerId: killer?.id ?? null, killerName: killer?.name ?? 'World', weapon: weapon ?? null });
    if (killer && killer.kills >= FRAG_LIMIT) endMatch('frag');
    setTimeout(() => {
      if (!players.has(victim.id)) return;
      const sp = pickSpawn(victim.id);
      victim.x = sp.x; victim.y = sp.y; victim.z = sp.z;
      victim.hp = 100; victim.armor = 100; victim.alive = true;
      victim.nades = { ...GRENADE_LOADOUT };
      victim.yaw = Math.PI; victim.pitch = 0;
      send(victim.ws, { t: 'respawn', x: sp.x, y: sp.y, z: sp.z });
      broadcast({ t: 'player_respawn', id: victim.id, x: sp.x, y: sp.y, z: sp.z });
    }, 3200);
  }
}

// Molotov fire: damage zombies (+ players, per mode) standing in a burning zone.
function tickFireZones(dt) {
  for (let i = fireZones.length - 1; i >= 0; i--) {
    const f = fireZones[i];
    f.ttl -= dt;
    if (f.ttl <= 0) { fireZones.splice(i, 1); continue; }
    f.acc += dt;
    if (f.acc < 0.4) continue;
    const dmg = f.dps * f.acc;
    f.acc = 0;
    const owner = players.get(f.ownerId), zeds = matchMode === 'zombies';
    if (zeds) zgame.blast(f, f.radius, () => dmg, owner ?? null, 'molotov', true);
    for (const v of joinedPlayers()) {
      if (!v.alive || (zeds && v.id !== f.ownerId)) continue; // no friendly fire in co-op
      if (Math.hypot(v.x - f.x, v.z - f.z) >= f.radius || Math.abs(v.y - f.y) >= 140) continue;
      if (zeds) zgame.hurt(v, dmg, null, 'fire');
      else applyDamage(v, dmg, owner && owner.id !== v.id ? owner : null, 'fall', 1, 'molotov');
    }
  }
}

// Map power-ups come back a while after being taken.
function tickPickups(dt) {
  for (const u of pickups) {
    if (u.away <= 0) continue;
    u.away -= dt;
    if (u.away <= 0) { u.away = 0; broadcast({ t: 'pickup_back', id: u.id }); }
  }
}

function takePickup(p, u) {
  if (u.kind === 'health' ? p.hp >= 100 : u.kind === 'armor' && p.armor >= 100) return;
  const def = PICKUPS[u.kind];
  u.away = def.respawn;
  if (u.kind === 'health') p.hp = Math.min(100, p.hp + def.amount);
  if (u.kind === 'armor') p.armor = 100;
  if (u.kind === 'damage') p.damageUntil = Date.now() + def.dur * 1000;
  send(p.ws, { t: 'power', kind: u.kind, dur: def.dur, hp: p.hp, armor: p.armor });
  broadcast({ t: 'pickup_taken', id: u.id });
}

function validateHit(shooter, targetId, maxDist = 4200) {
  const target = players.get(targetId);
  if (!target || !target.joined || !shooter || shooter.id === targetId) return null;
  if (!target.alive || !shooter.alive) return null;
  const dx = target.x - shooter.x;
  const dy = (target.y + 64) - (shooter.y + 64);
  const dz = target.z - shooter.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > maxDist) return null;
  return { target, dist };
}

function handleMessage(ws, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  if (!msg || typeof msg !== 'object') return;
  const p = [...players.values()].find(x => x.ws === ws);
  if (!p) return;
  if (msg.t === 'join' ? p.joined : !p.joined) return; // join exactly once, before anything else

  switch (msg.t) {
    case 'join': {
      const name = (typeof msg.name === 'string' ? msg.name : '').slice(0, 20).trim() || 'Player';
      const requestedMode = msg.mode === 'zombies' ? 'zombies' : 'deathmatch';
      const activePlayers = joinedPlayers();
      if (matchActive && activePlayers.length > 0 && matchMode !== requestedMode) {
        send(ws, { t: 'error', msg: `Server is running ${matchMode}. Try again when that match ends.` });
        ws.close();
        return;
      }
      if (!matchActive) { // whoever starts the match picks the map and how hard it is
        matchMode = activePlayers[0]?.mode || requestedMode;
        useMap(pickMap(msg.map));
        if (matchMode === 'zombies') { zgame.setDifficulty(msg.difficulty); zgame.reset(); }
      }
      p.name = name;
      p.mode = matchMode;
      p.joined = true;
      p.ping = 0;
      p.points = 0;
      resetLoadout(p);
      if (matchMode === 'zombies') { zgame.place(p); zgame.equip(p); } // late joiners get the same start
      else { const sp = pickSpawn(p.id); p.x = sp.x; p.y = sp.y; p.z = sp.z; }
      send(ws, {
        t: 'welcome',
        id: p.id,
        mode: matchMode,
        you: publicPlayer(p),
        players: [...players.values()].filter(x => x.joined && x.id !== p.id).map(publicPlayer),
        matchActive,
        timeLeft: matchTimeLeft,
        zombies: matchMode === 'zombies' ? zgame.publicZombies() : [],
        zombieState: matchMode === 'zombies' ? zgame.state() : null,
        loot: matchMode === 'zombies' ? zgame.publicLoot() : [],
        barricades: matchMode === 'zombies' ? zgame.publicBarricades() : [],
        pickupsTaken: pickups.filter(u => u.away > 0).map(u => u.id),
        map: map.id,
        mapVariant,
      });
      broadcast({ t: 'player_join', mode: matchMode, player: publicPlayer(p) }, p);
      for (const [kind, left] of Object.entries(zgame.boosts)) if (matchActive && left > 0) send(ws, { t: 'power', kind, dur: left });
      if (matchActive && matchMode === 'zombies') zgame.sendLoadout(p);
      startMatchIfNeeded();
      break;
    }
    case 'state': {
      if (p.alive) {
        p.x = boundedPosition(msg.x, p.x);
        p.y = boundedPosition(msg.y, p.y);
        p.z = boundedPosition(msg.z, p.z);
      }
      p.yaw = finiteOr(msg.yaw, p.yaw);
      p.pitch = finiteOr(msg.pitch, p.pitch);
      if (Object.hasOwn(WEAPON_STATS, msg.weapon)) p.weapon = msg.weapon;
      p.duck = !!msg.duck;
      if (msg.ping != null) p.ping = Math.max(0, Math.min(999, finiteOr(msg.ping, p.ping)));
      break;
    }
    case 'fire': {
      if (!isVec3(msg.origin) || !isVec3(msg.dir) || (msg.muzzle != null && !isVec3(msg.muzzle))) return;
      if (!registerShot(p, msg.weapon)) return;
      broadcast({ t: 'fire', fromId: p.id, origin: msg.origin, dir: msg.dir, weapon: msg.weapon, muzzle: msg.muzzle }, p);
      break;
    }
    case 'hit': {
      if (matchMode === 'zombies') return;
      const stats = claimHit(p);
      const hit = stats && validateHit(p, msg.targetId);
      if (!hit) return;
      const dmg = bulletDamage(stats, PLAYER_PART_MULT[msg.part] ?? 1, hit.dist) * (p.damageUntil > Date.now() ? DAMAGE_MUL : 1);
      applyDamage(hit.target, dmg, p, msg.part === 'head' ? 'head' : 'body', stats.armorPen);
      break;
    }
    case 'zombie_hit': {
      const stats = claimHit(p);
      const hit = stats && matchMode === 'zombies' && zgame.aimedAt(p, msg.targetId, 4300);
      if (!hit) return;
      zgame.damage(hit.z, bulletDamage(stats, ZOMBIE_PART_MULT[msg.part] ?? 1, hit.dist) * zgame.forged(p, p.lastWeapon), p, p.lastWeapon, msg.part === 'head');
      break;
    }
    case 'melee': {
      if (!claimMelee(p)) return;
      const hs = msg.part === 'head';
      const dmg = msg.heavy ? WEAPON_STATS.knife.heavyDmg : WEAPON_STATS.knife.dmg;
      if (matchMode === 'zombies') {
        const hit = zgame.aimedAt(p, msg.targetId, MELEE_RANGE);
        if (hit) zgame.damage(hit.z, dmg * (hs ? MELEE_HEAD_MULT.zombie : 1), p, 'knife', hs);
        return;
      }
      const hit = validateHit(p, msg.targetId, MELEE_RANGE);
      if (!hit) return;
      applyDamage(hit.target, dmg * (hs ? MELEE_HEAD_MULT.player : 1) * (p.damageUntil > Date.now() ? DAMAGE_MUL : 1), p, hs ? 'head' : 'body', 1, 'knife');
      break;
    }
    case 'grenade': {
      if (!p.alive) return;
      const px = boundedPosition(msg.pos?.[0], p.x);
      const py = finiteOr(msg.pos?.[1], p.y + 40);
      const pz = boundedPosition(msg.pos?.[2], p.z);
      if (Math.hypot(px - p.x, pz - p.z) > 3000) return; // sanity: near the thrower
      const kind = msg.kind === 'molotov' ? 'molotov' : 'frag';
      if (!(p.nades[kind] > 0)) return;
      p.nades[kind]--;
      if (kind === 'molotov') {
        fireZones.push({ x: px, y: py, z: pz, radius: MOLOTOV_RADIUS, ttl: MOLOTOV_DUR, dps: MOLOTOV_DPS, ownerId: p.id, acc: 0 });
        broadcast({ t: 'fx_fire', pos: [px, py, pz], dur: MOLOTOV_DUR }, p);
      } else {
        if (matchMode === 'zombies') {
          zgame.blast({ x: px, y: py, z: pz }, FRAG_RADIUS, (d) => FRAG_DMG * (1 - d / FRAG_RADIUS), p, 'frag');
          const ds = Math.hypot(px - p.x, (p.y + 32) - py, pz - p.z);
          if (ds < FRAG_RADIUS) zgame.hurt(p, FRAG_DMG * (1 - ds / FRAG_RADIUS) * 0.5, null, 'blast');
        } else {
          for (const v of joinedPlayers()) {
            if (!v.alive) continue;
            const d = Math.hypot(v.x - px, (v.y + 32) - py, v.z - pz);
            if (d < FRAG_RADIUS) applyDamage(v, FRAG_DMG * (1 - d / FRAG_RADIUS), v.id === p.id ? null : p, 'body', 0.5, 'frag');
          }
        }
        broadcast({ t: 'fx_explode', kind: 'frag', pos: [px, py, pz] }, p);
      }
      break;
    }
    // Zombie co-op: the game itself checks that the player is close enough, can pay and so on.
    case 'buy': { if (matchMode === 'zombies') zgame.buy(p, msg.spot, !!msg.ammo); break; }
    case 'repair': { if (matchMode === 'zombies') zgame.repair(p, msg.id); break; }
    case 'revive': { if (matchMode === 'zombies') zgame.revive(p, msg.id); break; }
    case 'loot_get': { if (matchMode === 'zombies') zgame.takeLoot(p, msg.id); break; }
    case 'pickup_get': {
      if (matchMode === 'zombies' || !matchActive || !p.alive) return;
      const u = pickups.find(x => x.id === msg.id);
      if (!u || u.away > 0 || Math.hypot(p.x - u.x, p.z - u.z) > PICKUP_RADIUS + 60 || Math.abs(p.y - u.y) > 100) return;
      takePickup(p, u);
      break;
    }
    case 'ping': {
      send(ws, { t: 'pong', ts: msg.ts });
      break;
    }
    default:
      break;
  }
}

function gameTick() {
  const now = performance.now(), elapsed = Math.min(0.5, (now - lastTick) / 1000);
  lastTick = now;
  if (!matchActive) return;
  tickFireZones(elapsed);
  if (matchMode === 'zombies') {
    zgame.tick(elapsed);
    if (!matchActive) return;
    broadcast({
      t: 'snapshot',
      mode: 'zombies',
      timeLeft: 0,
      players: joinedPlayers().map(publicPlayer),
      zombies: zgame.publicZombies(),
      zombieState: zgame.state(),
    });
    return;
  }
  tickPickups(elapsed);
  matchTimeLeft -= elapsed;
  if (matchTimeLeft <= 0) {
    endMatch('time');
    return;
  }
  broadcast({
    t: 'snapshot',
    mode: 'deathmatch',
    timeLeft: matchTimeLeft,
    players: joinedPlayers().map(publicPlayer),
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/') path = '/index.html';
    // Only public game assets are served; project files stay private.
    if (path.includes('\\') || path.includes('\0')) throw new Error('forbidden');
    const segments = path.split('/').filter(Boolean);
    if (segments.some(part => part.startsWith('.'))) throw new Error('forbidden');
    const publicAsset = path === '/index.html'
      || (/^\/src\/.+\.js$/.test(path))
      || path === '/lib/three.module.min.js'
      || (/^\/assets\/audio\/.+\.mp3$/.test(path));
    if (!publicAsset) throw new Error('forbidden');
    const file = resolve(ROOT, '.' + path);
    const withinRoot = relative(ROOT, file);
    if (isAbsolute(withinRoot) || withinRoot === '..' || withinRoot.startsWith('..' + sep)) {
      throw new Error('forbidden');
    }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE_BYTES });

wss.on('connection', (ws) => {
  if (players.size >= MAX_PLAYERS) {
    send(ws, { t: 'error', msg: 'Server full (max 8 players)' });
    ws.close();
    return;
  }
  const id = nextId++;
  const player = {
    id, name: 'Connecting…', ws, joined: false, mode: 'deathmatch',
    x: 0, y: 1, z: 0, yaw: 0, pitch: 0,
    hp: 100, armor: 100, alive: true,
    kills: 0, deaths: 0, weapon: 'ak', lastWeapon: 'ak', ping: 0, points: 0,
    down: false, downedT: 0, reviverId: null, reviveProg: 0, reviveMsgT: 0,
    nextShot: {}, hitsLeft: 0, nextMelee: 0,
  };
  resetLoadout(player);
  players.set(id, player);

  ws.on('message', (data) => {
    // One bad message must never take the match down for everyone else.
    try { handleMessage(ws, data); } catch (err) { console.error('Dropped a bad message:', err.message); }
  });
  ws.on('close', () => removePlayer(id));
  ws.on('error', () => removePlayer(id));
});

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}

async function start() {
  const startPort = PORT_ENV || DEFAULT_PORT;
  let port = startPort;

  for (let attempt = 0; attempt < MAX_PORT_TRIES; attempt++) {
    try {
      port = await listen(startPort + attempt);
      break;
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err;

      const tried = startPort + attempt;
      if (PORT_ENV) {
        console.error(`\nPort ${tried} is already in use.`);
        console.error('Another DUST PROTOCOL server may already be running.');
        console.error(`Open http://localhost:${tried} or stop the other process:\n`);
        console.error(`  netstat -ano | findstr :${tried}`);
        console.error(`  taskkill /PID <PID> /F\n`);
        process.exit(1);
      }

      if (attempt === 0) {
        console.warn(`Port ${tried} is already in use — trying the next port…`);
        console.warn(`(If the game is already running, open http://localhost:${tried})\n`);
      }

      if (attempt === MAX_PORT_TRIES - 1) {
        console.error(`No free port found between ${startPort} and ${startPort + MAX_PORT_TRIES - 1}.`);
        process.exit(1);
      }
    }
  }

  if (port !== startPort) {
    console.log(`Started on port ${port} instead of ${startPort}.`);
  }
  console.log(`DUST PROTOCOL running at http://localhost:${port}`);
  console.log(`Multiplayer WebSocket on ws://localhost:${port}`);
  ensureTickTimer();
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
