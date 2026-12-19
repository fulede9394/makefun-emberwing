// All sound is synthesised: a puttering engine, slipstream wind, gate
// chimes and the odd warning. Nothing loads, nothing phones home.

export class SoundDeck {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows the throttle.
    this.engineOsc = [0, 1].map((i) => {
      const o = ctx.createOscillator();
      o.type = i ? 'square' : 'sawtooth';
      o.frequency.value = 55;
      return o;
    });
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    for (const o of this.engineOsc) { o.connect(this.engineFilter); o.start(); }
    this.engineFilter.connect(this.engineGain).connect(this.master);

    // Wind: looped noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = last * 0.92 + (Math.random() * 2 - 1) * 0.08; data[i] = last * 3; }
    this.windSrc = ctx.createBufferSource();
    this.windSrc.buffer = buf;
    this.windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(windFilter).connect(this.windGain).connect(this.master);
    this.windSrc.start();
  }

  setFlight(throttle, speed, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = running && !this.muted;
    const rpm = 48 + throttle * 95 + speed * 0.12;
    this.engineOsc[0].frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc[1].frequency.setTargetAtTime(rpm * 1.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(on ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(on ? Math.min(0.14, speed * 0.0016) : 0, t, 0.2);
  }

  tone(freq, at, dur, type = 'sine', vol = 0.16) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  gate(combo) {
    const base = 660 * Math.pow(2, Math.min(combo, 8) / 12);
    this.tone(base, 0, 0.35, 'triangle', 0.2);
    this.tone(base * 1.5, 0.07, 0.4, 'triangle', 0.18);
    this.tone(base * 2, 0.14, 0.5, 'sine', 0.14);
  }

  stallWarn() { this.tone(1180, 0, 0.12, 'square', 0.05); }
  touchdown() { this.tone(120, 0, 0.25, 'sine', 0.22); this.tone(90, 0.05, 0.3, 'sine', 0.18); }

  crash() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = ctx.sampleRate * 0.6;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = ctx.createGain(); g.gain.value = 0.5;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    this.tone(55, 0, 0.7, 'sine', 0.3);
  }

  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.55, 'triangle', 0.18));
  }
}
