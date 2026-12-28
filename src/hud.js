// In-game UI: crosshair, health/armor/ammo, radar (with CS-style spotting), killfeed, buy menu,
// scoreboard, damage direction, scope, and the feedback for hits, kills and power-ups.
// Styles are in index.html.
import { clamp, fmtTime, escapeHtml } from './utils.js';
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { POWER_COLOR } from './pickups.js';
import { DROPS, PICKUPS } from './powerups.js';
import { FORGE, PERKS, SHOP, SHOP_Y_TOLERANCE } from './zombieRules.js';
import { KIND_COLOR, PERK_COLOR, PERK_SIGN } from './props.js';

const ICONS = {
  ak: '<rect x="2" y="9" width="8" height="5" transform="skewY(8)"/><rect x="8" y="9" width="32" height="5"/><rect x="40" y="10" width="17" height="2.6"/><rect x="44" y="6.5" width="1.6" height="4"/><polygon points="18,14 25,14 21,22 14,22"/><rect x="27" y="14" width="3.4" height="5"/>',
  m4: '<rect x="2" y="10" width="9" height="4"/><rect x="11" y="9" width="26" height="5"/><rect x="13" y="6.8" width="20" height="1.8"/><polygon points="19,14 25,14 23.6,21 17.6,21"/><rect x="27" y="14" width="3.4" height="5"/><rect x="37" y="10.4" width="15" height="2.2"/><rect x="48" y="6.8" width="1.6" height="4"/>',
  awp: '<polygon points="2,9 10,9 10,17 2,19"/><rect x="10" y="10" width="31" height="4.4"/><rect x="17" y="4.6" width="15" height="3.2"/><rect x="18.5" y="7.8" width="2.4" height="2.4"/><rect x="28" y="7.8" width="2.4" height="2.4"/><rect x="41" y="10.8" width="21" height="2"/><polygon points="22,14.4 27,14.4 25.4,20 20.4,20"/><rect x="13" y="14.4" width="3.4" height="5"/>',
  deagle: '<rect x="18" y="6" width="28" height="5.2"/><rect x="44" y="7" width="4" height="3"/><polygon points="36,11 43,11 40,22 33,22"/><rect x="26" y="11" width="9" height="2.4"/>',
  usp: '<rect x="24" y="6.5" width="20" height="4.6"/><rect x="44" y="7.2" width="14" height="3.4"/><polygon points="36,11 43,11 40,21 33,21"/><rect x="28" y="11" width="7" height="2.2"/>',
  knife: '<polygon points="8,14 30,6 34,9.4 12,17"/><polygon points="31,6.8 43,3.4 45.4,6.4 35.4,10.4"/>',
  nova: '<rect x="4" y="10" width="14" height="4.5" rx="0.5"/><rect x="16" y="9.5" width="28" height="5"/><rect x="18" y="14.5" width="4" height="5"/><rect x="44" y="10.5" width="16" height="3"/><rect x="6" y="7" width="8" height="2.5"/>',
  fall: '<polygon points="26,2 38,2 32,14 42,14 22,30 28,16 20,16"/>',
  frag: '<rect x="27" y="3" width="10" height="4"/><rect x="36" y="4" width="3" height="9"/><ellipse cx="32" cy="14.5" rx="8" ry="8"/>',
  molotov: '<rect x="29.5" y="7" width="5" height="5"/><rect x="26" y="11" width="12" height="12" rx="2"/><path d="M32 0c4 3 2 5 1 7h-3c-2-2-1-4 2-7z"/>',
  mp9: '<rect x="10" y="9" width="22" height="6"/><rect x="32" y="10.5" width="11" height="2.6"/><polygon points="16,15 22,15 20,22 14,22"/><rect x="24" y="15" width="3.4" height="6"/><rect x="5" y="9.5" width="6" height="2.4"/>',
  m249: '<rect x="4" y="8.5" width="40" height="6"/><rect x="44" y="10" width="16" height="2.6"/><rect x="18" y="14.5" width="13" height="8"/><polygon points="13,14.5 19,14.5 17,21 11,21"/><rect x="2" y="11" width="6" height="6"/>',
  p90: '<path d="M8 9h34l3 3v4H26l-3 5h-5l1-5h-4l-2 3H8z"/><rect x="45" y="11" width="8" height="3"/><rect x="14" y="6" width="22" height="2.4"/>',
  sawed: '<rect x="20" y="7" width="34" height="3.4"/><rect x="20" y="11" width="34" height="3.4"/><path d="M8 20l8-13h6v8h-4l-6 7z"/><rect x="28" y="15" width="13" height="3.6"/>',
  thumper: '<rect x="36" y="8" width="20" height="7"/><circle cx="29" cy="12" r="8"/><path d="M4 9h18v5h-5l-2 8h-5l1-7H4z"/>',
  zapper: '<path d="M10 8h18l4 2v5h-9l-2 7h-6l1-7h-6z"/><rect x="33" y="7" width="3" height="11"/><rect x="38" y="8" width="3" height="9"/><rect x="43" y="9" width="3" height="7"/><circle cx="51" cy="12.5" r="3.4"/>',
  bass: '<path d="M8 7h28v12h-6l-2 4h-5l1-4H8z"/><path d="M38 9l14-5v18l-14-5z"/><rect x="12" y="2.5" width="20" height="2.6"/><rect x="12" y="3" width="2.4" height="5"/><rect x="29.6" y="3" width="2.4" height="5"/>',
};
const HS_ICON = '<svg viewBox="0 0 24 24" class="hs"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="1.8"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="currentColor" stroke-width="2.2"/></svg>';

