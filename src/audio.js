// Synthesized Web Audio SFX + optional Peaceful Piano ambience (no audio files).
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = false;
    this.master = null;
    this.musicGain = null;
    this.musicTimer = null;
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
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicOn ? 0.22 : 0;
        this.musicGain.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.musicOn && !this.musicTimer) this.startMusicLoop();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  }

  setMusic(on) {
    this.musicOn = !!on;
    if (this.musicGain) this.musicGain.gain.value = this.musicOn ? 0.22 : 0;
    if (this.musicOn) {
      this.unlock();
      if (!this.musicTimer) this.startMusicLoop();
    } else if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  startMusicLoop() {
    if (!this.musicOn) return;
    // Soft C-major / A-minor pentatonic piano notes
    const scale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
    const playNote = (freq, delay, dur, vol) => {
      if (!this.ctx || !this.musicOn) return;
      const t0 = this.ctx.currentTime + delay;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = 'sine'; o2.type = 'triangle';
      o1.frequency.setValueAtTime(freq, t0);
      o2.frequency.setValueAtTime(freq * 2, t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.14;
      o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.musicGain);
      o1.start(t0); o2.start(t0);
      o1.stop(t0 + dur + 0.05); o2.stop(t0 + dur + 0.05);
    };
    const root = scale[Math.floor(Math.random() * 5)];
    playNote(root * 0.5, 0, 3.8, 0.35);
    playNote(root, 0.15, 3.4, 0.3);
    playNote(scale[Math.floor(Math.random() * scale.length)], 0.8 + Math.random() * 0.7, 2.8, 0.25);
    if (Math.random() < 0.6) {
      playNote(scale[Math.floor(Math.random() * scale.length)], 1.9 + Math.random() * 0.8, 2.5, 0.2);
    }
    this.musicTimer = setTimeout(() => {
      this.musicTimer = null;
      this.startMusicLoop();
    }, 4500 + Math.random() * 3500);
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

  tone({ freq = 440, dur = 0.08, type = 'square', gain = 0.15, slide = 0, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.01);
  }

  step(material) {
    if (material === 'sand') this.burst({ dur: 0.07, freq: 2400, q: 0.7, gain: 0.16, type: 'highpass' });
    else if (material === 'wood') this.tone({ freq: 150, dur: 0.05, type: 'triangle', gain: 0.16, slide: -40 });
    else if (material === 'stone') this.burst({ dur: 0.05, freq: 1100, q: 1.8, gain: 0.18 });
    else this.burst({ dur: 0.06, freq: 1400, q: 0.8, gain: 0.16 });
  }

  hit(material) {
    if (material === 'wood') this.tone({ freq: 190, dur: 0.05, type: 'triangle', gain: 0.15, slide: -50 });
    else if (material === 'stone') this.burst({ dur: 0.05, freq: 1300, q: 2.2, gain: 0.22 });
    else this.burst({ dur: 0.05, freq: 950, q: 0.9, gain: 0.16 });
  }

  brk(material) {
    if (material === 'glass') {
      this.tone({ freq: 2200, dur: 0.1, type: 'sine', gain: 0.18, slide: -600 });
      this.tone({ freq: 3100, dur: 0.08, type: 'triangle', gain: 0.14, delay: 0.03 });
      this.burst({ dur: 0.1, freq: 3200, q: 0.7, gain: 0.25, type: 'highpass' });
      return;
    }
    const f = material === 'stone' ? 680 : material === 'wood' ? 420 : material === 'sand' ? 1900 : 800;
    this.burst({ dur: 0.15, freq: f, q: 0.9, gain: 0.5, slide: -f * 0.45 });
    this.tone({ freq: material === 'wood' ? 220 : 170, dur: 0.09, type: 'triangle', gain: 0.2, slide: -75 });
  }

  place(material) {
    const f = material === 'wood' ? 270 : material === 'grass' ? 200 : material === 'glass' ? 520 : 155;
    this.tone({ freq: f, dur: 0.1, type: 'triangle', gain: 0.3, slide: -60 });
    this.burst({ dur: 0.07, freq: f * 3, q: 1, gain: 0.2 });
  }

  pickup() {
    this.tone({ freq: 580, dur: 0.07, type: 'sine', gain: 0.2, slide: 360 });
  }

  craft() {
    this.tone({ freq: 523, dur: 0.09, type: 'triangle', gain: 0.22 });
    this.tone({ freq: 659, dur: 0.12, type: 'triangle', gain: 0.22, delay: 0.07 });
    this.tone({ freq: 784, dur: 0.15, type: 'triangle', gain: 0.22, delay: 0.14 });
  }

  eat() {
    this.burst({ dur: 0.07, freq: 1100, q: 1.0, gain: 0.28 });
    this.burst({ dur: 0.07, freq: 1400, q: 1.0, gain: 0.24 });
    this.tone({ freq: 340, dur: 0.06, type: 'triangle', gain: 0.14, delay: 0.09, slide: 120 });
  }

  hurt() {
    this.tone({ freq: 210, dur: 0.18, type: 'sawtooth', gain: 0.22, slide: -120 });
    this.burst({ dur: 0.12, freq: 500, q: 0.7, gain: 0.35 });
  }

  boop(type) {
    const f = type === 'chicken' ? 760 : type === 'pig' ? 280 : type === 'cow' ? 160 : 420;
    this.tone({ freq: f, dur: 0.14, type: 'triangle', gain: 0.2, slide: f * 0.25 });
  }

  splash() {
    this.burst({ dur: 0.35, freq: 1200, q: 0.6, gain: 0.4, type: 'lowpass', slide: -800 });
  }

  tick() {
    this.tone({ freq: 900, dur: 0.035, type: 'square', gain: 0.06 });
  }

  toolBreak() {
    this.burst({ dur: 0.14, freq: 1800, q: 1.2, gain: 0.48, type: 'highpass' });
    this.tone({ freq: 380, dur: 0.08, type: 'square', gain: 0.22, slide: -240 });
    this.tone({ freq: 190, dur: 0.11, type: 'triangle', gain: 0.24, delay: 0.05, slide: -110 });
  }

  slimeBonk(popped = false) {
    if (popped) {
      this.tone({ freq: 320, dur: 0.09, type: 'sine', gain: 0.28, slide: 420 });
      this.burst({ dur: 0.11, freq: 1200, q: 1.4, gain: 0.26 });
    } else {
      this.tone({ freq: 240, dur: 0.1, type: 'sine', gain: 0.24, slide: 140 });
      this.burst({ dur: 0.06, freq: 900, q: 1.2, gain: 0.18 });
    }
  }

  levelUp() {
    this.tone({ freq: 784, dur: 0.1, type: 'triangle', gain: 0.22 });
    this.tone({ freq: 988, dur: 0.11, type: 'triangle', gain: 0.22, delay: 0.08 });
    this.tone({ freq: 1175, dur: 0.18, type: 'sine', gain: 0.24, delay: 0.16 });
  }
}
