// Audio sintetizado con Web Audio (sin muestras externas): público en capas, silbato, golpeos, postes, red,
// botes y música original generada por código con ducking. Volúmenes separados guardados en localStorage.
const KEY = 'rf.audio.v1';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, crowd: 0.7, sfx: 0.8, music: 0.45 };
    try {
      Object.assign(this.vol, JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch {
      /* valores por defecto */
    }
    this.excite = 0.2;
    this.musicOn = false;
  }
  // Debe llamarse tras un gesto del usuario.
  start() {
    if (this.ctx) {
      this.ctx.resume?.();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.bus = {};
    this.out = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.out.connect(comp).connect(ctx.destination);
    for (const k of ['crowd', 'sfx', 'music']) {
      this.bus[k] = ctx.createGain();
      this.bus[k].connect(this.out);
    }
    this.duck = ctx.createGain();
    this.duck.connect(this.bus.music);
    this.applyVolumes();
    // ruido base
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2 + w * 0.02) * 0.6;
      }
    }
    this.noise = buf;
    this.crowdLayers();
  }
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(this.vol.master, t, 0.05);
    for (const k of ['crowd', 'sfx', 'music']) this.bus[k].gain.setTargetAtTime(this.vol[k], t, 0.05);
  }
  setVolume(k, v) {
    this.vol[k] = v;
    localStorage.setItem(KEY, JSON.stringify(this.vol));
    this.applyVolumes();
  }
  noiseSrc(loop = true) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = loop;
    s.loopStart = Math.random();
    return s;
  }
  crowdLayers() {
    const ctx = this.ctx;
    const mk = (freq, q, gain) => {
      const s = this.noiseSrc();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      s.connect(f).connect(g).connect(this.bus.crowd);
      s.start(0, Math.random() * 2);
      return { g, f };
    };
    this.murmur = mk(420, 0.6, 0);
    this.roar = mk(900, 0.8, 0);
    // cánticos: ruido modulado en amplitud con formantes vocales
    const s = this.noiseSrc();
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 650;
    f1.Q.value = 6;
    const am = ctx.createGain();
    am.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 2.1;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    const chantG = ctx.createGain();
    chantG.gain.value = 0;
    s.connect(f1).connect(am).connect(chantG).connect(this.bus.crowd);
    s.start();
    lfo.start();
    this.chant = { g: chantG };
  }
  // estado del público: 0 (tranquilo) … 1 (gol); venue pequeño = menos gente
  setCrowd(excite, size = 1) {
    if (!this.ctx) return;
    this.excite = excite;
    const t = this.ctx.currentTime;
    this.murmur.g.gain.setTargetAtTime(0.55 * size, t, 0.6);
    this.roar.g.gain.setTargetAtTime(Math.max(0, excite - 0.25) * 1.4 * size, t, 0.25);
    this.chant.g.gain.setTargetAtTime((excite < 0.5 ? 0.25 : 0.1) * size, t, 1.2);
  }
  cheer(power = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const s = this.noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(700, t);
    f.frequency.linearRampToValueAtTime(1400, t + 0.6);
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1.6 * power, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.01, t + 4.5);
    s.connect(f).connect(g).connect(this.bus.crowd);
    s.start(t);
    s.stop(t + 4.6);
    this.duckMusic(4);
  }
  ooh() {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const s = this.noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(320, t + 1.2);
    f.Q.value = 5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1.2, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.01, t + 1.6);
    s.connect(f).connect(g).connect(this.bus.crowd);
    s.start(t);
    s.stop(t + 1.7);
  }
  whistle(kind = 'short') {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const blasts = kind === 'end' ? [0, 0.45, 0.9] : kind === 'half' ? [0, 0.5] : [0];
    const dur = kind === 'end' || kind === 'half' ? 0.38 : kind === 'long' ? 0.8 : 0.28;
    for (const o of blasts) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 2900;
      const vib = ctx.createOscillator();
      vib.frequency.value = 28;
      const vg = ctx.createGain();
      vg.gain.value = 180;
      vib.connect(vg).connect(osc.frequency);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2900;
      f.Q.value = 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + o);
      g.gain.linearRampToValueAtTime(0.22, t + o + 0.02);
      g.gain.setValueAtTime(0.22, t + o + dur - 0.05);
      g.gain.linearRampToValueAtTime(0, t + o + dur);
      osc.connect(f).connect(g).connect(this.bus.sfx);
      osc.start(t + o);
      vib.start(t + o);
      osc.stop(t + o + dur + 0.02);
      vib.stop(t + o + dur + 0.02);
    }
  }
  kick(power = 10, part = 'foot') {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const p = Math.min(1, power / 30);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(part === 'head' ? 210 : 150, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25 + p * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.bus.sfx);
    o.start(t);
    o.stop(t + 0.18);
    const n = this.noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18 + p * 0.3, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f).connect(ng).connect(this.bus.sfx);
    n.start(t);
    n.stop(t + 0.06);
  }
  bounce(v) {
    if (!this.ctx || v < 1.5) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.4, v * 0.04), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(this.bus.sfx);
    o.start(t);
    o.stop(t + 0.12);
  }
  post(v) {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    for (const [fr, a] of [
      [523, 0.3],
      [1307, 0.18],
      [2471, 0.1],
      [3801, 0.06],
    ]) {
      const o = ctx.createOscillator();
      o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(a * Math.min(1, v / 15), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      o.connect(g).connect(this.bus.sfx);
      o.start(t);
      o.stop(t + 1.3);
    }
    this.ooh();
  }
  net(v) {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const n = this.noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.5, v * 0.025), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    n.connect(f).connect(g).connect(this.bus.sfx);
    n.start(t);
    n.stop(t + 0.4);
  }
  ui() {
    if (!this.ctx) return;
    const ctx = this.ctx,
      t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(this.bus.sfx);
    o.start(t);
    o.stop(t + 0.1);
  }
  duckMusic(sec = 2) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(0.25, t, 0.08);
    this.duck.gain.setTargetAtTime(1, t + sec, 0.6);
  }
  // Música original: progresión i–VI–III–VII con pad, bajo y percusión programados.
  music(on) {
    if (!this.ctx) return;
    this.musicOn = on;
    if (!on) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
      return;
    }
    if (this.musicTimer) return;
    const ctx = this.ctx;
    const bpm = 112,
      beat = 60 / bpm;
    const chords = [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ];
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let next = ctx.currentTime + 0.1,
      step = 0;
    const sched = () => {
      while (next < ctx.currentTime + 0.4) {
        const bar = Math.floor(step / 8) % 4;
        const ch = chords[bar];
        if (step % 8 === 0)
          for (const n of ch) {
            const o = ctx.createOscillator();
            o.type = 'sawtooth';
            o.frequency.value = hz(n);
            o.detune.value = (Math.random() - 0.5) * 12;
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = 1100;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0, next);
            g.gain.linearRampToValueAtTime(0.035, next + 0.4);
            g.gain.linearRampToValueAtTime(0, next + beat * 8);
            o.connect(f).connect(g).connect(this.duck);
            o.start(next);
            o.stop(next + beat * 8 + 0.05);
          }
        // bajo
        if (step % 2 === 0) {
          const o = ctx.createOscillator();
          o.type = 'triangle';
          o.frequency.value = hz(ch[0] - 24 + (step % 4 === 2 ? 7 : 0));
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.16, next);
          g.gain.exponentialRampToValueAtTime(0.001, next + beat * 0.9);
          o.connect(g).connect(this.duck);
          o.start(next);
          o.stop(next + beat);
        }
        // bombo y caja
        if (step % 4 === 0 || step % 4 === 2) {
          const kick = step % 4 === 0;
          const o = ctx.createOscillator();
          o.frequency.setValueAtTime(kick ? 140 : 220, next);
          o.frequency.exponentialRampToValueAtTime(kick ? 45 : 120, next + 0.1);
          const g = ctx.createGain();
          g.gain.setValueAtTime(kick ? 0.35 : 0.12, next);
          g.gain.exponentialRampToValueAtTime(0.001, next + 0.15);
          o.connect(g).connect(this.duck);
          o.start(next);
          o.stop(next + 0.16);
          if (!kick) {
            const n = this.noiseSrc(false);
            const hg = ctx.createGain();
            hg.gain.setValueAtTime(0.12, next);
            hg.gain.exponentialRampToValueAtTime(0.001, next + 0.12);
            n.connect(hg).connect(this.duck);
            n.start(next);
            n.stop(next + 0.13);
          }
        }
        // charles
        const n = this.noiseSrc(false);
        const hf = ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.value = 7000;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.03, next);
        hg.gain.exponentialRampToValueAtTime(0.001, next + 0.04);
        n.connect(hf).connect(hg).connect(this.duck);
        n.start(next);
        n.stop(next + 0.05);
        next += beat / 2;
        step++;
      }
    };
    this.musicTimer = setInterval(sched, 100);
    sched();
  }
}
