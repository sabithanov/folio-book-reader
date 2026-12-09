/**
 * Procedural Web Audio API synthesizer for subtle, realistic paper-turning sounds.
 * Uses filtered noise envelopes with subtle pitch differences for forward vs. reverse turns.
 */

export class PaperSoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.noiseBuffer = null;
  }

  _ensureContext() {
    if (!this.enabled) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.55);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      // Generate soft pink-tinted noise for warm cotton-paper texture
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.18) * 0.6;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  /**
   * Play a natural paper turn rustle.
   * @param {'forward' | 'reverse' | 'cancel'} direction
   * @param {number} intensity 0.3 to 1.0
   */
  playTurn(direction = 'forward', intensity = 0.85) {
    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const isReverse = direction === 'reverse';
    const isCancel = direction === 'cancel';
    const duration = isCancel ? 0.18 : 0.34;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    // Bandpass shapes the "whoosh" of heavy matte paper
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.Q.value = isReverse ? 1.35 : 1.15;

    const startFreq = isReverse ? 680 : 880;
    const peakFreq = isReverse ? 1650 : 2150;
    const endFreq = isReverse ? 480 : 620;

    bandpass.frequency.setValueAtTime(startFreq, now);
    bandpass.frequency.exponentialRampToValueAtTime(peakFreq, now + duration * 0.42);
    bandpass.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    // High-shelf softens harshness
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 3400;

    // Volume envelope: soft lift -> crisp air sweep -> quiet settle
    const gain = ctx.createGain();
    const peakGain = (isCancel ? 0.055 : 0.095) * Math.max(0.35, Math.min(1, intensity));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain * 0.65, now + duration * 0.18);
    gain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.48);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);

    source.start(now);
    source.stop(now + duration + 0.04);
  }
}