export function weaponIcon(id, cls = '') {
  return `<svg viewBox="0 0 64 24" class="wicon ${cls}">${ICONS[id] || ICONS.ak}</svg>`;
}

const ZOMBIE_TIPS = [
  'Raised arms mean a blow is coming. Step back and it misses.',
  'A ring on the ground is where the acid lands. Do not be there.',
  'Lure a Titan into a wall while it charges: it is dazed for a moment.',
  'Jump just before the Titan slams the ground.',
  'Headshots do double damage and pay more.',
  'Stay out of reach for a few seconds and your health comes back.',
  'Repairing a barricade pays, and buys time.',
  'Upgrade the gun you like at the forge. Later zombies are too tough for a plain one.',
  'Keep moving. A corner is a grave.',
  'DJ Rigor comes every tenth round. Jump over his rings, run out of his spotlights.',
  'While DJ Rigor hides, nothing hurts him. Find his three speakers and smash them.',
  'Finish a round without a scratch and you get paid for it.',
];
const DEATH_TIPS = [
  'Counter-strafe: tap the opposite key to stop instantly and shoot accurately.',
  'Aim at head height around corners — one less flick to make.',
  'The first 4-5 bullets are accurate. Burst, reset, burst again.',
  'Pull DOWN (and slightly sideways) while spraying to control the recoil pattern.',
  'Crouching tightens your spray — but makes you an easy header.',
  'Hold SHIFT to walk silently. They hear your steps like you hear theirs.',
  'The AWP is a one-shot kill to the body. Hold angles, not corridors.',
  'Standing still = laser accuracy. Moving = praying.',
  'Crouch while running to slide. You are lower, faster, and harder to hit.',
  'Jump at a crate or a container and keep running at it: you pull yourself up on top.',
  'Hold the right mouse button to aim down the sights: steadier shots, slower feet.',
  'The orange star doubles your damage. It is worth a detour, and a trap.',
  'Slide into a jump to keep the speed.',
];
const MAX_NUMBERS = 14, NUMBER_LIFE = 0.8;
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

// Shops on the radar: a sign each, about 10 px across around the middle.
const RADAR_SCALE = 0.13;                 // world units -> radar px
const SIGN = 14, SIGN_GAP = 17 / RADAR_SCALE; // side of a sign in px, and how far apart they are kept in the world
const SHOP_SIGNS = {
  gun: new Path2D('M-5-3h10v3h-4.4l-1 3.6h-3l1-3.6h-2.6z'),
  armor: new Path2D('M0-4.6l4.2 1.5v2.7c0 2.7-1.8 4.3-4.2 5.4-2.4-1.1-4.2-2.7-4.2-5.4v-2.7z'),
  box: new Path2D('M-3-1.7c0-1.8 1.3-3 3.1-3s3.1 1.1 3.1 2.8c0 2-2.1 2.2-2.1 3.8h-2.2c0-2.4 2-2.6 2-3.8 0-.5-.3-.8-.8-.8s-.9.3-.9 1zM-1.2 3h2.4v2.2h-2.4z'),
  forge: new Path2D('M-5.4-3.4h10.4v2.8h-3v2.2h2v2.4h-7v-2.4h2v-2.2c-2.4 0-4.4-1-4.4-2.8z'),
  ...Object.fromEntries(Object.entries(PERK_SIGN).map(([id, pts]) => [id, new Path2D(`M${pts.map(([x, y]) => `${x} ${-y}`).join('L')}z`)])),
};

