// DUST PROTOCOL — a comic-book FPS: solo and team battles vs bots, online deathmatch, zombie co-op.
// Glues renderer, world, player movement, weapons, bots, HUD and match flow.
import * as THREE from 'three';
import { clamp, lerp, rayAABB, escapeHtml } from './utils.js';
import { AudioSys } from './audio.js';
import { buildWorld } from './world.js';
import { BLOOD, GOO, Effects } from './effects.js';
import { WEAPONS, Arsenal, VIEW_LAYER } from './weapons.js';
import { BotManager } from './bots.js';
import { PlayerController } from './player.js';
import { HUD } from './hud.js';
import { RemotePlayerManager } from './remotePlayers.js';
import { NetworkClient } from './network.js';
import { ZOMBIE_MATERIALS, ZombieManager } from './zombies.js';
import { GrenadeManager } from './grenades.js';
import { LootManager } from './loot.js';
import { PickupManager, POWER_COLOR, POWER_MATERIALS } from './pickups.js';
import { DAMAGE_MUL, DROPS, PICKUPS, SPEED_MUL } from './powerups.js';
import {
  BARRICADE_HP, BARRICADE_RADIUS, DEFAULT_DIFFICULTY, DIFFICULTIES, DROP_MAGS, FORGE, PERKS, SHOP, SHOP_RADIUS, SHOP_Y_TOLERANCE, forgeDamage,
} from './zombieRules.js';
import { MAPS, pickMap } from './maps/index.js';
import { HAZARD_MATERIALS, Hazards } from './hazards.js';
import { Career } from './career.js';
import { Coach } from './coach.js';
import { GRENADE_LOADOUT, MELEE_HEAD_MULT, PLAYER_PART_MULT, ZOMBIE_PART_MULT, bulletDamage } from './weaponStats.js';
import { gunMaterials } from './gunModels.js';
import { WARMUP_MATERIALS } from './characters.js';
import { barricadeMesh, buyStation } from './props.js';
import { InkRenderer } from './toon.js';

const qs = new URLSearchParams(location.search);
const TEST = qs.has('test');
const FREEZE = qs.has('freeze');

const DEFAULTS = {
  sens: 1.0, vol: 0.7, fov: 75,
  xhColor: '#3aff3a', xhSize: 8, xhGap: 5, xhThick: 2, xhDot: false,
  diff: 'normal', bots: 6,
  map: 'random', zombieDiff: DEFAULT_DIFFICULTY, tips: true, quality: 'auto',
};
function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('dustproto') || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

const MATCH_TIME = 600;
const FRAG_LIMIT = 30, TEAM_LIMIT = 50;
// How long after a kill the next one still counts towards a double, triple...
const COMBO_TIME = 4.5, COMBO_NAMES = ['DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'UNSTOPPABLE'];
const STREAK_NAMES = { 5: 'ON FIRE', 10: 'RAMPAGE', 15: 'LEGENDARY', 20: 'ONE-MAN ARMY' };
const KILL_WORDS = ['POW!', 'BAM!', 'WHAM!'];
// Keys the game uses. Ctrl is crouch, so Ctrl+<these> must not reach the browser.
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyB', 'KeyQ', 'KeyF', 'KeyG', 'KeyH', 'KeyE', 'KeyC',
  'KeyX', 'Space', 'Digit1', 'Digit2', 'Digit3', 'Digit4',
]);
const MENU_MUSIC = './assets/audio/Hardwired_Combat.mp3';
const ZOMBIE_MENU_MUSIC = './assets/audio/Weight_of_the_Stone.mp3';
// Our own server says so in the page; anywhere else there are only the modes that need none.
const MULTIPLAYER = document.querySelector('meta[name=multiplayer]')?.content === 'on';
const DEFAULT_MENU_SUB = 'The comic-book browser FPS';
const ZOMBIE_MENU_SUB = 'Rounds, waves and a boss with a beat';
const DEFAULT_MENU_FOOT = [
  'Team Battle: first side to 50 knockouts. Solo: you against everyone, first to 30.',
  ...(MULTIPLAYER ? ['Online: up to 8 players on the same server &middot; share the link with friends.'] : []),
  'Fan-made tribute &middot; three.js &middot; every texture &amp; model is generated in code, sound effects by ElevenLabs.',
].join('<br>');
const ZOMBIE_MENU_FOOT = [
  'Survive round after round. Every round brings more of them, and tougher ones.',
  'Knock them out for cash: guns, armor, perks and upgrades cost money, and so does ammo. Every fifth round a Titan comes, every tenth DJ Rigor.',
].join('<br>');

class Game {
  constructor() {
    this.settings = loadSettings();
    this.zoomScale = 1;
    this.fovKick = 0; // wider view while sliding or boosted
    this.canvas = document.getElementById('c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false }); // see InkRenderer
    this.sharpness = 1; // how much of the full resolution is drawn, see setQuality()
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.ink = new InkRenderer(this.renderer);
    this.setQuality();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, innerWidth / innerHeight, 4, 30000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.audio = new AudioSys();
    this.audio.preload();
    this.audio.setMenuMusic(MENU_MUSIC);
    this.audio.setVolume(this.settings.vol);
    this.world = buildWorld(this.scene);
    this.effects = new Effects(this.scene);
    this.player = new PlayerController(this);
    this.bots = new BotManager(this);
    this.remotes = new RemotePlayerManager(this);
    this.zombies = new ZombieManager(this);
    this.grenades = new GrenadeManager(this);
    this.hazards = new Hazards(this);
    this.coach = new Coach(this);
    this.loot = new LootManager(this);
    this.pickups = new PickupManager(this);
    this.net = new NetworkClient(this);
    this.hud = new HUD(this);
    this.online = false;
    this.matchMode = 'deathmatch';
    this.pendingOnlineMode = 'deathmatch';
    this.menuTheme = 'default';
    this.zombieState = null;
    this.perks = new Set(); // zombie co-op: perks bought, and the level each gun has been forged to
    this.forged = {};
    this.arsenal = new Arsenal(this);
    this.hud.applyCrosshair(this.settings);
    this.hud.refreshAmmo();
    this.career = new Career(this);
    this.arsenal.paint(this.career.paint);
    this.showCareer();

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 8192;

    this.state = 'menu'; // menu | playing | paused | dead | end
    this.time = 0;
    this.timeLeft = MATCH_TIME;
    this.score = 0;
    this.deaths = 0;
    this.hp = 100;
    this.armor = 0;
    this.invulnT = 0;
    this.deathT = 0;
    this.menuYaw = 0;
    this.targetCheckT = 0;
    this.suppressPause = false;
    this.menuOpen = false; // pause menu up; online the match keeps running behind it
    this.nades = { ...GRENADE_LOADOUT };
    this.nadeCd = 0;
    this.points = 0;
    this.teams = null;      // { ct, t } scores in a team battle
    this.offlineMode = 'solo';
    this.boosts = {};       // power-up -> seconds left
    this.combo = 0;         // kills in quick succession
    this.streak = 0;        // kills since the last death
    this.lastKillT = -99;
    const g = this; // the player, as the bots see them
    this.me = {
      isMe: true, team: 'ct', name: 'YOU',
      get pos() { return g.player.pos; },
      get alive() { return g.playerAlive; },
      get speed() { return g.player.speedXZ; },
      get height() { return g.player.height; },
      eyePos: () => this.player.eyePos(),
    };
    this.activeBuySpot = null;
    this.offer = null; // what the station next to you sells
    this.downed = false;
    this.downBleed = 0;
    this.reviveTarget = null;
    this.reviving = false;
    this.reviveProgById = {};
    this.repairTarget = null;
    this.repairing = false;
    this.world.onMapChange = () => this.fitMap();
    this.fitMap();

    this.input = {
      keys: new Set(),
      fireHeld: false, fireClicked: false, altHeld: false, altClicked: false,
      jumpPressed: false, lookDX: 0, lookDY: 0,
    };

    this.bindInput();
    this.bindMenus();
    this.applySettingsToUI();
    document.getElementById('menuFoot').innerHTML = DEFAULT_MENU_FOOT;
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
      this.ink.resize();
    });

    this.scene.traverse(o => { if (o.isLight) o.layers.enable(VIEW_LAYER); });
    this.warmup();
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
    window.__game = this; // debug handle

