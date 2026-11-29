// WRECK YARD sounds: tiny WebAudio synth, no audio files, fully offline.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
  }
  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  setEnabled(on) { this.enabled = on; }
  blip(freq, dur, type = 'sine', vol = 0.5, slideTo = null) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, vol = 0.5, lowpass = 1200) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }
  thud(strength) {
    const v = Math.min(1, strength / 900);
    if (v < 0.08) return;
    this.blip(90, 0.12, 'sine', 0.5 * v, 45);
    this.noise(0.08, 0.25 * v, 500);
  }
  crack() { this.noise(0.12, 0.4, 2400); this.blip(220, 0.08, 'square', 0.15, 90); }
  boom() {
    this.noise(0.7, 0.9, 900);
    this.blip(70, 0.6, 'sine', 0.9, 28);
    this.blip(140, 0.25, 'square', 0.3, 40);
  }
  pop() { this.blip(520, 0.09, 'sine', 0.35, 880); }
  place() { this.blip(320, 0.06, 'triangle', 0.3, 240); }
  win() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => setTimeout(() => this.blip(f, 0.22, 'triangle', 0.45), i * 110));
  }
  click() { this.blip(660, 0.05, 'square', 0.18); }
  launch() { this.noise(0.25, 0.4, 1800); this.blip(180, 0.3, 'sawtooth', 0.25, 720); }
  quake() { this.noise(0.9, 0.5, 300); this.blip(45, 0.9, 'sine', 0.6, 30); }
}