export class HUD {
  constructor(game) {
    this.game = game;
    this.el = (id) => document.getElementById(id);
    this.root = this.el('hud');
    this.nadeEl = this.el('nadeHud');
    this.pointsEl = this.el('pointsHud');
    this.buyPromptEl = this.el('buyPrompt');
    this.lockHintEl = this.el('lockHint');
    this.downEl = this.el('downHud');
    this.killfeedEl = this.el('killfeed');
    this.feed = [];
    this.hitDirs = [];
    this.dmgFlashV = 0;
    this.buyOpen = false;
    this.gap = 0;         // how far the crosshair is spread, px
    this.mark = { t: 9, kind: '' };
    this.numbers = Array.from({ length: MAX_NUMBERS }, () => {
      const div = document.createElement('div');
      this.el('dmgNums').appendChild(div);
      return { div, t: NUMBER_LIFE, foe: null, sum: 0, pos: new THREE.Vector3(), shift: 0 };
    });
    this.powers = new Map(); // power-up -> its chip
    this.buildCrosshair();
    this.buildBuyMenu();
    this.lastTipIdx = -1;
    this.onlineMode = false;
  }

  setOnlineMode(on, mode = 'deathmatch') {
    this.onlineMode = on;
    this.pointsEl.classList.toggle('hidden', !(on && mode === 'zombies'));
    const [you, top] = mode === 'zombies' ? ['SCORE', 'ZEDS'] : mode === 'team' ? ['BLUE', 'RED'] : ['YOU', on ? 'TOP' : 'TOP BOT'];
    this.el('scoreYou').dataset.label = you;
    this.el('scoreTop').dataset.label = top;
    this.el('sbTitle').textContent = mode === 'zombies' ? 'ZOMBIE CO-OP' : mode === 'team' ? 'TEAM BATTLE' : on ? 'ONLINE DEATHMATCH' : 'SOLO VS BOTS';
  }

  setMap(map) {
    this.el('radarLabel').textContent = map.name;
    // Shops close together are drawn a little apart, or their signs would cover each other.
    const at = this.radarShops = map.shops.map(([id, x, y, z]) => ({ id, kind: SHOP[id].kind, x, y, z }));
    for (let n = 0; n < 40; n++) for (const a of at) for (const b of at) {
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, push = (SIGN_GAP - d) / 2;
      if (a === b || push <= 0) continue;
      a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push;
    }
    this.buildRadarBase();
  }

  // ---------- zombie co-op ----------
  // Perks bought, as chips above the cash.
  setPerks() {
    this.el('perks').innerHTML = [...this.game.perks].map(id => `<span style="--c: ${css(PERK_COLOR[id])}">${PERKS[id].label}</span>`).join('');
  }
  // Health bar at the top while a Titan is alive. boss: { name, left: 0-1 } or null.
  setBoss(boss) {
    this.el('boss').classList.toggle('hidden', !boss);
    if (!boss) return;
    this.el('bossName').textContent = boss.name;
    this.el('boss').classList.toggle('shield', !!boss.shield);
    this.el('bossBar').style.transform = `scaleX(${clamp(boss.left, 0, 1).toFixed(3)})`;
  }

  // What the round came to, next to the crosshair while there is nothing to shoot at.
  showReport(r) {
    const pct = (n, of) => (of ? `${Math.round(n / of * 100)}%` : '-');
    const row = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
    this.el('report').innerHTML = `<h3>ROUND ${r.round}</h3>${row('Knockouts', r.kills)}${row('Headshots', pct(r.heads, r.kills))}${row('Accuracy', pct(r.hits, r.shots))}${row('Time', fmtTime(r.time))}`
      + `<hr>${r.bonuses.map(b => `<div class="bonus"><span>${b.label}</span><b>+$${b.cash}</b></div>`).join('')}<p id="reportReady"><kbd>X</kbd> Next round now</p>`;
    this.el('report').classList.remove('hidden');
  }
  readyReport() { const p = this.el('reportReady'); if (p) p.textContent = 'Ready!'; }
  hideReport() { this.el('report').classList.add('hidden'); }

  // Good news that can wait its turn.
  toast(title, text) {
    (this.toasts ??= []).push([title, text]);
    if (this.toasts.length === 1) this._toast();
  }
  _toast() {
    const el = this.el('toast'), [title, text] = this.toasts[0];
    el.innerHTML = `<b>${title}</b>${escapeHtml(text)}`;
    this._pop(el);
    this.game.audio.play('streak');
    setTimeout(() => { this.toasts.shift(); if (this.toasts.length) this._toast(); }, 3300);
  }