    if (TEST) {
      this.audio.init = () => {}; // no gesture in test mode
      this.audio.play = () => {};
      this.startMatch(qs.get('test') === 'team' ? 'team' : 'solo');
    }
  }

  // The state to return to when alive: online you can be hit, downed or respawned with the menu up.
  get aliveState() { return this.menuOpen ? 'paused' : 'playing'; }

  // How many pixels are drawn. "Automatic" starts sharp and gives way when the computer cannot keep up.
  setQuality() {
    this.sharpness = { high: 1, medium: 0.72, low: 0.5 }[this.settings.quality] ?? 1;
    this.slow = { t: 0, frames: 0 };
    this.applySharpness();
  }
  applySharpness() {
    this.renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio, 1.75) * this.sharpness));
    this.renderer.setSize(innerWidth, innerHeight);
    this.ink.resize();
  }
  // Counts frames while playing. ms: how long the last one took.
  watchSpeed(ms) {
    if (this.settings.quality !== 'auto' || ms > 250 || document.hidden) return; // was away
    const s = this.slow;
    s.t += ms;
    s.frames++;
    if (s.t < 2500) return;
    const fps = s.frames / s.t * 1000;
    s.t = s.frames = 0;
    if (fps >= 48 || this.sharpness <= 0.4) return;
    this.sharpness = Math.max(0.4, this.sharpness * (fps < 30 ? 0.7 : 0.84));
    this.applySharpness();
  }

  // Draws the world and then, unless told otherwise, the player's weapon on top of it.
  render(weapon = true) {
    this.ink.render(this.scene, this.camera, weapon ? VIEW_LAYER : null, this.settings.fov);
  }

  warmup() {
    this.effects.warmup(() => this.render(), this.camera, [...WARMUP_MATERIALS, ...POWER_MATERIALS, ...HAZARD_MATERIALS, ...ZOMBIE_MATERIALS, ...Object.values(gunMaterials())]);
  }

  setMood(mood) {
    this.world.setMood(mood);
    this.warmup(); // the moods use different lights
  }

  // Whatever belongs to a map besides the map itself.
  fitMap() {
    this.hud.setMap(this.world.map);
    this.pickups.setMap(this.world.map);
    this.buildBuyMarkers();
    this.buildBarricades();
  }

  get zombieMode() { return this.online && this.matchMode === 'zombies'; }
  get maxHp() { return this.perks.has('vigor') ? PERKS.vigor.maxHp : 100; }
  get reloadMul() { return this.perks.has('hands') ? PERKS.hands.reload : 1; }

  setVitals(hp, armor) {
    if (hp === this.hp && armor === this.armor) return;
    this.hp = hp;
    this.armor = armor;
    this.hud.setHealth(hp);
    this.hud.setArmor(armor);
  }

  get playerAlive() { return this.state === 'playing' || this.state === 'paused'; }

  // ---------------- input ----------------
  get lookSens() {
    return 0.0022 * this.settings.sens * (this.zoomScale < 1 ? this.zoomScale * 1.15 : 1);
  }

  bindInput() {
    document.addEventListener('contextmenu', e => e.preventDefault());

    document.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      const inMatch = this.state === 'playing' || this.state === 'dead';
      if (inMatch && (e.ctrlKey || e.metaKey) && GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      const inGame = this.state === 'playing';

      if (this.hud.buyOpen) {
        if (e.code === 'KeyB' || e.code === 'Escape') this.closeBuy();
        else if (/^Digit[1-9]$/.test(e.code)) this.hud.buyKey(e.code.slice(5));
        return;
      }
      if (!inGame) return;

      this.input.keys.add(e.code);
      switch (e.code) {
        case 'Space': this.input.jumpPressed = true; break;
        case 'KeyR': this.arsenal.reload(); break;
        case 'KeyB': this.openBuy(); break;
        case 'KeyQ': this.arsenal.quickSwitch(); break;
        case 'KeyF': this.arsenal.inspect(); break;
        case 'KeyG': this.throwNade('frag'); break;
        case 'KeyH': this.throwNade('molotov'); break;
        case 'KeyE': this.tryBuy(); break;
        case 'Digit1': this.arsenal.switchSlot(1); break;
        case 'Digit2': this.arsenal.switchSlot(2); break;
        case 'Digit3': this.arsenal.switchSlot(3); break;
        case 'Digit4': this.arsenal.switchSlot(4); break;
        case 'KeyX': this.getReady(); break;
        case 'Tab': this.hud.showScoreboard(true); break;
      }
    });
    document.addEventListener('keyup', (e) => {
      this.input.keys.delete(e.code);
      if (e.code === 'Tab') this.hud.showScoreboard(false);
    });

    // Browsers never let a page block Ctrl+W, so at least ask before a crouch-walk closes the tab.
    addEventListener('beforeunload', (e) => {
      if (!TEST && this.state !== 'menu' && this.state !== 'end') e.preventDefault();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      // The browser can drop or refuse the pointer lock at any time; a click takes it back.
      if (!TEST && !document.pointerLockElement && !this.hud.buyOpen &&
          (this.state === 'playing' || this.state === 'dead')) {
        this.lockPointer();
        return;
      }
      if (this.state === 'playing' && (document.pointerLockElement || TEST)) {
        if (e.button === 0) { this.input.fireHeld = true; this.input.fireClicked = true; }
        if (e.button === 2) this.input.altHeld = this.input.altClicked = true;
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.input.fireHeld = false;
      if (e.button === 2) this.input.altHeld = false;
    });
    addEventListener('wheel', (e) => {
      if (this.state === 'playing' && document.pointerLockElement) {
        this.arsenal.cycle(e.deltaY > 0 ? 1 : -1);
      }
    }, { passive: true });

    document.addEventListener('mousemove', (e) => {
      const locked = document.pointerLockElement === this.canvas;
      if ((locked || TEST) && (this.state === 'playing')) {
        this.player.look(e.movementX, e.movementY, this.lookSens);
        this.input.lookDX += e.movementX;
        this.input.lookDY += e.movementY;
      }
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && this.state === 'playing' && !this.hud.buyOpen && !this.suppressPause && !TEST) {
        this.pause();
      }
    });
    addEventListener('blur', () => {
      this.input.keys.clear();
      this.releaseTriggers();
      if (this.state === 'playing' && !TEST) this.pause();
    });
  }

  releaseTriggers() { this.input.fireHeld = this.input.altHeld = false; }

  lockPointer() {
    if (TEST) return;
    this.canvas.requestPointerLock()?.catch?.(() => {});
  }

  // ---------------- menus ----------------
  bindMenus() {
    const $ = (id) => document.getElementById(id);
    const startMenuMusic = () => {
      if (this.state === 'menu') this.audio.startMenuMusic();
    };
    document.addEventListener('pointerdown', startMenuMusic);
    document.addEventListener('keydown', startMenuMusic);

    for (const [id, mode] of [['btnTeam', 'team'], ['btnPlay', 'solo']]) {
      $(id).onclick = () => { this.audio.init(); this.audio.setVolume(this.settings.vol); this.startMatch(mode); };
    }
    $('btnOnline').onclick = () => this.promptOnline('deathmatch');
    $('btnZombies').onclick = () => this.showZombieMenu();
    $('btnZombieStart').onclick = () => this.playAlone();
    $('btnZombieFriends').onclick = () => this.promptOnline('zombies');
    if (!MULTIPLAYER) for (const id of ['btnOnline', 'btnZombieFriends']) $(id).remove(); // a plain website: nothing to connect to
    $('btnZombieBack').onclick = () => this.showDefaultMenu();
    $('btnOnlineCancel').onclick = () => $('onlinePanel').classList.add('hidden');
    $('btnOnlineJoin').onclick = () => this.joinOnline();
    $('onlineName').addEventListener('keydown', (e) => {
      if (e.code === 'Enter') this.joinOnline();
    });
    $('btnHow').onclick = () => $('howPanel').classList.toggle('hidden');
    $('btnSettings').onclick = () => { this.settingsReturn = 'menu'; this.showOverlay('settings'); };
    $('btnCareer').onclick = () => { this.showCareer(); this.showOverlay('careerPanel'); };
    $('btnCareerBack').onclick = () => this.showOverlay('menu');
    $('paints').onclick = (e) => {
      const id = e.target.closest('button')?.dataset.paint;
      if (id) { this.career.choose(id); this.showCareer(); $('paints').querySelector(`[data-paint=${id}]`).focus(); }
    };
    $('btnSettingsBack').onclick = () => this.showOverlay(this.settingsReturn || 'menu');
    $('btnResume').onclick = () => this.resume();
    $('btnPauseSettings').onclick = () => { this.settingsReturn = 'pause'; this.showOverlay('settings'); };
    $('btnQuit').onclick = () => this.toMenu();
    $('btnAgain').onclick = () => {
      this.audio.init();
      if (this.lastMatchWasAlone) this.playAlone();
      else if (this.lastMatchWasOnline) {
        $('onlineName').value = localStorage.getItem('dustproto_name') || $('onlineName').value || 'Player';
        this.pendingOnlineMode = this.matchMode === 'zombies' ? 'zombies' : 'deathmatch';
        this.joinOnline();
      } else {
        this.startMatch(this.offlineMode);
      }
    };
    $('btnEndMenu').onclick = () => this.toMenu();
    this.bindPicker('mapPick', 'map', [['random', { label: 'Random' }], ...Object.entries(MAPS).map(([id, map]) => [id, { label: map.name, blurb: map.blurb }])], (id) => {
      if (this.state === 'menu' && MAPS[id]) { this.world.setMap(id); this.warmup(); }
    });
    this.bindPicker('diffPick', 'zombieDiff', Object.entries(DIFFICULTIES));
  }

  // A row of buttons for one setting: options are [value, { label, blurb }].
  bindPicker(id, key, options, onPick = null) {
    const root = document.getElementById(id), row = root.querySelector('.pick-row'), note = root.querySelector('small');
    const show = () => {
      const value = this.settings[key];
      for (const b of row.children) b.setAttribute('aria-pressed', b.dataset.value === value);
      note.textContent = options.find(([v]) => v === value)?.[1].blurb ?? '';
      this.showBest();
    };
    if (!options.some(([v]) => v === this.settings[key])) this.settings[key] = DEFAULTS[key];
    row.innerHTML = options.map(([v, o]) => `<button type="button" data-value="${v}">${o.label}</button>`).join('');
    row.onclick = (e) => {
      const value = e.target.closest('button')?.dataset.value;
      if (!value) return;
      this.settings[key] = value;
      localStorage.setItem('dustproto', JSON.stringify(this.settings));
      show();
      onPick?.(value);
    };
    show();
  }

  // Best round reached in zombie co-op, by map and difficulty.
  bestRounds() {
    try { return JSON.parse(localStorage.getItem('dustproto_best')) || {}; } catch { return {}; }
  }
  showBest() {
    const all = this.bestRounds(), { map, zombieDiff } = this.settings;
    const best = Math.max(0, ...(MAPS[map] ? [map] : Object.keys(MAPS)).map(id => all[`${id}/${zombieDiff}`] || 0));
    document.getElementById('bestRound').textContent = best ? `Your best: round ${best}` : 'No record yet';
  }

  showCareer() {
    const { career } = this;
    document.getElementById('menuLevel').innerHTML = document.getElementById('careerLevel').innerHTML = career.bar();
    document.getElementById('challenges').innerHTML = career.challenges();
    document.getElementById('paints').innerHTML = career.paints();
  }

  showZombieMenu() {
    this.menuTheme = 'zombies';
    this.setMood('zombie');
    document.getElementById('menu').classList.add('zombie-theme');
    document.getElementById('menuSub').textContent = ZOMBIE_MENU_SUB;
    document.getElementById('menuFoot').innerHTML = ZOMBIE_MENU_FOOT;
    document.getElementById('howPanel').classList.add('hidden');
    this.showBest();
    this.audio.setMenuMusic(ZOMBIE_MENU_MUSIC);
    this.audio.startMenuMusic();
  }

  showDefaultMenu(playMusic = true) {
    this.menuTheme = 'default';
    this.setMood('day');
    document.getElementById('menu').classList.remove('zombie-theme');
    document.getElementById('menuSub').textContent = DEFAULT_MENU_SUB;
    document.getElementById('menuFoot').innerHTML = DEFAULT_MENU_FOOT;
    document.getElementById('howPanel').classList.add('hidden');
    this.audio.setMenuMusic(MENU_MUSIC);
    if (playMusic) this.audio.startMenuMusic();
  }

  showOverlay(name) {
    for (const id of ['menu', 'pause', 'settings', 'careerPanel', 'end']) {
      document.getElementById(id).classList.toggle('hidden', id !== name);
    }
    if (name === 'menu' || name === 'end') this.menuOpen = false;
    if (name === 'menu') this.showCareer();
    if (name === 'pause' && this.state === 'playing') this.state = 'paused';
  }

  hideOverlays() {
    for (const id of ['menu', 'pause', 'settings', 'careerPanel', 'end']) {
      document.getElementById(id).classList.add('hidden');
    }
    this.menuOpen = false;
  }

  applySettingsToUI() {
    const s = this.settings, $ = (id) => document.getElementById(id);
    $('sensRange').value = s.sens; $('sensVal').textContent = s.sens.toFixed(2);
    $('volRange').value = s.vol;
    $('fovRange').value = s.fov; $('fovVal').textContent = s.fov;
    $('diffSel').value = s.diff;
    $('botsRange').value = s.bots; $('botsVal').textContent = s.bots;
    $('xhColor').value = s.xhColor;
    $('xhSize').value = s.xhSize; $('xhGap').value = s.xhGap;
    $('xhThick').value = s.xhThick; $('xhDot').checked = s.xhDot;
    $('tipsOn').checked = s.tips;
    $('qualitySel').value = s.quality;

    const save = () => {
      localStorage.setItem('dustproto', JSON.stringify(s));
      this.hud.applyCrosshair(s);
      this.audio.setVolume(s.vol);
      this.applyFov();
    };
    $('sensRange').oninput = () => { s.sens = +$('sensRange').value; $('sensVal').textContent = s.sens.toFixed(2); save(); };
    $('volRange').oninput = () => { s.vol = +$('volRange').value; save(); };
    $('fovRange').oninput = () => { s.fov = +$('fovRange').value; $('fovVal').textContent = s.fov; save(); };
    $('diffSel').onchange = () => { s.diff = $('diffSel').value; save(); };
    $('botsRange').oninput = () => { s.bots = +$('botsRange').value; $('botsVal').textContent = s.bots; save(); };
    $('xhColor').oninput = () => { s.xhColor = $('xhColor').value; save(); };
    $('xhSize').oninput = () => { s.xhSize = +$('xhSize').value; save(); };
    $('xhGap').oninput = () => { s.xhGap = +$('xhGap').value; save(); };
    $('xhThick').oninput = () => { s.xhThick = +$('xhThick').value; save(); };
    $('xhDot').onchange = () => { s.xhDot = $('xhDot').checked; save(); };
    $('qualitySel').onchange = () => { s.quality = $('qualitySel').value; save(); this.setQuality(); };
    $('tipsOn').onchange = () => { s.tips = $('tipsOn').checked; if (s.tips) this.coach.forget(); save(); }; // back on: from the start
  }

  // ---------------- multiplayer ----------------
  promptOnline(mode = 'deathmatch') {
    this.pendingOnlineMode = mode;
    const panel = document.getElementById('onlinePanel');
    const nameEl = document.getElementById('onlineName');
    const title = panel.querySelector('h2');
    const desc = panel.querySelector('p');
    if (title) title.textContent = mode === 'zombies' ? 'ZOMBIE CO-OP' : 'ONLINE DEATHMATCH';
    if (desc) desc.textContent = mode === 'zombies'
      ? 'Play with friends on this server. Whoever starts the match picks the map and the difficulty.'
      : 'Join the shared server. Open the same URL in another browser tab or send the link to a friend.';
    nameEl.value = localStorage.getItem('dustproto_name') || 'Player';
    panel.classList.remove('hidden');
    nameEl.focus();
    nameEl.select();
  }

  async joinOnline() {
    const name = document.getElementById('onlineName').value.trim().slice(0, 20) || 'Player';
    localStorage.setItem('dustproto_name', name);
    this.lastMatchWasAlone = false;
    document.getElementById('onlineError').textContent = '';
    document.getElementById('onlinePanel').classList.add('hidden');
    document.getElementById('onlineStatus').classList.remove('hidden');
    this.net.onStatus = (t) => { document.getElementById('onlineStatusText').textContent = t; };
    try {
      this.audio.stopMenuMusic();
      this.audio.init();
      this.audio.setVolume(this.settings.vol);
      await this.net.connect(name, this.pendingOnlineMode || 'deathmatch', { map: this.settings.map, difficulty: this.settings.zombieDiff });
      document.getElementById('onlineStatus').classList.add('hidden');
      this.startOnlineMatch();
    } catch (e) {
      document.getElementById('onlineStatus').classList.add('hidden');
      document.getElementById('onlineError').textContent = e.message || 'Could not connect';
      document.getElementById('onlinePanel').classList.remove('hidden');
      this.audio.startMenuMusic();
    }
  }

  // Zombie Co-op on your own. It runs in this browser, so it works without a server, and can be paused.
  async playAlone() {
    const status = document.getElementById('onlineStatus');
    this.net.onStatus = (t) => { document.getElementById('onlineStatusText').textContent = t; };
    this.net.setStatus('Waking the dead…');
    status.classList.remove('hidden');
    this.audio.stopMenuMusic();
    this.audio.init();
    this.audio.setVolume(this.settings.vol);
    this.lockPointer(); // now, while the click still counts
    await new Promise(done => setTimeout(done, 60)); // let the message show: finding the routes takes a moment
    await this.net.connect(localStorage.getItem('dustproto_name') || 'Player', 'zombies', { map: this.settings.map, difficulty: this.settings.zombieDiff }, true);
    status.classList.add('hidden');
    this.lastMatchWasAlone = true;
    this.startOnlineMatch();
  }

  disconnectOnline(msg) {
    this.online = false;
    this.matchMode = 'deathmatch';
    this.net.disconnect();
    this.remotes.clear();
    this.zombies.clear();
    this.toMenu();
    if (msg) this.hud.centerMsg(msg, 3);
  }

  startOnlineMatch() {
    if (this.net.mode === 'zombies') {
      this.startZombieOnlineMatch();
      return;
    }
    this.online = true;
    this.lastMatchWasOnline = true;
    this.matchMode = 'deathmatch';
    this.setMood('day');
    this.resetFight();
    this.pickups.setActive(true);
    this.pickups.syncTaken(this.net.takenPickups);
    this.audio.stopMenuMusic();
    this.hideOverlays();
    this.state = 'playing';
    this.score = 0;
    this.deaths = 0;
    this.timeLeft = MATCH_TIME;
    this.hp = 100;
    this.armor = 100;
    this.arsenal.giveDefaultLoadout();
    if (this.net.selfState) {
      this.applyServerPlayerState(this.net.selfState);
    } else {
      this.player.respawn(this.world.spawns[1].clone());
      this.player.yaw = Math.PI;
      this.player.pitch = 0;
    }
    this.bots.spawnAll(0, this.settings.diff);
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.hud.setTimer(this.timeLeft);
    this.hud.setScores(0, 0);
    this.hud.setOnlineMode(true);
    this.hud.hideDeath();
    this.hud.setBuyOpen(false);
    this.refillNades();
    this.setBuyMarkers(false);
    document.getElementById('hud').classList.remove('hidden');
    this.hud.centerMsg('ONLINE DEATHMATCH', 2);
    this.lockPointer();
  }

  startZombieOnlineMatch() {
    this.online = true;
    this.lastMatchWasOnline = true;
    this.matchMode = 'zombies';
    this.career.begin();
    this.setMood('zombie');
    this.resetFight();
    this.pickups.setActive(false);
    this.audio.stopMenuMusic();
    this.hideOverlays();
    this.state = 'playing';
    this.score = this.net.selfState?.kills ?? 0;
    this.deaths = this.net.selfState?.deaths ?? 0;
    this.timeLeft = 0;
    this.hp = 100;
    this.armor = 0;
    this.arsenal.giveDefaultLoadout(); // the server sends the real one when the match starts
    if (this.net.selfState) {
      this.applyServerPlayerState(this.net.selfState);
    } else {
      this.player.respawn(this.world.spawns[1].clone());
      this.player.yaw = Math.PI;
      this.player.pitch = 0;
    }
    this.bots.spawnAll(0, this.settings.diff);
    this.zombies.syncAll([]);
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.hud.setOnlineMode(true, 'zombies');
    this.updateZombieHud();
    this.hud.hideDeath();
    this.hud.setBuyOpen(false);
    this.refillNades();
    this.setBuyMarkers(true);
    document.getElementById('hud').classList.remove('hidden');
    this.hud.centerMsg('ZOMBIE CO-OP', 2);
    this.lockPointer();
  }

  // Forget the previous match: team scores, power-ups, streaks.
  resetFight() {
    this.teams = null;
    this.boosts = {};
    this.combo = this.streak = 0;
    this.lastKillT = -99;
    this.perks.clear();
    this.forged = {};
    this.hazards.clear();
    this.coach.clear();
    this.audio.stopBeat();
    this.hud.hideReport();
    this.shakeV = 0;
    this.hud.setPerks();
    this.hud.setBoss(null);
    this.hud.clearFight();
  }

  takeLoadout({ guns, perks, forged, nades, hp, armor, points }) {
    this.perks = new Set(perks);
    this.forged = forged;
    this.nades = nades;
    this.points = points;
    this.arsenal.giveDefaultLoadout();
    for (const id of guns) this.arsenal.give(id, true);
    this.arsenal.equip(guns.at(-1), true);
    this.setVitals(hp, armor);
    this.hud.setHealth(hp);
    this.hud.setPoints(points);
    this.hud.setPerks();
    this.hud.refreshNades();
    this.hud.refreshAmmo();
  }

  updateZombieHud() {
    if (this.matchMode !== 'zombies') return;
    const zs = this.zombieState || { round: 0, phase: 'joining', remaining: 0, nextRoundIn: 0 };
    const roundLabel = zs.phase === 'intermission'
      ? `NEXT ${Math.ceil(zs.nextRoundIn || 0)}`
      : `R${zs.round || 1}${zs.waves > 1 ? ` ${zs.wave}/${zs.waves}` : ''}`;
    this.hud.setTimer(roundLabel);
    this.hud.setScores(this.score, zs.remaining ?? this.zombies.zombies.size);
    this.hud.setBoss(this.zombies.bosses());
  }

  // ---------------- DJ Rigor ----------------
  bossArrives(id) {
    this.zombies.voice(id, 'boss_roar');
    this.audio.startBeat();
    this.shake(0.7);
  }
  // The announcements are the attack itself: rings and spotlights show where not to be.
  bossAct({ id, act, dur, pos, stage }) {
    const z = this.zombies.get(id), at = pos ? new THREE.Vector3(...pos) : z?.pos.clone();
    if (!at) return;
    const over = at.clone().setY(at.y + 165);
    if (act === 'drop') { z?.strike(dur); this.zombies.voice(id, 'boss_windup'); }
    else if (act === 'ring') {
      this.hazards.bassRing(at);
      this.effects.word('WUB!', over, '#ff5fd0', 110);
      this.audio.play('boss_ring', at);
      this.shake(0.35 * Math.max(0, 1 - at.distanceTo(this.player.pos) / 1200));
    } else if (act === 'spot') this.hazards.spotlight(at, dur);
    else if (act === 'crowd') { this.effects.word('ENCORE!', over, '#ffd23a', 120); this.audio.play('wave_horn', at); }
    else if (act === 'shield') { this.hud.banner(stage === 1 ? 'SMASH THE SPEAKERS!' : 'THE SPEAKERS AGAIN!'); this.zombies.voice(id, 'boss_roar'); }
    else if (act === 'open') { if (z) z.dazeT = dur; this.hud.banner('NOW! SHOOT HIM!'); this.audio.play('titan_crash', at); }
    else if (act === 'end') {
      this.audio.stopBeat();
      this.audio.play('boss_end', at);
      this.effects.explosion(at, 2);
      for (const c of [0xff5fd0, 0xffd02e, 0x7de8ff]) this.effects.pop(at, c);
      this.hud.banner('SHOW IS OVER!');
      this.shake(0.8);
    }
  }
  // Shots at him while his speakers stand.
  blocked(id) {
    const z = this.zombies.get(id);
    if (!z || this.time < (this.blockedT ?? 0)) return;
    this.blockedT = this.time + 0.5;
    this.effects.word('BLOCKED!', z.pos.clone().setY(z.pos.y + 150), '#ff5fd0', 70);
  }
  // His cannon, the first time; later on it gets stronger.
  takeTrophy(gun, level) {
    if (this.arsenal.owned[gun]) { this.forged[gun] = level; this.arsenal.refillWeapon(gun); }
    else this.arsenal.give(gun);
    const { name } = WEAPONS[gun];
    this.hud.powerNote(level ? `${name} x${FORGE[level - 1].damage}` : `${name}! Press 4`, 0xff5fd0);
    this.hud.refreshAmmo();
    this.audio.play('power');
  }

  // Between rounds: no need to wait for the clock.
  getReady() {
    if (this.state !== 'playing' || !this.zombieMode || this.zombieState?.phase !== 'intermission' || !this.zombieState.round) return;
    this.net.send({ t: 'ready' });
    this.hud.readyReport();
  }

  // A Titan announces what it is about to do, does it, or runs into a wall.
  titanAct({ id, act, dur, radius, pos }) {
    const z = this.zombies.get(id), at = pos ? new THREE.Vector3(...pos) : z?.pos;
    if (!at) return;
    const near = Math.max(0, 1 - at.distanceTo(this.player.pos) / 900);
    if (act === 'slam') { this.hazards.slam(at, radius, dur); z?.strike(dur); this.zombies.voice(id, 'titan_windup'); }
    else if (act === 'aim' && z) { this.hazards.charge(z, dur); z.strike(dur); this.zombies.voice(id, 'titan_charge'); }
    else if (act === 'boom') {
      this.hazards.wave(at, radius);
      this.effects.dust(at, 18);
      this.effects.word('SLAM!', at.clone().setY(at.y + 120), '#ff5a36', 110);
      this.audio.play('titan_slam', at);
      this.shake(near);
    } else if (act === 'crash') {
      if (z) z.dazeT = dur;
      this.effects.dust(at, 12);
      this.effects.word('CRASH!', at.clone().setY(at.y + 150), '#ffd23a', 100);
      this.audio.play('titan_crash', at);
      this.shake(near * 0.6);
    }
  }

  shake(v) { this.shakeV = Math.max(this.shakeV || 0, v); }

  // A heavy blow throws the player away from where it came from.
  knockBack(from, push) {
    const d = this.player.pos.clone().sub(from).setY(0).normalize();
    this.player.vel.addScaledVector(d, push);
    this.player.vel.y = Math.max(this.player.vel.y, push * 0.45);
    this.player.onGround = false;
    this.shake(0.8);
  }

  applyServerPlayerState(data) {
    if (!data) return;
    const x = Number.isFinite(data.x) ? data.x : this.player.pos.x;
    const y = Number.isFinite(data.y) ? data.y : this.player.pos.y;
    const z = Number.isFinite(data.z) ? data.z : this.player.pos.z;
    this.player.respawn(new THREE.Vector3(x, y, z));
    if (Number.isFinite(data.yaw)) this.player.yaw = data.yaw;
    if (Number.isFinite(data.pitch)) this.player.pitch = data.pitch;
    if (Number.isFinite(data.hp)) this.hp = data.hp;
    if (Number.isFinite(data.armor)) this.armor = data.armor;
    this.player.dead = data.alive === false;
    if (this.player.dead) this.state = 'dead';
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
  }

  endOnlineMatch(board) {
    this.state = 'end';
    this.downed = false;
    this.hud.hideDeath();
    this.hud.hideDowned();
    this.hud.setBoss(null);
    this.audio.stopBeat();
    this.suppressPause = true;
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => { this.suppressPause = false; }, 100);
    const me = board.find(r => r.id === this.net.id) || { kills: this.score, deaths: this.deaths };
    const top = board[0];
    if (this.net.mode === 'zombies' || this.matchMode === 'zombies') {
      this.audio.play('lose');
      document.getElementById('endTitle').textContent = 'OVERRUN';
      const { round = 0, difficulty = DEFAULT_DIFFICULTY } = this.zombieState ?? {}, all = this.bestRounds(), key = `${this.world.map.id}/${difficulty}`;
      const record = round > (all[key] || 0);
      if (record) localStorage.setItem('dustproto_best', JSON.stringify({ ...all, [key]: round }));
      document.getElementById('endSub').textContent =
        `${this.world.map.name}, ${DIFFICULTIES[difficulty].label}: you made it to round ${round}. ${record ? 'New record!' : `Your best is round ${all[key] ?? 0}.`} Score: ${me.kills}.`;
    } else {
      const won = me.kills >= (top?.kills ?? 0) && (top?.id === this.net.id || me.kills > (top?.kills ?? 0));
      this.audio.play(won ? 'win' : 'lose');
      document.getElementById('endTitle').textContent = won ? 'VICTORY' : 'MATCH OVER';
      document.getElementById('endSub').textContent = won
        ? `You topped the board with ${me.kills} kills.`
        : `${top?.name ?? 'Someone'} finished with ${top?.kills ?? 0} kills — you had ${me.kills}.`;
    }
    document.getElementById('endBoard').innerHTML = this.hud.rowsHtml(board.map(r => ({
      name: r.name, k: r.kills, d: r.deaths, ping: r.ping, you: r.id === this.net.id,
    })));
    document.getElementById('endCareer').innerHTML = this.matchMode === 'zombies' ? this.career.summary() : '';
    this.pickups.setActive(false);
    this.grenades.clear();
    this.hazards.clear();
    this.loot.clear();
    this.downed = false;
    this.hud.hideDowned();
    document.getElementById('hud').classList.add('hidden');
    this.showOverlay('end');
    this.online = false;
    this.net.disconnect();
    this.remotes.clear();
    this.zombies.clear();
  }

  killPlayerRemote(killerName, weaponId) {
    this.downed = false;
    this.hud.hideDowned();
    this.deaths++;
    this.boosts = {};
    this.combo = this.streak = 0;
    this.state = 'dead';
    this.deathT = this.matchMode === 'zombies' ? 999 : 3.2;
    this.audio.play('death');
    this.releaseTriggers();
    this.hud.addKill(killerName, weaponId || 'ak', 'YOU', false, true);
    this.hud.showDeath(killerName, weaponId);
    if (this.matchMode === 'zombies') this.hud.setDeathTimer('Respawning next round...');
    this.showScores();
    this.player.dead = true;
  }

  // Co-op down state: you crawl and can still fire, bleeding out until a teammate revives you.
  // With a Second Wind you get up by yourself instead.
  goDown(bleedout, wind) {
    this.downed = true;
    this.downBleed = this.downTime = bleedout || 32;
    this.downWind = wind;
    if (wind) { this.perks.delete('wind'); this.hud.setPerks(); }
    this.state = this.aliveState;
    this.player.dead = false;
    this.releaseTriggers();
    this.hp = Math.max(1, this.hp);
    this.audio.play('hit');
    this.hud.hideDeath();
    this.hud.showDowned(wind);
  }

  reviveSelf(hp) {
    this.downed = false;
    this.downBleed = 0;
    this.hp = hp || 55;
    this.invulnT = 1.0;
    this.hud.setHealth(this.hp);
    this.hud.hideDowned();
    this.hud.centerMsg('BACK IN IT!', 1.4);
    this.audio.play('buy');
  }

  respawnFromServer({ x, y, z, hp = 100, armor = 100, zombie = false }) {
    this.downed = false;
    this.hud.hideDowned();
    this.player.respawn(new THREE.Vector3(x, y, z));
    this.hp = hp;
    this.armor = armor;
    this.invulnT = 0.8;
    if (zombie) this.arsenal.addMags(1);
    else { this.arsenal.refillAll(); this.refillNades(); }
    this.arsenal.equip(this.arsenal.slotWeapon(1) || this.arsenal.slotWeapon(2), true);
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.hud.hideDeath();
    this.state = this.aliveState;
    this.deathT = 0;
  }

  showScores() {
    if (this.teams) this.hud.setScores(this.teams.ct, this.teams.t);
    else this.hud.setScores(this.score, this.topOpponentScore());
  }

  topOpponentScore() {
    if (this.matchMode === 'zombies') return this.zombieState?.remaining ?? this.zombies.zombies.size;
    if (this.online) {
      return Math.max(this.remotes.topScore(), this.bots.bots.reduce((m, b) => Math.max(m, b.kills), 0));
    }
    return this.bots.bots.reduce((m, b) => Math.max(m, b.kills), 0);
  }

  // ---------------- match flow ----------------
  // Offline: 'solo' (everyone is after you) or 'team' (guards against raiders).
  startMatch(mode = 'solo') {
    const team = mode === 'team';
    this.offlineMode = mode;
    this.online = false;
    this.lastMatchWasOnline = false;
    this.matchMode = 'deathmatch';
    this.setMood('day');
    const { id, variant } = pickMap(this.settings.map);
    this.world.setMap(id, variant);
    this.audio.stopMenuMusic();
    this.remotes.clear();
    this.zombies.clear();
    this.resetFight();
    if (team) this.teams = { ct: 0, t: 0 };
    this.hud.setOnlineMode(false, team ? 'team' : 'deathmatch');
    this.hideOverlays();
    this.state = 'playing';
    this.score = 0;
    this.deaths = 0;
    this.timeLeft = MATCH_TIME;
    this.hp = 100;
    this.armor = 100;
    this.arsenal.giveDefaultLoadout();
    this.player.respawn(this.world.spawns[1].clone());
    this.player.yaw = Math.PI;
    this.player.pitch = 0;
    const side = Math.max(2, Math.ceil((this.settings.bots + 1) / 2)); // players per team
    if (team) this.bots.spawnAll(side * 2 - 1, this.settings.diff, side - 1);
    else this.bots.spawnAll(this.settings.bots, this.settings.diff);
    this.pickups.setActive(true);
    if (FREEZE) {
      // deterministic layout for screenshots
      const b0 = this.bots.bots[0];
      if (b0) { b0.pos.set(70, 1, -700); b0.yaw = b0.targetYaw = 0; }
      const b1 = this.bots.bots[1];
      if (b1) { b1.pos.set(-220, 1, -560); b1.yaw = b1.targetYaw = 0.6; }
      for (const b of this.bots.bots) {
        b.group.position.copy(b.pos);
        b.group.rotation.y = b.yaw;
      }
    }
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.hud.setTimer(this.timeLeft);
    this.hud.setScores(0, 0);
    this.hud.hideDeath();
    this.hud.setBuyOpen(false);
    this.refillNades();
    this.setBuyMarkers(false);
    document.getElementById('hud').classList.remove('hidden');
    this.hud.centerMsg(team ? 'TEAM BATTLE' : 'GO GO GO!', 2);
    this.audio.play('go');
    this.lockPointer();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.menuOpen = true;
    this.input.keys.clear();
    this.releaseTriggers();
    this.hud.setBuyOpen(false);
    this.hud.setLockHint(false);
    this.net.pause(true);
    this.showOverlay('pause');
  }

  resume() {
    this.hideOverlays();
    this.net.pause(false);
    this.state = this.player.dead ? 'dead' : 'playing'; // may have died online meanwhile
    this.lockPointer();
  }

  toMenu() {
    if (this.online) {
      this.online = false;
      this.net.disconnect();
      this.remotes.clear();
      this.zombies.clear();
    }
    this.matchMode = 'deathmatch';
    this.grenades.clear();
    this.hazards.clear();
    this.loot.clear();
    this.downed = false;
    this.reviveTarget = null;
    this.repairTarget = null;
    this.repairing = false;
    this.hud.hideDowned();
    this.world.setMap(this.world.map.id);
    this.setBuyMarkers(false);
    this.pickups.setActive(false);
    this.resetFight();
    this.hud.setBuyPrompt(null);
    this.hud.setOnlineMode(false);
    this.state = 'menu';
    this.hud.setBuyOpen(false);
    document.getElementById('hud').classList.add('hidden');
    this.showDefaultMenu(false);
    this.showOverlay('menu');
    this.audio.startMenuMusic();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  endMatch() {
    this.state = 'end';
    this.suppressPause = true;
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => { this.suppressPause = false; }, 100);
    let title, sub;
    if (this.teams) {
      const { ct, t } = this.teams;
      title = ct > t ? 'VICTORY' : ct < t ? 'DEFEAT' : 'DRAW';
      sub = `Blue ${ct} \u2013 ${t} Red. You scored ${this.score}.`;
    } else {
      const topBot = this.topOpponentScore(), won = this.score >= topBot;
      title = won ? 'VICTORY' : 'MATCH OVER';
      sub = won ? `You topped the board with ${this.score} kills.` : `Top bot finished with ${topBot} kills \u2013 you had ${this.score}.`;
    }
    this.audio.play(title === 'VICTORY' ? 'win' : title === 'DRAW' ? 'go' : 'lose');
    document.getElementById('endTitle').textContent = title;
    document.getElementById('endSub').textContent = sub;
    document.getElementById('endBoard').innerHTML = this.hud.boardRows();
    document.getElementById('endCareer').innerHTML = '';
    this.pickups.setActive(false);
    this.grenades.clear();
    this.hazards.clear();
    this.loot.clear();
    this.downed = false;
    this.hud.hideDowned();
    document.getElementById('hud').classList.add('hidden');
    this.showOverlay('end');
  }

  // ---------------- buy ----------------
  openBuy() {
    if (this.state !== 'playing' || this.matchMode === 'zombies') return; // zombie mode buys at stations
    this.hud.setBuyOpen(true);
    this.suppressPause = true;
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => { this.suppressPause = false; }, 100);
  }

  closeBuy() {
    this.hud.setBuyOpen(false);
    this.lockPointer();
  }

  buyItem(id) {
    this.audio.play('buy');
    if (id === 'armor') {
      this.armor = 100;
      this.hud.setArmor(this.armor);
    } else {
      this.arsenal.give(id);
    }
    this.closeBuy();
  }

  // ---------------- grenades ----------------
  throwNade(kind) {
    if (this.state !== 'playing' || this.nadeCd > 0) return;
    if (this.grenades.throw(kind)) this.nadeCd = 0.7;
  }

  refillNades() {
    this.nades = { ...GRENADE_LOADOUT };
    this.hud.refreshNades();
  }

  // ---------------- buy stations (Zombie Co-op) ----------------
  buildBuyMarkers() {
    for (const m of this.buyMarkers ?? []) this.scene.remove(m);
    this.buyMarkers = this.world.map.shops.map((spot) => {
      const m = buyStation(spot, this.world.materials);
      m.visible = this.zombieMode;
      this.scene.add(m);
      return m;
    });
  }

  setBuyMarkers(v) {
    for (const m of this.buyMarkers) m.visible = v;
    this.setBarricadesVisible(v);
  }

  buildBarricades() {
    for (const b of this.barricades?.values() ?? []) this.scene.remove(b.mesh);
    this.barricades = new Map();
    for (const b of this.world.map.barricades) {
      const w = Math.max(14, b.x2 - b.x1), d = Math.max(14, b.z2 - b.z1);
      const mesh = barricadeMesh(w, d, 130, this.world.materials);
      mesh.position.set((b.x1 + b.x2) / 2, 0, (b.z1 + b.z2) / 2);
      mesh.visible = false;
      this.scene.add(mesh);
      this.barricades.set(b.id, { mesh, hp: BARRICADE_HP, max: BARRICADE_HP, cx: (b.x1 + b.x2) / 2, cz: (b.z1 + b.z2) / 2, half: Math.max(w, d) / 2, alongX: w > d });
    }
  }

  setBarricadeHp(id, hp) {
    const b = this.barricades.get(id);
    if (!b) return;
    if (this.repairing && id === this.repairTarget && hp > b.hp) this.coach.did('repair');
    b.hp = hp;
    const k = Math.max(0, hp / b.max);
    b.mesh.userData.setHealth(k);
    b.mesh.visible = this.online && this.matchMode === 'zombies' && hp > 0;
  }

  syncBarricades(list) {
    for (const x of list || []) this.setBarricadeHp(x.id, x.hp);
  }

  setBarricadesVisible(v) {
    for (const b of this.barricades.values()) b.mesh.visible = v && b.hp > 0;
  }

  updateBuyStations() {
    // Reviving a downed teammate takes priority over buy stations.
    this.reviveTarget = null;
    if (this.online && this.matchMode === 'zombies' && this.state === 'playing' && !this.downed) {
      const p = this.player.pos;
      let best = null, bestD = 112;
      for (const r of this.remotes.remotes.values()) {
        if (!r.alive || !r.down) continue;
        if (Math.abs(p.y - r.pos.y) > 130) continue;
        const d = Math.hypot(p.x - r.pos.x, p.z - r.pos.z);
        if (d < bestD) { bestD = d; best = r; }
      }
      this.reviveTarget = best;
    }
    if (this.reviveTarget) {
      this.reviving = this.input.keys.has('KeyE');
      this.activeBuySpot = null;
      const prog = Math.round((this.reviveProgById[this.reviveTarget.id] || 0) * 100);
      this.hud.setBuyPrompt(`Hold [E] to revive ${this.reviveTarget.name}${this.reviving ? `  ${prog}%` : ''}`, true);
      return;
    }
    this.reviving = false;
    if (!this.online || this.matchMode !== 'zombies' || this.state !== 'playing' || this.downed) {
      this.repairTarget = null; this.repairing = false;
      if (this.activeBuySpot) { this.activeBuySpot = null; this.hud.setBuyPrompt(null); }
      return;
    }
    const p = this.player.pos;
    // Repair a damaged barricade (priority over buying).
    let rbId = null, rbB = null, rbD = BARRICADE_RADIUS + 35;
    if (Math.abs(p.y) < 150) {
      for (const [id, b] of this.barricades) {
        if (b.hp >= b.max) continue;
        const d = Math.hypot(p.x - b.cx, p.z - b.cz) - Math.max(0, b.half - 60);
        if (d < rbD) { rbD = d; rbId = id; rbB = b; }
      }
    }
    if (rbB) {
      this.repairTarget = rbId;
      this.repairing = this.input.keys.has('KeyE');
      this.activeBuySpot = null;
      this.hud.setBuyPrompt(`Hold [E] to repair barricade — ${Math.round((rbB.hp / rbB.max) * 100)}%`, true);
      return;
    }
    this.repairTarget = null;
    this.repairing = false;
    let best = null, bestD = SHOP_RADIUS;
    for (const s of this.world.map.shops) {
      if (Math.abs(p.y - s[2]) > SHOP_Y_TOLERANCE) continue;
      const d = Math.hypot(p.x - s[1], p.z - s[3]);
      if (d < bestD) { bestD = d; best = s[0]; }
    }
    this.activeBuySpot = best;
    this.offer = best ? this.offerOf(best) : null;
    const { offer } = this;
    if (offer) this.hud.setBuyPrompt(offer.price ? `[E] ${offer.text} \u2014 $${offer.price}` : offer.text, offer.price ? this.points >= offer.price : false);
    else this.hud.setBuyPrompt(null);
  }

  // What a station would sell you now: { text, price, ammo }. No price: nothing more to get there.
  offerOf(id) {
    const ware = SHOP[id];
    if (ware.kind === 'gun' && this.arsenal.owned[id]) return { text: `${ware.label} ammo`, price: ware.refill, ammo: true };
    if (ware.kind === 'perk' && this.perks.has(id)) return { text: `${PERKS[id].label}: you have it` };
    if (ware.kind === 'armor' && this.armor >= 100) return { text: 'Your armor is fine' };
    if (ware.kind === 'forge') {
      const gun = this.arsenal.def, next = FORGE[this.forged[gun.id] ?? 0];
      if (gun.melee) return { text: 'Hold the gun you want to upgrade' };
      return next ? { text: `Upgrade ${gun.name} to x${next.damage} damage`, price: next.price } : { text: `${gun.name} is as good as it gets` };
    }
    return { text: ware.label, price: ware.price };
  }

  // Is there something to buy at this station for the money at hand? kind: only if it is that sort of shop.
  canAfford(id, kind = null) {
    if (kind && SHOP[id].kind !== kind) return false;
    const offer = this.offerOf(id);
    return !!offer.price && !(kind === 'gun' && offer.ammo) && this.points >= offer.price;
  }

  tryBuy() {
    if (this.reviveTarget || this.repairTarget != null) return; // E is reviving/repairing
    if (this.state !== 'playing' || !this.zombieMode || this.downed) return;
    if (this.activeBuySpot && this.offer?.price) this.net.send({ t: 'buy', spot: this.activeBuySpot, ammo: !!this.offer.ammo });
  }

  // The server took the money: hand over what was bought.
  bought({ kind, item, refill, level, hp, armor }) {
    const { arsenal, hud } = this;
    this.setVitals(hp, armor);
    if (kind === 'gun' || kind === 'box') {
      if (refill || arsenal.owned[item]) arsenal.refillWeapon(item);
      else arsenal.give(item);
    } else if (kind === 'forge') {
      this.forged[item] = level;
      arsenal.refillWeapon(item);
      this.effects.pop(this.player.pos, 0xff8a1f);
    } else if (kind === 'perk') {
      this.perks.add(item);
      hud.setPerks();
      hud.setHealth(hp);
    }
    hud.refreshAmmo();
    if (!refill) this.coach.did(kind === 'perk' || kind === 'forge' ? 'upgrade' : 'buy');
    this.audio.play(refill ? 'magin' : kind === 'perk' || kind === 'forge' ? 'power' : 'buy');
    const name = WEAPONS[item]?.name;
    hud.centerMsg(refill ? `${name} ammo` : kind === 'perk' ? PERKS[item].label : kind === 'forge' ? `${name} x${FORGE[level - 1].damage}` : kind === 'armor' ? 'FULL ARMOR' : name, 1.5);
  }

  // ---------------- zoom ----------------
  setZoom(scale, scoped) {
    this.zoomScale = scale;
    this.applyFov();
    this.hud.setScope(!!scoped && scale < 1);
  }

  applyFov() {
    this.camera.fov = this.settings.fov * this.zoomScale * (1 + this.fovKick);
    this.camera.updateProjectionMatrix();
  }

  // ---------------- combat ----------------
  // Who a side fights: bots of the other side, and for the raiders also the player.
  foesOf(team) {
    const foes = this.bots.bots.filter(b => b.team !== team);
    if (team === 't') foes.push(this.me);
    return foes;
  }

  shootCandidates(allies = false) {
    const targets = this.world.shootables.concat(this.bots.alivePartMeshes(allies));
    if (this.online && this.matchMode !== 'zombies') targets.push(...this.remotes.alivePartMeshes());
    if (this.online && this.matchMode === 'zombies') targets.push(...this.zombies.alivePartMeshes());
    return targets;
  }

  // The player knocked out a bot. Returns true if that ended the match.
  creditKill(bot, weaponId, hs = false) {
    this.score++;
    bot.spottedT = -99;
    this.hud.addKill('YOU', weaponId, bot.name, hs, true);
    this.celebrateKill(bot.name, bot.pos, hs);
    return this.scoreFor('ct', this.score);
  }

  // A point for a side (team battle) or for its best scorer. Returns true if that ended the match.
  scoreFor(team, personal) {
    if (this.teams) this.teams[team]++;
    this.showScores();
    if (this.online || (this.teams ? this.teams[team] < TEAM_LIMIT : personal < FRAG_LIMIT)) return false;
    this.endMatch();
    return true;
  }

  // Marker, sound, a word in the air, and a banner for kills in quick succession.
  celebrateKill(name, pos, hs = false) {
    const zed = this.matchMode === 'zombies';
    this.combo = this.time - this.lastKillT < (zed ? 2 : COMBO_TIME) ? this.combo + 1 : 1;
    this.lastKillT = this.time;
    this.streak++;
    this.audio.play('kill');
    this.hud.hitMark('kill');
    if (!zed) this.hud.killNote(name, hs);
    if (pos && (!zed || Math.random() < 0.3)) {
      const word = hs ? 'BONK!' : zed ? 'SPLAT!' : KILL_WORDS[Math.floor(Math.random() * KILL_WORDS.length)];
      this.effects.word(word, pos.clone().setY(pos.y + 88), hs ? '#ff5a36' : zed ? '#7ddc3c' : '#ffc92e', 58);
    }
    const banner = zed
      ? (this.combo >= 5 && this.combo % 5 === 0 ? `COMBO x${this.combo}` : null)
      : STREAK_NAMES[this.streak] ?? (this.combo > 1 ? COMBO_NAMES[Math.min(this.combo, 5) - 2] : null);
    if (banner) { this.hud.banner(banner); this.audio.play('streak'); }
  }

  // Everything that tells the player a hit landed. foe: a bot, an online player or a zombie.
  showHit(foe, point, dir, dmg, hs) {
    this.effects.blood(point, dir, foe.type ? GOO : BLOOD);
    this.hud.hitMark(hs ? 'head' : '');
    this.hud.damageNumber(foe, point, dmg, hs);
  }

  // Extra damage from power-ups. Online the server decides; this is then only what gets shown.
  boosted(dmg, foe, weapon = 'knife') {
    if (foe.type) dmg *= forgeDamage(this.forged[weapon]);
    if (foe.type && this.boosts.insta) return ['titan', 'boss', 'speaker'].includes(foe.type) ? dmg * 3 : Math.max(dmg, foe.hp);
    return this.boosts.damage ? dmg * DAMAGE_MUL : dmg;
  }

  // A power-up takes effect. Online the server has already done its part.
  takePower(kind, dur = (PICKUPS[kind] ?? DROPS[kind]).dur) {
    const def = PICKUPS[kind] ?? DROPS[kind];
    if (kind === 'health') this.hp = Math.min(this.maxHp, this.hp + def.amount);
    else if (kind === 'armor') this.armor = 100;
    else if (kind === 'ammo') this.arsenal.addMags(DROP_MAGS, this.arsenal.def.melee ? null : this.arsenal.def.id);
    else if (kind === 'maxammo') this.arsenal.refillAll();
    else if (dur) this.boosts[kind] = dur;
    if (kind === 'maxammo') this.refillNades();
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.audio.play(kind === 'ammo' ? 'magin' : 'power');
    this.hud.powerNote(def.label, POWER_COLOR[kind]);
  }

  fireBullet(def, origin, dir, muzzlePos, showTracer = true) {
    this.raycaster.set(origin, dir);
    const hits = this.raycaster.intersectObjects(this.shootCandidates(), false);
    const hit = hits[0];
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, def.pellets ? 900 : 4000);
    if (def.bolt) this.effects.bolt([muzzlePos, end], true);
    else if (showTracer) this.effects.tracer(muzzlePos || origin, end);

    if (!hit) return;
    const ud = hit.object.userData, foe = ud.bot || ud.remote || ud.zombie;
    if (foe?.shield) {
      this.blocked(foe.id);
      this.audio.play('impact', hit.point);
    } else if (foe) {
      const hs = ud.part === 'head';
      const dmg = this.boosted(bulletDamage(def, (ud.zombie ? ZOMBIE_PART_MULT : PLAYER_PART_MULT)[ud.part], hit.distance), foe, def.id);
      this.audio.play(hs ? 'dink' : 'hit');
      this.showHit(foe, hit.point, dir, dmg, hs);
      if (ud.bot) {
        if (this.bots.applyDamage(foe, dmg)) this.creditKill(foe, def.id, hs);
      } else {
        foe.flashHit();
        if (ud.zombie) this.net.sendZombieHit(foe.id, ud.part);
        else this.net.sendHit(foe.id, ud.part);
      }
    } else {
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      this.effects.impact(hit.point, n);
      this.audio.play('impact', hit.point);
    }
  }

  meleeAttack(heavy) {
    const origin = this.player.eyePos();
    const dir = this.player.lookDir();
    this.raycaster.set(origin, dir);
    const prevFar = this.raycaster.far;
    this.raycaster.far = 90;
    const hit = this.raycaster.intersectObjects(this.shootCandidates(), false)[0];
    this.raycaster.far = prevFar;
    if (!hit) return;
    const ud = hit.object.userData, foe = ud.bot || ud.remote || ud.zombie;
    if (foe) {
      const hs = ud.part === 'head', headMul = MELEE_HEAD_MULT[ud.zombie ? 'zombie' : 'player'];
      const dmg = this.boosted((heavy ? WEAPONS.knife.heavyDmg : WEAPONS.knife.dmg) * (hs ? headMul : 1), foe);
      this.audio.play('knife_hit');
      this.showHit(foe, hit.point, dir, dmg, hs);
      if (ud.bot) {
        if (this.bots.applyDamage(foe, dmg)) this.creditKill(foe, 'knife');
      } else {
        foe.flashHit();
        this.net.sendMelee(foe.id, ud.part, heavy);
      }
    } else {
      this.audio.play('knife_wall');
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      this.effects.impact(hit.point, n);
    }
  }

  // A bot fires: each pellet hits the first foe in its way, unless a wall comes first.
  botShoot(bot, origin, dirN) {
    const def = bot.def;
    this.audio.play('shot_' + def.id, origin);
    this.effects.muzzleFlash(origin, def.pellets ? 1.2 : 0.8);

    const pellets = def.pellets || 1;
    const spread = def.pelletSpread ?? 0;
    const maxRange = pellets > 1 ? 900 : 4096;
    const foes = this.foesOf(bot.team).filter(f => f.alive && !(f.isMe && this.invulnT > 0));
    const wounds = new Map(); // foe -> { dmg, hs, point, dir }
    let end = null, wallHit = null, nearMiss = false;

    for (let i = 0; i < pellets; i++) {
      const dir = dirN.clone();
      if (spread > 0) {
        dir.x += (Math.random() * 2 - 1) * spread;
        dir.y += (Math.random() * 2 - 1) * spread;
        dir.z += (Math.random() * 2 - 1) * spread;
        dir.normalize();
      }

      const wall = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxRange);
      let t = wall ? wall.t : maxRange, victim = null;
      for (const f of foes) {
        const p = f.pos;
        const body = { minX: p.x - 16, minY: p.y, minZ: p.z - 16, maxX: p.x + 16, maxY: p.y + f.height, maxZ: p.z + 16 };
        const hit = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, body, t);
        if (hit) { t = hit.t; victim = f; }
      }
      if (victim) {
        const w = wounds.get(victim) ?? wounds.set(victim, { dmg: 0, hs: false, point: null, dir }).get(victim);
        const hs = Math.random() < (pellets > 1 ? 0.04 : 0.10);
        w.dmg += def.dmg * Math.pow(def.rangeMod, t / 500) * (hs ? 2.1 : 1);
        w.hs ||= hs;
        w.point = origin.clone().addScaledVector(dir, t);
      }

      if (i === 0) {
        end = origin.clone().addScaledVector(dir, t);
        this.effects.tracer(origin, end);
        wallHit = victim ? null : wall;
        const toP = this.player.eyePos().sub(origin);
        const along = toP.dot(dir);
        if (bot.team === 't' && along > 0 && along < t && toP.addScaledVector(dir, -along).length() < 70) nearMiss = true;
      }
    }

    for (const [foe, w] of wounds) {
      this.effects.blood(w.point, w.dir);
      if (foe.isMe) this.damagePlayer(w.dmg, bot.pos, bot, w.hs ? 'head' : 'body', def.armorPen ?? 0.6);
      else if (this.bots.applyDamage(foe, w.dmg, bot)) {
        bot.kills++;
        this.hud.addKill(bot.name, bot.weaponId, foe.name, w.hs, false, bot.team);
        if (this.scoreFor(bot.team, bot.kills)) return;
      }
    }
    if (!wounds.size && wallHit) {
      this.effects.impact(end, { x: wallHit.nx, y: wallHit.ny, z: wallHit.nz });
      this.audio.play('impact', end);
    }
    if (nearMiss && !wounds.has(this.me)) this.audio.play('whiz');
  }

  damagePlayer(dmg, fromPos, attacker, kind = 'body', armorPen = 0.6) {
    if (!this.playerAlive || this.invulnT > 0) return;
    let hDmg = dmg;
    if (kind !== 'fall' && this.armor > 0) {
      hDmg = dmg * armorPen;
      const aDmg = (dmg - hDmg) * 0.5;
      if (aDmg > this.armor) { hDmg += (aDmg - this.armor); this.armor = 0; }
      else this.armor -= aDmg;
      if (kind === 'head') this.audio.play('dink');
    }
    this.hp -= hDmg;
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.audio.play('hit');
    if (fromPos && attacker) {
      const yawA = Math.atan2(-(fromPos.x - this.player.pos.x), -(fromPos.z - this.player.pos.z));
      this.hud.showDamageFrom(this.player.yaw - yawA);
    } else {
      this.hud.showDamageFrom(Math.PI); // fall: from below/behind
    }
    if (this.hp <= 0) this.killPlayer(attacker, kind);
  }

  killPlayer(attacker, kind) {
    this.deaths++;
    this.boosts = {};
    this.combo = this.streak = 0;
    this.state = 'dead';
    this.deathT = 3.2;
    this.audio.play('death');
    this.releaseTriggers();
    if (attacker) {
      attacker.kills++;
      this.hud.addKill(attacker.name, attacker.weaponId, 'YOU', kind === 'head', true, 't');
      this.hud.showDeath(attacker.name, attacker.weaponId);
      if (this.scoreFor('t', attacker.kills)) return;
    } else {
      this.hud.addKill('Gravity', 'fall', 'YOU', false, true);
      this.hud.showDeath('gravity', null);
    }
    this.player.dead = true;
  }

  respawnPlayer() {
    // farthest spawn from living foes, no line of sight if possible
    const alive = this.foesOf('ct').filter(b => b.alive);
    const scored = this.world.spawns.map(s => {
      let minD = Infinity, seen = false;
      for (const b of alive) {
        minD = Math.min(minD, b.pos.distanceTo(s));
        if (this.world.losClear({ x: s.x, y: s.y, z: s.z }, { x: b.pos.x, y: b.pos.y, z: b.pos.z }, 60)) seen = true;
      }
      return { s, score: minD + (seen ? 0 : 1500) };
    }).sort((a, b) => b.score - a.score);
    this.player.respawn(scored[0].s.clone());
    this.hp = 100;
    this.armor = 100;
    this.invulnT = 0.8;
    this.arsenal.refillAll();
    this.refillNades();
    this.arsenal.equip(this.arsenal.slotWeapon(1) || this.arsenal.slotWeapon(2), true);
    this.hud.setHealth(this.hp);
    this.hud.setArmor(this.armor);
    this.hud.refreshAmmo();
    this.hud.hideDeath();
    this.state = 'playing';
  }

  // ---------------- per-frame ----------------
  frame() {
    const now = performance.now();
    if (this.state === 'playing') this.watchSpeed(now - this.last);
    const dt = clamp((now - this.last) / 1000, 0, 0.05);
    this.last = now;
    this.world.update(dt);

    if (this.state === 'menu' || this.state === 'end') {
      this.menuYaw += dt * 0.07;
      const r = 1050;
      this.camera.position.set(Math.sin(this.menuYaw) * r, 420, Math.cos(this.menuYaw) * r * 0.8 - 100);
      this.camera.lookAt(0, 40, -150);
      this.effects.update(dt, this.camera.position);
      this.render(false);
      return;
    }

    if (this.state === 'paused' && (!this.online || this.net.local)) {
      this.render();
      return;
    }

    // playing or dead (or, online, behind the pause menu — the server doesn't stop for us)
    this.hud.setLockHint(!TEST && !document.pointerLockElement && !this.hud.buyOpen && this.state === 'playing');
    this.time += dt;
    this.invulnT -= dt;
    this.nadeCd -= dt;
    if (!this.online) this.timeLeft -= dt;
    if (this.timeLeft <= 0 && !this.online) { this.endMatch(); return; }
    this.hud.setTimer(this.timeLeft);

    if (this.state === 'dead') {
      if (this.online && this.matchMode === 'zombies') {
        this.hud.setDeathTimer('Respawning next round...');
      } else {
        this.deathT -= dt;
        this.hud.setDeathTimer(this.deathT);
      }
      if (!this.online && this.deathT <= 0) this.respawnPlayer();
    }

    if (this.downed) {
      this.downBleed = Math.max(0, this.downBleed - dt);
      this.input.jumpPressed = false;
      this.hud.setDownedBleed(this.downWind ? this.downTime - this.downBleed : this.downBleed, this.downTime);
    }

    for (const kind in this.boosts) if ((this.boosts[kind] -= dt) <= 0) delete this.boosts[kind];

    this.player.update(dt, this.input, this.downed ? 80 : this.arsenal.moveSpeed() * (this.boosts.speed ? SPEED_MUL : 1) * (this.perks.has('legs') ? PERKS.legs.speed : 1));
    if (this.state === 'playing') {
      this.arsenal.update(dt, this.input);
    }
    if (!FREEZE) this.bots.update(dt);
    if (this.online) {
      this.remotes.update(dt);
      if (this.matchMode === 'zombies') {
        this.zombies.update(dt);
        this.updateZombieHud();
        this.coach.update(dt);
      }
      this.net.update(dt);
    }
    this.effects.update(dt, this.camera.position);
    this.grenades.update(dt);
    this.hazards.update(dt);
    this.loot.update(dt);
    this.pickups.update(dt);

    const kick = this.player.sliding ? 0.09 : this.boosts.speed && this.player.speedXZ > 150 ? 0.06 : 0;
    if (Math.abs(kick - this.fovKick) > 0.0005) {
      this.fovKick = lerp(this.fovKick, kick, Math.min(1, dt * 9));
      this.applyFov();
    }

    // camera from player (+ death roll)
    const eye = this.player.eyePos();
    this.camera.position.copy(eye);
    this.camera.position.y -= this.player.landKick * 4;
    this.slideRoll = lerp(this.slideRoll ?? 0, this.player.sliding ? 0.045 : 0, Math.min(1, dt * 10));
    const roll = this.state === 'dead' ? Math.min(1, (3.2 - this.deathT) * 3) * 0.55 : (this.downed ? 0.13 : this.slideRoll);
    if (this.state === 'dead') this.camera.position.y -= Math.min(1, (3.2 - this.deathT) * 3) * 22;
    else if (this.downed) this.camera.position.y -= 32; // crawling low
    this.camera.rotation.set(
      this.player.pitch + this.player.punchPitch,
      this.player.yaw + this.player.punchYaw,
      roll
    );
    if (this.shakeV > 0) {
      const s = this.shakeV ** 2 * 0.05, w = (n) => Math.sin(this.time * n) * s;
      this.camera.rotation.x += w(67); this.camera.rotation.y += w(53); this.camera.rotation.z += w(41);
      this.shakeV = Math.max(0, this.shakeV - dt * 1.9);
    }

    // audio listener
    this.audio.updateListener(eye, this.player.rightDir());

    // name under crosshair
    this.targetCheckT -= dt;
    if (this.targetCheckT <= 0 && this.state === 'playing') {
      this.targetCheckT = 0.12;
      this.raycaster.set(eye, this.player.lookDir());
      const hit = this.raycaster.intersectObjects(this.shootCandidates(true), false)[0];
      const ud = hit?.object?.userData, who = ud?.bot || ud?.remote || ud?.zombie;
      this.hud.setTarget(who?.name ?? null, who?.team === 'ct' || (!!ud?.remote && this.matchMode === 'zombies'));
    }

    this.updateBuyStations();
    for (const m of this.buyMarkers) m.userData.item.rotation.y += dt * 0.9;
    this.hud.update(dt);

    // consume per-frame input
    this.input.lookDX = 0;
    this.input.lookDY = 0;
    this.input.fireClicked = false;
    this.input.altClicked = false;

    this.render(this.state !== 'dead');
  }

  renderGameToText() {
    const remotes = [...this.remotes.remotes.values()].map(r => ({
      id: r.id,
      name: r.name,
      x: Math.round(r.pos.x),
      y: Math.round(r.pos.y),
      z: Math.round(r.pos.z),
      hp: Math.ceil(r.hp),
      alive: r.alive,
      kills: r.kills,
      deaths: r.deaths,
    }));
    const bots = this.bots.bots.filter(b => b.alive).map(b => ({
      name: b.name,
      team: b.team,
      x: Math.round(b.pos.x),
      y: Math.round(b.pos.y),
      z: Math.round(b.pos.z),
      hp: Math.ceil(b.hp),
      kills: b.kills,
      deaths: b.deaths,
    }));
    const zombies = [...this.zombies.zombies.values()].map(z => ({
      id: z.id,
      type: z.type,
      name: z.name,
      x: Math.round(z.pos.x),
      y: Math.round(z.pos.y),
      z: Math.round(z.pos.z),
      hp: Math.ceil(z.hp),
      maxHp: Math.ceil(z.maxHp),
    }));
    return JSON.stringify({
      coordinateSystem: 'feet position, x right, y up, z forward/back in Source-style world units',
      state: this.state,
      online: this.online,
      matchMode: this.matchMode,
      player: {
        x: Math.round(this.player.pos.x),
        y: Math.round(this.player.pos.y),
        z: Math.round(this.player.pos.z),
        yaw: +this.player.yaw.toFixed(3),
        pitch: +this.player.pitch.toFixed(3),
        hp: Math.ceil(this.hp),
        armor: Math.ceil(this.armor),
        alive: this.state !== 'dead',
      },
      weapon: this.arsenal.def?.id ?? null,
      score: this.score,
      teams: this.teams,
      boosts: this.boosts,
      deaths: this.deaths,
      timeLeft: Math.ceil(this.timeLeft),
      remotes,
      bots,
      zombies,
      zombieState: this.zombieState,
      network: {
        connected: this.net.connected,
        joined: this.net.joined,
        id: this.net.id,
        ping: this.net.ping,
      },
    });
  }

  advanceTime(ms = 1000 / 60) {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) {
      this.last -= 1000 / 60;
      this.frame();
    }
  }
}

// Nobody should be left looking at an empty page.
function start() {
  const loading = document.getElementById('loading');
  try {
    const game = new Game();
    if (matchMedia('(any-pointer: fine)').matches || TEST) loading.classList.add('done');
    else fail('This game needs a keyboard and a mouse. Come back on a computer!');
    return game;
  } catch (err) {
    fail('Your browser could not start 3D graphics (WebGL). Try another browser, or turn on hardware acceleration.');
    throw err;
  }
  function fail(text) {
    loading.classList.add('failed');
    document.getElementById('loadingText').textContent = text;
  }
}
const game = start();
window.render_game_to_text = () => game.renderGameToText();
window.advanceTime = (ms) => game.advanceTime(ms);
