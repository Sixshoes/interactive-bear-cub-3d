/**
 * Lightweight pure Web Audio API synthesizer for tactile bear cub foley cues.
 * Muted by default until the user enables audio.
 */
export class SoundFx {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.noiseBuffer = null;
    this._lastPetTime = 0;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureContext();
    }
    return this.enabled;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      // 1-second soft pink-tinted noise buffer
      const length = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.02) * 0.85;
      }
      this.noiseBuffer = buffer;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _noiseBurst({ duration, freq, q = 1.4, gain = 0.06, delay = 0, sweepTo = null }) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, now + duration);
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.04, duration * 0.28));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now, Math.random() * 0.4, duration + 0.05);
  }

  playPetRustle(speed = 0.5) {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this._lastPetTime < 140) return;
    this._lastPetTime = now;
    const clamped = Math.max(0.2, Math.min(1.0, speed));
    this._noiseBurst({ duration: 0.14, freq: 720 + clamped * 480, q: 0.9, gain: 0.025 + clamped * 0.025 });
  }

  play(cue) {
    if (!this.enabled) return;
    if (cue === 'sniff') {
      this._noiseBurst({ duration: 0.13, freq: 950, q: 2.2, gain: 0.075, delay: 0.05 });
      this._noiseBurst({ duration: 0.12, freq: 1120, q: 2.0, gain: 0.068, delay: 0.24 });
      this._noiseBurst({ duration: 0.11, freq: 1020, q: 2.4, gain: 0.055, delay: 0.44 });
    } else if (cue === 'munch') {
      for (let i = 0; i < 4; i++) {
        this._noiseBurst({ duration: 0.09, freq: 480 + i * 70, q: 1.8, gain: 0.065, delay: i * 0.24 });
      }
    } else if (cue === 'shake') {
      this._noiseBurst({ duration: 0.65, freq: 420, sweepTo: 260, q: 0.7, gain: 0.07, delay: 0.05 });
      this._noiseBurst({ duration: 0.55, freq: 620, sweepTo: 320, q: 0.9, gain: 0.05, delay: 0.35 });
    } else if (cue === 'yawn') {
      this._noiseBurst({ duration: 1.15, freq: 520, sweepTo: 220, q: 2.6, gain: 0.055, delay: 0.28 });
    }
  }
}
