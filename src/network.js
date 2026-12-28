// The client's side of a match: over a WebSocket to the server, or, playing Zombie Co-op alone, to a
// match that runs right here in the browser.
import * as THREE from 'three';
import { DROPS } from './powerups.js';
import { ZOMBIE_STYLE } from './characters.js';
import { GOO } from './effects.js';
import { ROUND_MAGS } from './zombieRules.js';
import { createMatch } from './host/match.js';

// Takes the place of a WebSocket. Messages arrive one at a time and never in the middle of something
// else, just like they do over a network.
class LocalLink {
  constructor() {
    this.match = createMatch();
    this.readyState = 1;
    const { port1, port2 } = new MessageChannel();
    this.out = port1;
    this.in = port2;
    port2.onmessage = (ev) => { if (this.readyState === 1) this.onmessage?.(ev); };
    this.id = this.match.connect({ send: (text) => port1.postMessage(text), close: () => this.close() });
  }
  send(text) { this.match.receive(this.id, text); }
  close() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.match.leave(this.id);
    this.out.close();
    this.onclose?.();
  }
}

export class NetworkClient {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.id = null;
    this.connected = false;
    this.joined = false;
    this.ping = 0;
    this.stateAcc = 0;
    this.pingAcc = 0;
    this.onStatus = null;
    this.selfState = null;
    this.mode = 'deathmatch';
    this.takenPickups = []; // ids of the map power-ups that are away right now
  }

  setStatus(text) {
    if (this.onStatus) this.onStatus(text);
  }

  // Playing alone, the match can wait while the menu is up.
  get local() { return this.ws instanceof LocalLink; }
  pause(on) { if (this.local) this.ws.match.pause(on); }

  // options: the map and difficulty wanted; they count for whoever starts the match.
  // alone: play a match of your own in the browser, without a server.
  connect(name, mode = 'deathmatch', options = {}, alone = false) {
    return new Promise((resolve, reject) => {
      this.mode = mode;
      this.setStatus(alone ? 'Waking the dead…' : 'Connecting…');
      this.ws = alone ? new LocalLink() : new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`);

      const fail = (msg) => {
        this.setStatus(msg);
        reject(new Error(msg));
      };

      this.ws.onopen = () => {
        this.connected = true;
        this.setStatus('Joining match…');
        this.send({ t: 'join', name, mode, ...options });
      };

      this.ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this.handle(msg, resolve, fail);
      };

      this.ws.onerror = () => fail('Connection failed');
      if (alone) this.ws.onopen();
      this.ws.onclose = () => {
        this.connected = false;
        this.joined = false;
        if (this.game.online) {
          this.setStatus('Disconnected');
          this.game.disconnectOnline('Lost connection to server.');
        }
      };
    });
  }

  send(msg) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  rememberSelf(data) {
    if (!data) return;
    this.selfState = data;
    if (!this.game.online) return;
    if (this.mode === 'zombies' && data.alive) this.game.setVitals(data.hp, data.armor); // wounds close by themselves
    this.game.score = data.kills ?? this.game.score;
    this.game.deaths = data.deaths ?? this.game.deaths;
    if (data.points != null) { this.game.points = data.points; this.game.hud.setPoints(data.points); }
    this.game.hud.setScores(this.game.score, this.game.topOpponentScore());
  }

  handle(msg, resolveJoin, rejectJoin) {
    const g = this.game;
    switch (msg.t) {
      case 'welcome':
        this.id = msg.id;
        this.mode = msg.mode || 'deathmatch';
        this.joined = true;
        g.world.setMap(msg.map, msg.mapVariant);
        this.rememberSelf(msg.you);
        this.setStatus('Connected');
        for (const p of msg.players) g.remotes.add(p.id, p.name, p);
        if (this.mode === 'zombies') {
          g.zombies.syncAll(msg.zombies || []);
          g.zombieState = msg.zombieState || g.zombieState;
          g.loot.syncAll(msg.loot || []);
          g.syncBarricades(msg.barricades || []);
        }
        this.takenPickups = msg.pickupsTaken || [];
        if (msg.matchActive) g.timeLeft = msg.timeLeft;
        resolveJoin();
        break;
      case 'error':
        rejectJoin(msg.msg);
        this.ws?.close();
        break;
      case 'player_join':
        g.remotes.add(msg.player.id, msg.player.name, msg.player);
        break;
      case 'player_leave':
        g.remotes.remove(msg.id);
        break;
      case 'snapshot':
        g.timeLeft = msg.timeLeft;
        this.mode = msg.mode || this.mode;
        this.rememberSelf(msg.players.find(p => p.id === this.id));
        g.remotes.syncAll(msg.players.filter(p => p.id !== this.id));
        if (this.mode === 'zombies') {
          g.zombies.syncAll(msg.zombies || []);
          g.zombieState = msg.zombieState || g.zombieState;
          g.updateZombieHud();
        }
        break;
      case 'match_start':
        this.mode = msg.mode || this.mode;
        g.world.setMap(msg.map, msg.mapVariant);
        g.timeLeft = msg.timeLeft;
        this.rememberSelf(msg.players.find(p => p.id === this.id));
        if (g.online && this.selfState) g.applyServerPlayerState(this.selfState);
        g.remotes.syncAll(msg.players.filter(p => p.id !== this.id));
        this.takenPickups = [];
        g.pickups.syncTaken([]);
        if (this.mode === 'zombies') {
          g.zombies.syncAll(msg.zombies || []);
          g.zombieState = msg.zombieState || g.zombieState;
          g.syncBarricades(msg.barricades || []);
          g.updateZombieHud();
        }
        g.hud.centerMsg(this.mode === 'zombies' ? 'GET READY!' : 'GO GO GO!', 2);
        if (this.mode !== 'zombies') g.audio.play('go'); // the round has its own bell
        break;
      case 'match_end':
        g.endOnlineMatch(msg.board);
        break;
      case 'fire': {
        const shooter = g.remotes.get(msg.fromId);
        if (!shooter) break;
        const origin = new THREE.Vector3(...msg.origin);
        const dir = new THREE.Vector3(...msg.dir).normalize();
        const muzzle = msg.muzzle ? new THREE.Vector3(...msg.muzzle) : origin;
        g.audio.play('shot_' + msg.weapon, origin);
        g.effects.muzzleFlash(muzzle, 0.8);
        const wall = g.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 4096);
        const end = wall
          ? origin.clone().addScaledVector(dir, wall.t)
          : origin.clone().addScaledVector(dir, 4000);
        g.effects.tracer(muzzle, end);
        if (wall) {
          g.effects.impact(end, { x: wall.nx, y: wall.ny, z: wall.nz });
          g.audio.play('impact', end);
        }
        break;
      }
      case 'kill': {
        const meKiller = msg.killerId === this.id;
        const meVictim = msg.victimId === this.id;
        g.hud.addKill(msg.killerName, msg.weapon, msg.victimName, msg.hs, meKiller || meVictim);
        if (meKiller) {
          g.score = msg.kills;
          g.hud.setScores(g.score, g.topOpponentScore());
        }
        const killer = g.remotes.get(msg.killerId);
        if (killer) killer.kills = msg.kills;
        const victim = g.remotes.get(msg.victimId);
        if (victim) { victim.alive = false; victim.deadT = 0; g.audio.play('death', victim.pos); }
        if (meKiller) g.celebrateKill(msg.victimName, victim?.pos, msg.hs);
        break;
      }
      case 'damage':
        if (msg.fromPos) {
          const from = new THREE.Vector3(...msg.fromPos);
          const yawA = Math.atan2(-(from.x - g.player.pos.x), -(from.z - g.player.pos.z));
          g.hud.showDamageFrom(g.player.yaw - yawA);
        } else if (msg.fromId) {
          const from = g.remotes.get(msg.fromId);
          if (from) {
            const yawA = Math.atan2(-(from.pos.x - g.player.pos.x), -(from.pos.z - g.player.pos.z));
            g.hud.showDamageFrom(g.player.yaw - yawA);
          }
        }
        g.setVitals(msg.hp, msg.armor);
        g.audio.play('hit');
        if (msg.push && msg.fromPos) g.knockBack(new THREE.Vector3(...msg.fromPos), msg.push);
        break;
      case 'you_died':
        g.killPlayerRemote(msg.killerName, msg.weapon);
        break;
      case 'respawn':
        g.respawnFromServer(msg);
        break;
      case 'player_respawn': {
        const r = g.remotes.get(msg.id);
        if (r) {
          r.alive = true;
          r.pos.set(msg.x, msg.y, msg.z);
          r.targetPos.set(msg.x, msg.y, msg.z);
          r.group.visible = true;
        }
        break;
      }
      case 'player_hit': {
        const r = g.remotes.get(msg.id);
        if (r) { r.hp = msg.hp; r.armor = msg.armor; r.flashHit(); }
        break;
      }
      case 'you_downed':
        g.goDown(msg.bleedout, !!msg.wind);
        break;
      case 'player_down': {
        const r = g.remotes.get(msg.id);
        if (r) r.down = true;
        break;
      }
      case 'player_revived': {
        if (msg.id === this.id) g.reviveSelf(msg.hp);
        else { const r = g.remotes.get(msg.id); if (r) r.down = false; }
        delete g.reviveProgById[msg.id];
        break;
      }
      case 'revive_progress':
        g.reviveProgById[msg.id] = msg.prog;
        if (msg.id === this.id) g.hud.setReviveSelf(msg.prog);
        break;
      case 'loadout': // zombie co-op: guns, perks and money at the start
        g.takeLoadout(msg);
        break;
      case 'nades':
        g.nades = msg.nades;
        g.hud.refreshNades();
        break;
      case 'zombie_spawn':
        g.zombies.add(msg.zombie, msg.rise);
        if (msg.zombie.type === 'boss') g.bossArrives(msg.zombie.id);
        if (msg.zombie.type === 'titan') { g.zombies.voice(msg.zombie.id, 'titan_roar'); g.shake(0.5); }
        g.zombieState = msg.zombieState || g.zombieState;
        g.updateZombieHud();
        break;
      case 'zombie_hit':
        if (msg.shield) g.blocked(msg.id);
        else g.zombies.flash(msg.id, msg.hp);
        break;
      case 'zombie_kill': {
        const meKiller = msg.killerId === this.id;
        const z = g.zombies.get(msg.id), nuked = msg.weapon === 'nuke';
        if (z) {
          g.effects.poof(z.pos, GOO, ZOMBIE_STYLE[z.type]?.scale ?? 1);
          if (z.type === 'speaker') { g.effects.explosion(z.pos, 1.1); g.audio.play('boss_speaker', z.pos); }
          else if (!nuked) g.audio.play(z.type === 'titan' ? 'titan_crash' : 'poof', z.pos);
        }
        if (meKiller) {
          g.score = msg.kills;
          g.celebrateKill(msg.name, z?.pos, msg.hs);
          g.career.knockout(msg.weapon);
        }
        g.zombies.remove(msg.id);
        if (!nuked) g.hud.addKill(msg.killerName, msg.weapon || 'fall', msg.name || 'Zombie', msg.hs, meKiller);
        g.zombieState = msg.zombieState || g.zombieState;
        g.updateZombieHud();
        break;
      }
      case 'zombie_attack': // the arms go up; the blow lands `windup` seconds later
        g.zombies.get(msg.id)?.strike(msg.windup);
        g.zombies.voice(msg.id, 'zombie_attack');
        if (msg.targetId === this.id && msg.kind === 'claws') g.coach.cue('dodge');
        break;
      case 'acid':
        g.hazards.acid(msg.from, msg.to, msg.dur, msg.hex);
        break;
      case 'boss':
        g.bossAct(msg);
        break;
      case 'trophy':
        g.takeTrophy(msg.gun, msg.level);
        break;
      case 'zap':
        g.effects.bolt(msg.points.map(p => new THREE.Vector3(...p)));
        break;
      case 'hits': // what a blast, a bolt or the Bass Cannon did
        for (const [id, dmg] of msg.list) { const z = g.zombies.get(id); if (z && dmg) g.hud.damageNumber(z, z.pos.clone().setY(z.pos.y + 60 * z.scale), dmg); }
        g.hud.hitMark('');
        break;
      case 'zombie_wave':
        g.zombieState = msg.zombieState;
        g.updateZombieHud();
        g.hud.centerMsg(`WAVE ${g.zombieState.wave} OF ${g.zombieState.waves}`, 2);
        g.audio.play('wave_horn');
        break;
      case 'round_report':
        g.points = msg.points;
        g.hud.setPoints(g.points);
        g.hud.showReport(msg);
        g.career.progress(msg.sum);
        break;
      case 'summary':
        g.career.progress(msg);
        break;
      case 'titan':
        g.titanAct(msg);
        break;
      case 'shockwave': { // someone got back up on their own
        const pos = new THREE.Vector3(...msg.pos);
        g.hazards.wave(pos, msg.radius);
        g.effects.dust(pos, 16);
        g.audio.play('explosion', pos, 1.3);
        break;
      }
      case 'zombie_round_start':
        g.zombieState = msg.zombieState || g.zombieState;
        g.hud.hideReport();
        g.updateZombieHud();
        g.hud.centerMsg(`ROUND ${g.zombieState.round}`, 2);
        if (msg.title) g.hud.banner(msg.title);
        g.audio.play('zombie_round');
        g.arsenal.addMags(ROUND_MAGS);
        g.hud.refreshAmmo();
        g.syncBarricades(msg.barricades || []);
        break;
      case 'zombie_round_clear':
        g.zombieState = msg.zombieState || g.zombieState;
        g.zombies.clear();
        g.updateZombieHud();
        g.hud.centerMsg(`ROUND ${g.zombieState.round} CLEAR`, 2.4);
        break;
      case 'buy_ok':
        g.points = msg.points;
        g.hud.setPoints(g.points);
        g.bought(msg);
        break;
      case 'buy_fail':
        g.points = msg.points;
        g.hud.setPoints(g.points);
        g.audio.play('click');
        g.hud.centerMsg('Not enough cash', 1.2);
        break;
      case 'loot_spawn':
        g.loot.add(msg.loot);
        break;
      case 'loot_taken':
        g.loot.remove(msg.id);
        break;
      case 'power': // something was picked up, by you or for the whole squad
        g.takePower(msg.kind, msg.dur);
        g.setVitals(msg.hp ?? g.hp, msg.armor ?? g.armor);
        if (DROPS[msg.kind]?.squad) g.hud.banner(DROPS[msg.kind].label);
        if (msg.kind === 'nuke') { g.effects.explosion(g.player.pos.clone().addScaledVector(g.player.lookDir().setY(0), 320), 2); g.audio.play('explosion'); }
        break;
      case 'pickup_taken':
        g.pickups.setReady(msg.id, false);
        break;
      case 'pickup_back':
        g.pickups.setReady(msg.id, true);
        break;
      case 'barricade_hp':
        g.setBarricadeHp(msg.id, msg.hp);
        break;
      case 'barricade_down':
        g.setBarricadeHp(msg.id, 0);
        g.audio.play('impact');
        break;
      case 'barricade_up':
        g.setBarricadeHp(msg.id, 1);
        break;
      case 'fx_explode': {
        const pos = new THREE.Vector3(...msg.pos);
        g.effects.explosion(pos, 1.3);
        g.audio.play('explosion', pos);
        break;
      }
      case 'fx_fire': {
        const pos = new THREE.Vector3(...msg.pos);
        g.effects.explosion(pos, 0.8);
        g.audio.play('explosion', pos);
        g.grenades.addFire(pos, msg.dur || 5, false);
        break;
      }
      case 'pong':
        this.ping = Math.round(performance.now() - msg.ts);
        break;
      default:
        break;
    }
  }

  sendState() {
    if (!this.joined) return;
    const p = this.game.player;
    this.send({
      t: 'state',
      x: p.pos.x, y: p.pos.y, z: p.pos.z,
      yaw: p.yaw, pitch: p.pitch,
      hp: this.game.hp, armor: this.game.armor,
      alive: this.game.state !== 'dead',
      weapon: this.game.arsenal.def?.id ?? 'ak',
      ping: this.ping,
      duck: p.ducked,
    });
  }

  sendFire(def, origin, dir, muzzlePos) {
    this.send({
      t: 'fire',
      weapon: def.id,
      origin: [origin.x, origin.y, origin.z],
      dir: [dir.x, dir.y, dir.z],
      muzzle: muzzlePos ? [muzzlePos.x, muzzlePos.y, muzzlePos.z] : null,
    });
  }

  // Hits only say what was struck. The server derives the damage from the shot it belongs to.
  sendHit(targetId, part) {
    this.send({ t: 'hit', targetId, part });
  }

  sendZombieHit(targetId, part) {
    this.send({ t: 'zombie_hit', targetId, part });
  }

  sendMelee(targetId, part, heavy) {
    this.send({ t: 'melee', targetId, part, heavy });
  }

  update(dt) {
    if (!this.joined) return;
    this.stateAcc += dt;
    this.pingAcc += dt;
    if (this.stateAcc >= 0.05) {
      this.stateAcc = 0;
      this.sendState();
      if (this.game.reviving && this.game.reviveTarget) this.send({ t: 'revive', id: this.game.reviveTarget.id });
      if (this.game.repairing && this.game.repairTarget != null) this.send({ t: 'repair', id: this.game.repairTarget });
    }
    if (this.pingAcc >= 2) {
      this.pingAcc = 0;
      this.send({ t: 'ping', ts: performance.now() });
    }
  }

  disconnect() {
    this.ws?.close();
    this.ws = null;
    this.connected = false;
    this.joined = false;
  }
}
