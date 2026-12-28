// Sound effects are short recordings made with ElevenLabs (assets/audio/sfx/<name>_<take>.mp3).
// Until a recording has loaded, and for the few names without one, the same sound is synthesized
// with WebAudio. Positional sounds are panned/attenuated against the listener basis that main.js
// updates every frame.
import { clamp } from './utils.js';

const SFX_DIR = './assets/audio/sfx/';
// name: [takes, gain, random pitch change]. The files are all equally loud; the balance is set here.
const SFX = {
  shot_ak: [2, 0.7, 0.03], shot_m4: [2, 0.58, 0.03], shot_awp: [3, 1.35, 0.02], shot_deagle: [2, 0.95, 0.03],
  shot_usp: [2, 0.28, 0.04], shot_nova: [3, 1.15, 0.03], shot_mp9: [3, 0.36, 0.04], shot_m249: [2, 0.7, 0.04],
  pump: [2, 0.25, 0.04], magout: [3, 0.12, 0.05], magin: [2, 0.18, 0.05], bolt: [2, 0.14, 0.05], draw: [3, 0.1, 0.06],
  knife_swing: [3, 0.16, 0.08], knife_hit: [2, 0.5, 0.06], knife_wall: [2, 0.2, 0.06],
  hit: [4, 0.38, 0.06], dink: [2, 0.5, 0.03], kill: [2, 0.32, 0.02], death: [4, 0.42, 0.06],
  step: [4, 0.1, 0.1], land: [2, 0.16, 0.06], slide: [2, 0.16, 0.05], mantle: [3, 0.16, 0.06],
  impact: [4, 0.13, 0.12], whiz: [3, 0.12, 0.12], poof: [2, 0.28, 0.08], explosion: [3, 2.0, 0.05], fire: [4, 0.07, 0.08],
  nade_throw: [2, 0.13, 0.05], nade_bounce: [3, 0.18, 0.08],
  power: [2, 0.28, 0], streak: [2, 0.22, 0], buy: [2, 0.2, 0], go: [2, 0.25, 0], win: [2, 0.45, 0], lose: [2, 0.42, 0],
  zombie_groan: [4, 0.24, 0.1], zombie_attack: [3, 0.36, 0.08], zombie_round: [2, 0.45, 0],
  titan_roar: [3, 0.95, 0.03], titan_windup: [3, 0.6, 0.04], titan_charge: [3, 0.7, 0.03], titan_slam: [3, 1.6, 0.04], titan_crash: [3, 1.2, 0.04],
  shot_p90: [2, 0.42, 0.04], shot_sawed: [2, 1.3, 0.03], shot_thumper: [2, 0.8, 0.04], shot_zapper: [2, 0.5, 0.05], shot_bass: [2, 1.3, 0.03],
  boss_roar: [2, 1.0, 0.02], boss_windup: [2, 0.7, 0.03], boss_ring: [2, 1.2, 0.03], boss_spot: [2, 0.7, 0.06], boss_speaker: [2, 1.2, 0.04], boss_end: [1, 1.1, 0],
  wave_horn: [2, 0.4, 0.02],
  acid_spit: [3, 0.34, 0.07], acid_splash: [3, 0.42, 0.08],
};
// Played instead of a recording that is missing and has no synthesized version either.
const STAND_IN = {
  shot_p90: 'shot_mp9', shot_sawed: 'shot_nova', shot_thumper: 'nade_throw', shot_bass: 'explosion', wave_horn: 'zombie_round',
  boss_roar: 'titan_roar', boss_windup: 'titan_windup', boss_ring: 'titan_slam', boss_spot: 'poof', boss_speaker: 'titan_crash', boss_end: 'win',
  titan_slam: 'explosion', titan_crash: 'explosion', acid_splash: 'poof',
};