  // ---------- crosshair ----------
  buildCrosshair() {
    const x = this.el('xhair');
    x.innerHTML = '<div class="xh xh-t"></div><div class="xh xh-b"></div><div class="xh xh-l"></div><div class="xh xh-r"></div><div class="xh-dot"></div>';
  }
  applyCrosshair(s) {
    const r = document.documentElement.style;
    r.setProperty('--xh-color', s.xhColor);
    r.setProperty('--xh-len', s.xhSize + 'px');
    r.setProperty('--xh-gap', s.xhGap + 'px');
    r.setProperty('--xh-th', s.xhThick + 'px');
    this.el('xhair').classList.toggle('show-dot', !!s.xhDot);
  }
  // Opens up as shots get less accurate, and gives way to the gun's own sights.
  updateCrosshair(dt) {
    const g = this.game, ars = g.arsenal;
    const px = innerHeight / 2 / Math.tan(g.camera.fov * Math.PI / 360);
    const want = Math.min(42, Math.tan(ars.inaccuracy(g.player)) * px);
    this.gap += (want - this.gap) * Math.min(1, dt * 18);
    const x = this.el('xhair').style;
    x.setProperty('--spread', this.gap.toFixed(1) + 'px');
    x.opacity = ars.zoom > 0 ? 0 : Math.max(0, 1 - ars.aim * 1.6);
  }

  // ---------- hits and kills ----------
  hitMark(kind) { // '', 'head' or 'kill'
    if (this.mark.t < 0.05 && this.mark.kind === 'kill') return;
    this.mark = { t: 0, kind };
    this.el('hitMark').className = kind;
  }

  // Damage floats up from where it was done. Hits on the same foe in a row add up to one number.
  damageNumber(foe, pos, amount, hs = false) {
    let n = this.numbers.find(n => n.foe === foe && n.t < 0.3);
    if (!n) {
      n = this.numbers.reduce((a, b) => (b.t > a.t ? b : a));
      n.foe = foe; n.sum = 0; n.hs = false; n.shift = (Math.random() - 0.5) * 34;
    }
    n.pos.copy(pos);
    n.sum += amount; n.hs ||= hs; n.t = 0;
    n.div.textContent = Math.max(1, Math.round(n.sum));
    n.div.className = n.hs ? 'hs' : '';
  }

