// Tiny synthesized sound effects using the Web Audio API (no audio files).
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  burst({ dur = 0.12, freq = 900, q = 1.2, gain = 0.5, type = 'bandpass', slide = 0 }) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(dur + 0.02);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ctx.currentTime + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start();
    src.stop(ctx.currentTime + dur + 0.02);
  }

  tone({ freq = 440, dur = 0.08, type = 'square', gain = 0.15, slide = 0 }) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start();
    o.stop(ctx.currentTime + dur + 0.01);
  }

  step(material) {
    const f = material === 'grass' ? 1400 : material === 'sand' ? 2200 : material === 'wood' ? 700 : 1000;
    this.burst({ dur: 0.06, freq: f, q: 0.8, gain: 0.18, type: material === 'sand' ? 'highpass' : 'bandpass' });
  }

  brk(material) {
    const f = material === 'stone' ? 600 : material === 'wood' ? 420 : material === 'glass' ? 2600 : 800;
    this.burst({ dur: 0.16, freq: f, q: 0.9, gain: 0.55, slide: -f * 0.5 });
    this.tone({ freq: material === 'glass' ? 1800 : 180, dur: 0.09, type: 'triangle', gain: 0.18, slide: -80 });
  }

  place(material) {
    const f = material === 'wood' ? 260 : material === 'grass' ? 200 : 150;
    this.tone({ freq: f, dur: 0.1, type: 'triangle', gain: 0.3, slide: -60 });
    this.burst({ dur: 0.07, freq: f * 3, q: 1, gain: 0.2 });
  }

  splash() {
    this.burst({ dur: 0.35, freq: 1200, q: 0.6, gain: 0.4, type: 'lowpass', slide: -800 });
  }

  tick() {
    this.tone({ freq: 900, dur: 0.035, type: 'square', gain: 0.06 });
  }
}