// DJ Rigor's track: sixteen steps of drums and bass at 128 beats per minute, played by oscillators.
const STEP = 60 / 128 / 4;
const BASS_LINE = [0, 41.2, 41.2, 0, 0, 41.2, 49, 0, 0, 41.2, 41.2, 0, 0, 61.7, 55, 49];

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }; // pos + right vector (xz)
    this.menuMusic = null;
    this.menuMusicSrc = '';
    this.menuMusicStarted = false;
    this.files = new Map();   // file name -> encoded bytes, waiting for the audio context
    this.samples = {};        // name -> { takes: [AudioBuffer], last, t, n }
  }

  startBeat() {
    if (!this.ctx || this.beatTimer) return;
    const out = this.ctx.createGain();
    out.gain.value = 0.34;
    out.connect(this.master);
    this.beat = { out, step: 0, at: this.ctx.currentTime + 0.1 };
    this.beatTimer = setInterval(() => this._beat(), 60);
  }
  stopBeat() {
    if (!this.beatTimer) return;
    clearInterval(this.beatTimer);
    this.beatTimer = null;
    this.beat.out.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
  }
  // Writes the next few notes, a little ahead of time so that they come out even.
  _beat() {
    const { ctx, beat } = this, { out } = beat;
    if (ctx.currentTime - beat.at > 0.5) beat.at = ctx.currentTime; // the game was paused
    const note = (type, f0, f1, at, dur, gain) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, at);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.6);
      g.gain.setValueAtTime(gain, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(g).connect(out);
      o.start(at); o.stop(at + dur + 0.02);
    };
    const hiss = (freq, at, dur, gain) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = freq;
      g.gain.setValueAtTime(gain, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      s.connect(f).connect(g).connect(out);
      s.start(at, Math.random() * 0.5, dur + 0.02);
    };
    for (; beat.at < ctx.currentTime + 0.2; beat.at += STEP, beat.step = (beat.step + 1) % 64) {
      const s = beat.step % 16, { at } = beat;
      if (s % 4 === 0) note('sine', 150, 42, at, 0.26, 1.2);
      if (s % 4 === 2) hiss(7000, at, 0.06, 0.35);
      if (s % 8 === 4) hiss(1700, at, 0.14, 0.5);
      if (BASS_LINE[s]) note('sawtooth', BASS_LINE[s] * 2, 0, at, STEP * 1.5, 0.3);
      if (beat.step >= 32 && s % 3 === 0) note('square', [330, 392, 494, 392, 330, 294][s / 3], 0, at, STEP * 1.2, 0.09);
    }
  }

  // Fetches the recordings in the background; init() decodes them once sound is allowed.
  async preload() {
    const names = Object.entries(SFX).flatMap(([name, [takes]]) => Array.from({ length: takes }, (_, i) => `${name}_${i + 1}`));
    const next = async () => {
      for (let file; (file = names.shift());) {
        try {
          const res = await fetch(`${SFX_DIR}${file}.mp3`, { priority: 'low' });
          if (!res.ok) continue;
          this.files.set(file, await res.arrayBuffer());
          if (this.ctx) await this._decode(file);
        } catch { /* the synthesized sound is used instead */ }
      }
    };
    await Promise.all([next(), next(), next(), next()]);
  }

  async _decode(file) {
    const bytes = this.files.get(file);
    if (!bytes) return;
    this.files.delete(file);
    try {
      const buffer = await this.ctx.decodeAudioData(bytes);
      const name = file.slice(0, file.lastIndexOf('_'));
      (this.samples[name] ??= { takes: [], last: -1, t: -1, n: 0 }).takes.push(buffer);
    } catch { /* the synthesized sound is used instead */ }
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 22; comp.ratio.value = 9;
    comp.attack.value = 0.002; comp.release.value = 0.16;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp).connect(ctx.destination);
    // shared noise buffer
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startWind();
    for (const file of [...this.files.keys()]) this._decode(file);
  }

  setMenuMusic(src) {
    if (this.menuMusicSrc === src && this.menuMusic) return;
    const wasStarted = this.menuMusicStarted;
    if (this.menuMusic) {
      this.menuMusic.pause();
      try { this.menuMusic.currentTime = 0; } catch {}
    }
    this.menuMusicSrc = src;
    this.menuMusic = new Audio(src);
    this.menuMusic.loop = true;
    this.menuMusic.preload = 'auto';
    this.menuMusic.volume = this.musicVolume();
    if (wasStarted) this.startMenuMusic();
  }

  musicVolume() {
    return Math.min(1, this.volume * 0.42);
  }

  startMenuMusic() {
    if (!this.menuMusic) return;
    this.menuMusicStarted = true;
    this.menuMusic.volume = this.musicVolume();
    const playing = this.menuMusic.play();
    if (playing?.catch) playing.catch(() => {});
  }

  stopMenuMusic() {
    if (!this.menuMusic) return;
    this.menuMusic.pause();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
    if (this.menuMusic) this.menuMusic.volume = this.musicVolume();
  }

  updateListener(pos, right) {
    this.listener.x = pos.x; this.listener.y = pos.y; this.listener.z = pos.z;
    this.listener.rx = right.x; this.listener.rz = right.z;
  }

  // Returns { out, t } — a gain node already panned/attenuated for `pos` (or dry if null).
  _bus(pos, baseGain = 1) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    let gain = baseGain;
    let pan = 0;
    if (pos) {
      const dx = pos.x - this.listener.x, dy = pos.y - this.listener.y, dz = pos.z - this.listener.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      gain *= 1 / (1 + Math.pow(dist / 650, 1.7));
      if (dist > 1) pan = clamp((dx * this.listener.rx + dz * this.listener.rz) / dist, -1, 1) * 0.75;
    }
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.master);
    return g;
  }

  _noise(out, { dur = 0.1, freq = 1000, q = 1, type = 'bandpass', gain = 1, attack = 0.001, rate = 1 }) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t); src.stop(t + attack + dur + 0.05);
  }

  _tone(out, { f0 = 440, f1 = null, dur = 0.1, type = 'sine', gain = 1, delay = 0 }) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // Plays a recording of `name`, never the same take twice in a row. False if there is none yet.
  _sample(name, pos, rate) {
    const s = this.samples[name];
    if (!s) return false;
    const [, gain, spread] = SFX[name], now = this.ctx.currentTime;
    if (now - s.t > 0.03) { s.t = now; s.n = 0; }
    s.n++;
    // A shotgun blast lands up to nine hits in one frame: a few, each softer, are enough.
    const crowd = name.startsWith('shot_') ? 1 : s.n;
    if (crowd > 3) return true;
    let i = Math.floor(Math.random() * s.takes.length);
    if (i === s.last) i = (i + 1) % s.takes.length;
    s.last = i;
    const src = this.ctx.createBufferSource();
    src.buffer = s.takes[i];
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * spread);
    src.connect(this._bus(pos, gain / crowd));
    src.start();
    return true;
  }

  // `rate` changes the pitch of a recording: below 1 is deeper and slower.
  play(name, pos = null, rate = 1) {
    if (!this.ctx || this._sample(name, pos, rate)) return;
    if (STAND_IN[name]) { this.play(STAND_IN[name], pos, rate); return; }
    const b = (g = 1) => this._bus(pos, g);
    switch (name) {
      case 'shot_zapper': {
        const o = b(0.7);
        this._tone(o, { f0: 1900, f1: 240, dur: 0.13, type: 'sawtooth', gain: 0.5 });
        this._noise(o, { dur: 0.09, freq: 4200, q: 1.2, gain: 0.5 });
        break;
      }
      case 'shot_ak': {
        const o = b(0.9);
        this._noise(o, { dur: 0.14, freq: 850, q: 0.7, gain: 1.0 });
        this._noise(o, { dur: 0.03, freq: 3200, q: 1, gain: 0.6 });
        this._tone(o, { f0: 150, f1: 55, dur: 0.12, type: 'triangle', gain: 0.9 });
        break;
      }
      case 'shot_m4': {
        const o = b(0.8);
        this._noise(o, { dur: 0.1, freq: 1300, q: 0.8, gain: 0.9 });
        this._tone(o, { f0: 180, f1: 70, dur: 0.09, type: 'triangle', gain: 0.7 });
        break;
      }
      case 'shot_awp': {
        const o = b(1.1);
        this._noise(o, { dur: 0.34, freq: 500, q: 0.5, gain: 1.1 });
        this._noise(o, { dur: 0.05, freq: 2600, q: 1, gain: 0.7 });
        this._tone(o, { f0: 110, f1: 38, dur: 0.3, type: 'triangle', gain: 1.2 });
        break;
      }
      case 'shot_deagle': {
        const o = b(1.0);
        this._noise(o, { dur: 0.13, freq: 1100, q: 0.8, gain: 1.0 });
        this._tone(o, { f0: 200, f1: 60, dur: 0.11, type: 'triangle', gain: 0.9 });
        this._tone(o, { f0: 2300, f1: 900, dur: 0.02, type: 'square', gain: 0.25 });
        break;
      }
      case 'shot_usp': {
        const o = b(0.5);
        this._noise(o, { dur: 0.045, freq: 2100, q: 1.4, gain: 0.7 });
        this._tone(o, { f0: 320, f1: 130, dur: 0.045, type: 'triangle', gain: 0.35 });
        break;
      }
      case 'shot_nova': {
        const o = b(1.05);
        this._noise(o, { dur: 0.2, freq: 420, q: 0.45, gain: 1.15 });
        this._noise(o, { dur: 0.04, freq: 1800, q: 0.9, gain: 0.55 });
        this._tone(o, { f0: 95, f1: 42, dur: 0.18, type: 'triangle', gain: 1.0 });
        break;
      }
      case 'shot_mp9': {
        const o = b(0.7);
        this._noise(o, { dur: 0.07, freq: 1700, q: 0.9, gain: 0.85 });
        this._tone(o, { f0: 230, f1: 95, dur: 0.06, type: 'triangle', gain: 0.55 });
        break;
      }
      case 'shot_m249': {
        const o = b(0.95);
        this._noise(o, { dur: 0.15, freq: 700, q: 0.6, gain: 1.0 });
        this._noise(o, { dur: 0.03, freq: 2800, q: 1, gain: 0.5 });
        this._tone(o, { f0: 130, f1: 48, dur: 0.13, type: 'triangle', gain: 1.0 });
        break;
      }
      case 'pump': {
        const o = b(0.55);
        this._noise(o, { dur: 0.07, freq: 520, q: 0.8, gain: 0.65, rate: 0.75 });
        this._tone(o, { f0: 180, f1: 90, dur: 0.06, type: 'triangle', gain: 0.4 });
        break;
      }
      case 'knife_swing': this._noise(b(0.5), { dur: 0.09, freq: 1900, q: 4, gain: 0.3, attack: 0.02, rate: 1.4 }); break;
      case 'knife_hit': {
        const o = b(0.8);
        this._noise(o, { dur: 0.05, freq: 700, q: 1, gain: 0.8 });
        this._tone(o, { f0: 140, f1: 70, dur: 0.07, type: 'triangle', gain: 0.6 });
        break;
      }
      case 'knife_wall': this._tone(b(0.6), { f0: 2900, f1: 1800, dur: 0.05, type: 'square', gain: 0.2 }); break;
      case 'dink': { // the helmet ping
        const o = b(0.65);
        this._tone(o, { f0: 2489, dur: 0.13, type: 'triangle', gain: 0.6 });
        this._tone(o, { f0: 3729, dur: 0.1, type: 'triangle', gain: 0.4 });
        this._noise(o, { dur: 0.015, freq: 5000, q: 2, gain: 0.3 });
        break;
      }
      case 'hit': {
        const o = b(0.55);
        this._noise(o, { dur: 0.035, freq: 500, q: 1, type: 'lowpass', gain: 0.8 });
        this._tone(o, { f0: 170, f1: 90, dur: 0.05, type: 'triangle', gain: 0.5 });
        break;
      }
      case 'kill': {
        const o = b(0.7);
        this._tone(o, { f0: 740, dur: 0.05, type: 'sine', gain: 0.35 });
        this._tone(o, { f0: 1180, dur: 0.07, type: 'sine', gain: 0.3, delay: 0.055 });
        break;
      }
      case 'death': {
        const o = b(0.9);
        this._tone(o, { f0: 220, f1: 60, dur: 0.5, type: 'sawtooth', gain: 0.25 });
        this._noise(o, { dur: 0.3, freq: 300, q: 0.6, type: 'lowpass', gain: 0.5 });
        break;
      }
      case 'step': this._noise(b(0.35), { dur: 0.045, freq: 480 + Math.random() * 180, q: 0.9, type: 'lowpass', gain: 0.6, rate: 0.8 + Math.random() * 0.4 }); break;
      case 'land': {
        const o = b(0.6);
        this._noise(o, { dur: 0.09, freq: 380, q: 0.8, type: 'lowpass', gain: 0.9 });
        break;
      }
      case 'slide': this._noise(b(0.5), { dur: 0.42, freq: 620, q: 0.7, gain: 0.55, attack: 0.03, rate: 0.8 }); break;
      case 'mantle': {
        const o = b(0.5);
        this._noise(o, { dur: 0.1, freq: 420, q: 0.8, type: 'lowpass', gain: 0.9 });
        this._noise(o, { dur: 0.12, freq: 900, q: 1, gain: 0.35, attack: 0.12 });
        break;
      }
      case 'power': {
        const o = b(0.6);
        [523, 659, 784, 1046].forEach((f0, i) => this._tone(o, { f0, dur: 0.1, type: 'triangle', gain: 0.35, delay: i * 0.055 }));
        break;
      }
      case 'streak': {
        const o = b(0.6);
        [659, 880, 1175].forEach((f0, i) => this._tone(o, { f0, dur: 0.13, type: 'square', gain: 0.12, delay: i * 0.08 }));
        break;
      }
      case 'poof': this._noise(b(0.5), { dur: 0.22, freq: 520, q: 0.6, gain: 0.5, attack: 0.02, rate: 1.1 }); break;
      case 'impact': this._noise(b(0.45), { dur: 0.05, freq: 900 + Math.random() * 1500, q: 1.2, gain: 0.55, rate: 0.9 + Math.random() * 0.5 }); break;
      case 'whiz': this._noise(b(0.3), { dur: 0.08, freq: 4200, q: 6, gain: 0.3, attack: 0.015, rate: 1.6 }); break;
      case 'magout': this._noise(b(0.5), { dur: 0.03, freq: 1600, q: 3, gain: 0.5 }); break;
      case 'magin': {
        const o = b(0.55);
        this._noise(o, { dur: 0.035, freq: 1200, q: 3, gain: 0.6 });
        this._tone(o, { f0: 300, f1: 160, dur: 0.04, type: 'triangle', gain: 0.3 });
        break;
      }
      case 'bolt': {
        const o = b(0.55);
        this._noise(o, { dur: 0.025, freq: 2400, q: 3, gain: 0.55 });
        this._noise(o, { dur: 0.03, freq: 1800, q: 3, gain: 0.5, attack: 0.07 });
        break;
      }
      case 'draw': this._noise(b(0.4), { dur: 0.06, freq: 1400, q: 1.6, gain: 0.35, rate: 1.2 }); break;
      case 'buy': {
        const o = b(0.5);
        this._tone(o, { f0: 880, dur: 0.04, type: 'sine', gain: 0.3 });
        this._tone(o, { f0: 1320, dur: 0.06, type: 'sine', gain: 0.25, delay: 0.04 });
        break;
      }
      case 'click': this._tone(b(0.4), { f0: 1100, dur: 0.025, type: 'sine', gain: 0.25 }); break;
      case 'nade_throw': this._noise(b(0.5), { dur: 0.12, freq: 1700, q: 2, gain: 0.3, attack: 0.035, rate: 1.3 }); break;
      case 'nade_bounce': {
        const o = b(0.5);
        this._tone(o, { f0: 1250, f1: 600, dur: 0.04, type: 'square', gain: 0.22 });
        this._noise(o, { dur: 0.02, freq: 2600, q: 3, gain: 0.18 });
        break;
      }
      case 'explosion': {
        const o = b(1.25);
        this._noise(o, { dur: 0.5, freq: 230, q: 0.4, type: 'lowpass', gain: 1.35 });
        this._noise(o, { dur: 0.08, freq: 1700, q: 0.7, gain: 0.7 });
        this._tone(o, { f0: 92, f1: 30, dur: 0.45, type: 'triangle', gain: 1.1 });
        break;
      }
      case 'fire': this._noise(b(0.4), { dur: 0.26, freq: 760 + Math.random() * 700, q: 0.8, gain: 0.16, attack: 0.05, rate: 0.9 }); break;
      case 'beep': this._tone(b(0.6), { f0: 1046, dur: 0.09, type: 'square', gain: 0.12 }); break;
      case 'go': {
        const o = b(0.7);
        this._tone(o, { f0: 523, dur: 0.08, type: 'square', gain: 0.1 });
        this._tone(o, { f0: 659, dur: 0.08, type: 'square', gain: 0.1, delay: 0.09 });
        this._tone(o, { f0: 784, dur: 0.14, type: 'square', gain: 0.12, delay: 0.18 });
        break;
      }
    }
  }

  startWind() {
    // faint desert ambience
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 240; f.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.028;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.012;
    lfo.connect(lfoG).connect(g.gain);
    src.connect(f).connect(g).connect(this.master);
    src.start(); lfo.start();
  }
}
