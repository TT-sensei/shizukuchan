export type AmbienceScene =
  | 'none'
  | 'map'
  | 'intake'
  | 'sedimentation'
  | 'filtration'
  | 'disinfection'
  | 'distribution'
  | 'goal';

interface ActiveAmbience {
  scene: AmbienceScene;
  gain: GainNode;
  bodyFilter: BiquadFilterNode;
  shimmerFilter: BiquadFilterNode;
  bodyGain: GainNode;
  shimmerGain: GainNode;
  baseBodyFreq: number;
  baseShimmerFreq: number;
  baseGain: number;
  intensity: number;
  cleanliness: number;
  bubbleTimer: number | null;
  stopNodes: () => void;
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;

  private bgm: HTMLAudioElement | null = null;
  private muted = false;
  private unlocked = false;
  private gestureBound = false;

  private desiredScene: AmbienceScene = 'none';
  private desiredIntensity = 0.6;
  private desiredCleanliness = 0;
  private activeAmbience: ActiveAmbience | null = null;

  constructor() {
    this.bindGestureRecovery();
  }

  private bindGestureRecovery(): void {
    if (this.gestureBound || typeof window === 'undefined') return;
    this.gestureBound = true;
    const resume = () => {
      if (this.muted) return;
      if (!this.unlocked) {
        this.unlock();
      } else if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          if (!this.muted && this.desiredScene !== 'none' && !this.activeAmbience) {
            this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
          }
        }).catch(() => {});
      }
      if (this.bgm && this.bgm.paused && !this.muted && this.unlocked) {
        void this.bgm.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', resume, { passive: true });
    window.addEventListener('keydown', resume, { passive: true });
    window.addEventListener('touchstart', resume, { passive: true });
  }

  private createNoiseBuffers(ctx: AudioContext): void {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * 3.0);

    // Seamless pink-ish noise (Paul Kellet's filter) for warm natural water flow
    const pinkBuf = ctx.createBuffer(1, length, sampleRate);
    const pink = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    // Crossfade last 2048 samples with start for clickless looping
    const fade = Math.min(2048, Math.floor(length * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      pink[length - fade + i] = pink[length - fade + i] * (1 - t) + pink[i] * t;
    }
    this.pinkNoiseBuf = pinkBuf;

    // White noise buffer for sparkling water shimmer, splash, and fizz
    const whiteBuf = ctx.createBuffer(1, length, sampleRate);
    const whiteData = whiteBuf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuf = whiteBuf;
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    this.unlocked = true;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();

        // Master output bus with gentle compressor to prevent clipping
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.setValueAtTime(0.88, this.ctx.currentTime);

        this.ambienceBus = this.ctx.createGain();
        this.ambienceBus.gain.setValueAtTime(0.85, this.ctx.currentTime);

        this.sfxBus.connect(this.masterGain);
        this.ambienceBus.connect(this.masterGain);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);

        this.createNoiseBuffers(this.ctx);

        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }

        if (!this.muted && this.desiredScene !== 'none') {
          this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
        }
      }
    } catch {
      this.ctx = null;
    }

    try {
      this.bgm = new Audio('assets/audio/bgm_adventure.mp3');
      this.bgm.loop = true;
      this.bgm.volume = this.desiredScene === 'map' || this.desiredScene === 'goal' ? 0.25 : 0.20;
      if (!this.muted) {
        void this.bgm.play().catch(() => {
          // Ignore autoplay restriction if triggered outside gesture
        });
      }
    } catch {
      this.bgm = null;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;

    if (this.bgm) {
      if (this.muted) {
        this.bgm.pause();
      } else if (this.unlocked) {
        void this.bgm.play().catch(() => {});
      }
    }

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      if (this.muted) {
        this.masterGain.gain.linearRampToValueAtTime(0, now + 0.08);
        this.stopAmbienceLayer(0.08);
      } else {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        this.masterGain.gain.linearRampToValueAtTime(1, now + 0.12);
        if (this.desiredScene !== 'none') {
          this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
        }
      }
    }

    return this.muted;
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.sfxBus) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // =========================================================================
  // AMBIENT WATER SOUNDSCAPES (Crossfaded per stage, pure Web Audio API)
  // =========================================================================

  public setAmbience(scene: AmbienceScene, intensity = 0.6, cleanliness?: number): void {
    this.desiredScene = scene;
    this.desiredIntensity = Math.max(0, Math.min(1, intensity));
    if (cleanliness !== undefined) {
      this.desiredCleanliness = Math.max(0, Math.min(4, cleanliness));
    }

    // Slightly duck BGM in stages so water ambience & bubbles shine
    if (this.bgm) {
      this.bgm.volume = scene === 'map' || scene === 'goal' || scene === 'none' ? 0.25 : 0.19;
    }

    if (this.muted || !this.ctx || !this.ambienceBus) {
      if (scene === 'none') {
        this.stopAmbienceLayer(0.2);
      }
      return;
    }

    if (this.activeAmbience && this.activeAmbience.scene === scene) {
      this.updateAmbienceParams(this.desiredIntensity, this.desiredCleanliness);
      return;
    }

    this.stopAmbienceLayer(0.42);
    if (scene !== 'none') {
      this.startAmbienceLayer(scene, this.desiredIntensity, this.desiredCleanliness);
    }
  }

  public updateAmbienceParams(intensity: number, cleanliness?: number): void {
    this.desiredIntensity = Math.max(0, Math.min(1, intensity));
    if (cleanliness !== undefined) {
      this.desiredCleanliness = Math.max(0, Math.min(4, cleanliness));
    }

    const amb = this.activeAmbience;
    if (!amb || !this.ctx || this.muted) return;

    amb.intensity = this.desiredIntensity;
    amb.cleanliness = this.desiredCleanliness;

    const now = this.ctx.currentTime;
    const cleanNorm = amb.cleanliness / 4; // 0..1
    const targetGain = amb.baseGain * (0.65 + 0.55 * amb.intensity);
    const bodyFreq = amb.baseBodyFreq * (0.9 + 0.25 * amb.intensity + 0.2 * cleanNorm);
    const shimmerFreq = amb.baseShimmerFreq * (0.85 + 0.3 * amb.intensity + 0.25 * cleanNorm);

    amb.gain.gain.setTargetAtTime(targetGain, now, 0.18);
    amb.bodyFilter.frequency.setTargetAtTime(bodyFreq, now, 0.22);
    amb.shimmerFilter.frequency.setTargetAtTime(shimmerFreq, now, 0.22);
    amb.shimmerGain.gain.setTargetAtTime(0.22 + 0.35 * amb.intensity + 0.22 * cleanNorm, now, 0.22);
  }

  private stopAmbienceLayer(fadeSec = 0.38): void {
    const old = this.activeAmbience;
    if (!old) return;
    this.activeAmbience = null;

    if (old.bubbleTimer !== null) {
      window.clearTimeout(old.bubbleTimer);
      old.bubbleTimer = null;
    }

    if (this.ctx) {
      const now = this.ctx.currentTime;
      try {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // Ignore if context closed
      }
      window.setTimeout(() => {
        old.stopNodes();
      }, Math.ceil((fadeSec + 0.08) * 1000));
    } else {
      old.stopNodes();
    }
  }

  private startAmbienceLayer(scene: AmbienceScene, intensity: number, cleanliness: number): void {
    if (!this.ctx || !this.ambienceBus || !this.pinkNoiseBuf || !this.whiteNoiseBuf || this.muted) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Scene-specific acoustic profiles
    const profiles: Record<
      Exclude<AmbienceScene, 'none'>,
      {
        bodyFreq: number;
        bodyQ: number;
        bodyType: BiquadFilterType;
        shimmerFreq: number;
        shimmerQ: number;
        lfoRate: number;
        lfoDepth: number;
        baseGain: number;
        bubbleMode: 'none' | 'river' | 'deep' | 'filter' | 'sparkle' | 'fountain';
      }
    > = {
      map: {
        bodyFreq: 540,
        bodyQ: 1.0,
        bodyType: 'bandpass',
        shimmerFreq: 1650,
        shimmerQ: 1.6,
        lfoRate: 0.16,
        lfoDepth: 95,
        baseGain: 0.036,
        bubbleMode: 'none',
      },
      intake: {
        bodyFreq: 380,
        bodyQ: 0.85,
        bodyType: 'bandpass',
        shimmerFreq: 1280,
        shimmerQ: 1.3,
        lfoRate: 0.22,
        lfoDepth: 110,
        baseGain: 0.095,
        bubbleMode: 'river',
      },
      sedimentation: {
        bodyFreq: 310,
        bodyQ: 0.9,
        bodyType: 'lowpass',
        shimmerFreq: 980,
        shimmerQ: 1.8,
        lfoRate: 0.14,
        lfoDepth: 65,
        baseGain: 0.075,
        bubbleMode: 'deep',
      },
      filtration: {
        bodyFreq: 860,
        bodyQ: 1.1,
        bodyType: 'bandpass',
        shimmerFreq: 2350,
        shimmerQ: 1.4,
        lfoRate: 0.36,
        lfoDepth: 180,
        baseGain: 0.082,
        bubbleMode: 'filter',
      },
      disinfection: {
        bodyFreq: 1150,
        bodyQ: 1.3,
        bodyType: 'bandpass',
        shimmerFreq: 2950,
        shimmerQ: 1.5,
        lfoRate: 0.26,
        lfoDepth: 140,
        baseGain: 0.064,
        bubbleMode: 'sparkle',
      },
      distribution: {
        bodyFreq: 760,
        bodyQ: 1.0,
        bodyType: 'bandpass',
        shimmerFreq: 2100,
        shimmerQ: 1.4,
        lfoRate: 0.28,
        lfoDepth: 150,
        baseGain: 0.076,
        bubbleMode: 'fountain',
      },
      goal: {
        bodyFreq: 980,
        bodyQ: 1.1,
        bodyType: 'bandpass',
        shimmerFreq: 2700,
        shimmerQ: 1.3,
        lfoRate: 0.32,
        lfoDepth: 170,
        baseGain: 0.072,
        bubbleMode: 'fountain',
      },
    };

    const cfg = profiles[scene as Exclude<AmbienceScene, 'none'>];
    if (!cfg) return;

    const cleanNorm = Math.max(0, Math.min(1, cleanliness / 4));

    const layerGain = ctx.createGain();
    layerGain.gain.setValueAtTime(0.0001, now);
    const targetGain = cfg.baseGain * (0.65 + 0.55 * intensity);
    layerGain.gain.linearRampToValueAtTime(targetGain, now + 0.5);
    layerGain.connect(this.ambienceBus);

    // Warm water body source (looped pink noise)
    const bodySrc = ctx.createBufferSource();
    bodySrc.buffer = this.pinkNoiseBuf;
    bodySrc.loop = true;

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = cfg.bodyType;
    bodyFilter.frequency.setValueAtTime(cfg.bodyFreq * (0.9 + 0.25 * intensity + 0.2 * cleanNorm), now);
    bodyFilter.Q.setValueAtTime(cfg.bodyQ, now);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.85, now);

    bodySrc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(layerGain);

    // Clean airy shimmer source (looped white noise)
    const shimmerSrc = ctx.createBufferSource();
    shimmerSrc.buffer = this.whiteNoiseBuf;
    shimmerSrc.loop = true;

    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.setValueAtTime(cfg.shimmerFreq * (0.85 + 0.3 * intensity + 0.25 * cleanNorm), now);
    shimmerFilter.Q.setValueAtTime(cfg.shimmerQ, now);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.22 + 0.35 * intensity + 0.22 * cleanNorm, now);

    shimmerSrc.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(layerGain);

    // Gentle LFO to give natural flowing wave motion
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(cfg.lfoRate, now);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(cfg.lfoDepth, now);
    lfo.connect(lfoGain);
    lfoGain.connect(bodyFilter.frequency);
    lfoGain.connect(shimmerFilter.frequency);

    bodySrc.start(now, Math.random() * 1.5);
    shimmerSrc.start(now, Math.random() * 1.5);
    lfo.start(now);

    const amb: ActiveAmbience = {
      scene,
      gain: layerGain,
      bodyFilter,
      shimmerFilter,
      bodyGain,
      shimmerGain,
      baseBodyFreq: cfg.bodyFreq,
      baseShimmerFreq: cfg.shimmerFreq,
      baseGain: cfg.baseGain,
      intensity,
      cleanliness,
      bubbleTimer: null,
      stopNodes: () => {
        try { bodySrc.stop(); } catch {}
        try { shimmerSrc.stop(); } catch {}
        try { lfo.stop(); } catch {}
        try { bodySrc.disconnect(); } catch {}
        try { shimmerSrc.disconnect(); } catch {}
        try { lfo.disconnect(); } catch {}
        try { lfoGain.disconnect(); } catch {}
        try { bodyFilter.disconnect(); } catch {}
        try { shimmerFilter.disconnect(); } catch {}
        try { bodyGain.disconnect(); } catch {}
        try { shimmerGain.disconnect(); } catch {}
        try { layerGain.disconnect(); } catch {}
      },
    };

    this.activeAmbience = amb;

    // Schedule gentle, organic ambient "ポコポコ" bubbles / sparkling drops
    if (cfg.bubbleMode !== 'none') {
      const bubbleMode = cfg.bubbleMode;
      const scheduleNext = () => {
        if (this.activeAmbience !== amb || this.muted) return;

        let minMs = 1500;
        let maxMs = 2800;
        if (bubbleMode === 'river') {
          minMs = 1700 - amb.intensity * 650;
          maxMs = 3100 - amb.intensity * 900;
        } else if (bubbleMode === 'deep') {
          minMs = 1150;
          maxMs = 2250;
        } else if (bubbleMode === 'filter') {
          minMs = amb.intensity >= 0.65 ? 580 : 1400;
          maxMs = amb.intensity >= 0.65 ? 1250 : 2500;
        } else if (bubbleMode === 'sparkle') {
          minMs = amb.intensity >= 0.65 ? 550 : 1450;
          maxMs = amb.intensity >= 0.65 ? 1150 : 2600;
        } else if (bubbleMode === 'fountain') {
          minMs = 1100 - amb.intensity * 350;
          maxMs = 2100 - amb.intensity * 550;
        }

        const delay = Math.max(360, minMs + Math.random() * Math.max(200, maxMs - minMs));
        amb.bubbleTimer = window.setTimeout(() => {
          if (this.activeAmbience !== amb || this.muted) return;
          this.triggerAmbientBubble(bubbleMode, amb.intensity, amb.cleanliness);
          scheduleNext();
        }, delay);
      };

      // Slight initial delay before first ambient bubble
      amb.bubbleTimer = window.setTimeout(() => {
        if (this.activeAmbience !== amb || this.muted) return;
        this.triggerAmbientBubble(bubbleMode, amb.intensity, amb.cleanliness);
        scheduleNext();
      }, 650 + Math.random() * 650);
    }
  }

  private triggerAmbientBubble(
    mode: 'river' | 'deep' | 'filter' | 'sparkle' | 'fountain',
    intensity: number,
    cleanliness: number
  ): void {
    if (!this.ctx || !this.ambienceBus || this.muted || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const cleanBoost = 1 + (cleanliness / 4) * 0.16;

    if (mode === 'deep') {
      // Soft underwater "ポコ…ポコ" (1 or 2 gentle bubbles)
      const count = Math.random() < 0.55 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.095 + Math.random() * 0.05);
        const f0 = (230 + Math.random() * 140) * cleanBoost;
        this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.78, 0.09, 0.042);
      }
    } else if (mode === 'filter') {
      // Crisp percolating sand-filter "ポコポコ" (2-3 gentle bubbles)
      const count = intensity >= 0.65 ? (Math.random() < 0.5 ? 3 : 2) : 1;
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.072 + Math.random() * 0.035);
        const f0 = (390 + Math.random() * 240 + i * 55) * cleanBoost;
        this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.85, 0.075, 0.045);
      }
    } else if (mode === 'sparkle') {
      // Delicate sparkling disinfection bubbles + tiny crystalline glint
      const count = intensity >= 0.65 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const t = now + i * 0.068;
        const f0 = (620 + Math.random() * 340) * cleanBoost;
        this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.65, 0.065, 0.036);
      }
      if (intensity >= 0.65 && Math.random() < 0.35) {
        const chimeNotes = [1318.5, 1567.98, 1760, 2093];
        const freq = chimeNotes[Math.floor(Math.random() * chimeNotes.length)];
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + 0.05);
        g.gain.setValueAtTime(0.0001, now + 0.05);
        g.gain.linearRampToValueAtTime(0.022, now + 0.065);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        osc.connect(g);
        g.connect(this.ambienceBus);
        osc.start(now + 0.05);
        osc.stop(now + 0.26);
      }
    } else if (mode === 'river') {
      // Soft river eddy bubble
      const f0 = 300 + Math.random() * 190;
      this.scheduleBubbleVoice(ctx, this.ambienceBus, now, f0, f0 * 1.7, 0.085, 0.038 * (0.7 + 0.4 * intensity));
    } else if (mode === 'fountain') {
      // Bright dancing fountain droplet
      const count = Math.random() < 0.5 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const t = now + i * 0.08;
        const f0 = 520 + Math.random() * 320;
        this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.8, 0.07, 0.036 * (0.7 + 0.4 * intensity));
      }
    }
  }

  private scheduleBubbleVoice(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration * 0.88);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  // =========================================================================
  // INTERACTIVE WATER SOUND EFFECTS
  // =========================================================================

  /** Cute resonant water droplet plop ("ぽちゃん / ぴちょん") */
  public playPlop(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(350, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.025);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.105);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.15);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.21, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.165);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.175);
  }

  /** Single crisp "ポコッ" water bubble */
  public playBubble(pitchScale = 1, volume = 0.16): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const base = (360 + Math.random() * 190) * pitchScale;
    this.scheduleBubbleVoice(ctx, this.sfxBus, now, base, base * 1.9, 0.105, volume);
  }

  /** Playful multi-bubble "ポコポコポコ！" sequence */
  public playPokoPoko(count = 3, brightness = 0.5): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const baseStart = 310 + brightness * 240;
    const stepRatios = [1.0, 1.18, 1.36, 1.52, 1.7];

    for (let i = 0; i < count; i++) {
      const t = now + i * (0.068 + Math.random() * 0.022);
      const jitter = 0.94 + Math.random() * 0.12;
      const f0 = baseStart * stepRatios[i % stepRatios.length] * jitter;
      const vol = Math.max(0.09, 0.16 - i * 0.012);
      this.scheduleBubbleVoice(ctx, this.sfxBus, t, f0, f0 * 1.88, 0.092, vol);
    }
  }

  /** Clean flowing water whoosh/surge (clarity 0..1 shifts from river-warm to crystal-clean) */
  public playWaterFlow(duration = 0.55, clarity = 0.6): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || !this.pinkNoiseBuf || !this.whiteNoiseBuf) return;
    const now = ctx.currentTime;
    const c = Math.max(0, Math.min(1, clarity));

    // Warm rushing body
    const bodySrc = ctx.createBufferSource();
    bodySrc.buffer = this.pinkNoiseBuf;
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.setValueAtTime(480 + c * 360, now);
    bodyFilter.frequency.exponentialRampToValueAtTime(920 + c * 680, now + duration * 0.55);
    bodyFilter.frequency.exponentialRampToValueAtTime(520 + c * 420, now + duration);
    bodyFilter.Q.setValueAtTime(1.1, now);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.18, now + duration * 0.22);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    bodySrc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(this.sfxBus);
    bodySrc.start(now, Math.random() * 1.5);
    bodySrc.stop(now + duration + 0.03);

    // Clean airy shimmer layer
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.whiteNoiseBuf;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.setValueAtTime(1700 + c * 1400, now);
    airFilter.Q.setValueAtTime(1.6, now);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.001, now);
    airGain.gain.linearRampToValueAtTime(0.035 + c * 0.055, now + duration * 0.25);
    airGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(this.sfxBus);
    airSrc.start(now, Math.random() * 1.5);
    airSrc.stop(now + duration + 0.03);

    // Soft trailing bubbles
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + duration * 0.28, 380 + c * 180, (380 + c * 180) * 1.85, 0.085, 0.11);
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + duration * 0.44, 490 + c * 220, (490 + c * 220) * 1.85, 0.08, 0.095);
  }

  /** Gentle water splash + ripple plops (for sedimentation mud tap / coagulant drop) */
  public playWaterSplash(intensity = 0.7): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuf) return;
    const now = ctx.currentTime;
    const scale = Math.max(0.3, Math.min(1.2, intensity));

    // Soft filtered splash transient
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    filter.Q.setValueAtTime(1.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09 * scale, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.21);

    // 2 cute water-drop "ポコッ・ポコッ" bubbles
    const f1 = 300 + Math.random() * 100;
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.01, f1, f1 * 1.85, 0.09, 0.15 * scale);
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.075, f1 * 1.28, f1 * 2.25, 0.085, 0.11 * scale);
  }

  /** Tactile pipe click; adds a subtle aquatic "ポコッ" when water is in the pipe */
  public playPipeClick(wet = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(490, now);
    osc.frequency.exponentialRampToValueAtTime(215, now + 0.062);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.08);

    if (wet) {
      const f0 = 370 + Math.random() * 130;
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.028, f0, f0 * 1.82, 0.08, 0.11);
    }
  }

  /** Sluice gate opening + rushing river water + poko-poko bubbles */
  public playGateOpen(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // Gentle mechanical sluice lift thump
    const lift = ctx.createOscillator();
    const liftGain = ctx.createGain();
    lift.type = 'triangle';
    lift.frequency.setValueAtTime(150, now);
    lift.frequency.exponentialRampToValueAtTime(260, now + 0.14);
    liftGain.gain.setValueAtTime(0.001, now);
    liftGain.gain.linearRampToValueAtTime(0.12, now + 0.02);
    liftGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    lift.connect(liftGain);
    liftGain.connect(this.sfxBus);
    lift.start(now);
    lift.stop(now + 0.18);

    this.playWaterFlow(0.62, 0.35);
    this.playPokoPoko(3, 0.35);
  }

  /** Swirling water paddle stir (speed 0..1 controls pitch & splash brightness) */
  public playStirSwirl(speed = 0.5): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || !this.pinkNoiseBuf) return;
    const now = ctx.currentTime;
    const s = Math.max(0.1, Math.min(1, speed));

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340 + s * 620, now);
    filter.frequency.exponentialRampToValueAtTime(520 + s * 880, now + 0.14);
    filter.Q.setValueAtTime(1.5, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09 + s * 0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.2);

    const f0 = 280 + s * 280;
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.02, f0, f0 * 1.75, 0.08, 0.11);
  }

  /** Stage 3: Water pouring through sand & gravel filter */
  public playSandFilterPour(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    this.playWaterFlow(0.75, 0.65);
    this.playPokoPoko(4, 0.55);
  }

  /** Stage 3: Collecting a clean water bubble in the filtration mini-game */
  public playCleanBubbleCollect(progress = 0.5): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const p = Math.max(0, Math.min(1, progress));
    const base = 460 + p * 220;

    // Juicy double "ポコッ・ポコッ"
    this.scheduleBubbleVoice(ctx, this.sfxBus, now, base, base * 1.9, 0.085, 0.15);
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.055, base * 1.25, base * 2.2, 0.08, 0.12);

    // Bright clean-water sparkle ping
    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1046.5 * (1 + p * 0.25), now + 0.04);
    pingGain.gain.setValueAtTime(0.001, now + 0.04);
    pingGain.gain.linearRampToValueAtTime(0.1, now + 0.055);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    ping.connect(pingGain);
    pingGain.connect(this.sfxBus);
    ping.start(now + 0.04);
    ping.stop(now + 0.24);
  }

  /** Stage 4: Effervescent sparkling chlorine fizz + crisp bubbles */
  public playChlorineFizz(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus || !this.whiteNoiseBuf) return;
    const now = ctx.currentTime;

    // High sparkling fizz
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2800, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.45);

    this.playPokoPoko(4, 0.85);
  }

  /** Stage 5: Clean water rushing to homes and school + fountain bubbles */
  public playWaterDeliver(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    this.playWaterFlow(0.95, 1.0);
    this.playPokoPoko(5, 0.9);
    this.playStageClear();
  }

  public playSparkle(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const notes = [880, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playWrong(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    [330, 260].forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  /** Joyful stage-clear water splash + ascending crystal sparkle chimes */
  public playClearSplash(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;

    // Crisp refreshing water splash transient
    if (this.whiteNoiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1950, now);
      filter.frequency.exponentialRampToValueAtTime(860, now + 0.24);
      filter.Q.setValueAtTime(1.3, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 1.5);
      src.stop(now + 0.28);
    }

    // Playful joyful "ポコポコポコ！" bubble arc
    this.playPokoPoko(4, 0.85);

    // Bright sparkling crystalline shimmer notes
    const sparkleNotes = [1046.5, 1318.51, 1567.98, 2093.0];
    sparkleNotes.forEach((freq, idx) => {
      const t = now + 0.04 + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playStageClear(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    // Subtle joyful water bubble flourish
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.22, 520, 980, 0.085, 0.09);
    this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.31, 660, 1220, 0.085, 0.085);
  }

  public playGoalFanfare(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const melody: Array<[number, number, number]> = [
      [523.25, 0.0, 0.14],
      [659.25, 0.11, 0.14],
      [783.99, 0.22, 0.14],
      [1046.5, 0.34, 0.25],
      [783.99, 0.56, 0.14],
      [1046.5, 0.70, 0.55],
    ];
    melody.forEach(([freq, offset, dur]) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
    // Celebratory sparkling fountain shimmer
    this.playWaterFlow(0.9, 1.0);
  }
}

export const sound = new SoundManager();