  updateHits(dt) {
    const m = this.mark, el = this.el('hitMark').style, last = m.kind === 'kill' ? 0.4 : 0.2;
    m.t += dt;
    el.opacity = clamp((last - m.t) / 0.1, 0, 1);
    el.transform = `scale(${(m.kind === 'kill' ? 1.35 : 1) + 0.5 * Math.max(0, 1 - m.t / 0.07)})`;
    const v = this._v ??= new THREE.Vector3();
    for (const n of this.numbers) {
      if (n.t >= NUMBER_LIFE) continue;
      n.t += dt;
      v.copy(n.pos).project(this.game.camera);
      const gone = n.t >= NUMBER_LIFE || v.z > 1;
      n.div.style.opacity = gone ? 0 : clamp((NUMBER_LIFE - n.t) / 0.25, 0, 1);
      if (gone) { if (n.t >= NUMBER_LIFE) n.foe = null; continue; }
      const x = (v.x + 1) / 2 * innerWidth + 26 + n.shift, y = (1 - v.y) / 2 * innerHeight - 22 - n.t * 46;
      n.div.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(-6deg) scale(${(1 + 0.55 * Math.max(0, 1 - n.t / 0.1)).toFixed(2)})`;
    }
  }

  // Restart a CSS animation on an element that shows for a moment.
  _pop(el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

  banner(text) {
    const el = this.el('banner');
    el.textContent = text + (text.endsWith('!') ? '' : '!');
    this._pop(el);
  }
  killNote(name, hs) {
    const el = this.el('killNote');
    el.innerHTML = `${hs ? '<b>HEADSHOT</b> ' : ''}KO ${escapeHtml(name)}`;
    this._pop(el);
  }
  powerNote(text, color) {
    const el = this.el('powerNote');
    el.textContent = text;
    el.style.setProperty('--c', css(color));
    this._pop(el);
  }

  // Power-ups that are on, with the time they have left.
  updatePowers() {
    const on = this.game.boosts;
    for (const kind in on) {
      if (!this.powers.has(kind)) {
        const chip = document.createElement('div');
        chip.className = 'power';
        chip.style.setProperty('--c', css(POWER_COLOR[kind]));
        chip.innerHTML = `<span>${(PICKUPS[kind] ?? DROPS[kind]).label}</span><i></i>`;
        this.el('powers').appendChild(chip);
        this.powers.set(kind, { chip, bar: chip.lastChild, full: on[kind] });
      }
      const p = this.powers.get(kind);
      p.full = Math.max(p.full, on[kind]);
      p.bar.style.transform = `scaleX(${(on[kind] / p.full).toFixed(3)})`;
      p.chip.classList.toggle('ending', on[kind] < 3);
    }
    for (const [kind, p] of this.powers) if (!(kind in on)) { p.chip.remove(); this.powers.delete(kind); }
  }

  clearFight() {
    for (const n of this.numbers) { n.t = NUMBER_LIFE; n.foe = null; n.div.style.opacity = 0; }
    for (const id of ['banner', 'killNote', 'powerNote']) this.el(id).classList.remove('pop');
    this.updatePowers();
  }

  // ---------- vitals ----------
  setHealth(hp) {
    const n = this.el('hpNum');
    n.textContent = Math.max(0, Math.ceil(hp));
    n.closest('.vital').classList.toggle('low', hp <= 30);
    this.el('hpBar').style.transform = `scaleX(${clamp(hp / this.game.maxHp, 0, 1)})`;
    this.el('vignette').style.opacity = clamp((45 - hp) / 45, 0, 0.8);
  }
  setArmor(a) {
    this.el('armNum').textContent = Math.max(0, Math.ceil(a));
    this.el('armBar').style.transform = `scaleX(${clamp(a / 100, 0, 1)})`;
  }

  refreshAmmo() {
    const ars = this.game.arsenal;
    const def = ars?.def;
    if (!def) return;
    const magEl = this.el('ammoMag');
    if (def.melee) {
      magEl.textContent = '—';
      this.el('ammoReserve').textContent = '';
      magEl.classList.remove('low');
    } else {
      magEl.textContent = ars.ammo.mag;
      this.el('ammoReserve').textContent = '/ ' + ars.ammo.reserve;
      magEl.classList.toggle('low', ars.ammo.mag <= def.mag * 0.25);
    }
    this.el('weaponLabel').innerHTML = `${weaponIcon(def.id)}<span>${def.name}${this.game.forged[def.id] ? ` <b>x${FORGE[this.game.forged[def.id] - 1].damage}</b>` : ''}</span>`;
  }

  setTimer(t) { this.el('timer').textContent = typeof t === 'string' ? t : fmtTime(t); }
  refreshNades() {
    const n = this.game.nades || { frag: 0, molotov: 0 };
    this.nadeEl.innerHTML =
      [['frag', 'G'], ['molotov', 'H']].map(([kind, key]) => `<span class="${n[kind] > 0 ? kind : 'none'}">${weaponIcon(kind)}${n[kind]}<kbd>${key}</kbd></span>`).join('');
  }
  setPoints(n) { this.pointsEl.textContent = `$${n}`; }
  setBuyPrompt(text, afford = true) {
    this.buyPromptEl.classList.toggle('hidden', !text);
    this.buyPromptEl.classList.toggle('poor', !afford);
    if (text) this.buyPromptEl.textContent = text;
  }
  setLockHint(show) { this.lockHintEl.classList.toggle('hidden', !show); }
  showDowned(wind) {
    this.downEl.classList.remove('hidden');
    this.el('downTitle').textContent = wind ? 'SECOND WIND!' : 'DOWN!';
    this.el('downText').textContent = wind ? 'Hold on, you are getting back up' : 'Hang on \u2014 a teammate has to pick you up';
    this.el('downBleed').style.background = wind ? 'var(--green)' : 'var(--red)';
  }
  hideDowned() {
    this.downEl.classList.add('hidden');
    this.el('downReviveWrap').classList.add('hidden');
  }
  setDownedBleed(t, max) { this.el('downBleed').style.width = `${clamp(t / max, 0, 1) * 100}%`; }
  setReviveSelf(prog) {
    this.el('downReviveWrap').classList.toggle('hidden', prog <= 0.01);
    this.el('downRevive').style.width = `${Math.round(prog * 100)}%`;
  }
  setScores(you, top) {
    this.el('scoreYou').textContent = you;
    this.el('scoreTop').textContent = top;
  }

  // ---------- killfeed ----------
  // side: whose kill it was, the player's ('ct') or the other one's ('t')
  addKill(killer, weaponId, victim, hs, involved, side = victim === 'YOU' ? 't' : 'ct') {
    const div = document.createElement('div');
    div.className = `kf ${side}${involved ? ' me' : ''}`;
    div.innerHTML = `<span class="k">${escapeHtml(killer)}</span>${weaponIcon(weaponId)}${hs ? HS_ICON : ''}<span class="v">${escapeHtml(victim)}</span>`;
    this.killfeedEl.appendChild(div);
    this.feed.push({ div, t: 0 });
    if (this.feed.length > 6) {
      const old = this.feed.shift();
      old.div.remove();
    }
  }

  // ---------- radar ----------
  buildRadarBase() {
    const w = this.game.world;
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 1024;
    const g = c.getContext('2d');
    const k = 1024 / 3400;
    g.translate(512, 512);
    g.scale(k, k);
    const { ground, wall, areas = [] } = w.map.radar;
    g.fillStyle = ground;
    g.fillRect(-1600, -1200, 3200, 2400);
    for (const [color, x1, z1, x2, z2] of areas) { g.fillStyle = color; g.fillRect(x1, z1, x2 - x1, z2 - z1); }
    // every wall first as an ink outline, then filled in
    for (const [color, pad] of [['#2a1838', 9], [wall, 0]]) {
      g.fillStyle = color;
      for (const r of w.radarRects) g.fillRect(r.x1 - pad, r.z1 - pad, r.x2 - r.x1 + pad * 2, r.z2 - r.z1 + pad * 2);
    }
    this.radarBase = c;
    this.radarK = k;
  }

  drawRadar() {
    const game = this.game;
    const cv = this.el('radar');
    const ctx = cv.getContext('2d');
    const C = cv.width / 2;
    const p = game.player;
    const s = RADAR_SCALE;
    const theta = -Math.PI / 2 - Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw));

    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, cv.width, cv.height, 14);
    ctx.fillStyle = '#8a6a78';
    ctx.fill();
    ctx.clip();

    ctx.translate(C, C);
    ctx.rotate(theta);
    ctx.scale(s, s);
    ctx.translate(-p.pos.x, -p.pos.z);
    ctx.drawImage(this.radarBase, -1700, -1700, 3400, 3400);
    ctx.restore();

    const proj = (wx, wz) => {
      const dx = wx - p.pos.x, dz = wz - p.pos.z;
      return [
        C + (dx * Math.cos(theta) - dz * Math.sin(theta)) * s,
        C + (dx * Math.sin(theta) + dz * Math.cos(theta)) * s,
      ];
    };

    // site letters (kept upright)
    ctx.font = '900 19px "Segoe UI Black", "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#2a1838'; ctx.fillStyle = '#ffd02e';
    for (const [letter, wx, wz] of game.world.map.sites) {
      const [x, y] = proj(wx, wz);
      if (x > 8 && x < cv.width - 8 && y > 8 && y < cv.height - 8) { ctx.strokeText(letter, x, y); ctx.fillText(letter, x, y); }
    }

    const drawBlip = (wx, wz, since, color, r = 4.6) => {
      if (since > 2.2) return;
      const [x, y] = proj(wx, wz);
      if (x < 4 || x > cv.width - 4 || y < 4 || y > cv.height - 4) return;
      ctx.globalAlpha = clamp(1.3 - since / 2, 0, 1);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    if (game.zombieMode) { this.drawBarricades(ctx, proj); this.drawShops(ctx, proj, cv.width); }

    // power-ups that are there to be taken
    if (game.pickups.on) for (const it of game.pickups.items) if (it.ready) {
      const [x, y] = proj(it.spot.x, it.spot.z);
      if (x < 5 || x > cv.width - 5 || y < 5 || y > cv.height - 5) continue;
      ctx.fillStyle = css(POWER_COLOR[it.spot.kind]); ctx.lineWidth = 1.5;
      ctx.fillRect(x - 3, y - 3, 6, 6); ctx.strokeRect(x - 3, y - 3, 6, 6);
    }
    // teammates, and spotted enemies
    for (const b of game.bots.bots) {
      if (!b.alive) continue;
      if (b.team === 'ct') drawBlip(b.pos.x, b.pos.z, 0, '#3aa4ff');
      else drawBlip(b.pos.x, b.pos.z, game.time - Math.max(b.spottedT, b.pingT), '#f2453a');
    }
    // remote players
    if (game.online) {
      for (const r of game.remotes.remotes.values()) {
        if (!r.alive) continue;
        drawBlip(r.pos.x, r.pos.z, game.matchMode === 'zombies' ? 0 : game.time - r.spottedT, game.matchMode === 'zombies' ? '#3aa4ff' : '#f2453a');
      }
    }
    // zombies — shown so the squad can read the horde closing from every side
    // (stalkers stay off radar — you have to spot them).
    if (game.matchMode === 'zombies') {
      for (const z of game.zombies.zombies.values()) {
        if (!z.alive || z.type === 'stalker') continue;
        const col = z.type === 'boss' || z.type === 'speaker' ? '#ff3fb4' : z.type === 'titan' ? '#ff2f5a' : z.type === 'brute' ? '#d14a2a' : z.type === 'bomber' ? '#ff7a10' : z.type === 'summoner' ? '#b060ff' : '#7bd64a';
        drawBlip(z.pos.x, z.pos.z, 0, col, z.type === 'titan' || z.type === 'boss' ? 8 : z.type === 'speaker' ? 7 : 4.6);
      }
    }

    // view cone + player arrow
    ctx.save();
    ctx.translate(C, C);
    const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
    cone.addColorStop(0, 'rgba(255,255,255,0.6)');
    cone.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 46, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 2.8); ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.lineWidth = 4; ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // The doors of the base: brown while the barricade holds, red when it needs repair.
  drawBarricades(ctx, proj) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const b of this.game.barricades.values()) {
      const dx = b.alongX ? b.half : 0, dz = b.alongX ? 0 : b.half, p = proj(b.cx - dx, b.cz - dz), q = proj(b.cx + dx, b.cz + dz);
      for (const [color, w] of [['#2a1838', 7], [b.hp < b.max * 0.5 ? '#ff4a3a' : '#e0a050', 3.6]]) {
        ctx.strokeStyle = color; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Shops: in colour if you can afford what they sell, grey if not. The forge, and the perks within
  // your means, stay at the edge of the radar when they are farther away. A pointed sign is upstairs
  // or downstairs.
  drawShops(ctx, proj, size) {
    const { game } = this, half = SIGN / 2, edge = half + 4;
    const list = this.radarShops.filter(s => s.kind !== 'perk' || !game.perks.has(s.id)).map(s => ({ ...s, can: game.canAfford(s.id) }));
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2a1838';
    for (const s of list.sort((a, b) => a.can - b.can)) {
      let [x, y] = proj(s.x, s.z);
      const out = x < edge || x > size - edge || y < edge || y > size - edge;
      if (out) {
        if (s.kind !== 'forge' && !(s.kind === 'perk' && s.can)) continue;
        x = clamp(x, edge, size - edge); y = clamp(y, edge, size - edge);
      }
      const dy = s.y - game.player.pos.y, k = game.coach.pointsAt(s.kind) && s.can ? 1.1 + 0.14 * Math.sin(game.time * 9) : 1;
      ctx.setTransform(k, 0, 0, k, x, y);
      ctx.beginPath();
      ctx.roundRect(-half, -half, SIGN, SIGN, 4);
      if (Math.abs(dy) > SHOP_Y_TOLERANCE) { const t = dy > 0 ? -1 : 1; ctx.moveTo(-4.5, t * (half - 0.5)); ctx.lineTo(0, t * (half + 4.5)); ctx.lineTo(4.5, t * (half - 0.5)); }
      ctx.lineWidth = 3.4; ctx.stroke();
      ctx.fillStyle = s.can ? css(PERK_COLOR[s.id] ?? KIND_COLOR[s.kind]) : '#8d8299'; ctx.fill();
      ctx.fillStyle = s.can ? (s.kind === 'gun' ? '#2a1838' : '#fff') : '#d6cde0';
      ctx.fill(SHOP_SIGNS[s.id] ?? SHOP_SIGNS[s.kind]);
    }
    ctx.restore();
  }

  // ---------- damage indicators ----------
  showDamageFrom(angle) { // angle relative to view: 0 = ahead, + = right
    const d = document.createElement('div');
    d.className = 'hitdir';
    d.style.transform = `rotate(${angle}rad)`;
    this.el('hitRing').appendChild(d);
    this.hitDirs.push({ d, t: 0 });
    this.dmgFlashV = Math.min(1, this.dmgFlashV + 0.55);
  }

  // ---------- center messages ----------
  centerMsg(text, dur = 2.2) {
    const el = this.el('centerMsg');
    el.textContent = text;
    el.style.opacity = 1;
    clearTimeout(this._cmT);
    this._cmT = setTimeout(() => { el.style.opacity = 0; }, dur * 1000);
  }

  setTarget(name, ally = false) {
    const el = this.el('targetName');
    el.textContent = name || '';
    el.classList.toggle('ally', ally);
  }

  // ---------- buy menu ----------
  buildBuyMenu() {
    const cats = [
      ['PISTOLS', ['usp', 'deagle']],
      ['SMG', ['mp9', 'p90']],
      ['RIFLES', ['ak', 'm4']],
      ['SHOTGUNS', ['nova', 'sawed']],
      ['HEAVY', ['m249']],
      ['SNIPER', ['awp']],
      ['GEAR', ['armor']],
    ];
    let key = 1;
    const cols = cats.map(([cat, items]) => {
      const cards = items.map(id => {
        const isArmor = id === 'armor';
        const name = isArmor ? 'Kevlar + Helmet' : WEAPONS[id].name;
        const icon = isArmor
          ? '<svg viewBox="0 0 64 24" class="wicon"><path d="M32 2l12 4v7c0 6-5 9-12 11-7-2-12-5-12-11V6z"/></svg>'
          : weaponIcon(id);
        return `<button class="buy-item" data-id="${id}" data-key="${key++}">
          ${key <= 10 ? `<span class="bkey">${key - 1}</span>` : ''}${icon}
          <span class="bname">${name}</span>
        </button>`;
      }).join('');
      return `<div class="buy-col"><h3>${cat}</h3>${cards}</div>`;
    }).join('');
    this.el('buyCols').innerHTML = cols;
    this.el('buy').addEventListener('click', (e) => {
      const btn = e.target.closest('.buy-item');
      if (btn) this.game.buyItem(btn.dataset.id);
    });
  }

  buyKey(digit) {
    const btn = document.querySelector(`.buy-item[data-key="${digit}"]`);
    if (btn) this.game.buyItem(btn.dataset.id);
  }

  setBuyOpen(open) {
    this.buyOpen = open;
    this.el('buy').classList.toggle('hidden', !open);
  }

  // ---------- scoreboard ----------
  showScoreboard(show) {
    const sb = this.el('scoreboard');
    sb.classList.toggle('hidden', !show);
    if (!show) return;
    this.el('sbRows').innerHTML = this.boardRows();
  }

  boardRows() {
    const game = this.game;
    return this.rowsHtml([
      { name: 'YOU', k: game.score, d: game.deaths, ping: game.online ? game.net.ping : null, you: true, team: 'ct' },
      ...(game.online
        ? [...game.remotes.remotes.values()].map(r => ({ name: r.name, k: r.kills, d: r.deaths, ping: r.ping }))
        : []),
      ...game.bots.bots.map(b => ({ name: b.name, k: b.kills, d: b.deaths, team: b.team })),
    ]);
  }

  // rows: { name, k, d, ping, you, team }. In a team battle each side gets a block of its own.
  rowsHtml(rows) {
    const line = (r) => `<div class="sb-row${r.you ? ' you' : ''}"><span class="n">${escapeHtml(r.name)}</span><span>${r.k}</span><span>${r.d}</span><span>${r.ping ?? '\u2013'}</span></div>`;
    const block = (list) => list.sort((a, b) => b.k - a.k).map(line).join('');
    const teams = this.game.teams;
    if (!teams) return block(rows);
    return [['ct', 'BLUE'], ['t', 'RED']].map(([id, label]) =>
      `<div class="sb-team ${id}"><span>${label}</span><span>${teams[id]}</span></div>${block(rows.filter(r => r.team === id))}`).join('');
  }

  // ---------- death / end ----------
  showDeath(killerName, weaponId) {
    this.el('deathBy').innerHTML = `KNOCKED OUT BY <b>${escapeHtml(killerName)}</b> ${weaponId ? weaponIcon(weaponId) : ''}`;
    const tips = this.game.zombieMode ? ZOMBIE_TIPS : DEATH_TIPS;
    let idx;
    do { idx = Math.floor(Math.random() * tips.length); } while (idx === this.lastTipIdx);
    this.lastTipIdx = idx;
    this.el('deathTip').textContent = 'TIP: ' + tips[idx];
    this.el('death').classList.remove('hidden');
  }
  setDeathTimer(t) {
    this.el('deathTimer').textContent = typeof t === 'string' ? t : `Back in ${Math.max(1, Math.ceil(t))}…`;
  }
  hideDeath() { this.el('death').classList.add('hidden'); }

  setScope(on) { this.el('scope').classList.toggle('hidden', !on); }

  update(dt) {
    // killfeed aging
    for (let i = this.feed.length - 1; i >= 0; i--) {
      const f = this.feed[i];
      f.t += dt;
      if (f.t > 5) { f.div.remove(); this.feed.splice(i, 1); }
      else if (f.t > 4) f.div.style.opacity = (5 - f.t);
    }
    // damage direction arcs
    for (let i = this.hitDirs.length - 1; i >= 0; i--) {
      const h = this.hitDirs[i];
      h.t += dt;
      if (h.t > 1.1) { h.d.remove(); this.hitDirs.splice(i, 1); }
      else h.d.style.opacity = 1 - h.t / 1.1;
    }
    // red screen flash
    if (this.dmgFlashV > 0) {
      this.dmgFlashV = Math.max(0, this.dmgFlashV - dt * 2.4);
      this.el('dmgFlash').style.opacity = this.dmgFlashV * 0.45;
    }
    this.updateCrosshair(dt);
    this.updateHits(dt);
    this.updatePowers();
    if (this.game.state === 'playing' || this.game.state === 'dead') this.drawRadar();
  }
}
