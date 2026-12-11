(() => {
  // src/audio.ts
  var SoundManager = class {
    ctx = null;
    masterGain = null;
    sfxBus = null;
    ambienceBus = null;
    pinkNoiseBuf = null;
    whiteNoiseBuf = null;
    bgm = null;
    muted = false;
    unlocked = false;
    gestureBound = false;
    desiredScene = "none";
    desiredIntensity = 0.6;
    desiredCleanliness = 0;
    activeAmbience = null;
    constructor() {
      this.bindGestureRecovery();
    }
    bindGestureRecovery() {
      if (this.gestureBound || typeof window === "undefined") return;
      this.gestureBound = true;
      const resume = () => {
        if (this.muted) return;
        if (!this.unlocked) {
          this.unlock();
        } else if (this.ctx && this.ctx.state === "suspended") {
          void this.ctx.resume().then(() => {
            if (!this.muted && this.desiredScene !== "none" && !this.activeAmbience) {
              this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
            }
          }).catch(() => {
          });
        }
        if (this.bgm && this.bgm.paused && !this.muted && this.unlocked) {
          void this.bgm.play().catch(() => {
          });
        }
      };
      window.addEventListener("pointerdown", resume, { passive: true });
      window.addEventListener("keydown", resume, { passive: true });
      window.addEventListener("touchstart", resume, { passive: true });
    }
    createNoiseBuffers(ctx) {
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 3);
      const pinkBuf = ctx.createBuffer(1, length, sampleRate);
      const pink = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
      const fade = Math.min(2048, Math.floor(length * 0.05));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        pink[length - fade + i] = pink[length - fade + i] * (1 - t) + pink[i] * t;
      }
      this.pinkNoiseBuf = pinkBuf;
      const whiteBuf = ctx.createBuffer(1, length, sampleRate);
      const whiteData = whiteBuf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        whiteData[i] = Math.random() * 2 - 1;
      }
      this.whiteNoiseBuf = whiteBuf;
    }
    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === "suspended" && !this.muted) {
          void this.ctx.resume().catch(() => {
          });
        }
        return;
      }
      this.unlocked = true;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          const compressor = this.ctx.createDynamicsCompressor();
          compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
          compressor.knee.setValueAtTime(18, this.ctx.currentTime);
          compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
          compressor.attack.setValueAtTime(5e-3, this.ctx.currentTime);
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
          if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {
            });
          }
          if (!this.muted && this.desiredScene !== "none") {
            this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
          }
        }
      } catch {
        this.ctx = null;
      }
      try {
        this.bgm = new Audio("assets/audio/bgm_adventure.mp3");
        this.bgm.loop = true;
        this.bgm.volume = this.desiredScene === "map" || this.desiredScene === "goal" ? 0.25 : 0.2;
        if (!this.muted) {
          void this.bgm.play().catch(() => {
          });
        }
      } catch {
        this.bgm = null;
      }
    }
    isMuted() {
      return this.muted;
    }
    toggleMute() {
      this.muted = !this.muted;
      if (this.bgm) {
        if (this.muted) {
          this.bgm.pause();
        } else if (this.unlocked) {
          void this.bgm.play().catch(() => {
          });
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
          if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {
            });
          }
          this.masterGain.gain.linearRampToValueAtTime(1, now + 0.12);
          if (this.desiredScene !== "none") {
            this.startAmbienceLayer(this.desiredScene, this.desiredIntensity, this.desiredCleanliness);
          }
        }
      }
      return this.muted;
    }
    ensureCtx() {
      if (this.muted) return null;
      if (!this.ctx) this.unlock();
      if (!this.ctx || !this.sfxBus) return null;
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {
        });
      }
      return this.ctx;
    }
    // =========================================================================
    // AMBIENT WATER SOUNDSCAPES (Crossfaded per stage, pure Web Audio API)
    // =========================================================================
    setAmbience(scene, intensity = 0.6, cleanliness) {
      this.desiredScene = scene;
      this.desiredIntensity = Math.max(0, Math.min(1, intensity));
      if (cleanliness !== void 0) {
        this.desiredCleanliness = Math.max(0, Math.min(4, cleanliness));
      }
      if (this.bgm) {
        this.bgm.volume = scene === "map" || scene === "goal" || scene === "none" ? 0.25 : 0.19;
      }
      if (this.muted || !this.ctx || !this.ambienceBus) {
        if (scene === "none") {
          this.stopAmbienceLayer(0.2);
        }
        return;
      }
      if (this.activeAmbience && this.activeAmbience.scene === scene) {
        this.updateAmbienceParams(this.desiredIntensity, this.desiredCleanliness);
        return;
      }
      this.stopAmbienceLayer(0.42);
      if (scene !== "none") {
        this.startAmbienceLayer(scene, this.desiredIntensity, this.desiredCleanliness);
      }
    }
    updateAmbienceParams(intensity, cleanliness) {
      this.desiredIntensity = Math.max(0, Math.min(1, intensity));
      if (cleanliness !== void 0) {
        this.desiredCleanliness = Math.max(0, Math.min(4, cleanliness));
      }
      const amb = this.activeAmbience;
      if (!amb || !this.ctx || this.muted) return;
      amb.intensity = this.desiredIntensity;
      amb.cleanliness = this.desiredCleanliness;
      const now = this.ctx.currentTime;
      const cleanNorm = amb.cleanliness / 4;
      const targetGain = amb.baseGain * (0.65 + 0.55 * amb.intensity);
      const bodyFreq = amb.baseBodyFreq * (0.9 + 0.25 * amb.intensity + 0.2 * cleanNorm);
      const shimmerFreq = amb.baseShimmerFreq * (0.85 + 0.3 * amb.intensity + 0.25 * cleanNorm);
      amb.gain.gain.setTargetAtTime(targetGain, now, 0.18);
      amb.bodyFilter.frequency.setTargetAtTime(bodyFreq, now, 0.22);
      amb.shimmerFilter.frequency.setTargetAtTime(shimmerFreq, now, 0.22);
      amb.shimmerGain.gain.setTargetAtTime(0.22 + 0.35 * amb.intensity + 0.22 * cleanNorm, now, 0.22);
    }
    stopAmbienceLayer(fadeSec = 0.38) {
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
          old.gain.gain.linearRampToValueAtTime(1e-4, now + fadeSec);
        } catch {
        }
        window.setTimeout(() => {
          old.stopNodes();
        }, Math.ceil((fadeSec + 0.08) * 1e3));
      } else {
        old.stopNodes();
      }
    }
    startAmbienceLayer(scene, intensity, cleanliness) {
      if (!this.ctx || !this.ambienceBus || !this.pinkNoiseBuf || !this.whiteNoiseBuf || this.muted) {
        return;
      }
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const profiles = {
        map: {
          bodyFreq: 540,
          bodyQ: 1,
          bodyType: "bandpass",
          shimmerFreq: 1650,
          shimmerQ: 1.6,
          lfoRate: 0.16,
          lfoDepth: 95,
          baseGain: 0.036,
          bubbleMode: "none"
        },
        intake: {
          bodyFreq: 380,
          bodyQ: 0.85,
          bodyType: "bandpass",
          shimmerFreq: 1280,
          shimmerQ: 1.3,
          lfoRate: 0.22,
          lfoDepth: 110,
          baseGain: 0.095,
          bubbleMode: "river"
        },
        sedimentation: {
          bodyFreq: 310,
          bodyQ: 0.9,
          bodyType: "lowpass",
          shimmerFreq: 980,
          shimmerQ: 1.8,
          lfoRate: 0.14,
          lfoDepth: 65,
          baseGain: 0.075,
          bubbleMode: "deep"
        },
        filtration: {
          bodyFreq: 860,
          bodyQ: 1.1,
          bodyType: "bandpass",
          shimmerFreq: 2350,
          shimmerQ: 1.4,
          lfoRate: 0.36,
          lfoDepth: 180,
          baseGain: 0.082,
          bubbleMode: "filter"
        },
        disinfection: {
          bodyFreq: 1150,
          bodyQ: 1.3,
          bodyType: "bandpass",
          shimmerFreq: 2950,
          shimmerQ: 1.5,
          lfoRate: 0.26,
          lfoDepth: 140,
          baseGain: 0.064,
          bubbleMode: "sparkle"
        },
        distribution: {
          bodyFreq: 760,
          bodyQ: 1,
          bodyType: "bandpass",
          shimmerFreq: 2100,
          shimmerQ: 1.4,
          lfoRate: 0.28,
          lfoDepth: 150,
          baseGain: 0.076,
          bubbleMode: "fountain"
        },
        goal: {
          bodyFreq: 980,
          bodyQ: 1.1,
          bodyType: "bandpass",
          shimmerFreq: 2700,
          shimmerQ: 1.3,
          lfoRate: 0.32,
          lfoDepth: 170,
          baseGain: 0.072,
          bubbleMode: "fountain"
        }
      };
      const cfg = profiles[scene];
      if (!cfg) return;
      const cleanNorm = Math.max(0, Math.min(1, cleanliness / 4));
      const layerGain = ctx.createGain();
      layerGain.gain.setValueAtTime(1e-4, now);
      const targetGain = cfg.baseGain * (0.65 + 0.55 * intensity);
      layerGain.gain.linearRampToValueAtTime(targetGain, now + 0.5);
      layerGain.connect(this.ambienceBus);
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
      const shimmerSrc = ctx.createBufferSource();
      shimmerSrc.buffer = this.whiteNoiseBuf;
      shimmerSrc.loop = true;
      const shimmerFilter = ctx.createBiquadFilter();
      shimmerFilter.type = "bandpass";
      shimmerFilter.frequency.setValueAtTime(cfg.shimmerFreq * (0.85 + 0.3 * intensity + 0.25 * cleanNorm), now);
      shimmerFilter.Q.setValueAtTime(cfg.shimmerQ, now);
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(0.22 + 0.35 * intensity + 0.22 * cleanNorm, now);
      shimmerSrc.connect(shimmerFilter);
      shimmerFilter.connect(shimmerGain);
      shimmerGain.connect(layerGain);
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(cfg.lfoRate, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(cfg.lfoDepth, now);
      lfo.connect(lfoGain);
      lfoGain.connect(bodyFilter.frequency);
      lfoGain.connect(shimmerFilter.frequency);
      bodySrc.start(now, Math.random() * 1.5);
      shimmerSrc.start(now, Math.random() * 1.5);
      lfo.start(now);
      const amb = {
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
          try {
            bodySrc.stop();
          } catch {
          }
          try {
            shimmerSrc.stop();
          } catch {
          }
          try {
            lfo.stop();
          } catch {
          }
          try {
            bodySrc.disconnect();
          } catch {
          }
          try {
            shimmerSrc.disconnect();
          } catch {
          }
          try {
            lfo.disconnect();
          } catch {
          }
          try {
            lfoGain.disconnect();
          } catch {
          }
          try {
            bodyFilter.disconnect();
          } catch {
          }
          try {
            shimmerFilter.disconnect();
          } catch {
          }
          try {
            bodyGain.disconnect();
          } catch {
          }
          try {
            shimmerGain.disconnect();
          } catch {
          }
          try {
            layerGain.disconnect();
          } catch {
          }
        }
      };
      this.activeAmbience = amb;
      if (cfg.bubbleMode !== "none") {
        const bubbleMode = cfg.bubbleMode;
        const scheduleNext = () => {
          if (this.activeAmbience !== amb || this.muted) return;
          let minMs = 1500;
          let maxMs = 2800;
          if (bubbleMode === "river") {
            minMs = 1700 - amb.intensity * 650;
            maxMs = 3100 - amb.intensity * 900;
          } else if (bubbleMode === "deep") {
            minMs = 1150;
            maxMs = 2250;
          } else if (bubbleMode === "filter") {
            minMs = amb.intensity >= 0.65 ? 580 : 1400;
            maxMs = amb.intensity >= 0.65 ? 1250 : 2500;
          } else if (bubbleMode === "sparkle") {
            minMs = amb.intensity >= 0.65 ? 550 : 1450;
            maxMs = amb.intensity >= 0.65 ? 1150 : 2600;
          } else if (bubbleMode === "fountain") {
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
        amb.bubbleTimer = window.setTimeout(() => {
          if (this.activeAmbience !== amb || this.muted) return;
          this.triggerAmbientBubble(bubbleMode, amb.intensity, amb.cleanliness);
          scheduleNext();
        }, 650 + Math.random() * 650);
      }
    }
    triggerAmbientBubble(mode2, intensity, cleanliness) {
      if (!this.ctx || !this.ambienceBus || this.muted || this.ctx.state !== "running") return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const cleanBoost = 1 + cleanliness / 4 * 0.16;
      if (mode2 === "deep") {
        const count = Math.random() < 0.55 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const t = now + i * (0.095 + Math.random() * 0.05);
          const f0 = (230 + Math.random() * 140) * cleanBoost;
          this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.78, 0.09, 0.042);
        }
      } else if (mode2 === "filter") {
        const count = intensity >= 0.65 ? Math.random() < 0.5 ? 3 : 2 : 1;
        for (let i = 0; i < count; i++) {
          const t = now + i * (0.072 + Math.random() * 0.035);
          const f0 = (390 + Math.random() * 240 + i * 55) * cleanBoost;
          this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.85, 0.075, 0.045);
        }
      } else if (mode2 === "sparkle") {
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
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + 0.05);
          g.gain.setValueAtTime(1e-4, now + 0.05);
          g.gain.linearRampToValueAtTime(0.022, now + 0.065);
          g.gain.exponentialRampToValueAtTime(1e-4, now + 0.24);
          osc.connect(g);
          g.connect(this.ambienceBus);
          osc.start(now + 0.05);
          osc.stop(now + 0.26);
        }
      } else if (mode2 === "river") {
        const f0 = 300 + Math.random() * 190;
        this.scheduleBubbleVoice(ctx, this.ambienceBus, now, f0, f0 * 1.7, 0.085, 0.038 * (0.7 + 0.4 * intensity));
      } else if (mode2 === "fountain") {
        const count = Math.random() < 0.5 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const t = now + i * 0.08;
          const f0 = 520 + Math.random() * 320;
          this.scheduleBubbleVoice(ctx, this.ambienceBus, t, f0, f0 * 1.8, 0.07, 0.036 * (0.7 + 0.4 * intensity));
        }
      }
    }
    scheduleBubbleVoice(ctx, dest, startTime, startFreq, endFreq, duration, peakGain) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration * 0.88);
      gain.gain.setValueAtTime(1e-4, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 9e-3);
      gain.gain.exponentialRampToValueAtTime(1e-4, startTime + duration);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.015);
    }
    // =========================================================================
    // INTERACTIVE WATER SOUND EFFECTS
    // =========================================================================
    /** Cute resonant water droplet plop ("ぽちゃん / ぴちょん") */
    playPlop() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(350, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.025);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.105);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.15);
      gain.gain.setValueAtTime(1e-3, now);
      gain.gain.linearRampToValueAtTime(0.21, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.165);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.175);
    }
    /** Single crisp "ポコッ" water bubble */
    playBubble(pitchScale = 1, volume = 0.16) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const base = (360 + Math.random() * 190) * pitchScale;
      this.scheduleBubbleVoice(ctx, this.sfxBus, now, base, base * 1.9, 0.105, volume);
    }
    /** Playful multi-bubble "ポコポコポコ！" sequence */
    playPokoPoko(count = 3, brightness = 0.5) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const baseStart = 310 + brightness * 240;
      const stepRatios = [1, 1.18, 1.36, 1.52, 1.7];
      for (let i = 0; i < count; i++) {
        const t = now + i * (0.068 + Math.random() * 0.022);
        const jitter = 0.94 + Math.random() * 0.12;
        const f0 = baseStart * stepRatios[i % stepRatios.length] * jitter;
        const vol = Math.max(0.09, 0.16 - i * 0.012);
        this.scheduleBubbleVoice(ctx, this.sfxBus, t, f0, f0 * 1.88, 0.092, vol);
      }
    }
    /** Clean flowing water whoosh/surge (clarity 0..1 shifts from river-warm to crystal-clean) */
    playWaterFlow(duration = 0.55, clarity = 0.6) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus || !this.pinkNoiseBuf || !this.whiteNoiseBuf) return;
      const now = ctx.currentTime;
      const c = Math.max(0, Math.min(1, clarity));
      const bodySrc = ctx.createBufferSource();
      bodySrc.buffer = this.pinkNoiseBuf;
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = "bandpass";
      bodyFilter.frequency.setValueAtTime(480 + c * 360, now);
      bodyFilter.frequency.exponentialRampToValueAtTime(920 + c * 680, now + duration * 0.55);
      bodyFilter.frequency.exponentialRampToValueAtTime(520 + c * 420, now + duration);
      bodyFilter.Q.setValueAtTime(1.1, now);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(1e-3, now);
      bodyGain.gain.linearRampToValueAtTime(0.18, now + duration * 0.22);
      bodyGain.gain.exponentialRampToValueAtTime(1e-3, now + duration);
      bodySrc.connect(bodyFilter);
      bodyFilter.connect(bodyGain);
      bodyGain.connect(this.sfxBus);
      bodySrc.start(now, Math.random() * 1.5);
      bodySrc.stop(now + duration + 0.03);
      const airSrc = ctx.createBufferSource();
      airSrc.buffer = this.whiteNoiseBuf;
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = "bandpass";
      airFilter.frequency.setValueAtTime(1700 + c * 1400, now);
      airFilter.Q.setValueAtTime(1.6, now);
      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(1e-3, now);
      airGain.gain.linearRampToValueAtTime(0.035 + c * 0.055, now + duration * 0.25);
      airGain.gain.exponentialRampToValueAtTime(1e-3, now + duration);
      airSrc.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(this.sfxBus);
      airSrc.start(now, Math.random() * 1.5);
      airSrc.stop(now + duration + 0.03);
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + duration * 0.28, 380 + c * 180, (380 + c * 180) * 1.85, 0.085, 0.11);
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + duration * 0.44, 490 + c * 220, (490 + c * 220) * 1.85, 0.08, 0.095);
    }
    /** Gentle water splash + ripple plops (for sedimentation mud tap / coagulant drop) */
    playWaterSplash(intensity = 0.7) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus || !this.whiteNoiseBuf) return;
      const now = ctx.currentTime;
      const scale = Math.max(0.3, Math.min(1.2, intensity));
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1350, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.18);
      filter.Q.setValueAtTime(1.5, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1e-3, now);
      gain.gain.linearRampToValueAtTime(0.09 * scale, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.19);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 1.5);
      src.stop(now + 0.21);
      const f1 = 300 + Math.random() * 100;
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.01, f1, f1 * 1.85, 0.09, 0.15 * scale);
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.075, f1 * 1.28, f1 * 2.25, 0.085, 0.11 * scale);
    }
    /** Tactile pipe click; adds a subtle aquatic "ポコッ" when water is in the pipe */
    playPipeClick(wet = false) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(490, now);
      osc.frequency.exponentialRampToValueAtTime(215, now + 0.062);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.072);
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
    playGateOpen() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const lift = ctx.createOscillator();
      const liftGain = ctx.createGain();
      lift.type = "triangle";
      lift.frequency.setValueAtTime(150, now);
      lift.frequency.exponentialRampToValueAtTime(260, now + 0.14);
      liftGain.gain.setValueAtTime(1e-3, now);
      liftGain.gain.linearRampToValueAtTime(0.12, now + 0.02);
      liftGain.gain.exponentialRampToValueAtTime(1e-3, now + 0.16);
      lift.connect(liftGain);
      liftGain.connect(this.sfxBus);
      lift.start(now);
      lift.stop(now + 0.18);
      this.playWaterFlow(0.62, 0.35);
      this.playPokoPoko(3, 0.35);
    }
    /** Swirling water paddle stir (speed 0..1 controls pitch & splash brightness) */
    playStirSwirl(speed = 0.5) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus || !this.pinkNoiseBuf) return;
      const now = ctx.currentTime;
      const s = Math.max(0.1, Math.min(1, speed));
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(340 + s * 620, now);
      filter.frequency.exponentialRampToValueAtTime(520 + s * 880, now + 0.14);
      filter.Q.setValueAtTime(1.5, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1e-3, now);
      gain.gain.linearRampToValueAtTime(0.09 + s * 0.08, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.18);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 1.5);
      src.stop(now + 0.2);
      const f0 = 280 + s * 280;
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.02, f0, f0 * 1.75, 0.08, 0.11);
    }
    /** Stage 3: Water pouring through sand & gravel filter */
    playSandFilterPour() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      this.playWaterFlow(0.75, 0.65);
      this.playPokoPoko(4, 0.55);
    }
    /** Stage 3: Collecting a clean water bubble in the filtration mini-game */
    playCleanBubbleCollect(progress2 = 0.5) {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const p = Math.max(0, Math.min(1, progress2));
      const base = 460 + p * 220;
      this.scheduleBubbleVoice(ctx, this.sfxBus, now, base, base * 1.9, 0.085, 0.15);
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.055, base * 1.25, base * 2.2, 0.08, 0.12);
      const ping = ctx.createOscillator();
      const pingGain = ctx.createGain();
      ping.type = "sine";
      ping.frequency.setValueAtTime(1046.5 * (1 + p * 0.25), now + 0.04);
      pingGain.gain.setValueAtTime(1e-3, now + 0.04);
      pingGain.gain.linearRampToValueAtTime(0.1, now + 0.055);
      pingGain.gain.exponentialRampToValueAtTime(1e-3, now + 0.22);
      ping.connect(pingGain);
      pingGain.connect(this.sfxBus);
      ping.start(now + 0.04);
      ping.stop(now + 0.24);
    }
    /** Stage 4: Effervescent sparkling chlorine fizz + crisp bubbles */
    playChlorineFizz() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus || !this.whiteNoiseBuf) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.setValueAtTime(2800, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1e-3, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.42);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(now, Math.random() * 1.5);
      src.stop(now + 0.45);
      this.playPokoPoko(4, 0.85);
    }
    /** Stage 5: Clean water rushing to homes and school + fountain bubbles */
    playWaterDeliver() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      this.playWaterFlow(0.95, 1);
      this.playPokoPoko(5, 0.9);
      this.playStageClear();
    }
    playSparkle() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const notes = [880, 1174.66, 1567.98];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.045;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(1e-3, t);
        gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(1e-3, t + 0.22);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    }
    playWrong() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      [330, 260].forEach((freq, idx) => {
        const t = now + idx * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.13, t);
        gain.gain.exponentialRampToValueAtTime(1e-3, t + 0.12);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + 0.13);
      });
    }
    /** Joyful stage-clear water splash + ascending crystal sparkle chimes */
    playClearSplash() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      if (this.whiteNoiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = this.whiteNoiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1950, now);
        filter.frequency.exponentialRampToValueAtTime(860, now + 0.24);
        filter.Q.setValueAtTime(1.3, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(1e-3, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(1e-3, now + 0.26);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxBus);
        src.start(now, Math.random() * 1.5);
        src.stop(now + 0.28);
      }
      this.playPokoPoko(4, 0.85);
      const sparkleNotes = [1046.5, 1318.51, 1567.98, 2093];
      sparkleNotes.forEach((freq, idx) => {
        const t = now + 0.04 + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(1e-3, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(1e-3, t + 0.28);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }
    playStageClear() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(1e-3, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(1e-3, t + 0.36);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + 0.38);
      });
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.22, 520, 980, 0.085, 0.09);
      this.scheduleBubbleVoice(ctx, this.sfxBus, now + 0.31, 660, 1220, 0.085, 0.085);
    }
    playGoalFanfare() {
      const ctx = this.ensureCtx();
      if (!ctx || !this.sfxBus) return;
      const now = ctx.currentTime;
      const melody = [
        [523.25, 0, 0.14],
        [659.25, 0.11, 0.14],
        [783.99, 0.22, 0.14],
        [1046.5, 0.34, 0.25],
        [783.99, 0.56, 0.14],
        [1046.5, 0.7, 0.55]
      ];
      melody.forEach(([freq, offset, dur]) => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(1e-3, t);
        gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(1e-3, t + dur);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
      this.playWaterFlow(0.9, 1);
    }
  };
  var sound = new SoundManager();

  // src/stages/canvasUtils.ts
  var imageCache = /* @__PURE__ */ new Map();
  function loadSprite(src) {
    const existing = imageCache.get(src);
    if (existing) return existing;
    const img = new Image();
    img.src = src;
    imageCache.set(src, img);
    return img;
  }
  function preloadAllSprites() {
    const urls = [
      "assets/sprites/shizuku_stage0.png",
      "assets/sprites/shizuku_stage1.png",
      "assets/sprites/shizuku_stage2.png",
      "assets/sprites/shizuku_stage3.png",
      "assets/sprites/shizuku_stage4.png",
      "assets/sprites/germ.png",
      "assets/sprites/townspeople.png",
      "assets/backgrounds/plant_map.webp"
      // goal_town.webp is loaded only when the goal screen opens (not preloaded).
    ];
    for (const u of urls) {
      loadSprite(u);
    }
  }
  function resizeCanvasToContainer(canvas, container) {
    const rect = container.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(220, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    return { width, height, dpr };
  }
  function drawRoundedRect(ctx, x, y, w, h, r2) {
    const radius = Math.min(r2, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
  function drawSpriteFitted(ctx, img, cx, cy, maxW, maxH) {
    if (!img.complete || img.naturalWidth === 0) return;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }
  function getCanvasPointerPos(canvas, ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  // src/celebrationFx.ts
  var DROP_COLORS = [
    ["#29b6f6", "#e1f5fe"],
    ["#4fc3f7", "#ffffff"],
    ["#00b0ff", "#e0f7fa"],
    ["#80d8ff", "#ffffff"],
    ["#0288d1", "#b3e5fc"]
  ];
  var STAR_COLORS = ["#fff176", "#ffd54f", "#ffffff", "#80deea", "#ffca28", "#e1f5fe"];
  function drawFourPointStar(ctx, x, y, outerR, innerR, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r2 = i % 2 === 0 ? outerR : innerR;
      const ang = i * Math.PI / 4;
      const px = Math.cos(ang) * r2;
      const py = Math.sin(ang) * r2;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function drawTeardrop(ctx, x, y, vx, vy, size, color, highlight) {
    const angle = Math.atan2(vy, vx) - Math.PI / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.45);
    ctx.bezierCurveTo(size * 0.95, -size * 0.25, size * 0.95, size * 0.85, 0, size);
    ctx.bezierCurveTo(-size * 0.95, size * 0.85, -size * 0.95, -size * 0.25, 0, -size * 1.45);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-size * 0.26, size * 0.12, size * 0.24, size * 0.42, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = highlight;
    ctx.fill();
    ctx.restore();
  }
  var StageCelebrationFx = class {
    active = false;
    elapsed = 0;
    emitAcc = 0;
    label = "\u3084\u3063\u305F\u30FC\uFF01";
    drops = [];
    stars = [];
    rings = [];
    bubbles = [];
    isActive() {
      return this.active;
    }
    getElapsed() {
      return this.elapsed;
    }
    reset() {
      this.active = false;
      this.elapsed = 0;
      this.emitAcc = 0;
      this.drops.length = 0;
      this.stars.length = 0;
      this.rings.length = 0;
      this.bubbles.length = 0;
    }
    trigger(cx, cy, extraPoints = [], options = {}) {
      this.active = true;
      this.elapsed = 0;
      this.emitAcc = 0;
      this.label = options.label ?? "\u3084\u3063\u305F\u30FC\uFF01";
      const scale = options.intensity ?? 1;
      this.spawnSplashBurst(cx, cy, Math.round(28 * scale), Math.round(24 * scale), scale);
      for (const pt of extraPoints) {
        this.spawnSplashBurst(pt.x, pt.y, Math.round(14 * scale), Math.round(12 * scale), 0.78 * scale);
      }
      if (options.playSound !== false) {
        sound.playClearSplash();
      }
    }
    spawnSplashBurst(cx, cy, dropCount = 22, starCount = 18, scale = 1) {
      for (let i = 0; i < 3; i++) {
        this.rings.push({
          x: cx,
          y: cy,
          radius: 10 + i * 8,
          maxRadius: (76 + i * 28) * scale,
          life: 0.65 + i * 0.14,
          maxLife: 0.65 + i * 0.14,
          color: i === 1 ? "#ffffff" : "#4fc3f7",
          lineWidth: 4.5 - i * 1
        });
      }
      for (let i = 0; i < dropCount; i++) {
        const spread = Math.PI * 2 * i / dropCount + (Math.random() - 0.5) * 0.28;
        const speed = (105 + Math.random() * 145) * scale;
        const vx = Math.cos(spread) * speed;
        const vy = Math.sin(spread) * speed - (65 + Math.random() * 55) * scale;
        const [color, highlight] = DROP_COLORS[i % DROP_COLORS.length];
        const maxLife = 0.65 + Math.random() * 0.48;
        this.drops.push({
          x: cx + (Math.random() - 0.5) * 18,
          y: cy + (Math.random() - 0.5) * 18,
          vx,
          vy,
          size: (4.2 + Math.random() * 4.4) * Math.min(1.25, scale),
          life: maxLife,
          maxLife,
          color,
          highlight
        });
      }
      for (let i = 0; i < starCount; i++) {
        const ang = Math.PI * 2 * i / starCount + (Math.random() - 0.5) * 0.35;
        const speed = (55 + Math.random() * 130) * scale;
        const maxLife = 0.75 + Math.random() * 0.6;
        this.stars.push({
          x: cx + (Math.random() - 0.5) * 26,
          y: cy + (Math.random() - 0.5) * 26,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 24 * scale,
          size: (6 + Math.random() * 7.5) * Math.min(1.25, scale),
          rot: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 5.2,
          life: maxLife,
          maxLife,
          color: STAR_COLORS[i % STAR_COLORS.length],
          twinkleOffset: Math.random() * Math.PI * 2
        });
      }
      const bubbleCount = Math.max(4, Math.round(9 * scale));
      for (let i = 0; i < bubbleCount; i++) {
        const maxLife = 0.9 + Math.random() * 0.7;
        this.bubbles.push({
          x: cx + (Math.random() - 0.5) * 70 * scale,
          y: cy + (Math.random() - 0.5) * 34 * scale,
          vx: (Math.random() - 0.5) * 26,
          vy: -(48 + Math.random() * 64) * scale,
          radius: 4 + Math.random() * 5.5,
          life: maxLife,
          maxLife,
          swayPhase: Math.random() * Math.PI * 2
        });
      }
    }
    update(dt, followX, followY) {
      if (this.active) {
        this.elapsed += dt;
        if (followX !== void 0 && followY !== void 0) {
          this.emitAcc += dt;
          if (this.emitAcc >= 0.14) {
            this.emitAcc -= 0.14;
            for (let i = 0; i < 2; i++) {
              const ang = Math.random() * Math.PI * 2;
              const dist = 16 + Math.random() * 30;
              const maxLife = 0.55 + Math.random() * 0.4;
              this.stars.push({
                x: followX + Math.cos(ang) * dist,
                y: followY + Math.sin(ang) * dist,
                vx: Math.cos(ang) * (24 + Math.random() * 34),
                vy: Math.sin(ang) * (24 + Math.random() * 34) - 22,
                size: 5.5 + Math.random() * 5.5,
                rot: Math.random() * Math.PI,
                vRot: (Math.random() - 0.5) * 4.5,
                life: maxLife,
                maxLife,
                color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
                twinkleOffset: Math.random() * Math.PI * 2
              });
            }
            const [color, highlight] = DROP_COLORS[Math.floor(Math.random() * DROP_COLORS.length)];
            const side = Math.random() < 0.5 ? -1 : 1;
            this.drops.push({
              x: followX + side * (12 + Math.random() * 14),
              y: followY + 6,
              vx: side * (45 + Math.random() * 65),
              vy: -(95 + Math.random() * 75),
              size: 3.6 + Math.random() * 3,
              life: 0.62,
              maxLife: 0.62,
              color,
              highlight
            });
          }
        }
      }
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vy += 380 * dt;
        d.vx *= Math.max(0.85, 1 - dt * 1.1);
        d.life -= dt;
        if (d.life <= 0) this.drops.splice(i, 1);
      }
      for (let i = this.stars.length - 1; i >= 0; i--) {
        const s = this.stars[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= Math.max(0.82, 1 - dt * 2.2);
        s.vy *= Math.max(0.82, 1 - dt * 2.2);
        s.vy -= 14 * dt;
        s.rot += s.vRot * dt;
        s.life -= dt;
        if (s.life <= 0) this.stars.splice(i, 1);
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r2 = this.rings[i];
        r2.life -= dt;
        const progress2 = 1 - Math.max(0, r2.life / r2.maxLife);
        r2.radius = 10 + (r2.maxRadius - 10) * (1 - Math.pow(1 - progress2, 2.2));
        if (r2.life <= 0) this.rings.splice(i, 1);
      }
      for (let i = this.bubbles.length - 1; i >= 0; i--) {
        const b = this.bubbles[i];
        b.x += (b.vx + Math.sin(this.elapsed * 5 + b.swayPhase) * 18) * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 0) this.bubbles.splice(i, 1);
      }
    }
    /**
     * Computes Shizuku-chan's joyful bouncing, squash-and-stretch, and tilt transform.
     */
    getBounceTransform() {
      if (!this.active) {
        return { offsetY: 0, scaleX: 1, scaleY: 1, rotation: 0, glowPulse: 0 };
      }
      const t = this.elapsed;
      const hopFreq = 7.4;
      const rawSin = Math.sin(t * hopFreq);
      const hop = Math.abs(rawSin);
      const offsetY = -hop * 22;
      const stretch = (hop - 0.35) * 0.2;
      const scaleY = 1 + stretch;
      const scaleX = 1 - stretch * 0.72;
      const rotation = Math.sin(t * hopFreq * 0.5) * 0.13;
      const glowPulse = 0.72 + 0.28 * Math.sin(t * 10);
      return { offsetY, scaleX, scaleY, rotation, glowPulse };
    }
    /**
     * Draws radiant aqua-gold halo, spinning light rays, and splash rings behind Shizuku-chan.
     */
    drawBehindShizuku(ctx, cx, cy, baseSize) {
      if (!this.active) return;
      const { offsetY, glowPulse } = this.getBounceTransform();
      const jy = cy + offsetY;
      const haloR = baseSize * (0.95 + 0.12 * glowPulse);
      ctx.save();
      const grad = ctx.createRadialGradient(cx, jy, baseSize * 0.12, cx, jy, haloR);
      grad.addColorStop(0, `rgba(255, 255, 224, ${0.88 * glowPulse})`);
      grad.addColorStop(0.45, `rgba(128, 222, 234, ${0.52 * glowPulse})`);
      grad.addColorStop(0.8, `rgba(41, 182, 246, ${0.22 * glowPulse})`);
      grad.addColorStop(1, "rgba(41, 182, 246, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, jy, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(cx, jy);
      ctx.rotate(this.elapsed * 1.15);
      const rayCount = 10;
      for (let i = 0; i < rayCount; i++) {
        ctx.rotate(Math.PI * 2 / rayCount);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-baseSize * 0.1, -haloR * 0.98);
        ctx.lineTo(baseSize * 0.1, -haloR * 0.98);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? `rgba(255, 245, 157, ${0.34 * glowPulse})` : `rgba(255, 255, 255, ${0.32 * glowPulse})`;
        ctx.fill();
      }
      ctx.restore();
      for (const r2 of this.rings) {
        const alpha = Math.max(0, r2.life / r2.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(r2.x, r2.y, r2.radius, 0, Math.PI * 2);
        ctx.strokeStyle = r2.color;
        ctx.lineWidth = Math.max(1, r2.lineWidth * alpha);
        ctx.stroke();
        ctx.restore();
      }
    }
    /**
     * Draws Shizuku-chan with happy bounce, sparkle sheen, and a cheerful popup badge.
     */
    drawShizukuCelebrating(ctx, img, cx, cy, maxW, maxH) {
      const baseSize = Math.min(maxW, maxH);
      this.drawBehindShizuku(ctx, cx, cy, baseSize);
      const { offsetY, scaleX, scaleY, rotation } = this.getBounceTransform();
      const jy = cy + offsetY;
      if (this.active) {
        const jumpRatio = Math.min(1, Math.abs(offsetY) / 22);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy + baseSize * 0.46,
          baseSize * (0.34 - jumpRatio * 0.1),
          baseSize * (0.09 - jumpRatio * 0.03),
          0,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = `rgba(1, 87, 155, ${0.22 - jumpRatio * 0.08})`;
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(cx, jy);
      ctx.rotate(rotation);
      ctx.scale(scaleX, scaleY);
      if (this.active) {
        ctx.shadowColor = "rgba(255, 241, 118, 0.9)";
        ctx.shadowBlur = 18;
      }
      drawSpriteFitted(ctx, img, 0, 0, maxW, maxH);
      ctx.restore();
      if (!this.active) return;
      const glints = [
        { dx: -baseSize * 0.36, dy: -baseSize * 0.28, phase: 0 },
        { dx: baseSize * 0.38, dy: -baseSize * 0.2, phase: 2.1 },
        { dx: baseSize * 0.28, dy: baseSize * 0.24, phase: 4.2 }
      ];
      for (const g of glints) {
        const pulse = 0.45 + 0.55 * Math.sin(this.elapsed * 9 + g.phase);
        ctx.save();
        ctx.globalAlpha = 0.65 + 0.35 * pulse;
        ctx.fillStyle = "#ffffff";
        drawFourPointStar(
          ctx,
          cx + g.dx,
          jy + g.dy,
          (6 + 5 * pulse) * (baseSize / 90),
          (2 + 1.5 * pulse) * (baseSize / 90),
          this.elapsed * 2.5 + g.phase
        );
        ctx.restore();
      }
      const popScale = Math.min(1, this.elapsed * 5.2);
      const easedPop = popScale < 1 ? 1 - Math.pow(1 - popScale, 3) : 1;
      const badgeY = Math.max(24, jy - baseSize * 0.68 - Math.sin(this.elapsed * 6) * 3);
      ctx.save();
      ctx.translate(cx, badgeY);
      ctx.scale(easedPop, easedPop);
      const pillW = Math.max(92, this.label.length * 14 + 26);
      const pillH = 28;
      drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 14);
      ctx.fillStyle = "#fff8e1";
      ctx.fill();
      ctx.strokeStyle = "#ffb300";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#e65100";
      ctx.font = "900 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`\u2728 ${this.label}`, 0, 1);
      ctx.restore();
    }
    /**
     * Draws all foreground water splash droplets, sparkling stars, and bubbles.
     */
    drawFront(ctx) {
      for (const b of this.bubbles) {
        const alpha = Math.max(0, b.life / b.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(225, 245, 254, 0.65)";
        ctx.fill();
        ctx.strokeStyle = "#29b6f6";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(b.x - b.radius * 0.3, b.y - b.radius * 0.3, b.radius * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.restore();
      }
      for (const d of this.drops) {
        const alpha = Math.min(1, d.life / d.maxLife * 1.35);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        drawTeardrop(ctx, d.x, d.y, d.vx, d.vy, d.size, d.color, d.highlight);
        ctx.restore();
      }
      for (const s of this.stars) {
        const lifeRatio = Math.max(0, s.life / s.maxLife);
        const twinkle = 0.65 + 0.35 * Math.sin(this.elapsed * 14 + s.twinkleOffset);
        const sz = s.size * (0.45 + 0.55 * lifeRatio) * twinkle;
        ctx.save();
        ctx.globalAlpha = Math.min(1, lifeRatio * 1.4);
        ctx.fillStyle = s.color;
        drawFourPointStar(ctx, s.x, s.y, sz, sz * 0.36, s.rot);
        ctx.restore();
      }
    }
  };
  var ModalCelebrationOverlay = class {
    canvas;
    ctx;
    host;
    targetEl;
    fx = new StageCelebrationFx();
    width = 800;
    height = 500;
    pulseTimer = 0;
    resizeHandler;
    constructor(host, targetEl) {
      this.host = host;
      this.targetEl = targetEl;
      this.canvas = document.createElement("canvas");
      this.canvas.className = "clear-fx-canvas";
      this.host.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");
      this.resize();
      this.resizeHandler = () => this.resize();
      window.addEventListener("resize", this.resizeHandler);
      const origin = this.getOrigin();
      this.fx.trigger(
        origin.x,
        origin.y,
        [
          { x: origin.x - 110, y: origin.y + 10 },
          { x: origin.x + 110, y: origin.y + 10 }
        ],
        { playSound: false, intensity: 1.1 }
      );
    }
    resize() {
      const res = resizeCanvasToContainer(this.canvas, this.host);
      this.width = res.width;
      this.height = res.height;
    }
    getOrigin() {
      if (this.targetEl) {
        const hostRect = this.host.getBoundingClientRect();
        const targetRect = this.targetEl.getBoundingClientRect();
        if (targetRect.width > 0 && targetRect.height > 0) {
          return {
            x: targetRect.left - hostRect.left + targetRect.width / 2,
            y: targetRect.top - hostRect.top + targetRect.height / 2
          };
        }
      }
      return { x: this.width * 0.5, y: this.height * 0.36 };
    }
    update(dt) {
      const origin = this.getOrigin();
      this.pulseTimer += dt;
      if (this.pulseTimer >= 1.35) {
        this.pulseTimer = 0;
        this.fx.spawnSplashBurst(origin.x, origin.y, 12, 12, 0.82);
      }
      this.fx.update(dt, origin.x, origin.y);
      if (!this.ctx) return;
      this.ctx.clearRect(0, 0, this.width, this.height);
      this.fx.drawFront(this.ctx);
    }
    destroy() {
      window.removeEventListener("resize", this.resizeHandler);
      this.canvas.remove();
    }
  };

  // src/ruby.ts
  function r(kanji, yomi) {
    return `<ruby>${kanji}<rt>${yomi}</rt></ruby>`;
  }
  var STAGES = {
    1: {
      id: 1,
      circleNum: "\u2460",
      shortLabelHtml: `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      nameHtml: `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      plainName: "\u53D6\u6C34\u53E3",
      missionTitleHtml: `${r("\u5DDD", "\u304B\u308F")}\u306E${r("\u6C34", "\u307F\u305A")}\u3092${r("\u53D6", "\u3068")}\u308A${r("\u5165", "\u3044")}\u308C\u3088\u3046`,
      mapSubtitleHtml: `${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u304B\u3089 ${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u3092${r("\u53D6", "\u3068")}\u308A${r("\u5165", "\u3044")}\u308C\u308B`,
      mapIcon: "\u{1F3DE}\uFE0F",
      stampLabelHtml: `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u30FB${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}`,
      learnSummaryHtml: `${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u306A\u3069\u304B\u3089${r("\u6C34", "\u307F\u305A")}\u3092${r("\u53D6", "\u3068")}\u308A${r("\u5165", "\u3044")}\u308C\u308B\u3068\u3053\u308D\u3092\u300C<strong>${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}</strong>\u300D\u3001\u3068\u308A\u3044\u308C\u305F\u3070\u304B\u308A\u306E${r("\u6C34", "\u307F\u305A")}\u3092\u300C<strong>${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}</strong>\u300D\u3068\u3044\u3046\u3088\uFF01`,
      shizukuClearLineHtml: `\u3084\u3063\u305F\uFF01 ${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u3068\u3057\u3066${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B${r("\u5165", "\u306F\u3044")}\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u3067${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3092\u3057\u305A\u3081\u3088\u3046\uFF01`,
      evolveToLevel: 0,
      waterTint: "#8d7b68"
    },
    2: {
      id: 2,
      circleNum: "\u2461",
      shortLabelHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      nameHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      plainName: "\u6C88\u7802\u6C60",
      missionTitleHtml: `${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u3092\u3057\u305A\u3081\u3088\u3046`,
      mapSubtitleHtml: `${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u3092 ${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B\u3057\u305A\u3081\u308B`,
      mapIcon: "\u{1FAA8}",
      stampLabelHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      learnSummaryHtml: `${r("\u6C34", "\u307F\u305A")}\u306E${r("\u4E2D", "\u306A\u304B")}\u306B\u3075\u304F\u307E\u308C\u3066\u3044\u308B${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u3092\u3001${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B${r("\u5E95", "\u305D\u3053")}\u3078\u3057\u305A\u3081\u3066${r("\u53D6", "\u3068")}\u308A\u306E\u305E\u304F\u306E\u304C\u300C<strong>${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}</strong>\u300D\u3060\u3088\uFF01`,
      shizukuClearLineHtml: `\u3054\u308D\u3054\u308D\u3057\u305F${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u304C\u3068\u308C\u3066 \u304B\u308B\u304F\u306A\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u3078\u3044\u3053\u3046\uFF01`,
      evolveToLevel: 1,
      waterTint: "#9b8a74"
    },
    3: {
      id: 3,
      circleNum: "\u2462",
      shortLabelHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      nameHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      plainName: "\u7740\u6C34\u4E95",
      missionTitleHtml: `${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u3088\u3046`,
      mapSubtitleHtml: `${r("\u6C34", "\u307F\u305A")}\u3092\u3046\u3051\u3044\u308C ${r("\u91CF", "\u308A\u3087\u3046")}\u3068${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3061\u3087\u3046\u305B\u3044`,
      mapIcon: "\u{1F30A}",
      stampLabelHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      learnSummaryHtml: `${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B\u3068\u3069\u3044\u305F${r("\u6C34", "\u307F\u305A")}\u3092\u3044\u3063\u305F\u3093\u3046\u3051\u3044\u308C\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u3066\u3061\u3087\u3046\u305B\u3044\u3059\u308B\u306E\u304C\u300C<strong>${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}</strong>\u300D\u3060\u3088\uFF01`,
      shizukuClearLineHtml: `\u3056\u3076\u3056\u3076\u3057\u3066\u3044\u305F${r("\u6CE2", "\u306A\u307F")}\u304C\u304A\u3061\u3064\u3044\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u3067${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3092\u307E\u305C\u3088\u3046\uFF01`,
      evolveToLevel: 1,
      waterTint: "#8fa5a8"
    },
    4: {
      id: 4,
      circleNum: "\u2463",
      shortLabelHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      nameHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      plainName: "\u6DF7\u548C\u6C60",
      missionTitleHtml: `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3044\u308C\u3066\u3088\u304F\u307E\u305C\u3088\u3046`,
      mapSubtitleHtml: `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3044\u308C\u3066 \u3059\u3070\u3084\u304F\u307E\u305C\u308B`,
      mapIcon: "\u{1F9EA}",
      stampLabelHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u30FB${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}`,
      learnSummaryHtml: `${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3069\u308D\u3084\u3088\u3054\u308C\u3092\u3042\u3064\u3081\u3084\u3059\u304F\u3059\u308B\u305F\u3081\u3001\u300C<strong>${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}</strong>\u300D\u3068\u3044\u3046${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3092\u3044\u308C\u3066\u3088\u304F\u307E\u305C\u308B\u306E\u304C\u300C<strong>${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}</strong>\u300D\u3060\u3088\uFF01`,
      shizukuClearLineHtml: `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u304C\u3057\u3063\u304B\u308A\u307E\u3056\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u30D5\u30ED\u30C3\u30AF\u5F62\u6210\u6C60", "\u3075\u308D\u3063\u304F\u3051\u3044\u305B\u3044\u3061")}\u3067\u304B\u305F\u307E\u308A\u3092\u3064\u304F\u308D\u3046\uFF01`,
      evolveToLevel: 2,
      waterTint: "#7daec2"
    },
    5: {
      id: 5,
      circleNum: "\u2464",
      shortLabelHtml: `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210", "\u3051\u3044\u305B\u3044")}`,
      nameHtml: `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      plainName: "\u30D5\u30ED\u30C3\u30AF\u5F62\u6210\u6C60",
      missionTitleHtml: `\u3086\u3063\u304F\u308A\u307E\u305C\u3066\u30D5\u30ED\u30C3\u30AF\u3092\u3064\u304F\u308D\u3046`,
      mapSubtitleHtml: `\u3086\u3063\u304F\u308A\u307E\u305C\u3066 \u3088\u3054\u308C\u306E\u304B\u305F\u307E\u308A\u3092\u4F5C\u308B`,
      mapIcon: "\u{1FAE7}",
      stampLabelHtml: `\u30D5\u30ED\u30C3\u30AF\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      learnSummaryHtml: `${r("\u6C34", "\u307F\u305A")}\u3092<strong>\u3086\u3063\u304F\u308A</strong>\u304B\u304D\u307E\u305C\u308B\u3068\u3001${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u304C\u304F\u3063\u3064\u304D\u3042\u3063\u3066\u300C<strong>\u30D5\u30ED\u30C3\u30AF</strong>\u300D\u3068\u3044\u3046${r("\u5927", "\u304A\u304A")}\u304D\u306A\u304B\u305F\u307E\u308A\u306B\u306A\u308B\u3088\uFF01`,
      shizukuClearLineHtml: `\u308F\u3042\uFF01 \u3053\u307E\u304B\u3044\u3088\u3054\u308C\u304C${r("\u5927", "\u304A\u304A")}\u304D\u306A\u30D5\u30ED\u30C3\u30AF\u306B\u306A\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u3057\u305A\u3081\u3088\u3046\uFF01`,
      evolveToLevel: 2,
      waterTint: "#6db8d9"
    },
    6: {
      id: 6,
      circleNum: "\u2465",
      shortLabelHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      nameHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      plainName: "\u6C88\u6BBF\u6C60",
      missionTitleHtml: `\u30D5\u30ED\u30C3\u30AF\u3092${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u3088\u3046`,
      mapSubtitleHtml: `\u30D5\u30ED\u30C3\u30AF\u3092\u3057\u305A\u3081 ${r("\u4E0A", "\u3046\u3048")}\u306E\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092\u306E\u3053\u3059`,
      mapIcon: "\u2B07\uFE0F",
      stampLabelHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      learnSummaryHtml: `${r("\u5927", "\u304A\u304A")}\u304D\u304F\u306A\u3063\u305F\u30D5\u30ED\u30C3\u30AF\u3092${r("\u6C34", "\u307F\u305A")}\u306E${r("\u5E95", "\u305D\u3053")}\u306B\u3086\u3063\u304F\u308A\u3057\u305A\u3081\u3066\u3001${r("\u4E0A", "\u3046\u3048")}\u306E\u307B\u3046\u306B\u3088\u3054\u308C\u306E\u3059\u304F\u306A\u3044${r("\u6C34", "\u307F\u305A")}\u3092\u306E\u3053\u3059\u306E\u304C\u300C<strong>${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}</strong>\u300D\u3060\u3088\uFF01`,
      shizukuClearLineHtml: `\u30D5\u30ED\u30C3\u30AF\u304C\u3057\u305A\u3093\u3067 \u3059\u3054\u304F\u3059\u304D\u3068\u304A\u3063\u3066\u304D\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u306B\u3044\u3053\u3046\uFF01`,
      evolveToLevel: 3,
      waterTint: "#4fc3f7"
    },
    7: {
      id: 7,
      circleNum: "\u2466",
      shortLabelHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      nameHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      plainName: "\u308D\u904E\u6C60",
      missionTitleHtml: `${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3067\u3053\u3057\u3066\u304D\u308C\u3044\u306B\u3057\u3088\u3046`,
      mapSubtitleHtml: `${r("\u7802", "\u3059\u306A")}\u306A\u3069\u306E${r("\u5C64", "\u305D\u3046")}\u3067 ${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u3092\u3068\u308B`,
      mapIcon: "\u23F3",
      stampLabelHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      learnSummaryHtml: `${r("\u6C34", "\u307F\u305A")}\u3092${r("\u7802", "\u3059\u306A")}\u3084${r("\u7802\u5229", "\u3058\u3083\u308A")}\u306E${r("\u5C64", "\u305D\u3046")}\u306B\u3068\u304A\u3057\u3066\u3001${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u3068\u308A\u304D\u308C\u306A\u304B\u3063\u305F${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u3092${r("\u53D6", "\u3068")}\u308A\u306E\u305E\u304F\u306E\u304C\u300C<strong>${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}</strong>\u300D\u3060\u3088\uFF01`,
      shizukuClearLineHtml: `\u307F\u3066\u307F\u3066\uFF01 \u3068\u3063\u3066\u3082\u304D\u308C\u3044\u306A${r("\u6C34\u8272", "\u307F\u305A\u3044\u308D")}\u306B\u306A\u3063\u305F\u3088\uFF01 \u3042\u3068\u3059\u3053\u3057\u3001${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u3078\u3044\u3053\u3046\uFF01`,
      evolveToLevel: 3,
      waterTint: "#29b6f6"
    },
    8: {
      id: 8,
      circleNum: "\u2467",
      shortLabelHtml: `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      nameHtml: `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      plainName: "\u6D88\u6BD2\u8A2D\u5099",
      missionTitleHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3067${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3057\u3066${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u3057\u3088\u3046`,
      mapSubtitleHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3067${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3057\u3066 ${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u3059\u308B`,
      mapIcon: "\u2728",
      stampLabelHtml: `${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u30FB${r("\u5869\u7D20", "\u3048\u3093\u305D")}`,
      learnSummaryHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092\u3064\u304B\u3063\u3066${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3057\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u4E2D", "\u306A\u304B")}\u306B\u3044\u308B${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048\u3066\u3001${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u306E\u3081\u308B${r("\u6C34", "\u307F\u305A")}\u306B\u3059\u308B\u3088\uFF01\u3059\u304C\u305F\u306F \u306E\u3053\u3063\u3066\u3044\u308B\u3051\u308C\u3069\u3001\u306F\u305F\u3089\u304D\u306F \u304A\u3084\u3059\u307F\u3057\u3066\u3044\u308B\u3088\uFF01`,
      shizukuClearLineHtml: `\u30D4\u30AB\u30D4\u30AB\u306E${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u3063\u305F\u3088\uFF01 \u3055\u3044\u3054\u306F${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}\u304B\u3089\u307F\u3093\u306A\u306B\u3068\u3069\u3051\u3088\u3046\uFF01`,
      evolveToLevel: 4,
      waterTint: "#03a9f4"
    },
    9: {
      id: 9,
      circleNum: "\u2468",
      shortLabelHtml: `${r("\u6D44\u6C34", "\u3058\u3087\u3046\u3059\u3044")}\u30FB${r("\u914D\u6C34", "\u306F\u3044\u3059\u3044")}`,
      nameHtml: `${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      plainName: "\u6D44\u6C34\u6C60\u30FB\u914D\u6C34\u6C60",
      missionTitleHtml: `${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u3066\u307F\u3093\u306A\u306B${r("\u5C4A", "\u3068\u3069")}\u3051\u3088\u3046\uFF01`,
      mapSubtitleHtml: `${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u3066 ${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\u30FB${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u30FB${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u3078`,
      mapIcon: "\u{1F3D8}\uFE0F",
      stampLabelHtml: `${r("\u914D\u6C34", "\u306F\u3044\u3059\u3044")}\u30B9\u30BF\u30F3\u30D7`,
      learnWordHtml: `${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      learnSummaryHtml: `\u304D\u308C\u3044\u306B\u306A\u3063\u305F${r("\u6C34", "\u307F\u305A")}\u3092\u300C<strong>${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}</strong>\u300D\u306B\u305F\u3081\u3001\u305D\u306E\u3042\u3068\u300C<strong>${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}</strong>\u300D\u306A\u3069\u3092\u3068\u304A\u3063\u3066${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\u3084${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u3001${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u306A\u3069\u306B${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\u3088\uFF01`,
      shizukuClearLineHtml: `\u3084\u3063\u305F\u306D\uFF01 9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3092\u30AF\u30EA\u30A2\u3057\u3066\u3001\u307F\u3093\u306A\u306B${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34\u9053\u6C34", "\u3059\u3044\u3069\u3046\u3059\u3044")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u3089\u308C\u305F\u3088\uFF01`,
      evolveToLevel: 4,
      waterTint: "#00b0ff"
    }
  };
  var STAGE_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  var NAVI_GUIDES = {
    riku: {
      id: "riku",
      name: "\u308A\u304F",
      role: "\u5FCD\u8005",
      file: "assets/navi/riku-07-encouraging.webp",
      clearLine: "\u3059\u3070\u3084\u304B\u3063\u305F\u306D\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    },
    sora: {
      id: "sora",
      name: "\u305D\u3089",
      role: "\u5263\u58EB",
      file: "assets/navi/sora-07-encouraging.webp",
      clearLine: "\u307E\u3082\u308A\u3068\u3069\u3051\u305F\u306D\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    },
    kai: {
      id: "kai",
      name: "\u304B\u3044",
      role: "\u9B54\u6CD5\u4F7F\u3044",
      file: "assets/navi/kai-07-encouraging.webp",
      clearLine: "\u307E\u307B\u3046\u307F\u305F\u3044\u3060\u306D\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    },
    saku: {
      id: "saku",
      name: "\u3055\u304F",
      role: "\u8056\u8077\u8005\u30D2\u30FC\u30E9\u30FC",
      file: "assets/navi/saku-07-encouraging.webp",
      clearLine: "\u304D\u308C\u3044\u306B\u306A\u3063\u305F\u306D\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    },
    tsuki: {
      id: "tsuki",
      name: "\u3064\u304D",
      role: "\u5F13\u4F7F\u3044",
      file: "assets/navi/tsuki-07-encouraging.webp",
      clearLine: "\u306D\u3089\u3044\u3069\u304A\u308A\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    },
    nami: {
      id: "nami",
      name: "\u306A\u307F",
      role: "\u5B88\u8B77\u9A0E\u58EB",
      file: "assets/navi/nami-07-encouraging.webp",
      clearLine: "\u307E\u3082\u308C\u305F\u306D\uFF01 \u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F"
    }
  };
  var STAGE_NAVI = {
    1: "riku",
    2: "nami",
    3: "tsuki",
    4: "kai",
    5: "kai",
    6: "nami",
    7: "saku",
    8: "saku",
    9: "sora"
  };
  function getNaviForStage(stageId) {
    return NAVI_GUIDES[STAGE_NAVI[stageId]];
  }
  function getShizukuSprite(level) {
    const clamped = Math.max(0, Math.min(4, Math.floor(level)));
    return `assets/sprites/shizuku_stage${clamped}.png`;
  }
  function getMapDialogueHtml(clearedCount) {
    const lines = [
      `\u300C\u307C\u304F\u3001\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u3063\u3066\u307F\u3093\u306A\u306E${r("\u5BB6", "\u3044\u3048")}\u306B${r("\u884C", "\u3044")}\u304D\u305F\u3044\u306A\uFF01\u300D<br><span style="font-size:0.86em;color:#0277bd;">\u307E\u305A\u306F <strong>\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}</strong> \u3092\u30BF\u30C3\u30D7\u3057\u3066\u307F\u3088\u3046\uFF01</span>`,
      `\u300C${r("\u5DDD", "\u304B\u308F")}\u304B\u3089${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u3068\u3057\u3066${r("\u5165", "\u306F\u3044")}\u308C\u305F\u3088\uFF01 \u3064\u304E\u306F <strong>\u2461 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}</strong> \u3067${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3092\u3057\u305A\u3081\u3088\u3046\uFF01\u300D`,
      `\u300C${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u304C\u3068\u308C\u305F\u3088\uFF01 \u3064\u304E\u306F <strong>\u2462 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}</strong> \u3067${r("\u6C34", "\u307F\u305A")}\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u3088\u3046\uFF01\u300D`,
      `\u300C${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u304A\u3061\u3064\u3044\u305F\u306D\uFF01 \u3064\u304E\u306F <strong>\u2463 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}</strong> \u3067${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3088\u304F\u307E\u305C\u3088\u3046\uFF01\u300D`,
      `\u300C${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u304C\u307E\u3056\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F <strong>\u2464 \u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}</strong> \u3067\u3086\u3063\u304F\u308A\u307E\u305C\u3066\u304B\u305F\u307E\u308A\u3092\u3064\u304F\u308D\u3046\uFF01\u300D`,
      `\u300C${r("\u5927", "\u304A\u304A")}\u304D\u306A\u30D5\u30ED\u30C3\u30AF\u304C\u3067\u304D\u305F\u3088\uFF01 \u3064\u304E\u306F <strong>\u2465 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}</strong> \u3067\u30D5\u30ED\u30C3\u30AF\u3092${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u3088\u3046\uFF01\u300D`,
      `\u300C\u3059\u3054\u304F\u3059\u304D\u3068\u304A\u3063\u3066\u304D\u305F\u3088\uFF01 \u3064\u304E\u306F <strong>\u2466 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}</strong> \u3067${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3092\u3068\u304A\u308D\u3046\uFF01\u300D`,
      `\u300C\u304D\u308C\u3044\u306A${r("\u6C34\u8272", "\u307F\u305A\u3044\u308D")}\u306B\u306A\u3063\u305F\u306D\uFF01 \u3064\u304E\u306F <strong>\u2467 ${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}</strong> \u3067${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092\u3064\u304B\u3063\u3066${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u3057\u3088\u3046\uFF01\u300D`,
      `\u300C\u30D4\u30AB\u30D4\u30AB\u3067${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u3063\u305F\u3088\uFF01 \u3055\u3044\u3054\u306E <strong>\u2468 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}</strong> \u304B\u3089\u307F\u3093\u306A\u306B\u3068\u3069\u3051\u3088\u3046\uFF01\u300D`,
      `\u300C\u3084\u3063\u305F\u306D\uFF01 9\u3064\u306E\u30B9\u30BF\u30F3\u30D7\u304C\u305C\u3093\u3076\u305D\u308D\u3063\u305F\u3088\uFF01 ${r("\u6A2A", "\u3088\u3053")}\u306B\u30B9\u30E9\u30A4\u30C9\u3057\u3066\u3001\u3059\u304D\u306A${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3092\u3082\u3046\u3044\u3061\u3069${r("\u63A2\u691C", "\u305F\u3093\u3051\u3093")}\u3067\u304D\u308B\u3088\uFF01\u300D`
    ];
    return lines[Math.max(0, Math.min(lines.length - 1, clearedCount))];
  }

  // src/goalView.ts
  var GoalView = class {
    canvas = null;
    ctx = null;
    container = null;
    width = 800;
    height = 450;
    time = 0;
    confetti = [];
    resizeHandler = null;
    mount(parent, callbacks) {
      const stampsHtml = STAGE_ORDER.map((id) => {
        const m = STAGES[id];
        return `<span class="stamp-slot earned goal-stamp-chip"><span class="stamp-dot">\u2605</span><span>${m.shortLabelHtml}</span></span>`;
      }).join("");
      const recapRowsHtml = STAGE_ORDER.map((id) => {
        const m = STAGES[id];
        return `<div class="recap-row"><span class="recap-num">${m.circleNum}</span><span class="recap-name">${m.nameHtml}</span><span class="recap-role">${m.mapSubtitleHtml}</span></div>`;
      }).join("");
      parent.innerHTML = `
      <div class="goal-screen" data-goal-wrap>
        <img class="goal-bg" src="assets/backgrounds/goal_town.webp" alt="\u304D\u308C\u3044\u306A\u6C34\u304C\u5C4A\u3044\u305F\u753A">
        <canvas class="goal-fx-canvas"></canvas>

        <div class="goal-banner">
          <div class="clear-stamp-banner">\u{1F3C6} 9\u3064\u306E\u30B9\u30BF\u30F3\u30D7 \u304B\u3093\u305B\u3044\uFF01 ${r("\u79F0\u53F7", "\u3057\u3087\u3046\u3054\u3046")}\u30B2\u30C3\u30C8\uFF01</div>
          <h1 class="goal-master-title">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u30DE\u30B9\u30BF\u30FC\uFF01</h1>
          <div class="goal-stamps-row">${stampsHtml}</div>
        </div>

        <div class="goal-group-row">
          <img class="goal-group" src="assets/navi/group-celebration.webp" alt="6\u4EBA\u306E\u30CA\u30D3\u305F\u3061\u306E\u304A\u795D\u3044\u96C6\u5408\u7D75">
        </div>

        <div class="goal-celebration-stage">
          <img class="goal-shizuku" src="${getShizukuSprite(4)}" alt="\u5927\u559C\u3073\u306E\u3057\u305A\u304F\u3061\u3083\u3093">
          <img class="goal-townspeople" src="assets/sprites/townspeople.png" alt="\u559C\u3076\u753A\u306E\u307F\u3093\u306A">
        </div>

        <div class="goal-recap">
          <button class="btn btn-soft goal-recap-toggle" data-recap-toggle>\u{1F4D6} 9\u3064\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3075\u308A\u304B\u3048\u308B</button>
          <div class="goal-recap-card" data-recap-card hidden>
            <div class="recap-water-bar"><span>\u306B\u3054\u3063\u305F${r("\u6C34", "\u307F\u305A")}</span><span>\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\uFF08${r("\u6C34\u9053\u6C34", "\u3059\u3044\u3069\u3046\u3059\u3044")}\uFF09</span></div>
            <div class="recap-flow">${recapRowsHtml}</div>
            <div class="recap-note">\u203B\u3053\u306E9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u306F\u3001${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E\u3057\u304F\u307F\u306E\u4E00\u4F8B\u3067\u3059\u3002${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B\u3088\u3063\u3066${r("\u8A2D\u5099", "\u305B\u3064\u3073")}\u3084${r("\u9806\u756A", "\u3058\u3085\u3093\u3070\u3093")}\u304C\u3061\u304C\u3046\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002</div>
          </div>
        </div>

        <div class="goal-footer">
          <div class="goal-quote">
            \u3057\u305A\u304F\u3061\u3083\u3093\u300C\u3084\u3063\u305F\u306D\uFF01 9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3092\u30AF\u30EA\u30A2\u3057\u3066\u3001\u307F\u3093\u306A\u306B${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34\u9053\u6C34", "\u3059\u3044\u3069\u3046\u3059\u3044")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u3089\u308C\u305F\u3088\uFF01\u300D
          </div>
          <div class="goal-buttons">
            <button class="btn btn-green" data-quiz-btn><span class="quiz-q-badge">?</span> \u30AF\u30A4\u30BA\u30B3\u30FC\u30CA\u30FC\u306B\u3061\u3087\u3046\u305B\u3093\uFF01</button>
            <button class="btn btn-gold" data-replay-btn>\u3082\u3046\u3044\u3061\u3069 ${r("\u6700\u521D", "\u3055\u3044\u3057\u3087")}\u304B\u3089\u3042\u305D\u3076</button>
            <button class="btn btn-primary" data-map-btn>${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
          </div>
        </div>
      </div>
    `;
      this.container = parent.querySelector("[data-goal-wrap]");
      this.canvas = parent.querySelector(".goal-fx-canvas");
      this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
      if (this.canvas && this.container) {
        const res = resizeCanvasToContainer(this.canvas, this.container);
        this.width = res.width;
        this.height = res.height;
      }
      const palette = ["#29b6f6", "#ffb300", "#ff7043", "#66bb6a", "#ab47bc", "#ffffff"];
      this.confetti = [];
      for (let i = 0; i < 48; i++) {
        this.confetti.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          vx: (Math.random() - 0.5) * 40,
          vy: 35 + Math.random() * 55,
          size: 6 + Math.random() * 6,
          color: palette[i % palette.length],
          rot: Math.random() * Math.PI * 2
        });
      }
      this.resizeHandler = () => {
        if (this.canvas && this.container) {
          const res = resizeCanvasToContainer(this.canvas, this.container);
          this.width = res.width;
          this.height = res.height;
        }
      };
      window.addEventListener("resize", this.resizeHandler);
      parent.querySelector("[data-quiz-btn]")?.addEventListener("click", () => {
        sound.playPlop();
        callbacks.onOpenQuiz();
      });
      parent.querySelector("[data-recap-toggle]")?.addEventListener("click", () => {
        sound.playPlop();
        const card = parent.querySelector("[data-recap-card]");
        const wrap = parent.querySelector("[data-goal-wrap]");
        const toggle = parent.querySelector("[data-recap-toggle]");
        if (!card || !wrap || !toggle) return;
        const opening = card.hidden;
        card.hidden = !opening;
        wrap.classList.toggle("recap-open", opening);
        toggle.innerHTML = opening ? `\u{1F4D6} 9\u3064\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3068\u3058\u308B` : `\u{1F4D6} 9\u3064\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3075\u308A\u304B\u3048\u308B`;
      });
      parent.querySelector("[data-replay-btn]")?.addEventListener("click", () => {
        sound.playPlop();
        callbacks.onReplayAll();
      });
      parent.querySelector("[data-map-btn]")?.addEventListener("click", () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      this.render();
    }
    update(dt) {
      this.time += dt;
      for (const p of this.confetti) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += dt * 3;
        if (p.y > this.height + 12) {
          p.y = -12;
          p.x = Math.random() * this.width;
        }
      }
      this.render();
    }
    render() {
      if (!this.ctx) return;
      const c = this.ctx;
      c.clearRect(0, 0, this.width, this.height);
      const fx = this.width * 0.62;
      const fy = this.height * 0.58;
      for (let i = 0; i < 14; i++) {
        const phase = (this.time * 1.6 + i * 0.22) % 1;
        const spread = (i % 5 - 2) * 28;
        const px = fx + spread * phase;
        const py = fy - Math.sin(phase * Math.PI) * 95;
        c.beginPath();
        c.arc(px, py, 4 + (1 - phase) * 3, 0, Math.PI * 2);
        c.fillStyle = `rgba(255, 255, 255, ${1 - phase * 0.7})`;
        c.fill();
      }
      for (const p of this.confetti) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.fillStyle = p.color;
        c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        c.restore();
      }
    }
    destroy() {
      if (this.resizeHandler) {
        window.removeEventListener("resize", this.resizeHandler);
        this.resizeHandler = null;
      }
    }
  };

  // src/mapView.ts
  var NODE_SPACING = 260;
  var START_PAD = 180;
  var END_PAD = 220;
  var TRACK_WIDTH = START_PAD + (STAGE_ORDER.length - 1) * NODE_SPACING + END_PAD;
  var MapView = class {
    rootEl = null;
    viewportEl = null;
    trackInnerEl = null;
    canvas = null;
    ctx = null;
    leftBtn = null;
    rightBtn = null;
    stepDots = [];
    pinEls = [];
    viewW = 800;
    viewH = 420;
    time = 0;
    progress;
    scrollX = 0;
    targetScrollX = 0;
    maxScrollX = 1200;
    isDragging = false;
    dragStartX = 0;
    dragStartScroll = 0;
    dragMoved = false;
    resizeHandler = null;
    keyHandler = null;
    wheelHandler = null;
    downHandler = null;
    moveHandler = null;
    upHandler = null;
    constructor(progress2) {
      this.progress = progress2;
    }
    getNodeX(stageId) {
      return START_PAD + (stageId - 1) * NODE_SPACING;
    }
    getNodeYRatio(stageId) {
      const isShort = this.viewH < 460;
      const base = isShort ? 0.37 : 0.41;
      const amp = isShort ? 0.03 : 0.055;
      return base + (stageId % 2 === 0 ? amp : -amp);
    }
    clampScroll(x) {
      return Math.max(0, Math.min(this.maxScrollX, x));
    }
    centerOnStage(stageId, immediate = false) {
      const nodeX = this.getNodeX(stageId);
      const desired = this.clampScroll(nodeX - this.viewW * 0.48);
      this.targetScrollX = desired;
      if (immediate) {
        this.scrollX = desired;
        this.applyScrollTransform();
      }
    }
    slideBy(delta) {
      this.targetScrollX = this.clampScroll(this.targetScrollX + delta);
    }
    updateMetrics() {
      if (!this.viewportEl || !this.canvas) return;
      const res = resizeCanvasToContainer(this.canvas, this.viewportEl);
      this.viewW = res.width;
      this.viewH = res.height;
      this.ctx = this.canvas.getContext("2d");
      this.maxScrollX = Math.max(0, TRACK_WIDTH - this.viewW);
      this.pinEls.forEach((pin) => {
        const id = Number(pin.dataset.stagePin);
        pin.style.top = `${Math.round(this.getNodeYRatio(id) * 100)}%`;
      });
      this.scrollX = this.clampScroll(this.scrollX);
      this.targetScrollX = this.clampScroll(this.targetScrollX);
      this.applyScrollTransform();
    }
    applyScrollTransform() {
      if (this.trackInnerEl) {
        this.trackInnerEl.style.transform = `translate3d(${-this.scrollX}px, 0, 0)`;
      }
      if (this.leftBtn) {
        this.leftBtn.disabled = this.scrollX <= 4;
        this.leftBtn.style.opacity = this.scrollX <= 4 ? "0.42" : "1";
      }
      if (this.rightBtn) {
        this.rightBtn.disabled = this.scrollX >= this.maxScrollX - 4;
        this.rightBtn.style.opacity = this.scrollX >= this.maxScrollX - 4 ? "0.42" : "1";
      }
      const safeMargin = Math.min(118, this.viewW * 0.16);
      this.pinEls.forEach((pin) => {
        const id = Number(pin.dataset.stagePin);
        const screenX = this.getNodeX(id) - this.scrollX;
        const inBounds = screenX >= safeMargin && screenX <= this.viewW - safeMargin;
        pin.style.visibility = inBounds ? "visible" : "hidden";
        pin.style.pointerEvents = inBounds ? "auto" : "none";
      });
      const centerX = this.scrollX + this.viewW * 0.5;
      let closestId = 1;
      let bestDist = Infinity;
      for (const id of STAGE_ORDER) {
        const d = Math.abs(this.getNodeX(id) - centerX);
        if (d < bestDist) {
          bestDist = d;
          closestId = id;
        }
      }
      this.stepDots.forEach((dot) => {
        const id = Number(dot.dataset.jumpStage);
        dot.classList.toggle("in-view", id === closestId);
      });
    }
    mount(parent, progress2, showTitleOverlay, callbacks) {
      this.progress = progress2;
      const clearedCount = STAGE_ORDER.filter((id) => progress2.cleared[id]).length;
      const nextStageId = STAGE_ORDER.find((id) => !progress2.cleared[id]) ?? null;
      const allCleared = clearedCount === STAGE_ORDER.length;
      const pinsHtml = showTitleOverlay ? "" : STAGE_ORDER.map((id) => {
        const meta = STAGES[id];
        const isCleared = progress2.cleared[id];
        const isNext = nextStageId === id;
        const isLocked = !isCleared && !isNext;
        const cls = isCleared ? "is-cleared" : isNext ? "is-next" : "is-locked";
        const rec = progress2.records[id];
        const replayLabel = isCleared && rec && rec.clearCount > 0 ? `\u21BB \u3042\u305D\u3076 (${rec.clearCount}${r("\u56DE", "\u304B\u3044")})` : isCleared ? `\u21BB \u3082\u3046\u3044\u3061\u3069` : "";
        const xPx = this.getNodeX(id);
        const yPct = Math.round(this.getNodeYRatio(id) * 100);
        return `
            <button
              class="facility-pin slide-pin ${cls}"
              style="left:${xPx}px; top:${yPct}%;"
              data-stage-pin="${id}"
              aria-label="${meta.plainName}"
            >
              ${isNext ? `<span class="next-pointer">\u25BC \u3053\u3053\u3092\u30BF\u30C3\u30D7\uFF01</span>` : ""}
              <span class="facility-badge">
                <span class="facility-num">${isCleared ? "\u2605" : id}</span>
                <span class="facility-icon">${meta.mapIcon}</span>
                <span class="facility-name-col">
                  <span class="facility-name-main">${meta.nameHtml}</span>
                  <span class="facility-name-sub">${meta.mapSubtitleHtml}</span>
                </span>
              </span>
              ${replayLabel ? `<span class="facility-replay-tag">${replayLabel}</span>` : ""}
            </button>
          `;
      }).join("");
      const stepRailHtml = STAGE_ORDER.map((id) => {
        const meta = STAGES[id];
        const isCleared = progress2.cleared[id];
        const isNext = nextStageId === id;
        const cls = isCleared ? "is-cleared" : isNext ? "is-next" : "";
        return `
        <button class="slide-rail-dot ${cls}" data-jump-stage="${id}" title="${id}. ${meta.plainName}">
          ${isCleared ? "\u2605" : id}
        </button>
      `;
      }).join("");
      const titleHtml = showTitleOverlay ? `
      <div class="title-overlay" data-title-overlay>
        <div class="title-card">
          <div class="title-badge">${r("\u5C0F\u5B66", "\u3057\u3087\u3046\u304C\u304F")}4${r("\u5E74\u751F", "\u306D\u3093\u305B\u3044")} ${r("\u793E\u4F1A\u79D1", "\u3057\u3083\u304B\u3044\u304B")}\u30FB9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}</div>
          <h1 class="title-main">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u305F\u3093\u3051\u3093</h1>
          <p class="title-sub">\uFF5E\u3057\u305A\u304F\u3061\u3083\u3093\u3092\u3059\u304F\u3048\uFF01\uFF5E</p>
          <p class="title-lead">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E\u3057\u304F\u307F\u3092\u30019\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3067${r("\u63A2\u691C", "\u305F\u3093\u3051\u3093")}\u3057\u3088\u3046\uFF01</p>
          <img class="title-group" src="assets/navi/group-start-dash.webp" alt="6\u4EBA\u306E\u30CA\u30D3\u305F\u3061\u304C\u524D\u3078\u99C6\u3051\u51FA\u3059\u96C6\u5408\u7D75">
          <div class="title-hero-row">
            <img class="title-shizuku" src="${getShizukuSprite(0)}" alt="\u3057\u305A\u304F\u3061\u3083\u3093">
            <div class="title-quote">
              \u300C${r("\u5DDD", "\u304B\u308F")}\u306E${r("\u6C34", "\u307F\u305A")}\uFF08${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\uFF09\u304B\u3089 9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3092\u3068\u304A\u3063\u3066\u3001\u304D\u308C\u3044\u306A${r("\u6C34\u9053\u6C34", "\u3059\u3044\u3069\u3046\u3059\u3044")}\u306B\u306A\u308B\u3088\uFF01\u300D
            </div>
          </div>
          <div class="title-group-line">6\u4EBA\u306E\u30CA\u30D3\u3068\u3044\u3063\u3057\u3087\u306B\u3001\u305F\u3093\u3051\u3093\u3057\u3088\u3046\uFF01</div>
          <button class="btn btn-primary" data-start-btn>\u305F\u3093\u3051\u3093\u3092 \u306F\u3058\u3081\u308B\uFF01</button>
          <div class="title-note">\u203B\u3053\u308C\u306F${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E\u4E00\u4F8B\u3067\u3059\u3002${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B\u3088\u3063\u3066${r("\u8A2D\u5099", "\u305B\u3064\u3073")}\u3084${r("\u9806\u756A", "\u3058\u3085\u3093\u3070\u3093")}\u304C\u3061\u304C\u3046\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002</div>
        </div>
      </div>
      ` : "";
      const quizBestBadge = progress2.quizRecord.plays > 0 ? `<span class="map-quiz-best">\u30D9\u30B9\u30C8 ${progress2.quizRecord.bestFirstTry}/${progress2.quizRecord.totalQuestions}</span>` : "";
      const navRailHtml = showTitleOverlay ? "" : `
        <div class="map-slide-rail" aria-label="\u3053\u3046\u3066\u3044\u30B8\u30E3\u30F3\u30D7">
          <button class="rail-arrow-btn" data-slide-left aria-label="\u3072\u3060\u308A\u3078\u30B9\u30E9\u30A4\u30C9">\u25C0</button>
          <span class="map-rail-caption">${r("\u6A2A", "\u3088\u3053")}\u306B\u30B9\u30E9\u30A4\u30C9</span>
          ${stepRailHtml}
          <button class="rail-arrow-btn" data-slide-right aria-label="\u307F\u304E\u3078\u30B9\u30E9\u30A4\u30C9">\u25B6</button>
        </div>
      `;
      const dockNavi = getNaviForStage(nextStageId ?? 9);
      const dockHtml = showTitleOverlay ? "" : `
        <div class="map-dialogue-dock">
          <img class="shizuku-avatar" src="${getShizukuSprite(progress2.shizukuLevel)}" alt="\u3057\u305A\u304F\u3061\u3083\u3093">
          <div class="speech-bubble">
            <div class="speech-name">\u3057\u305A\u304F\u3061\u3083\u3093\uFF08${clearedCount} / 9 ${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\uFF09</div>
            <div class="speech-text">${getMapDialogueHtml(clearedCount)}</div>
            <div class="map-dock-buttons">
              ${allCleared ? `<button class="btn btn-gold" data-open-goal>\u{1F3C6} ${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u30DE\u30B9\u30BF\u30FC${r("\u753B\u9762", "\u304C\u3081\u3093")}</button>` : ""}
              <button class="btn btn-green" data-open-quiz><span class="quiz-q-badge">?</span> \u30AF\u30A4\u30BA\u30B3\u30FC\u30CA\u30FC ${quizBestBadge}</button>
            </div>
          </div>
          <div class="navi-chip">
            <img src="${dockNavi.file}" alt="${dockNavi.name}">
            <span>${dockNavi.name}\uFF1A\u3064\u304E\u306F \u306A\u306B\u3059\u308B\uFF1F</span>
          </div>
        </div>
      `;
      parent.innerHTML = `
      <div class="map-container map-slide-root" data-map-wrap>
        <img class="map-bg map-bg-pano" src="assets/backgrounds/plant_map.webp" alt="\u6D44\u6C34\u5834\u30DE\u30C3\u30D7">
        <div class="map-slide-viewport" data-slide-viewport>
          <canvas class="map-fx-canvas"></canvas>
          <div class="map-slide-inner" data-track-inner style="width:${TRACK_WIDTH}px;">
            ${pinsHtml}
          </div>
        </div>
        ${navRailHtml}
        ${dockHtml}
        ${titleHtml}
      </div>
    `;
      this.rootEl = parent.querySelector("[data-map-wrap]");
      this.viewportEl = parent.querySelector("[data-slide-viewport]");
      this.trackInnerEl = parent.querySelector("[data-track-inner]");
      this.canvas = parent.querySelector(".map-fx-canvas");
      this.leftBtn = parent.querySelector("[data-slide-left]");
      this.rightBtn = parent.querySelector("[data-slide-right]");
      this.stepDots = Array.from(parent.querySelectorAll("[data-jump-stage]"));
      this.pinEls = Array.from(parent.querySelectorAll("[data-stage-pin]"));
      this.updateMetrics();
      const focusStage = nextStageId ?? 9;
      if (!showTitleOverlay && focusStage > 1) {
        this.centerOnStage(focusStage - 1, true);
        this.centerOnStage(focusStage, false);
      } else {
        this.centerOnStage(focusStage, true);
      }
      this.resizeHandler = () => {
        this.updateMetrics();
      };
      window.addEventListener("resize", this.resizeHandler);
      this.leftBtn?.addEventListener("click", () => {
        sound.unlock();
        sound.playBubble(0.95, 0.11);
        this.slideBy(-NODE_SPACING);
      });
      this.rightBtn?.addEventListener("click", () => {
        sound.unlock();
        sound.playBubble(1.1, 0.11);
        this.slideBy(NODE_SPACING);
      });
      this.stepDots.forEach((dot) => {
        dot.addEventListener("click", () => {
          sound.unlock();
          sound.playPlop();
          const id = Number(dot.dataset.jumpStage);
          this.centerOnStage(id, false);
        });
      });
      this.keyHandler = (e) => {
        if (showTitleOverlay) return;
        if (e.key === "ArrowRight") {
          this.slideBy(NODE_SPACING);
        } else if (e.key === "ArrowLeft") {
          this.slideBy(-NODE_SPACING);
        }
      };
      window.addEventListener("keydown", this.keyHandler);
      if (this.viewportEl && !showTitleOverlay) {
        this.wheelHandler = (e) => {
          const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          if (Math.abs(delta) > 0) {
            e.preventDefault();
            this.slideBy(delta * 1.15);
          }
        };
        this.viewportEl.addEventListener("wheel", this.wheelHandler, { passive: false });
        this.downHandler = (e) => {
          this.isDragging = true;
          this.dragMoved = false;
          this.dragStartX = e.clientX;
          this.dragStartScroll = this.scrollX;
        };
        this.moveHandler = (e) => {
          if (!this.isDragging) return;
          const dx = e.clientX - this.dragStartX;
          if (Math.abs(dx) > 8) this.dragMoved = true;
          if (this.dragMoved) {
            this.targetScrollX = this.clampScroll(this.dragStartScroll - dx);
            this.scrollX = this.targetScrollX;
            this.applyScrollTransform();
          }
        };
        this.upHandler = () => {
          this.isDragging = false;
        };
        this.viewportEl.addEventListener("pointerdown", this.downHandler);
        window.addEventListener("pointermove", this.moveHandler);
        window.addEventListener("pointerup", this.upHandler);
      }
      const triggerStart = () => {
        sound.unlock();
        sound.playStageClear();
        callbacks.onStartFromTitle();
      };
      parent.querySelector("[data-start-btn]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerStart();
      });
      parent.querySelector("[data-open-goal]")?.addEventListener("click", () => {
        sound.playGoalFanfare();
        callbacks.onOpenGoal();
      });
      parent.querySelector("[data-open-quiz]")?.addEventListener("click", () => {
        sound.unlock();
        sound.playPlop();
        callbacks.onOpenQuiz();
      });
      this.pinEls.forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.dragMoved) return;
          sound.unlock();
          const id = Number(btn.dataset.stagePin);
          const isUnlocked = progress2.cleared[id] || nextStageId === id;
          if (isUnlocked) {
            sound.playPlop();
            callbacks.onSelectStage(id);
          } else {
            sound.playWrong();
            const nextName = nextStageId ? STAGES[nextStageId].nameHtml : "";
            callbacks.showToast(
              `\u307E\u305A\u306F ${nextStageId ? `<strong>${nextStageId}. ${nextName}</strong>` : ""} \u304B\u3089${r("\u63A2\u691C", "\u305F\u3093\u3051\u3093")}\u3057\u3066\u307F\u3088\u3046\uFF01`
            );
            if (nextStageId) {
              this.centerOnStage(nextStageId, false);
            }
          }
        });
      });
      this.render();
    }
    update(dt) {
      this.time += dt;
      if (!this.isDragging) {
        const diff = this.targetScrollX - this.scrollX;
        if (Math.abs(diff) > 0.5) {
          this.scrollX += diff * Math.min(1, dt * 8.5);
          this.applyScrollTransform();
        } else if (diff !== 0) {
          this.scrollX = this.targetScrollX;
          this.applyScrollTransform();
        }
      }
      this.render();
    }
    render() {
      if (!this.ctx) return;
      const c = this.ctx;
      const w = this.viewW;
      const h = this.viewH;
      c.clearRect(0, 0, w, h);
      c.save();
      c.translate(-this.scrollX, 0);
      const pts = STAGE_ORDER.map((id) => ({
        id,
        x: this.getNodeX(id),
        y: this.getNodeYRatio(id) * h,
        tint: STAGES[id].waterTint
      }));
      c.save();
      c.beginPath();
      c.moveTo(22, h * 0.42);
      c.lineTo(pts[0].x, pts[0].y);
      c.strokeStyle = "rgba(141, 123, 104, 0.85)";
      c.lineWidth = 14;
      c.lineCap = "round";
      c.stroke();
      c.strokeStyle = "rgba(255, 255, 255, 0.72)";
      c.lineWidth = 4;
      c.setLineDash([10, 14]);
      c.lineDashOffset = -this.time * 48;
      c.stroke();
      c.restore();
      drawRoundedRect(c, 16, Math.max(54, h * 0.14), 108, 42, 12);
      c.fillStyle = "rgba(255,255,255,0.92)";
      c.fill();
      c.strokeStyle = "#8d6e63";
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = "#4e342e";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u304B\u308F\u30FB\u30C0\u30E0", 70, Math.max(54, h * 0.14) + 15);
      c.font = "bold 10px sans-serif";
      c.fillStyle = "#6d4c41";
      c.fillText("\u3052\u3093\u3059\u3044\u306E\u30B9\u30BF\u30FC\u30C8", 70, Math.max(54, h * 0.14) + 31);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const cleared = this.progress.cleared[a.id];
        c.save();
        c.beginPath();
        c.moveTo(a.x, a.y);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2 + (i % 2 === 0 ? 22 : -22);
        c.quadraticCurveTo(midX, midY, b.x, b.y);
        c.strokeStyle = "rgba(1, 87, 155, 0.25)";
        c.lineWidth = 16;
        c.lineCap = "round";
        c.stroke();
        if (cleared) {
          const grad = c.createLinearGradient(a.x, a.y, b.x, b.y);
          grad.addColorStop(0, a.tint);
          grad.addColorStop(1, b.tint);
          c.strokeStyle = grad;
          c.lineWidth = 11;
          c.stroke();
          c.strokeStyle = "#ffffff";
          c.lineWidth = 3.5;
          c.setLineDash([10, 14]);
          c.lineDashOffset = -this.time * 58;
          c.stroke();
        } else {
          c.strokeStyle = "rgba(255, 255, 255, 0.68)";
          c.lineWidth = 7;
          c.setLineDash([10, 10]);
          c.stroke();
        }
        c.restore();
      }
      const last = pts[pts.length - 1];
      const townX = TRACK_WIDTH - 40;
      const townTargets = [h * 0.26, h * 0.4, h * 0.54];
      for (const ty of townTargets) {
        c.save();
        c.beginPath();
        c.moveTo(last.x, last.y);
        c.quadraticCurveTo((last.x + townX) / 2, ty, townX, ty);
        c.strokeStyle = this.progress.cleared[9] ? "rgba(41, 182, 246, 0.92)" : "rgba(255, 255, 255, 0.55)";
        c.lineWidth = this.progress.cleared[9] ? 9 : 6;
        c.lineCap = "round";
        c.stroke();
        if (this.progress.cleared[9]) {
          c.strokeStyle = "#ffffff";
          c.lineWidth = 3;
          c.setLineDash([8, 12]);
          c.lineDashOffset = -this.time * 60;
          c.stroke();
        }
        c.restore();
      }
      const townPillX = TRACK_WIDTH - 134;
      const townPillY = Math.max(54, h * 0.14);
      drawRoundedRect(c, townPillX, townPillY, 122, 42, 12);
      c.fillStyle = "rgba(255,255,255,0.94)";
      c.fill();
      c.strokeStyle = "#43a047";
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = "#1b5e20";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u307F\u3093\u306A\u306E\u307E\u3061", townPillX + 61, townPillY + 15);
      c.font = "bold 10px sans-serif";
      c.fillStyle = "#2e7d32";
      c.fillText("\u304B\u3066\u3044\u30FB\u304C\u3063\u3053\u3046\u30FB\u3053\u3046\u3058\u3087\u3046", townPillX + 61, townPillY + 31);
      c.restore();
    }
    destroy() {
      if (this.resizeHandler) window.removeEventListener("resize", this.resizeHandler);
      if (this.keyHandler) window.removeEventListener("keydown", this.keyHandler);
      if (this.viewportEl && this.wheelHandler) {
        this.viewportEl.removeEventListener("wheel", this.wheelHandler);
      }
      if (this.viewportEl && this.downHandler) {
        this.viewportEl.removeEventListener("pointerdown", this.downHandler);
      }
      if (this.moveHandler) window.removeEventListener("pointermove", this.moveHandler);
      if (this.upHandler) window.removeEventListener("pointerup", this.upHandler);
    }
  };

  // src/platform.ts
  var STORAGE_KEY = "shizuku_water_plant_save_v2_9stages";
  var memoryFallback = /* @__PURE__ */ new Map();
  function readLocalFallback(key) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {
      const mem = memoryFallback.get(key);
      if (mem) {
        try {
          return JSON.parse(mem);
        } catch {
          return null;
        }
      }
    }
    return null;
  }
  function writeLocalFallback(key, value) {
    const serialized = JSON.stringify(value);
    memoryFallback.set(key, serialized);
    try {
      window.localStorage.setItem(key, serialized);
    } catch {
    }
  }
  async function loadSavedState() {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage) {
      try {
        const data = await Promise.race([
          pfStorage.get(STORAGE_KEY),
          new Promise((resolve) => window.setTimeout(() => resolve(null), 900))
        ]);
        if (data && typeof data === "object") return data;
      } catch {
      }
    }
    return readLocalFallback(STORAGE_KEY);
  }
  function saveGameProgress(progress2) {
    const records = {};
    for (const id of STAGE_ORDER) {
      records[id] = { ...progress2.records[id] };
    }
    const payload = {
      cleared: { ...progress2.cleared },
      records,
      quizRecord: { ...progress2.quizRecord },
      shizukuLevel: progress2.shizukuLevel
    };
    writeLocalFallback(STORAGE_KEY, payload);
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage) {
      void pfStorage.set(STORAGE_KEY, payload).catch(() => {
      });
    }
  }

  // src/quizView.ts
  var QUESTION_POOL = [
    // ① 取水口
    {
      id: "q1a",
      stageId: 1,
      stageTagHtml: `\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      questionHtml: `${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u304B\u3089${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u3067\u3068\u308A\u3044\u308C\u305F\u3070\u304B\u308A\u306E${r("\u6C34", "\u307F\u305A")}\u3092\u3001\u306A\u3093\u3068\u3044\u3046\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}`,
        `${r("\u914D\u6C34", "\u306F\u3044\u3059\u3044")}`,
        `${r("\u6D44\u6C34", "\u3058\u3087\u3046\u3059\u3044")}`
      ],
      correctIndex: 0,
      hintHtml: `\u307E\u3060\u304D\u308C\u3044\u306B\u3059\u308B\u307E\u3048\u306E\u300C\u3082\u3068\u306E${r("\u6C34", "\u307F\u305A")}\u300D\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u304B\u3089\u3068\u308A\u3044\u308C\u305F\u3070\u304B\u308A\u306E${r("\u6C34", "\u307F\u305A")}\u3092\u300C<strong>${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}</strong>\u300D\u3068\u3044\u3046\u3088\uFF01`
    },
    {
      id: "q1b",
      stageId: 1,
      stageTagHtml: `\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      questionHtml: `${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u3067\u3044\u3061\u3070\u3093\u3055\u3044\u3057\u3087\u306B${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u304B\u3089${r("\u6C34", "\u307F\u305A")}\u3092\u3068\u308A\u3044\u308C\u308B\u3068\u3053\u308D\u306F \u3069\u3053\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
        `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`
      ],
      correctIndex: 1,
      hintHtml: `\u300C${r("\u6C34", "\u307F\u305A")}\u3092<strong>${r("\u53D6", "\u3068")}\u308B</strong>${r("\u53E3", "\u304F\u3061")}\u300D\u3068${r("\u66F8", "\u304B")}\u304F\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 \u300C<strong>${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}</strong>\u300D\u304B\u3089${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u3092\u3068\u308A\u3044\u308C\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q1c",
      stageId: 1,
      stageTagHtml: `\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      questionHtml: `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u306E\u3064\u304E\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u306F \u3069\u3053\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
        `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`
      ],
      correctIndex: 0,
      hintHtml: `\u3068\u308A\u3044\u308C\u305F${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u306F\u3001\u307E\u305A${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3092\u3057\u305A\u3081\u308B${r("\u6C60", "\u3044\u3051")}\u3078\u3059\u3059\u3080\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u306E\u3064\u304E\u306F\u300C<strong>${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}</strong>\u300D\u3060\u3088\uFF01`
    },
    {
      id: "q1d",
      stageId: 1,
      stageTagHtml: `\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
      questionHtml: `${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u306F\u3001\u3069\u3093\u306A${r("\u6C34", "\u307F\u305A")}\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u307E\u3060\u304D\u308C\u3044\u306B\u3057\u3066\u3044\u306A\u3044${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u306E${r("\u6C34", "\u307F\u305A")}`,
        `\u3082\u3046\u305D\u306E\u307E\u307E\u306E\u3081\u308B${r("\u6C34", "\u307F\u305A")}`,
        `${r("\u6D77", "\u3046\u307F")}\u306E${r("\u6C34", "\u307F\u305A")}`
      ],
      correctIndex: 0,
      hintHtml: `\u3068\u308A\u3044\u308C\u305F\u3070\u304B\u308A\u3067\u3001\u307E\u3060\u306A\u306B\u3082\u3057\u3066\u3044\u306A\u3044${r("\u6C34", "\u307F\u305A")}\u3060\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u306F\u3001\u307E\u3060\u304D\u308C\u3044\u306B\u3057\u3066\u3044\u306A\u3044${r("\u5DDD", "\u304B\u308F")}\u3084\u30C0\u30E0\u306E${r("\u6C34", "\u307F\u305A")}\u3060\u3088\u3002\u3053\u308C\u304B\u30899\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3067\u304D\u308C\u3044\u306B\u3057\u3066\u3044\u304F\u3088\uFF01`
    },
    // ② 沈砂池
    {
      id: "q2a",
      stageId: 2,
      stageTagHtml: `\u2461 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      questionHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u3067\u306F\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u4E2D", "\u306A\u304B")}\u306E\u306A\u306B\u3092${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B\u3057\u305A\u3081\u3066\u3068\u308A\u306E\u305E\u304F\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}`,
        `${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}`,
        `\u3042\u308F\u306E\u3064\u3076`
      ],
      correctIndex: 0,
      hintHtml: `\u300C${r("\u7802", "\u3059\u306A")}\u3092${r("\u6C88", "\u3057\u305A")}\u3081\u308B${r("\u6C60", "\u3044\u3051")}\u300D\u3068${r("\u66F8", "\u304B")}\u304F\u3088\uFF01`,
      explainHtml: `\u3070\u3063\u3061\u308A\uFF01 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u3067\u306F\u3001${r("\u91CD", "\u304A\u3082")}\u304F\u3066${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u3092${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u308B\u3088\uFF01`
    },
    {
      id: "q2b",
      stageId: 2,
      stageTagHtml: `\u2461 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      questionHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u3067${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3092\u3057\u305A\u3081\u3084\u3059\u304F\u3059\u308B\u305F\u3081\u306B\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u306F\u3069\u3046\u3059\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u3059\u3054\u304F\u306F\u3084\u304F\u3059\u308B`,
        `\u3086\u3063\u304F\u308A\u306B\u3059\u308B`,
        `\u304A\u3086\u306B\u3059\u308B`
      ],
      correctIndex: 1,
      hintHtml: `${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u3086\u3063\u304F\u308A\u306B\u306A\u308B\u3068\u3001${r("\u91CD", "\u304A\u3082")}\u3044${r("\u7802", "\u3059\u306A")}\u304C${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u307F\u3084\u3059\u304F\u306A\u308B\u3088\uFF01`,
      explainHtml: `\u3060\u3044\u305B\u3044\u304B\u3044\uFF01 ${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3086\u3063\u304F\u308A\u306B\u3057\u3066\u3001${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u3092${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B\u3057\u305A\u3081\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q2c",
      stageId: 2,
      stageTagHtml: `\u2461 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      questionHtml: `${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u304C${r("\u6C34", "\u307F\u305A")}\u306E${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3080\u306E\u306F \u306A\u305C\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C34", "\u307F\u305A")}\u3088\u308A${r("\u91CD", "\u304A\u3082")}\u3044\u304B\u3089`,
        `${r("\u6C34", "\u307F\u305A")}\u3088\u308A\u304B\u308B\u3044\u304B\u3089`,
        `${r("\u6C34", "\u307F\u305A")}\u306B\u3068\u3051\u308B\u304B\u3089`
      ],
      correctIndex: 0,
      hintHtml: `${r("\u91CD", "\u304A\u3082")}\u3044\u3082\u306E\u306F \u3057\u305F\u306B\u3057\u305A\u3080\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u306F${r("\u6C34", "\u307F\u305A")}\u3088\u308A${r("\u91CD", "\u304A\u3082")}\u3044\u304B\u3089\u3001${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u3086\u308B\u3084\u304B\u306B\u306A\u308B\u3068${r("\u81EA\u7136", "\u3057\u305C\u3093")}\u306B${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3080\u3088\uFF01`
    },
    {
      id: "q2d",
      stageId: 2,
      stageTagHtml: `\u2461 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
      questionHtml: `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u306E\u3042\u3068\u3001${r("\u6C34", "\u307F\u305A")}\u306F\u3069\u3053\u3078\u3059\u3059\u3080\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
        `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
        `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`
      ],
      correctIndex: 0,
      hintHtml: `\u3064\u304E\u306F${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3068\u3068\u306E\u3048\u308B${r("\u6C60", "\u3044\u3051")}\u3060\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}\u306E\u3064\u304E\u306F\u300C<strong>${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}</strong>\u300D\u3060\u3088\uFF01`
    },
    // ③ 着水井
    {
      id: "q3a",
      stageId: 3,
      stageTagHtml: `\u2462 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      questionHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u306B\u306F\u3001\u3069\u3093\u306A\u306F\u305F\u3089\u304D\u304C\u3042\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C34", "\u307F\u305A")}\u3092\u3046\u3051\u3044\u308C\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u308B`,
        `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092\u3044\u308C\u3066${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B`,
        `${r("\u6C34", "\u307F\u305A")}\u3092\u3053\u304A\u3089\u305B\u308B`
      ],
      correctIndex: 0,
      hintHtml: `\u3053\u3046\u3066\u30443\u3067 ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092\u3061\u3087\u3046\u305B\u3044\u3057\u3066${r("\u6CE2", "\u306A\u307F")}\u3092\u304A\u3061\u3064\u304B\u305B\u305F\u3088\uFF01`,
      explainHtml: `\u3059\u3054\u3044\uFF01 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u306F\u3001${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B\u3068\u3069\u3044\u305F${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u3066\u3061\u3087\u3046\u305B\u3044\u3059\u308B\u3088\uFF01`
    },
    {
      id: "q3b",
      stageId: 3,
      stageTagHtml: `\u2462 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      questionHtml: `${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B\u3068\u3069\u3044\u305F${r("\u6C34", "\u307F\u305A")}\u3092\u3044\u3063\u305F\u3093\u3046\u3051\u3044\u308C\u3066\u3001${r("\u91CF", "\u308A\u3087\u3046")}\u3092\u3061\u3087\u3046\u305B\u3044\u3059\u308B${r("\u8A2D\u5099", "\u305B\u3064\u3073")}\u306F \u306A\u3042\u306B\uFF1F`,
      choicesHtml: [
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
        `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
        `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`
      ],
      correctIndex: 1,
      hintHtml: `\u300C${r("\u6C34", "\u307F\u305A")}\u304C${r("\u7740", "\u3064")}\u304F\u300D\u3068${r("\u66F8", "\u304B")}\u304F\u3053\u3068\u3070\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 \u300C<strong>${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}</strong>\u300D\u3067${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3084${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u3068\u3068\u306E\u3048\u308B\u3088\uFF01`
    },
    {
      id: "q3c",
      stageId: 3,
      stageTagHtml: `\u2462 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      questionHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u3067${r("\u6C34", "\u307F\u305A")}\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u308B\u306E\u306F \u306A\u305C\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u3064\u304E\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3067${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3092\u307E\u305C\u3084\u3059\u304F\u3059\u308B\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u3092\u3053\u304A\u3089\u305B\u308B\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u306B${r("\u8272", "\u3044\u308D")}\u3092\u3064\u3051\u308B\u305F\u3081`
      ],
      correctIndex: 0,
      hintHtml: `\u3056\u3076\u3056\u3076\u3057\u305F\u307E\u307E\u3067\u306F\u3001\u3064\u304E\u306E${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u304C\u3046\u307E\u304F\u307E\u3056\u3089\u306A\u3044\u3088\uFF01`,
      explainHtml: `\u3070\u3063\u3061\u308A\uFF01 ${r("\u6D41", "\u306A\u304C")}\u308C\u3092\u304A\u3061\u3064\u304B\u305B\u3066\u304A\u304F\u3068\u3001\u3064\u304E\u306E${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u3067${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3057\u3063\u304B\u308A\u307E\u305C\u308B\u3053\u3068\u304C\u3067\u304D\u308B\u3088\uFF01`
    },
    {
      id: "q3d",
      stageId: 3,
      stageTagHtml: `\u2462 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}`,
      questionHtml: `${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u3092\u3068\u304A\u3063\u305F\u3042\u3068\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u306F \u3069\u3046\u306A\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u304A\u3061\u3064\u304F`,
        `\u3082\u3063\u3068\u306F\u3084\u304F\u306A\u308B`,
        `\u306A\u304F\u306A\u308B`
      ],
      correctIndex: 0,
      hintHtml: `\u3053\u3046\u3066\u30443\u306E\u30DF\u30C3\u30B7\u30E7\u30F3\u3092 \u304A\u3082\u3044\u3060\u3057\u3066\u307F\u3088\u3046\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u7740\u6C34\u4E95", "\u3061\u3083\u304F\u3059\u3044\u305B\u3044")}\u3092\u3068\u304A\u308B\u3068\u3001${r("\u6C34", "\u307F\u305A")}\u306E${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u304A\u3061\u3064\u304F\u3088\uFF01`
    },
    // ④ 混和池
    {
      id: "q4a",
      stageId: 4,
      stageTagHtml: `\u2463 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      questionHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u3067\u3001${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3069\u308D\u3084\u3088\u3054\u308C\u3092\u3042\u3064\u3081\u3084\u3059\u304F\u3059\u308B\u305F\u3081\u306B\u3044\u308C\u308B${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3092 \u306A\u3093\u3068\u3044\u3046\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}`,
        `\u3055\u3068\u3046`,
        `\u3057\u3083\u307C\u3093\u3060\u307E`
      ],
      correctIndex: 0,
      hintHtml: `\u3088\u3054\u308C\u3092\u300C\u3042\u3064\u3081\u308B\u300D\u306F\u305F\u3089\u304D\u3092\u3059\u308B${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3060\u3088\uFF01`,
      explainHtml: `\u3060\u3044\u305B\u3044\u304B\u3044\uFF01 \u300C<strong>${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}</strong>\u300D\u3092\u3044\u308C\u3066\u3088\u304F\u307E\u305C\u308B\u3053\u3068\u3067\u3001${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u304C\u3042\u3064\u307E\u308A\u3084\u3059\u304F\u306A\u308B\u3088\uFF01`
    },
    {
      id: "q4b",
      stageId: 4,
      stageTagHtml: `\u2463 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      questionHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u3067${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3044\u308C\u305F\u3042\u3068\u3001\u3069\u3046\u3084\u3063\u3066\u307E\u305C\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u305C\u3093\u305C\u3093\u307E\u305C\u306A\u3044`,
        `\u3059\u3070\u3084\u304F\u3088\u304F\u304B\u304D\u307E\u305C\u308B`,
        `\u304B\u305C\u306B\u3042\u3066\u308B`
      ],
      correctIndex: 1,
      hintHtml: `${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u304C${r("\u6C34", "\u307F\u305A")}\u305C\u3093\u305F\u3044\u306B\u3072\u308D\u304C\u308B\u3088\u3046\u306B\u3088\u304F\u307E\u305C\u308B\u3088\uFF01`,
      explainHtml: `\u3070\u3063\u3061\u308A\uFF01 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u3067\u306F${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u304C\u3044\u304D\u308F\u305F\u308B\u3088\u3046\u306B\u3001\u3059\u3070\u3084\u304F\u3088\u304F\u307E\u305C\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q4c",
      stageId: 4,
      stageTagHtml: `\u2463 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      questionHtml: `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092${r("\u5165", "\u3044")}\u308C\u308B\u306E\u306F\u3001\u306A\u3093\u306E\u305F\u3081\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u3092\u3042\u3064\u3081\u3084\u3059\u304F\u3059\u308B\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u3092\u3042\u305F\u305F\u3081\u308B\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u306E${r("\u8272", "\u3044\u308D")}\u3092\u306C\u304F\u305F\u3081`
      ],
      correctIndex: 0,
      hintHtml: `\u300C\u3042\u3064\u3081\u308B\u300D\u3068\u3044\u3046${r("\u6F22\u5B57", "\u304B\u3093\u3058")}\u304C \u306A\u307E\u3048\u306B${r("\u5165", "\u306F\u3044")}\u3063\u3066\u3044\u308B\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u306F\u3001${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u3092\u3042\u3064\u3081\u3084\u3059\u304F\u3059\u308B${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3060\u3088\uFF01`
    },
    {
      id: "q4d",
      stageId: 4,
      stageTagHtml: `\u2463 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`,
      questionHtml: `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u306E\u3064\u304E\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u306F \u3069\u3053\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
        `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`
      ],
      correctIndex: 0,
      hintHtml: `\u307E\u305C\u305F\u3088\u3054\u308C\u304C \u304B\u305F\u307E\u308A\u306B\u306A\u308B${r("\u6C60", "\u3044\u3051")}\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}\u306E\u3064\u304E\u306F\u300C<strong>\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}</strong>\u300D\u3060\u3088\uFF01`
    },
    // ⑤ フロック形成池
    {
      id: "q5a",
      stageId: 5,
      stageTagHtml: `\u2464 \u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      questionHtml: `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}\u3067\u306F\u3001${r("\u6C34", "\u307F\u305A")}\u3092\u3069\u3046\u3084\u3063\u3066\u304B\u304D\u307E\u305C\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u3086\u3063\u304F\u308A\u304B\u304D\u307E\u305C\u308B`,
        `\u3082\u306E\u3059\u3054\u304F\u306F\u3084\u304F\u304B\u304D\u307E\u305C\u308B`,
        `\u3046\u3054\u304B\u3055\u306A\u3044`
      ],
      correctIndex: 0,
      hintHtml: `\u306F\u3084\u3059\u304E\u308B\u3068 \u304B\u305F\u307E\u308A\u304C\u3070\u3089\u3070\u3089\u306B\u306A\u3063\u3061\u3083\u3046\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 <strong>\u3086\u3063\u304F\u308A</strong>\u304B\u304D\u307E\u305C\u308B\u3053\u3068\u3067\u3001${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u304C\u304F\u3063\u3064\u304D\u3042\u3063\u3066\u300C<strong>\u30D5\u30ED\u30C3\u30AF</strong>\u300D\u306B\u306A\u308B\u3088\uFF01`
    },
    {
      id: "q5b",
      stageId: 5,
      stageTagHtml: `\u2464 \u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      questionHtml: `${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3069\u308D\u3084\u3088\u3054\u308C\u304C\u304F\u3063\u3064\u304D\u3042\u3063\u3066\u3067\u304D\u305F${r("\u5927", "\u304A\u304A")}\u304D\u306A\u304B\u305F\u307E\u308A\u3092 \u306A\u3093\u3068\u3044\u3046\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u30D6\u30ED\u30C3\u30AF`,
        `\u30D5\u30ED\u30C3\u30AF`,
        `\u30AF\u30ED\u30C3\u30AF`
      ],
      correctIndex: 1,
      hintHtml: `\u3053\u3046\u3066\u30445\u306E${r("\u6C60", "\u3044\u3051")}\u306E\u306A\u307E\u3048\u3092 \u304A\u3082\u3044\u3060\u3057\u3066\u307F\u3088\u3046\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 \u3088\u3054\u308C\u304C\u304F\u3063\u3064\u304D\u3042\u3063\u305F\u304B\u305F\u307E\u308A\u3092\u300C<strong>\u30D5\u30ED\u30C3\u30AF</strong>\u300D\u3068\u3044\u3046\u3088\uFF01`
    },
    {
      id: "q5c",
      stageId: 5,
      stageTagHtml: `\u2464 \u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      questionHtml: `\u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}\u3067\u3086\u3063\u304F\u308A\u307E\u305C\u308B\u306E\u306F \u306A\u305C\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u306F\u3084\u304F\u307E\u305C\u308B\u3068 \u304B\u305F\u307E\u308A\u304C\u3053\u308F\u308C\u3066\u3057\u307E\u3046\u304B\u3089`,
        `\u306F\u3084\u304F\u307E\u305C\u305F\u307B\u3046\u304C \u304D\u308C\u3044\u306B\u306A\u308B\u304B\u3089`,
        `\u307E\u305C\u306A\u304F\u3066\u3082 \u304B\u305F\u307E\u308A\u304C\u3067\u304D\u308B\u304B\u3089`
      ],
      correctIndex: 0,
      hintHtml: `\u305B\u3063\u304B\u304F\u3067\u304D\u305F \u304B\u305F\u307E\u308A\u304C \u3070\u3089\u3070\u3089\u306B\u306A\u3063\u3061\u3083\u3046\u3088\uFF01`,
      explainHtml: `\u3060\u3044\u305B\u3044\u304B\u3044\uFF01 \u306F\u3084\u304F\u307E\u305C\u3059\u304E\u308B\u3068\u30D5\u30ED\u30C3\u30AF\u304C\u3053\u308F\u308C\u3066\u3057\u307E\u3046\u304B\u3089\u3001\u3086\u3063\u304F\u308A\u307E\u305C\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q5d",
      stageId: 5,
      stageTagHtml: `\u2464 \u30D5\u30ED\u30C3\u30AF${r("\u5F62\u6210\u6C60", "\u3051\u3044\u305B\u3044\u3061")}`,
      questionHtml: `\u30D5\u30ED\u30C3\u30AF\u304C\u3067\u304D\u305F\u3089\u3001\u3064\u304E\u306F\u3069\u3053\u3078\u3059\u3059\u3080\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
        `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
        `${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}`
      ],
      correctIndex: 0,
      hintHtml: `\u3067\u304D\u305F\u30D5\u30ED\u30C3\u30AF\u3092 ${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u308B${r("\u6C60", "\u3044\u3051")}\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 \u30D5\u30ED\u30C3\u30AF\u304C\u3067\u304D\u305F\u3089\u3001\u3064\u304E\u306F\u300C<strong>${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}</strong>\u300D\u3078\u3059\u3059\u3080\u3088\uFF01`
    },
    // ⑥ 沈殿池
    {
      id: "q6a",
      stageId: 6,
      stageTagHtml: `\u2465 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      questionHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u306F\u3001${r("\u5927", "\u304A\u304A")}\u304D\u304F\u306A\u3063\u305F\u30D5\u30ED\u30C3\u30AF\u3092\u3069\u3046\u3059\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C34", "\u307F\u305A")}\u306E${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u3066\u3001${r("\u4E0A", "\u3046\u3048")}\u306E\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092\u306E\u3053\u3059`,
        `\u3046\u3061\u308F\u3067\u3075\u304D\u3068\u3070\u3059`,
        `\u304A\u306A\u3079\u3067\u308F\u304B\u3059`
      ],
      correctIndex: 0,
      hintHtml: `\u300C${r("\u6C88", "\u3057\u305A")}\u3081\u308B\u300D\u3068\u3044\u3046${r("\u6F22\u5B57", "\u304B\u3093\u3058")}\u304C\u30D2\u30F3\u30C8\u3060\u3088\uFF01`,
      explainHtml: `\u304B\u3093\u307A\u304D\uFF01 \u30D5\u30ED\u30C3\u30AF\u3092${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3081\u3066\u3001${r("\u4E0A", "\u3046\u3048")}\u306E\u307B\u3046\u306E\u3088\u3054\u308C\u304C\u3059\u304F\u306A\u3044${r("\u6C34", "\u307F\u305A")}\u3092\u3064\u304E\u306E${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u3078\u304A\u304F\u308B\u3088\uFF01`
    },
    {
      id: "q6b",
      stageId: 6,
      stageTagHtml: `\u2465 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      questionHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u30D5\u30ED\u30C3\u30AF\u304C${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3093\u3060\u3042\u3068\u3001\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u306F \u3069\u306E\u3042\u305F\u308A\u306B\u3042\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u3044\u3061\u3070\u3093${r("\u5E95", "\u305D\u3053")}`,
        `${r("\u4E0A", "\u3046\u3048")}\u306E\u307B\u3046`,
        `${r("\u6C60", "\u3044\u3051")}\u306E\u305D\u3068`
      ],
      correctIndex: 1,
      hintHtml: `${r("\u91CD", "\u304A\u3082")}\u3044\u30D5\u30ED\u30C3\u30AF\u306F\u3057\u305F\u306B\u3057\u305A\u3080\u3088\uFF01`,
      explainHtml: `\u3060\u3044\u305B\u3044\u304B\u3044\uFF01 ${r("\u4E0A", "\u3046\u3048")}\u306E\u307B\u3046\u306B\u3001\u3088\u3054\u308C\u306E\u3059\u304F\u306A\u3044\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u306E\u3053\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q6c",
      stageId: 6,
      stageTagHtml: `\u2465 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      questionHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u306F\u3001\u306A\u305C${r("\u6C34", "\u307F\u305A")}\u3092\u3057\u305A\u304B\u306B\u3057\u3066\u304A\u304F\u306E\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u30D5\u30ED\u30C3\u30AF\u304C\u3086\u3063\u304F\u308A${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3080\u304B\u3089`,
        `${r("\u6C34", "\u307F\u305A")}\u3092\u3053\u304A\u3089\u305B\u308B\u305F\u3081`,
        `\u3055\u304B\u306A\u3092\u3088\u3076\u305F\u3081`
      ],
      correctIndex: 0,
      hintHtml: `\u3086\u3089\u3059\u3068\u3057\u305A\u307F\u306B\u304F\u304F\u306A\u308B\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u6C34", "\u307F\u305A")}\u3092\u3057\u305A\u304B\u306B\u3057\u3066\u304A\u304F\u3068\u3001\u30D5\u30ED\u30C3\u30AF\u304C\u3086\u3063\u304F\u308A${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3093\u3067\u3044\u304F\u3088\uFF01`
    },
    {
      id: "q6d",
      stageId: 6,
      stageTagHtml: `\u2465 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}`,
      questionHtml: `${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u306E\u3064\u304E\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u306F \u3069\u3053\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
        `${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}`,
        `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`
      ],
      correctIndex: 0,
      hintHtml: `${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3067 \u3053\u3059${r("\u6C60", "\u3044\u3051")}\u3060\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u306E\u3064\u304E\u306F\u300C<strong>${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}</strong>\u300D\u3060\u3088\uFF01`
    },
    // ⑦ ろ過池
    {
      id: "q7a",
      stageId: 7,
      stageTagHtml: `\u2466 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      questionHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u3067\u3001${r("\u6C88\u6BBF\u6C60", "\u3061\u3093\u3067\u3093\u3061")}\u3067\u3068\u308A\u304D\u308C\u306A\u304B\u3063\u305F${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u3092\u3068\u308B\u305F\u3081\u306B\u3064\u304B\u3046\u3082\u306E\u306F \u306A\u3042\u306B\uFF1F`,
      choicesHtml: [
        `${r("\u7802", "\u3059\u306A")}\u3084${r("\u7802\u5229", "\u3058\u3083\u308A")}\u306E${r("\u5C64", "\u305D\u3046")}`,
        `\u304A\u308A\u304C\u307F\u306E${r("\u5C64", "\u305D\u3046")}`,
        `\u308F\u305F\u3042\u3081`
      ],
      correctIndex: 0,
      hintHtml: `\u3053\u3046\u3066\u30447\u3067 ${r("\u6C34", "\u307F\u305A")}\u304C\u3068\u304A\u308A\u306C\u3051\u305F\u30D5\u30A3\u30EB\u30BF\u30FC\u3092\u304A\u3082\u3044\u3060\u305D\u3046\uFF01`,
      explainHtml: `\u3059\u3054\u3044\uFF01 ${r("\u7802", "\u3059\u306A")}\u3084${r("\u7802\u5229", "\u3058\u3083\u308A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3092\u3068\u304A\u3057\u3066\u3001\u306E\u3053\u3063\u305F${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u3092\u3057\u3063\u304B\u308A\u3068\u308A\u9664\u304F\u3088\uFF01`
    },
    {
      id: "q7b",
      stageId: 7,
      stageTagHtml: `\u2466 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      questionHtml: `${r("\u6C34", "\u307F\u305A")}\u3092${r("\u7802", "\u3059\u306A")}\u306A\u3069\u306E${r("\u5C64", "\u305D\u3046")}\u306B\u3068\u304A\u3057\u3066${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u3092\u3068\u308A\u306E\u305E\u304F${r("\u6C60", "\u3044\u3051")}\u3092 \u306A\u3093\u3068\u3044\u3046\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
        `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
        `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`
      ],
      correctIndex: 1,
      hintHtml: `\u3053\u3046\u3066\u30447\u306E\u306A\u307E\u3048\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 \u300C<strong>${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}</strong>\u300D\u3067${r("\u6C34", "\u307F\u305A")}\u3092\u3053\u3057\u3066\u30D4\u30AB\u30D4\u30AB\u306B\u3059\u308B\u3088\uFF01`
    },
    {
      id: "q7c",
      stageId: 7,
      stageTagHtml: `\u2466 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      questionHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u3067${r("\u6C34", "\u307F\u305A")}\u3092\u3086\u3063\u304F\u308A${r("\u6D41", "\u306A\u304C")}\u3059\u3068\u3001\u3069\u3046\u3057\u3066\u3088\u3054\u308C\u304C\u3088\u304F\u3068\u308C\u308B\u306E\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u306B\u3086\u3063\u304F\u308A\u3068\u304A\u308B\u306E\u3067 \u3088\u3054\u308C\u304C\u3064\u304B\u307E\u308A\u3084\u3059\u3044\u304B\u3089`,
        `\u306F\u3084\u304F${r("\u6D41", "\u306A\u304C")}\u3059\u307B\u3069 \u3088\u3054\u308C\u304C\u3088\u304F\u3068\u308C\u308B\u304B\u3089`,
        `${r("\u6C34", "\u307F\u305A")}\u304C\u3042\u305F\u305F\u304B\u304F\u306A\u308B\u304B\u3089`
      ],
      correctIndex: 0,
      hintHtml: `\u3086\u3063\u304F\u308A\u3068\u304A\u308B\u3068\u3001\u3059\u306A\u3068\u3088\u3054\u308C\u304C \u3075\u308C\u3042\u3046\u6642\u9593\u304C \u306A\u304C\u304F\u306A\u308B\u3088\uFF01`,
      explainHtml: `\u3070\u3063\u3061\u308A\uFF01 \u3086\u3063\u304F\u308A${r("\u6D41", "\u306A\u304C")}\u3059\u3068\u3001${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u304C${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u306B\u3057\u3063\u304B\u308A\u3064\u304B\u307E\u308B\u3088\uFF01`
    },
    {
      id: "q7d",
      stageId: 7,
      stageTagHtml: `\u2466 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}`,
      questionHtml: `${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u3092\u3068\u304A\u3063\u305F\u3042\u3068\u3001${r("\u6C34", "\u307F\u305A")}\u306F\u3069\u3046\u306A\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u304C\u3068\u308C\u3066 \u3059\u304D\u3068\u304A\u308B`,
        `\u306B\u3054\u308A\u304C\u3075\u3048\u308B`,
        `${r("\u8272", "\u3044\u308D")}\u304C\u3064\u304F`
      ],
      correctIndex: 0,
      hintHtml: `${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3092\u3068\u304A\u3063\u305F${r("\u6C34", "\u307F\u305A")}\u3092 \u304A\u3082\u3044\u3060\u3057\u3066\u307F\u3088\u3046\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u308D\u904E\u6C60", "\u308D\u304B\u3061")}\u3092\u3068\u304A\u308B\u3068\u3001\u306E\u3053\u3063\u3066\u3044\u305F${r("\u5C0F", "\u3061\u3044")}\u3055\u306A\u3088\u3054\u308C\u304C\u3068\u308C\u3066 \u3059\u304D\u3068\u304A\u3063\u305F${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u308B\u3088\uFF01`
    },
    // ⑧ 消毒設備
    {
      id: "q8a",
      stageId: 8,
      stageTagHtml: `\u2467 ${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      questionHtml: `${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u3067\u3001${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048\u3066${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u3059\u308B\u305F\u3081\u306B\u3064\u304B\u3046\u3082\u306E\u306F \u306A\u3042\u306B\uFF1F`,
      choicesHtml: [
        `${r("\u7802\u5229", "\u3058\u3083\u308A")}`,
        `${r("\u5869\u7D20", "\u3048\u3093\u305D")}`,
        `\u3069\u308D`
      ],
      correctIndex: 1,
      hintHtml: `\u3053\u3046\u3066\u30448\u3067 \u3057\u3085\u308F\u3057\u3085\u308F\u306E\u3042\u308F\u3092\u3060\u3057\u305F\u3088\uFF01`,
      explainHtml: `\u3070\u3063\u3061\u308A\uFF01 <strong>${r("\u5869\u7D20", "\u3048\u3093\u305D")}</strong>\u3067${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B\u3068\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048\u3089\u308C\u3066\u3001${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u306E\u3081\u308B${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u308B\u3093\u3060\u3088\uFF01`
    },
    {
      id: "q8b",
      stageId: 8,
      stageTagHtml: `\u2467 ${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      questionHtml: `${r("\u898B", "\u307F")}\u305F${r("\u76EE", "\u3081")}\u304C\u304D\u308C\u3044\u306B\u306A\u3063\u305F${r("\u6C34", "\u307F\u305A")}\u3092 \u3055\u3044\u3054\u306B${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B\u306E\u306F \u306A\u305C\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048 ${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u3059\u308B\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u306B${r("\u8272", "\u3044\u308D")}\u3092\u3064\u3051\u308B\u305F\u3081`,
        `\u30B5\u30A4\u30C0\u30FC\u306B\u3059\u308B\u305F\u3081`
      ],
      correctIndex: 0,
      hintHtml: `\u3051\u3093\u3073\u304D\u3087\u3046\u3067\u306E\u305E\u3044\u305F\u3068\u304D\u3001\u306A\u306B\u304C\u3044\u305F\u304B\u306A\uFF1F`,
      explainHtml: `\u3060\u3044\u305B\u3044\u304B\u3044\uFF01 ${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B\u3053\u3068\u3067\u3001\u3042\u3093\u3057\u3093\u3057\u3066\u30B4\u30AF\u30B4\u30AF\u306E\u3081\u308B${r("\u6C34\u9053\u6C34", "\u3059\u3044\u3069\u3046\u3059\u3044")}\u306B\u306A\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q8c",
      stageId: 8,
      stageTagHtml: `\u2467 ${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      questionHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3067${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3057\u305F\u3042\u3068\u3001\u3057\u3070\u3089\u304F\u6642\u9593\u3092\u304B\u3051\u308B\u306E\u306F \u306A\u305C\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u304C${r("\u6C34", "\u307F\u305A")}\u305C\u3093\u305F\u3044\u306B\u5E83\u304C\u3063\u3066 \u306F\u305F\u3089\u304F\u6642\u9593\u304C\u5FC5\u8981\u3060\u304B\u3089`,
        `${r("\u6C34", "\u307F\u305A")}\u3092\u51B7\u3084\u3059\u305F\u3081`,
        `${r("\u6C34", "\u307F\u305A")}\u306E${r("\u8272", "\u3044\u308D")}\u3092\u5909\u3048\u308B\u305F\u3081`
      ],
      correctIndex: 0,
      hintHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u306F\u3001\u5165\u308C\u305F\u3057\u3085\u3093\u304B\u3093\u306B \u305C\u3093\u3076\u306F\u305F\u3089\u304F\u308F\u3051\u3058\u3083\u306A\u3044\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u304C${r("\u6C34", "\u307F\u305A")}\u305C\u3093\u305F\u3044\u306B\u5E83\u304C\u3063\u3066\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048\u308B\u306B\u306F \u6642\u9593\u304C\u3044\u308B\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q8d",
      stageId: 8,
      stageTagHtml: `\u2467 ${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}`,
      questionHtml: `${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3092\u3059\u308B\u3068\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306F\u3069\u3046\u306A\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u304C\u304A\u3055\u3048\u3089\u308C\u308B`,
        `${r("\u5927", "\u304A\u304A")}\u304D\u304F\u306A\u308B`,
        `\u3075\u3048\u308B`
      ],
      correctIndex: 0,
      hintHtml: `${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u306E\u3042\u308F\u3067 \u3088\u308F\u304F\u306A\u3063\u3066\u3044\u304F\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3067${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B\u3068\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u304C\u304A\u3055\u3048\u3089\u308C\u3066\u3001${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306B\u306E\u3081\u308B${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u308B\u3088\uFF01`
    },
    // ⑨ 浄水池・配水池
    {
      id: "q9a",
      stageId: 9,
      stageTagHtml: `\u2468 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      questionHtml: `\u304D\u308C\u3044\u306B\u306A\u3063\u305F${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u305F\u3042\u3068\u3001${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}\u306A\u3069\u304B\u3089\u3069\u3053\u3078${r("\u6C34", "\u307F\u305A")}\u3092\u3068\u3069\u3051\u308B\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\u3084${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u3001${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u306A\u3069`,
        `${r("\u5DDD", "\u304B\u308F")}\u306E\u306A\u304B\u3060\u3051`,
        `\u3046\u3061\u3085\u3046\u30B9\u30C6\u30FC\u30B7\u30E7\u30F3`
      ],
      correctIndex: 0,
      hintHtml: `\u3053\u3046\u3066\u30449\u3067 ${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}\u3092\u3064\u306A\u3044\u30603\u3064\u306E\u3070\u3057\u3087\u3092\u304A\u3082\u3044\u3060\u305D\u3046\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u306B\u305F\u3081\u305F\u3042\u3068\u3001${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}\u306A\u3069\u304B\u3089${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\u30FB${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u30FB${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u3078${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\u3088\uFF01`
    },
    {
      id: "q9b",
      stageId: 9,
      stageTagHtml: `\u2468 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      questionHtml: `${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u3067\u3067\u304D\u305F${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306F\u3001\u306A\u306B\u3092\u3068\u304A\u3063\u3066\u307F\u3093\u306A\u306E\u3058\u3083\u3050\u3061\u307E\u3067\u3068\u3069\u304F\u304B\u306A\uFF1F`,
      choicesHtml: [
        `\u305D\u3089\u3092\u3068\u3076\u3075\u3046\u305B\u3093`,
        `${r("\u5730\u9762", "\u3058\u3081\u3093")}\u306E\u3057\u305F\u306E${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}`,
        `\u3086\u3046\u3073\u3093\u30DD\u30B9\u30C8`
      ],
      correctIndex: 1,
      hintHtml: `\u3053\u3046\u3066\u30449\u3067 \u304F\u308B\u304F\u308B\u307E\u308F\u3057\u3066\u3064\u306A\u3044\u3060\u30D1\u30A4\u30D7\u3060\u3088\uFF01`,
      explainHtml: `\u304B\u3093\u307A\u304D\uFF01 ${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}\u3092\u3068\u304A\u3063\u3066\u3001\u307E\u3044\u306B\u3061\u3044\u3064\u3067\u3082\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u3068\u3069\u304F\u3093\u3060\u306D\uFF01`
    },
    {
      id: "q9c",
      stageId: 9,
      stageTagHtml: `\u2468 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      questionHtml: `${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u306E\u3064\u304E\u306F \u3069\u3053\u304B\u306A\uFF1F`,
      choicesHtml: [
        `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
        `${r("\u6C88\u7802\u6C60", "\u3061\u3093\u3055\u3061")}`,
        `${r("\u6DF7\u548C\u6C60", "\u3053\u3093\u308F\u3061")}`
      ],
      correctIndex: 0,
      hintHtml: `\u305F\u3081\u305F${r("\u6C34", "\u307F\u305A")}\u3092 \u307F\u3093\u306A\u3078\u304A\u304F\u308B\u305F\u3081\u306E${r("\u6C60", "\u3044\u3051")}\u3060\u3088\uFF01`,
      explainHtml: `\u305B\u3044\u304B\u3044\uFF01 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u306E\u3064\u304E\u306F\u300C<strong>${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}</strong>\u300D\u3060\u3088\uFF01`
    },
    {
      id: "q9d",
      stageId: 9,
      stageTagHtml: `\u2468 ${r("\u6D44\u6C34\u6C60", "\u3058\u3087\u3046\u3059\u3044\u3061")}\u30FB${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}`,
      questionHtml: `${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}\u306E\u306F\u305F\u3089\u304D\u306F \u306A\u3042\u306B\uFF1F`,
      choicesHtml: [
        `\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u3066\u3001\u3072\u3064\u3088\u3046\u306A\u3068\u304D\u306B\u307F\u3093\u306A\u3078\u304A\u304F\u308A\u3060\u3059`,
        `${r("\u5DDD", "\u304B\u308F")}\u306E${r("\u6C34", "\u307F\u305A")}\u3092\u3068\u308A\u3044\u308C\u308B`,
        `${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3092\u3057\u305A\u3081\u308B`
      ],
      correctIndex: 0,
      hintHtml: `\u3053\u3046\u3066\u30449\u3067 ${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u3066\u304A\u304F \u3070\u3057\u3087\u3060\u3088\uFF01`,
      explainHtml: `\u305D\u306E\u3068\u304A\u308A\uFF01 ${r("\u914D\u6C34\u6C60", "\u306F\u3044\u3059\u3044\u3061")}\u306F\u3001\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092\u305F\u3081\u3066\u304A\u3044\u3066\u3001\u307F\u3093\u306A\u304C\u3064\u304B\u3046\u3068\u304D\u306B${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}\u3078\u304A\u304F\u308A\u3060\u3059\u3088\uFF01`
    }
  ];
  function pickQuizSet() {
    return STAGE_ORDER.map((sid) => {
      const candidates = QUESTION_POOL.filter((q) => q.stageId === sid);
      return candidates[Math.floor(Math.random() * candidates.length)];
    });
  }
  var QuizView = class {
    parent = null;
    progress;
    callbacks;
    questions = [];
    qIndex = 0;
    answered = false;
    hadWrongOnCurrent = false;
    wrongTried = /* @__PURE__ */ new Set();
    hintShown = false;
    hintUsedCount = 0;
    firstTryScore = 0;
    finished = false;
    canvas = null;
    ctx = null;
    stageBox = null;
    width = 220;
    height = 200;
    time = 0;
    celebration = new StageCelebrationFx();
    resizeHandler = null;
    constructor(progress2, callbacks) {
      this.progress = progress2;
      this.callbacks = callbacks;
    }
    mount(parent) {
      this.parent = parent;
      this.startNewQuiz();
    }
    /** テスト用のぞき見：いまの問題の正解インデックス（0/1/2）。学習アプリの
     * 運転テストで「ヒントなし・まちがいなし」の正解を確かめるためのもの。 */
    getCurrentCorrectIndex() {
      if (this.finished || this.questions.length === 0) return null;
      return this.questions[this.qIndex].correctIndex;
    }
    startNewQuiz() {
      this.questions = pickQuizSet();
      this.qIndex = 0;
      this.answered = false;
      this.hadWrongOnCurrent = false;
      this.wrongTried.clear();
      this.hintShown = false;
      this.hintUsedCount = 0;
      this.firstTryScore = 0;
      this.finished = false;
      this.celebration.reset();
      this.renderView();
    }
    getShizukuLevelForQuiz() {
      if (this.finished) return 4;
      const progressRatio = (this.qIndex + (this.answered ? 1 : 0)) / Math.max(1, this.questions.length);
      return Math.max(this.progress.shizukuLevel, Math.min(4, Math.floor(progressRatio * 4.2)));
    }
    renderView() {
      if (!this.parent) return;
      this.detachCanvasListeners();
      if (this.finished) {
        this.renderResultScreen();
        return;
      }
      const q = this.questions[this.qIndex];
      const letters = ["A", "B", "C"];
      const choicesHtml = q.choicesHtml.map((choice, idx) => {
        const isCorrect = this.answered && idx === q.correctIndex;
        const isTriedWrong = this.wrongTried.has(idx);
        const cls = isCorrect ? "is-correct" : isTriedWrong ? "is-wrong" : "";
        return `
          <button class="quiz-choice-btn ${cls}" data-choice="${idx}" ${this.answered ? "disabled" : ""}>
            <span class="quiz-choice-letter">${letters[idx]}</span>
            <span class="quiz-choice-text">${choice}</span>
            ${isCorrect ? '<span class="quiz-choice-mark">\u2B55</span>' : isTriedWrong ? '<span class="quiz-choice-mark">\u{1F4AD}</span>' : ""}
          </button>
        `;
      }).join("");
      const bestText = this.progress.quizRecord.plays > 0 ? `\u30D9\u30B9\u30C8\uFF08\u30CE\u30FC\u30DF\u30B9\uFF09\uFF1A${this.progress.quizRecord.bestFirstTry} / ${this.progress.quizRecord.totalQuestions}` : `\u306F\u3058\u3081\u3066\u306E\u30C1\u30E3\u30EC\u30F3\u30B8\uFF01`;
      this.parent.innerHTML = `
      <div class="quiz-shell">
        <div class="stage-header">
          <div class="stage-title-group">
            <span class="stage-pill" style="background:#ff9800;">\u30AF\u30A4\u30BA\u30B3\u30FC\u30CA\u30FC</span>
            <h2 class="stage-heading">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}9${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u30AF\u30A4\u30BA\uFF08${this.qIndex + 1} / ${this.questions.length}${r("\u554F", "\u3082\u3093")}\uFF09</h2>
          </div>
          <div class="stage-header-actions">
            <span class="quiz-best-pill">\u{1F3C6} ${bestText}</span>
            <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
          </div>
        </div>

        <div class="quiz-body">
          <div class="quiz-mascot-panel" data-quiz-canvas-wrap>
            <canvas class="quiz-mascot-canvas"></canvas>
            <img class="quiz-navi-img" src="${getNaviForStage(q.stageId).file}" alt="${getNaviForStage(q.stageId).name}">
            <div class="quiz-mascot-caption">
              ${this.answered ? "\u2728 \u3060\u3044\u305B\u3044\u304B\u3044\uFF01" : "\u3057\u305A\u304F\u3061\u3083\u3093\u3068 \u3044\u3063\u3057\u3087\u306B \u304B\u3093\u304C\u3048\u3088\u3046\uFF01"}
            </div>
          </div>

          <div class="quiz-card">
            <div class="quiz-meta-row">
              <span class="quiz-stage-tag">${q.stageTagHtml}</span>
              <span class="quiz-progress-dots">
                ${this.questions.map(
        (_, i) => `<span class="quiz-dot ${i < this.qIndex || i === this.qIndex && this.answered ? "done" : i === this.qIndex ? "now" : ""}"></span>`
      ).join("")}
              </span>
            </div>

            <div class="quiz-question">${q.questionHtml}</div>

            <div class="quiz-choices">${choicesHtml}</div>

            ${this.hintShown && !this.answered ? `<div class="quiz-hint-box">\u{1F4A1} <strong>\u30D2\u30F3\u30C8\uFF1A</strong> ${q.hintHtml}</div>` : ""}

            ${this.answered ? `
                  <div class="quiz-explain-box">
                    <div class="clear-learn-tag">\u306A\u308B\u307B\u3069\uFF01</div>
                    <div>${q.explainHtml}</div>
                  </div>
                ` : ""}

            <div class="quiz-actions-row">
              ${!this.answered ? `<button class="btn btn-soft" data-hint-btn ${this.hintShown ? "disabled" : ""}>\u{1F4A1} \u30D2\u30F3\u30C8\u3092\u307F\u308B</button>` : `<button class="btn btn-gold" data-next-q>${this.qIndex + 1 < this.questions.length ? `\u3064\u304E\u306E${r("\u554F\u984C", "\u3082\u3093\u3060\u3044")}\u3078 \u25B6` : `\u3051\u3063\u304B\u3092\u307F\u308B\uFF01 \u{1F3C6}`}</button>`}
            </div>
          </div>
        </div>
      </div>
    `;
      this.attachCanvas();
      this.parent.querySelector("[data-back-map]")?.addEventListener("click", () => {
        sound.playPlop();
        this.callbacks.onBackToMap();
      });
      this.parent.querySelector("[data-hint-btn]")?.addEventListener("click", () => {
        sound.playPlop();
        this.hintShown = true;
        this.hintUsedCount++;
        this.renderView();
      });
      this.parent.querySelector("[data-next-q]")?.addEventListener("click", () => {
        sound.playPlop();
        this.qIndex++;
        if (this.qIndex >= this.questions.length) {
          this.finished = true;
          this.callbacks.onQuizFinish(this.firstTryScore, this.questions.length);
          sound.playStageClear();
          this.renderView();
        } else {
          this.answered = false;
          this.hadWrongOnCurrent = false;
          this.wrongTried.clear();
          this.hintShown = false;
          this.celebration.reset();
          this.renderView();
        }
      });
      this.parent.querySelectorAll("[data-choice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.answered) return;
          const idx = Number(btn.dataset.choice);
          if (idx === q.correctIndex) {
            this.answered = true;
            if (!this.hadWrongOnCurrent && !this.hintShown) {
              this.firstTryScore++;
            }
            this.renderView();
            this.celebration.trigger(this.width * 0.5, this.height * 0.52, [], {
              label: "\u305B\u3044\u304B\u3044\uFF01",
              intensity: 0.95
            });
          } else {
            this.hadWrongOnCurrent = true;
            this.wrongTried.add(idx);
            sound.playWrong();
            this.callbacks.showToast(
              `\u304A\u3057\u3044\uFF01 \u30D2\u30F3\u30C8\u3082\u3055\u3093\u3053\u3046\u306B\u3057\u3066\u3001\u3082\u3046\u3044\u3061\u3069\u3048\u3089\u3093\u3067\u307F\u3088\u3046\uFF01\uFF08\u307E\u3061\u304C\u3048\u3066\u3082\u3060\u3044\u3058\u3087\u3046\u3076\u3060\u3088\uFF09`
            );
            this.renderView();
          }
        });
      });
    }
    renderResultScreen() {
      if (!this.parent) return;
      const total = this.questions.length;
      const isPerfect = this.firstTryScore === total;
      const rankTitle = isPerfect ? `${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u30AF\u30A4\u30BA\u306F\u304B\u305B\uFF01` : this.firstTryScore >= 6 ? `\u30D4\u30AB\u30D4\u30AB${r("\u6C34", "\u307F\u305A")}\u3081\u3044\u3058\u3093\uFF01` : `${r("\u5143\u6C17", "\u3052\u3093\u304D")}\u306A${r("\u6C34", "\u307F\u305A")}\u305F\u3093\u3051\u3093\u304B\uFF01`;
      this.parent.innerHTML = `
      <div class="quiz-shell">
        <div class="stage-header">
          <div class="stage-title-group">
            <span class="stage-pill" style="background:#ff9800;">\u30AF\u30A4\u30BA\u3051\u3063\u304B</span>
            <h2 class="stage-heading">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}9${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u30AF\u30A4\u30BA \u30AF\u30EA\u30A2\uFF01</h2>
          </div>
          <div class="stage-header-actions">
            <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
          </div>
        </div>

        <div class="quiz-result-wrap">
          <div class="quiz-result-card">
            <div class="clear-stamp-banner">\u{1F3C6} ${rankTitle}</div>
            <div class="quiz-result-canvas-wrap" data-quiz-canvas-wrap>
              <canvas class="quiz-mascot-canvas"></canvas>
            </div>
            <div class="quiz-score-big">
              \u30CE\u30FC\u30DF\u30B9${r("\u6B63\u89E3", "\u305B\u3044\u304B\u3044")}\uFF1A<strong>${this.firstTryScore} / ${total}</strong> ${r("\u554F", "\u3082\u3093")}\uFF01
            </div>
            <div class="quiz-score-sub">
              \u30D9\u30B9\u30C8\u304D\u308D\u304F\uFF08\u30CE\u30FC\u30DF\u30B9\uFF09\uFF1A<strong>${this.progress.quizRecord.bestFirstTry} / ${total}</strong> ${r("\u554F", "\u3082\u3093")}\uFF08\u30C1\u30E3\u30EC\u30F3\u30B8 ${this.progress.quizRecord.plays}${r("\u56DE", "\u304B\u3044")}\u3081\uFF09
              ${this.hintUsedCount > 0 ? `<br>\u30D2\u30F3\u30C8\u3092\u3064\u304B\u3063\u305F${r("\u554F\u984C", "\u3082\u3093\u3060\u3044")}\uFF1A${this.hintUsedCount}${r("\u554F", "\u3082\u3093")}\uFF08\u30D2\u30F3\u30C8\u3092\u3064\u304B\u3046\u3068 \u30CE\u30FC\u30DF\u30B9\u306B\u306F\u5165\u3089\u306A\u3044\u3088\uFF09` : ""}
            </div>
            <div class="quiz-result-msg">
              ${isPerfect ? `\u3059\u3054\u3044\uFF01 9\u3064\u306E${r("\u5DE5\u7A0B", "\u3053\u3046\u3066\u3044")}\u3059\u3079\u3066\u30CE\u30FC\u30DF\u30B9${r("\u6B63\u89E3", "\u305B\u3044\u304B\u3044")}\u3060\u3088\uFF01 \u304D\u307F\u306F\u3082\u3046${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E\u30DE\u30B9\u30BF\u30FC\u3060\u306D\uFF01` : `\u3055\u3044\u3054\u307E\u3067\u304C\u3093\u3070\u3063\u305F\u306D\uFF01 \u3082\u3046\u3044\u3061\u3069\u30C1\u30E3\u30EC\u30F3\u30B8\u3057\u3066 \u305C\u3093\u3082\u3093\u30CE\u30FC\u30DF\u30B9${r("\u6B63\u89E3", "\u305B\u3044\u304B\u3044")}\u3092\u3081\u3056\u305D\u3046\uFF01`}
            </div>
            <div class="quiz-actions-row">
              <button class="btn btn-gold" data-retry-quiz>\u21BB \u3082\u3046\u3044\u3061\u3069\u30AF\u30A4\u30BA\u306B\u30C1\u30E3\u30EC\u30F3\u30B8\uFF01</button>
              <button class="btn btn-primary" data-back-map-end>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
        </div>
      </div>
    `;
      this.attachCanvas();
      this.celebration.trigger(
        this.width * 0.5,
        this.height * 0.54,
        [
          { x: this.width * 0.22, y: this.height * 0.55 },
          { x: this.width * 0.78, y: this.height * 0.55 }
        ],
        { label: isPerfect ? "\u30D1\u30FC\u30D5\u30A7\u30AF\u30C8\uFF01" : "\u3084\u3063\u305F\u306D\uFF01", intensity: 1.05 }
      );
      this.parent.querySelector("[data-back-map]")?.addEventListener("click", () => {
        sound.playPlop();
        this.callbacks.onBackToMap();
      });
      this.parent.querySelector("[data-back-map-end]")?.addEventListener("click", () => {
        sound.playPlop();
        this.callbacks.onBackToMap();
      });
      this.parent.querySelector("[data-retry-quiz]")?.addEventListener("click", () => {
        sound.playPlop();
        this.startNewQuiz();
      });
    }
    attachCanvas() {
      if (!this.parent) return;
      this.stageBox = this.parent.querySelector("[data-quiz-canvas-wrap]");
      this.canvas = this.parent.querySelector(".quiz-mascot-canvas");
      this.ctx = this.canvas ? this.canvas.getContext("2d") : null;
      if (this.canvas && this.stageBox) {
        const res = resizeCanvasToContainer(this.canvas, this.stageBox);
        this.width = res.width;
        this.height = res.height;
      }
      this.resizeHandler = () => {
        if (this.canvas && this.stageBox) {
          const res = resizeCanvasToContainer(this.canvas, this.stageBox);
          this.width = res.width;
          this.height = res.height;
        }
      };
      window.addEventListener("resize", this.resizeHandler);
      this.renderCanvas();
    }
    detachCanvasListeners() {
      if (this.resizeHandler) {
        window.removeEventListener("resize", this.resizeHandler);
        this.resizeHandler = null;
      }
    }
    update(dt) {
      this.time += dt;
      if (this.celebration.isActive()) {
        this.celebration.update(dt, this.width * 0.5, this.height * 0.54);
      }
      this.renderCanvas();
    }
    renderCanvas() {
      if (!this.ctx) return;
      const c = this.ctx;
      c.clearRect(0, 0, this.width, this.height);
      const cx = this.width * 0.5;
      const cy = this.height * 0.54;
      const spriteSize = Math.min(118, this.width * 0.62, this.height * 0.66);
      const img = loadSprite(getShizukuSprite(this.getShizukuLevelForQuiz()));
      if (this.celebration.isActive()) {
        this.celebration.drawShizukuCelebrating(c, img, cx, cy, spriteSize, spriteSize);
      } else {
        drawSpriteFitted(c, img, cx, cy + Math.sin(this.time * 3) * 6, spriteSize, spriteSize);
      }
      this.celebration.drawFront(c);
    }
    destroy() {
      this.detachCanvasListeners();
    }
  };

  // src/stages/stage1Intake.ts
  var INTAKE_PATTERNS = [
    {
      name: "\u3046\u3048\u304B\u3089 \u3057\u305F\u3078",
      entryRow: 0,
      exitRow: 1,
      steps: [
        { row: 0, col: 0, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] },
        { row: 0, col: 1, shape: "corner", inDir: 3, outDir: 2, targetRots: [1] },
        { row: 1, col: 1, shape: "corner", inDir: 0, outDir: 1, targetRots: [3] },
        { row: 1, col: 2, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] }
      ]
    },
    {
      name: "\u3057\u305F\u304B\u3089 \u3046\u3048\u3078",
      entryRow: 1,
      exitRow: 0,
      steps: [
        { row: 1, col: 0, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] },
        { row: 1, col: 1, shape: "corner", inDir: 3, outDir: 0, targetRots: [2] },
        { row: 0, col: 1, shape: "corner", inDir: 2, outDir: 1, targetRots: [0] },
        { row: 0, col: 2, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] }
      ]
    },
    {
      name: "\u3050\u308B\u3063\u3068 \u3057\u305F\u307E\u308F\u308A",
      entryRow: 0,
      exitRow: 0,
      steps: [
        { row: 0, col: 0, shape: "corner", inDir: 3, outDir: 2, targetRots: [1] },
        { row: 1, col: 0, shape: "corner", inDir: 0, outDir: 1, targetRots: [3] },
        { row: 1, col: 1, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] },
        { row: 1, col: 2, shape: "corner", inDir: 3, outDir: 0, targetRots: [2] },
        { row: 0, col: 2, shape: "corner", inDir: 2, outDir: 1, targetRots: [0] }
      ]
    },
    {
      name: "\u3050\u308B\u3063\u3068 \u3046\u3048\u307E\u308F\u308A",
      entryRow: 1,
      exitRow: 1,
      steps: [
        { row: 1, col: 0, shape: "corner", inDir: 3, outDir: 0, targetRots: [2] },
        { row: 0, col: 0, shape: "corner", inDir: 2, outDir: 1, targetRots: [0] },
        { row: 0, col: 1, shape: "straight", inDir: 3, outDir: 1, targetRots: [0, 2] },
        { row: 0, col: 2, shape: "corner", inDir: 3, outDir: 2, targetRots: [1] },
        { row: 1, col: 2, shape: "corner", inDir: 0, outDir: 1, targetRots: [3] }
      ]
    }
  ];
  var lastIntakePatternIdx = -1;
  function pickIntakePatternIndex() {
    const candidates = INTAKE_PATTERNS.map((_, i) => i).filter((i) => i !== lastIntakePatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastIntakePatternIdx = chosen;
    return chosen;
  }
  function getOpenPorts(shape, rot) {
    const base = shape === "straight" ? [1, 3] : [1, 2];
    return base.map((d) => (d + rot) % 4);
  }
  function buildScrambledPipes(pattern) {
    const cells = pattern.steps.map((step2) => {
      const wrongRots = [0, 1, 2, 3].filter((rot) => !step2.targetRots.includes(rot));
      const startRot = wrongRots[Math.floor(Math.random() * wrongRots.length)];
      return {
        ...step2,
        rot: startRot,
        rotatable: true
      };
    });
    if (cells.length >= 5 && Math.random() < 0.65) {
      const idx = Math.floor(Math.random() * cells.length);
      cells[idx].rot = cells[idx].targetRots[0];
    }
    return cells;
  }
  function createStage1Intake(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let gateBtn = null;
    let hintBtn = null;
    let flowBtn = null;
    const patternIdx = pickIntakePatternIndex();
    const pattern = INTAKE_PATTERNS[patternIdx];
    const pipes = buildScrambledPipes(pattern);
    let width = 800;
    let height = 420;
    let time = 0;
    let gateOpen = false;
    let gateAnim = 0;
    let flowing = false;
    let flowProgress = 0;
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    let highlightWrong = 0;
    let hintIdx = null;
    let hintTimer = 0;
    const celebration = new StageCelebrationFx();
    const shizukuImg = loadSprite("assets/sprites/shizuku_stage0.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function computeConnected() {
      const reached = pipes.map(() => false);
      if (!gateOpen) return reached;
      for (let i = 0; i < pipes.length; i++) {
        const p = pipes[i];
        const ports = getOpenPorts(p.shape, p.rot);
        if (!ports.includes(p.inDir)) break;
        reached[i] = true;
        if (!ports.includes(p.outDir)) break;
      }
      return reached;
    }
    function isFullyConnected() {
      const reached = computeConnected();
      const lastIdx = pipes.length - 1;
      if (!reached[lastIdx]) return false;
      const lastPipe = pipes[lastIdx];
      const ports = getOpenPorts(lastPipe.shape, lastPipe.rot);
      return ports.includes(lastPipe.outDir);
    }
    function getLayout() {
      const riverW = Math.min(185, width * 0.24);
      const plantW = Math.min(180, width * 0.23);
      const midX = riverW + 24;
      const midW = Math.max(220, width - riverW - plantW - 48);
      const cellSize = Math.min(Math.floor(midW / 3.15), Math.floor((height - 70) / 2.2), 124);
      const gridW = cellSize * 3;
      const gridH = cellSize * 2;
      const gridX = midX + (midW - gridW) / 2;
      const gridY = (height - gridH) / 2 + 6;
      const gateRect = {
        x: riverW - 36,
        y: gridY + pattern.entryRow * cellSize + cellSize * 0.08,
        w: 58,
        h: cellSize * 0.84
      };
      return { riverW, plantW, cellSize, gridX, gridY, gridW, gridH, gateRect };
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const fully = isFullyConnected();
      if (flowing) {
        instructionEl.innerHTML = `<span>${r("\u5DDD", "\u304B\u308F")}\u306E${r("\u6C34", "\u307F\u305A")}\u304C${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u3078\u3069\u3093\u3069\u3093${r("\u6D41", "\u306A\u304C")}\u308C\u3053\u3093\u3067\u3044\u308B\u3088\uFF01</span>`;
      } else if (!gateOpen) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D71\uFF1A${r("\u5DE6", "\u3072\u3060\u308A")}\u306E<strong>\u300C${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u300D</strong>\u3092\u30BF\u30C3\u30D7\u3057\u3066${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092\u3042\u3051\u3088\u3046\uFF01</span>`;
      } else if (!fully) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D72\uFF1A\u30D1\u30A4\u30D7\u3092\u30BF\u30C3\u30D7\u3057\u3066\u307E\u308F\u3057\u3001${r("\u5DDD", "\u304B\u308F")}\u304B\u3089${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u307E\u3067\u3064\u306A\u3052\u3088\u3046\uFF01</span>`;
      } else {
        instructionEl.innerHTML = `<span>\u3070\u3063\u3061\u308A\u3064\u306A\u304C\u3063\u305F\u3088\uFF01<strong>\u300C${r("\u6C34", "\u307F\u305A")}\u3092\u306A\u304C\u3059\uFF01\u300D</strong>\u3092\u304A\u3057\u3066${r("\u53D6\u6C34", "\u3057\u3085\u3059\u3044")}\u3057\u3088\u3046\uFF01</span>`;
      }
      if (gateBtn) {
        gateBtn.style.display = gateOpen ? "none" : "inline-flex";
      }
      if (hintBtn) {
        hintBtn.style.display = gateOpen && !fully && !flowing ? "inline-flex" : "none";
      }
      if (flowBtn) {
        flowBtn.style.display = gateOpen && !flowing ? "inline-flex" : "none";
        flowBtn.className = fully ? "btn btn-gold" : "btn btn-primary";
      }
    }
    function showHint() {
      if (!gateOpen || flowing || completed) return;
      for (let i = 0; i < pipes.length; i++) {
        if (!pipes[i].targetRots.includes(pipes[i].rot)) {
          hintIdx = i;
          hintTimer = 3;
          sound.playPlop();
          callbacks.showToast(
            `\u30D2\u30F3\u30C8\uFF01 \u304D\u3044\u308D\u304F${r("\u5149", "\u3072\u304B")}\u3063\u3066\u3044\u308B\u30D1\u30A4\u30D7\u3092\u30BF\u30C3\u30D7\u3057\u3066\u307E\u308F\u3057\u3066\u307F\u3088\u3046\uFF01`
          );
          return;
        }
      }
      callbacks.showToast(`\u3070\u3063\u3061\u308A\u3064\u306A\u304C\u3063\u3066\u3044\u308B\u3088\uFF01\u300C${r("\u6C34", "\u307F\u305A")}\u3092\u306A\u304C\u3059\uFF01\u300D\u3092\u304A\u305D\u3046\uFF01`, true);
    }
    function openGate() {
      if (gateOpen) return;
      gateOpen = true;
      sound.playGateOpen();
      sound.updateAmbienceParams(0.78, 0);
      callbacks.showToast(`${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u304C\u3042\u3044\u305F\u3088\uFF01 \u3064\u304E\u306F\u30D1\u30A4\u30D7\u3092\u3064\u306A\u3052\u3088\u3046\uFF01`, true);
      updateInstruction();
    }
    function tryStartFlow() {
      if (flowing || completed) return;
      if (!gateOpen) {
        sound.playWrong();
        callbacks.showToast(`\u307E\u305A\u306F${r("\u5DE6", "\u3072\u3060\u308A")}\u306E\u300C${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u300D\u3092\u3042\u3051\u3066\u307F\u3088\u3046\uFF01`);
        return;
      }
      if (!isFullyConnected()) {
        sound.playWrong();
        highlightWrong = 1.4;
        callbacks.showToast(`\u3061\u304C\u3046\u3088\u3002\u30D1\u30A4\u30D7\u306E\u3080\u304D\u3092\u305F\u3057\u304B\u3081\u3066\u3001\u3082\u3046\u3044\u3061\u3069\u3084\u3063\u3066\u307F\u3088\u3046\uFF01\uFF08\u30D1\u30A4\u30D7\u3092\u30BF\u30C3\u30D7\u3059\u308B\u3068\u307E\u308F\u308B\u3088\uFF09`);
        return;
      }
      flowing = true;
      hintIdx = null;
      sound.updateAmbienceParams(1, 0.8);
      sound.playWaterFlow(1.15, 0.45);
      sound.playPokoPoko(4, 0.4);
      callbacks.showToast(`\u3060\u3044\u305B\u3044\u3053\u3046\uFF01 ${r("\u5DDD", "\u304B\u308F")}\u306E${r("\u6C34", "\u307F\u305A")}\u3092${r("\u53D6\u6C34", "\u3057\u3085\u3059\u3044")}\u3057\u3066\u3044\u308B\u3088\uFF01`, true);
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || flowing || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      const { cellSize, gridX, gridY, gateRect } = getLayout();
      if (x >= gateRect.x - 16 && x <= gateRect.x + gateRect.w + 16 && y >= gateRect.y - 16 && y <= gateRect.y + gateRect.h + 16) {
        if (!gateOpen) {
          openGate();
        } else {
          sound.playPokoPoko(2, 0.35);
        }
        return;
      }
      for (let idx = 0; idx < pipes.length; idx++) {
        const p = pipes[idx];
        const px = gridX + p.col * cellSize;
        const py = gridY + p.row * cellSize;
        if (x >= px && x <= px + cellSize && y >= py && y <= py + cellSize) {
          if (!gateOpen) {
            openGate();
          }
          p.rot = (p.rot + 1) % 4;
          if (hintIdx === idx && p.targetRots.includes(p.rot)) {
            hintIdx = null;
          }
          sound.playPipeClick(gateOpen);
          updateInstruction();
          if (isFullyConnected()) {
            sound.playWaterFlow(0.45, 0.5);
            sound.playSparkle();
          }
          return;
        }
      }
    }
    function drawPipeCell(c, p, x, y, size, hasWater, warn, isHinted) {
      drawRoundedRect(c, x + 5, y + 5, size - 10, size - 10, 14);
      c.fillStyle = hasWater ? "#e1f5fe" : isHinted ? "#fffde7" : warn ? "#ffebee" : "#ffffff";
      c.fill();
      c.lineWidth = isHinted || warn ? 4 : 3;
      c.strokeStyle = isHinted ? "#ffb300" : hasWater ? "#0288d1" : warn ? "#ff7043" : "#90caf9";
      c.stroke();
      if (isHinted) {
        const pulse = 0.45 + 0.45 * Math.sin(time * 7);
        drawRoundedRect(c, x + 2, y + 2, size - 4, size - 4, 16);
        c.strokeStyle = `rgba(255, 179, 0, ${pulse})`;
        c.lineWidth = 4;
        c.stroke();
      }
      const cx = x + size / 2;
      const cy = y + size / 2;
      const half = size / 2 - 5;
      const pipeW = Math.max(22, size * 0.3);
      c.save();
      c.translate(cx, cy);
      c.rotate(p.rot * Math.PI / 2);
      c.lineCap = "butt";
      c.lineJoin = "round";
      c.strokeStyle = "#546e7a";
      c.lineWidth = pipeW + 8;
      c.beginPath();
      if (p.shape === "straight") {
        c.moveTo(-half, 0);
        c.lineTo(half, 0);
      } else {
        c.moveTo(half, 0);
        c.lineTo(0, 0);
        c.lineTo(0, half);
      }
      c.stroke();
      c.strokeStyle = hasWater ? "#a1887f" : "#cfd8dc";
      c.lineWidth = pipeW;
      c.stroke();
      if (hasWater) {
        c.strokeStyle = "#8d6e63";
        c.lineWidth = pipeW * 0.55;
        c.setLineDash([10, 10]);
        c.lineDashOffset = -time * 42;
        c.stroke();
        c.setLineDash([]);
      }
      c.beginPath();
      c.arc(0, 0, 11, 0, Math.PI * 2);
      c.fillStyle = isHinted ? "#fff8e1" : "rgba(255,255,255,0.92)";
      c.fill();
      c.strokeStyle = isHinted ? "#ff9800" : "#0288d1";
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = isHinted ? "#e65100" : "#0288d1";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u21BB", 0, 1);
      c.restore();
    }
    function render() {
      if (!ctx || !canvas) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { riverW, plantW, cellSize, gridX, gridY, gridW, gateRect } = getLayout();
      const entryCenterY = gridY + (pattern.entryRow + 0.5) * cellSize;
      const exitCenterY = gridY + (pattern.exitRow + 0.5) * cellSize;
      const groundGrad = c.createLinearGradient(0, 0, 0, height);
      groundGrad.addColorStop(0, "#c8f2b8");
      groundGrad.addColorStop(1, "#a5e19a");
      c.fillStyle = groundGrad;
      c.fillRect(0, 0, width, height);
      const riverGrad = c.createLinearGradient(0, 0, riverW, 0);
      riverGrad.addColorStop(0, "#6d8a96");
      riverGrad.addColorStop(0.7, "#8d9b94");
      riverGrad.addColorStop(1, "#a89f8d");
      c.fillStyle = riverGrad;
      c.fillRect(0, 0, riverW, height);
      c.strokeStyle = "rgba(255,255,255,0.4)";
      c.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const ry = (i * 80 + time * 48) % (height + 40) - 20;
        const rx = 24 + i % 3 * 38;
        c.beginPath();
        c.moveTo(rx, ry);
        c.quadraticCurveTo(rx + 18, ry + 14, rx + 8, ry + 30);
        c.stroke();
      }
      c.fillStyle = "#b0bec5";
      c.fillRect(riverW - 12, 0, 16, height);
      drawRoundedRect(c, 16, 14, 110, 34, 12);
      c.fillStyle = "rgba(255,255,255,0.92)";
      c.fill();
      c.fillStyle = "#01579b";
      c.font = "bold 16px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u304B\u308F (\u5DDD)", 71, 31);
      const plantX = width - plantW;
      drawRoundedRect(c, plantX, 26, plantW - 14, height - 52, 18);
      c.fillStyle = "#ffffff";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = "#0288d1";
      c.stroke();
      drawRoundedRect(c, plantX + 10, 36, plantW - 34, 38, 10);
      c.fillStyle = "#4fc3f7";
      c.fill();
      c.fillStyle = "#ffffff";
      c.font = "bold 16px sans-serif";
      c.fillText("\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046", plantX + (plantW - 14) / 2, 56);
      const poolY = gridY + pattern.exitRow * cellSize;
      drawRoundedRect(c, plantX + 18, poolY + 8, plantW - 50, cellSize - 16, 12);
      c.fillStyle = flowing && flowProgress > 0.7 ? "#9c8c78" : "#e1f5fe";
      c.fill();
      c.strokeStyle = "#0288d1";
      c.lineWidth = 3;
      c.stroke();
      c.strokeStyle = "#546e7a";
      c.lineWidth = 30;
      c.beginPath();
      c.moveTo(gateRect.x + gateRect.w, entryCenterY);
      c.lineTo(gridX + 6, entryCenterY);
      c.moveTo(gridX + gridW - 6, exitCenterY);
      c.lineTo(plantX + 20, exitCenterY);
      c.stroke();
      c.strokeStyle = gateOpen ? "#a1887f" : "#cfd8dc";
      c.lineWidth = 22;
      c.beginPath();
      c.moveTo(gateRect.x + gateRect.w, entryCenterY);
      c.lineTo(gridX + 6, entryCenterY);
      c.stroke();
      c.strokeStyle = flowing && flowProgress > 0.75 ? "#a1887f" : "#cfd8dc";
      c.beginPath();
      c.moveTo(gridX + gridW - 6, exitCenterY);
      c.lineTo(plantX + 20, exitCenterY);
      c.stroke();
      drawRoundedRect(c, gateRect.x, gateRect.y, gateRect.w, gateRect.h, 10);
      c.fillStyle = "#eceff1";
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = !gateOpen ? "#ff9800" : "#43a047";
      c.stroke();
      const doorH = gateRect.h * (1 - gateAnim * 0.78);
      c.fillStyle = "#0288d1";
      c.fillRect(gateRect.x + 8, gateRect.y + 6, gateRect.w - 16, doorH - 6);
      if (!gateOpen) {
        const pulse = 0.6 + 0.4 * Math.sin(time * 5);
        c.strokeStyle = `rgba(255, 152, 0, ${pulse})`;
        c.lineWidth = 5;
        drawRoundedRect(c, gateRect.x - 5, gateRect.y - 5, gateRect.w + 10, gateRect.h + 10, 14);
        c.stroke();
      }
      const labelAbove = gateRect.y >= 46;
      const labelY = labelAbove ? gateRect.y - 34 : gateRect.y + gateRect.h + 8;
      drawRoundedRect(c, gateRect.x - 24, labelY, 106, 26, 10);
      c.fillStyle = gateOpen ? "#43a047" : "#ff9800";
      c.fill();
      c.fillStyle = "#fff";
      c.font = "bold 13px sans-serif";
      c.fillText(gateOpen ? "\u3042\u3044\u305F\u3088\uFF01" : "\u3057\u3085\u3059\u3044\u3053\u3046", gateRect.x + 29, labelY + 14);
      const reached = computeConnected();
      const fullyOk = isFullyConnected();
      const lastIdx = pipes.length - 1;
      pipes.forEach((p, idx) => {
        const px = gridX + p.col * cellSize;
        const py = gridY + p.row * cellSize;
        const hasWater = reached[idx] && (idx < lastIdx || fullyOk || flowing);
        const warn = highlightWrong > 0 && !hasWater;
        const isHinted = hintIdx === idx;
        drawPipeCell(c, p, px, py, cellSize, hasWater, warn, isHinted);
      });
      let sx = riverW * 0.48;
      let sy = entryCenterY + Math.sin(time * 3) * 6;
      if (flowing) {
        const waypoints = [
          { x: riverW * 0.5, y: entryCenterY },
          ...pipes.map((p) => ({
            x: gridX + (p.col + 0.5) * cellSize,
            y: gridY + (p.row + 0.5) * cellSize
          })),
          { x: plantX + (plantW - 14) * 0.5, y: exitCenterY }
        ];
        const segs = waypoints.length - 1;
        const scaled = Math.min(segs - 1e-4, flowProgress * segs);
        const i = Math.floor(scaled);
        const frac = scaled - i;
        sx = waypoints[i].x + (waypoints[i + 1].x - waypoints[i].x) * frac;
        sy = waypoints[i].y + (waypoints[i + 1].y - waypoints[i].y) * frac;
      }
      const spriteSize = Math.min(82, cellSize * 0.78);
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuImg, sx, sy, spriteSize, spriteSize);
      } else {
        drawSpriteFitted(c, shizukuImg, sx, sy, spriteSize, spriteSize);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[1];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 1 / 9</span>
              <span class="pattern-pill">\u30D1\u30BF\u30FC\u30F3 ${patternIdx + 1}/${INTAKE_PATTERNS.length}\u30FB${pattern.name}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-open-gate>\u2460 ${r("\u53D6\u6C34\u53E3", "\u3057\u3085\u3059\u3044\u3053\u3046")}\u3092\u3042\u3051\u308B</button>
            <button class="btn btn-soft" data-hint-btn style="display:none;">\u{1F4A1} \u30D2\u30F3\u30C8\u3092\u307F\u308B</button>
            <button class="btn btn-primary" data-flow-btn style="display:none;">\u2461 ${r("\u6C34", "\u307F\u305A")}\u3092\u306A\u304C\u3059\uFF01</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        gateBtn = container.querySelector("[data-open-gate]");
        hintBtn = container.querySelector("[data-hint-btn]");
        flowBtn = container.querySelector("[data-flow-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(1);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        gateBtn?.addEventListener("click", openGate);
        hintBtn?.addEventListener("click", showHint);
        flowBtn?.addEventListener("click", tryStartFlow);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        if (gateOpen && gateAnim < 1) {
          gateAnim = Math.min(1, gateAnim + dt * 2.8);
        }
        if (highlightWrong > 0) {
          highlightWrong = Math.max(0, highlightWrong - dt);
        }
        if (hintIdx !== null) {
          hintTimer -= dt;
          if (hintTimer <= 0) hintIdx = null;
        }
        if (flowing && !celebrating) {
          flowProgress = Math.min(1, flowProgress + dt * 0.55);
          if (flowProgress >= 1) {
            celebrating = true;
            celebrateTimer = 0;
            const { plantW, cellSize, gridY, gateRect } = getLayout();
            const plantX = width - plantW;
            const sx = plantX + (plantW - 14) * 0.5;
            const sy = gridY + (pattern.exitRow + 0.5) * cellSize;
            celebration.trigger(
              sx,
              sy,
              [{ x: gateRect.x + gateRect.w * 0.5, y: gateRect.y + gateRect.h * 0.5 }],
              { label: "\u3084\u3063\u305F\u30FC\uFF01" }
            );
            if (instructionEl) {
              instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 ${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306B${r("\u5230\u7740", "\u3068\u3046\u3061\u3083\u304F")}\u3057\u305F\u3088\uFF01</span>`;
            }
          }
        }
        if (celebrating) {
          const { plantW, cellSize, gridY } = getLayout();
          const plantX = width - plantW;
          celebration.update(dt, plantX + (plantW - 14) * 0.5, gridY + (pattern.exitRow + 0.5) * cellSize);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(1);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage2GritChamber.ts
  var GRIT_PATTERNS = [
    { id: "river", label: "\u304B\u308F\u306E \u306A\u304C\u308C", count: 14 },
    { id: "boulders", label: "\u3054\u308D\u3054\u308D \u3059\u306A", count: 12 },
    { id: "waves", label: "\u3056\u3076\u3056\u3076 \u306A\u307F", count: 15 },
    { id: "plenty", label: "\u305F\u3063\u3077\u308A \u3059\u306A", count: 16 }
  ];
  var lastGritPatternIdx = -1;
  function pickGritPatternIndex() {
    const candidates = GRIT_PATTERNS.map((_, i) => i).filter((i) => i !== lastGritPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastGritPatternIdx = chosen;
    return chosen;
  }
  function createStage2GritChamber(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let slowBtn = null;
    const patternIdx = pickGritPatternIndex();
    const pattern = GRIT_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    let flowSlowed = false;
    let gateAnim = 0;
    let settledCount = 0;
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    const celebration = new StageCelebrationFx();
    const grains = [];
    const ripples = [];
    const sandPalette = [
      ["#a1887f", "#5d4037"],
      ["#bcaaa4", "#6d4c41"],
      ["#8d6e63", "#4e342e"],
      ["#c5a880", "#795548"]
    ];
    for (let i = 0; i < pattern.count; i++) {
      const [color, stroke] = sandPalette[i % sandPalette.length];
      const bigBoost = pattern.id === "boulders" ? 1.25 : 1;
      const rx = (10 + Math.random() * 7) * bigBoost;
      const sizeNorm = Math.max(0, Math.min(1, (rx - 10) / 9));
      grains.push({
        x: 0.1 + i * 0.19 % 0.72 + (Math.random() - 0.5) * 0.06,
        y: 0.16 + i * 0.23 % 0.48,
        vx: 0.14 + Math.random() * 0.1,
        vy: (Math.random() - 0.5) * 0.04,
        rx,
        ry: (8 + Math.random() * 5) * bigBoost,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 2.4,
        color,
        stroke,
        state: "tumbling",
        phase: Math.random() * Math.PI * 2,
        sinkDelay: 0.25 + (1 - sizeNorm) * 1.1 + Math.random() * 0.4,
        sinkSpeed: 0.11 + sizeNorm * 0.2
      });
    }
    const shizukuMuddy = loadSprite("assets/sprites/shizuku_stage0.png");
    const shizukuBrighter = loadSprite("assets/sprites/shizuku_stage1.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function getBasinRect() {
      const padX = Math.max(28, width * 0.07);
      const topY = 56;
      const w = width - padX * 2;
      const h = Math.max(180, height - topY - 22);
      return { x: padX, y: topY, w, h };
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(settledCount / grains.length * 100);
      if (!flowSlowed) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D71\uFF1A<strong>\u300C${r("\u6D41", "\u306A\u304C")}\u308C\u3092 \u3086\u3063\u304F\u308A\u306B\u3059\u308B\u300D</strong>\u3092\u304A\u3057\u3066\u3001${r("\u539F\u6C34", "\u3052\u3093\u3059\u3044")}\u306E\u3044\u304D\u304A\u3044\u3092\u3088\u308F\u3081\u3088\u3046\uFF01</span><span>\u3059\u306A${r("\u53D6", "\u3068")}\u308A\uFF1A0%</span>`;
      } else if (settledCount < grains.length) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D72\uFF1A${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u3086\u308B\u3084\u304B\u306B\u306A\u3063\u305F\u3088\u3002<strong>${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u307B\u3069 \u306F\u3084\u304F</strong>${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3080\u3088\u3002\u3088\u304F\u898B\u3066\u307F\u3088\u3046\uFF01</span><span>\u3059\u306A${r("\u53D6", "\u3068")}\u308A\uFF1A<strong>${pct}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 ${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u3084${r("\u571F", "\u3064\u3061")}\u304C${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3093\u3060\u3088\uFF01</span><span>\u3059\u306A${r("\u53D6", "\u3068")}\u308A\uFF1A<strong>100%</strong></span>`;
      }
      if (slowBtn) slowBtn.style.display = flowSlowed ? "none" : "inline-flex";
    }
    function slowFlow() {
      if (flowSlowed) return;
      flowSlowed = true;
      sound.playGateOpen();
      sound.updateAmbienceParams(0.55, 0.4);
      callbacks.showToast(
        `${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u3086\u3063\u304F\u308A\u306B\u306A\u3063\u305F\u3088\uFF01 ${r("\u91CD", "\u304A\u3082")}\u3044${r("\u5927", "\u304A\u304A")}\u304D\u306A${r("\u7802", "\u3059\u306A")}\u304B\u3089 \u3058\u3085\u3093\u3070\u3093\u306B \u3057\u305A\u3093\u3067\u3044\u304F\u3088\u3002\u3088\u304F\u898B\u3066\u307F\u3088\u3046\uFF01`,
        true
      );
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || completed || celebrating) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      if (!flowSlowed) {
        slowFlow();
        return;
      }
      ripples.push({ x, y, r: 10, alpha: 1 });
      sound.playBubble(0.95, 0.13);
    }
    function lerpRgb(a, b, t) {
      return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)})`;
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const basin = getBasinRect();
      const ratio = settledCount / grains.length;
      const bg = c.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#dff5ff");
      bg.addColorStop(1, "#bfe6fb");
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, basin.x - 10, basin.y - 8, basin.w + 20, basin.h + 18, 16);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.strokeStyle = "#78909c";
      c.lineWidth = 3;
      c.stroke();
      const topCol = lerpRgb([154, 130, 98], [138, 182, 206], ratio);
      const botCol = lerpRgb([112, 88, 60], [104, 146, 174], ratio);
      const waterGrad = c.createLinearGradient(0, basin.y, 0, basin.y + basin.h);
      waterGrad.addColorStop(0, topCol);
      waterGrad.addColorStop(1, botCol);
      drawRoundedRect(c, basin.x, basin.y, basin.w, basin.h, 10);
      c.fillStyle = waterGrad;
      c.fill();
      c.save();
      drawRoundedRect(c, basin.x, basin.y, basin.w, basin.h, 10);
      c.clip();
      const flowSpd = flowSlowed ? 26 : 115;
      c.strokeStyle = "rgba(255, 255, 255, 0.28)";
      c.lineWidth = 3;
      for (let i = 0; i < 7; i++) {
        const fy = basin.y + 24 + i * ((basin.h - 70) / 6);
        const fx = basin.x + (time * flowSpd + i * 110) % (basin.w + 90) - 90;
        c.beginPath();
        c.moveTo(fx, fy);
        c.lineTo(fx + (flowSlowed ? 36 : 70), fy);
        c.stroke();
      }
      const sandH = 14 + ratio * Math.min(46, basin.h * 0.24);
      c.fillStyle = "#8d6e63";
      c.beginPath();
      c.moveTo(basin.x, basin.y + basin.h);
      for (let x = 0; x <= basin.w; x += 22) {
        const wave = Math.sin(x * 0.04) * 3.5;
        c.lineTo(basin.x + x, basin.y + basin.h - sandH + wave);
      }
      c.lineTo(basin.x + basin.w, basin.y + basin.h);
      c.closePath();
      c.fill();
      if (ratio > 0.12) {
        c.fillStyle = "rgba(255, 248, 225, 0.94)";
        c.font = "bold 13px sans-serif";
        c.textAlign = "center";
        c.fillText("\u3057\u305A\u3093\u3060 \u304A\u304A\u304D\u306A \u3059\u306A\u30FB\u3064\u3061", basin.x + basin.w / 2, basin.y + basin.h - 10);
      }
      const sx = basin.x + basin.w * 0.86;
      const sy = basin.y + basin.h * 0.36;
      const sz = Math.min(82, basin.h * 0.35);
      const shizukuImg = ratio >= 0.6 || celebrating ? shizukuBrighter : shizukuMuddy;
      if (!celebrating) {
        drawSpriteFitted(c, shizukuImg, sx, sy + Math.sin(time * 2.8) * 5, sz, sz);
      }
      for (const g of grains) {
        const gx = basin.x + g.x * basin.w;
        const gy = basin.y + g.y * basin.h;
        c.save();
        c.translate(gx, gy);
        c.rotate(g.rot);
        c.beginPath();
        c.ellipse(0, 0, g.rx, g.ry, 0, 0, Math.PI * 2);
        c.fillStyle = g.state === "settled" ? "#6d4c41" : g.color;
        c.fill();
        c.strokeStyle = g.stroke;
        c.lineWidth = 2;
        c.stroke();
        c.beginPath();
        c.arc(-g.rx * 0.28, -g.ry * 0.2, 2.2, 0, Math.PI * 2);
        c.fillStyle = "rgba(255,255,255,0.35)";
        c.fill();
        c.restore();
      }
      for (const rip of ripples) {
        c.beginPath();
        c.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
        c.strokeStyle = `rgba(255,255,255,${rip.alpha})`;
        c.lineWidth = 3;
        c.stroke();
      }
      c.restore();
      const badgeW = 192;
      const bx = basin.x + basin.w * 0.5 - badgeW / 2;
      drawRoundedRect(c, bx, 8, badgeW, 38, 12);
      c.fillStyle = flowSlowed ? "#43a047" : "#ff9800";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.font = "bold 14px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(flowSlowed ? "\u3086\u3063\u304F\u308A \u306A\u304C\u308C\u3066\u3044\u308B\u3088\uFF01" : "\u306A\u304C\u308C\u3092 \u3086\u3063\u304F\u308A\u306B\u3057\u3088\u3046", bx + badgeW / 2, 27);
      const gateY = basin.y + 8 + gateAnim * 26;
      drawRoundedRect(c, basin.x - 6, gateY, 16, 46, 6);
      c.fillStyle = flowSlowed ? "#29b6f6" : "#ff9800";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      c.stroke();
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuBrighter, sx, sy, sz, sz);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[2];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 2 / 9</span>
              <span class="pattern-pill">${pattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-slow-btn>\u2460 ${r("\u6D41", "\u306A\u304C")}\u308C\u3092 \u3086\u3063\u304F\u308A\u306B\u3059\u308B</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        slowBtn = container.querySelector("[data-slow-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(2);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        slowBtn?.addEventListener("click", slowFlow);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        if (flowSlowed && gateAnim < 1) {
          gateAnim = Math.min(1, gateAnim + dt * 2.4);
        }
        let newSettled = 0;
        let newlySettled = 0;
        const speedMult = flowSlowed ? 0.25 : 1;
        for (const g of grains) {
          if (g.state === "tumbling") {
            if (flowSlowed) {
              g.sinkDelay -= dt;
              if (g.sinkDelay <= 0) {
                g.state = "sinking";
                g.vx *= 0.2;
                g.vy = g.sinkSpeed;
              }
            }
            g.x += g.vx * speedMult * dt;
            const waveY = pattern.id === "waves" ? Math.sin(time * 3.5 + g.phase) * 0.05 : Math.sin(time * 2 + g.phase) * 0.02;
            g.y += (g.vy + waveY) * dt;
            g.rot += g.vRot * speedMult * dt;
            if (g.x > 0.78) g.x = 0.06;
            if (g.y < 0.14) {
              g.y = 0.14;
              g.vy = Math.abs(g.vy);
            } else if (g.y > 0.66) {
              g.y = 0.66;
              g.vy = -Math.abs(g.vy);
            }
          } else if (g.state === "sinking") {
            g.x += g.vx * dt;
            g.y += g.vy * dt;
            g.vy += 0.05 * dt;
            g.rot += g.vRot * 0.3 * dt;
            if (g.y >= 0.87) {
              g.y = 0.87 + Math.random() * 0.04;
              g.state = "settled";
              newlySettled++;
            }
          }
          if (g.state === "settled") newSettled++;
        }
        if (newSettled !== settledCount) {
          settledCount = newSettled;
          const ratio = settledCount / grains.length;
          sound.updateAmbienceParams(0.55 + ratio * 0.2, ratio * 1.2);
          if (newlySettled > 0) {
            sound.playBubble(0.95 + ratio * 0.4, 0.12);
            if (settledCount % 3 === 0 || settledCount >= grains.length) {
              sound.playSparkle();
            }
          }
          updateInstruction();
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
          ripples[i].r += dt * 72;
          ripples[i].alpha -= dt * 1.65;
          if (ripples[i].alpha <= 0) ripples.splice(i, 1);
        }
        if (settledCount >= grains.length && !celebrating) {
          celebrating = true;
          celebrateTimer = 0;
          const basin = getBasinRect();
          celebration.trigger(
            basin.x + basin.w * 0.86,
            basin.y + basin.h * 0.36,
            [
              { x: basin.x + basin.w * 0.35, y: basin.y + basin.h * 0.45 },
              { x: basin.x + basin.w * 0.6, y: basin.y + basin.h * 0.4 }
            ],
            { label: "\u3059\u3063\u304D\u308A\uFF01" }
          );
          updateInstruction();
        }
        if (celebrating) {
          const basin = getBasinRect();
          celebration.update(dt, basin.x + basin.w * 0.86, basin.y + basin.h * 0.36);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(2);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage3ReceivingWell.ts
  var SURGE_PATTERNS = [
    { id: "bigWave", label: "\u304A\u304A\u306A\u307F \u3061\u3087\u3046\u305B\u3044", freq: 0.9, amp: 0.16 },
    { id: "sway", label: "\u3086\u3089\u3086\u3089 \u306A\u304C\u308C", freq: 1.25, amp: 0.14 },
    { id: "rush", label: "\u3069\u3093\u3069\u3093 \u306A\u304C\u308C\u3053\u307F", freq: 0.75, amp: 0.18 },
    { id: "rhythm", label: "\u30EA\u30BA\u30E0\u306A\u307F", freq: 1.45, amp: 0.12 }
  ];
  var lastWellPatternIdx = -1;
  function pickWellPatternIndex() {
    const candidates = SURGE_PATTERNS.map((_, i) => i).filter((i) => i !== lastWellPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastWellPatternIdx = chosen;
    return chosen;
  }
  function createStage3ReceivingWell(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let upBtn = null;
    let downBtn = null;
    let autoBtn = null;
    const patternIdx = pickWellPatternIndex();
    const pattern = SURGE_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    const targetMin = 0.42;
    const targetMax = 0.64;
    let gateLevel = 0.85;
    let waterLevel = 0.78;
    let calmProgress = 0;
    let waveEnergy = 1;
    let draggingGate = false;
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    const celebration = new StageCelebrationFx();
    const shizukuImg = loadSprite("assets/sprites/shizuku_stage1.png");
    let resizeHandler = null;
    let downHandler = null;
    let moveHandler = null;
    let upHandler = null;
    function getLayout() {
      const padX = Math.max(24, width * 0.06);
      const gateW = Math.min(92, Math.max(66, width * 0.11));
      const meterW = Math.min(130, Math.max(96, width * 0.15));
      const wellX = padX + gateW + 14;
      const wellW = Math.max(200, width - padX * 2 - gateW - meterW - 28);
      const wellY = 34;
      const wellH = Math.max(180, height - wellY - 22);
      const gateRect = { x: padX, y: wellY, w: gateW, h: wellH };
      const meterRect = { x: wellX + wellW + 14, y: wellY, w: meterW, h: wellH };
      return { wellX, wellY, wellW, wellH, gateRect, meterRect };
    }
    function isInTargetZone() {
      return waterLevel >= targetMin && waterLevel <= targetMax;
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(calmProgress * 100);
      if (celebrating || completed) {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 ${r("\u6C34", "\u307F\u305A")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u3068${r("\u6D41", "\u306A\u304C")}\u308C\u304C\u3074\u3063\u305F\u308A\u304A\u3061\u3064\u3044\u305F\u3088\uFF01</span><span>\u304A\u3061\u3064\u304D\uFF1A<strong>100%</strong></span>`;
      } else if (isInTargetZone()) {
        instructionEl.innerHTML = `<span>\u3044\u3044\u305E\uFF01 \u307F\u3069\u308A\u306E<strong>\u300C\u3061\u3087\u3046\u3069\u3044\u3044 \u3068\u3053\u308D\u300D</strong>\u3092\u30AD\u30FC\u30D7\u3057\u3066${r("\u6CE2", "\u306A\u307F")}\u3092\u304A\u3061\u3064\u304B\u305B\u3088\u3046\uFF01</span><span>\u304A\u3061\u3064\u304D\uFF1A<strong>${pct}%</strong></span>`;
      } else if (waterLevel > targetMax) {
        instructionEl.innerHTML = `<span>${r("\u6C34", "\u307F\u305A")}\u304C\u304A\u304A\u3059\u304E\u308B\u3088\uFF01 ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092<strong>\u300C\u25BC \u3055\u3052\u308B\u300D</strong>\uFF08\u307E\u305F\u306F\u30B9\u30E9\u30A4\u30C9\uFF09\u3057\u3066\u3061\u3087\u3046\u305B\u3044\u3057\u3088\u3046\uFF01</span><span>\u304A\u3061\u3064\u304D\uFF1A<strong>${pct}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>${r("\u6C34", "\u307F\u305A")}\u304C\u3059\u304F\u306A\u3044\u3088\uFF01 ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092<strong>\u300C\u25B2 \u3042\u3052\u308B\u300D</strong>\uFF08\u307E\u305F\u306F\u30B9\u30E9\u30A4\u30C9\uFF09\u3057\u3066\u3061\u3087\u3046\u305B\u3044\u3057\u3088\u3046\uFF01</span><span>\u304A\u3061\u3064\u304D\uFF1A<strong>${pct}%</strong></span>`;
      }
    }
    function adjustGate(delta) {
      if (celebrating || completed) return;
      gateLevel = Math.max(0.12, Math.min(0.92, gateLevel + delta));
      sound.playPipeClick(true);
      updateInstruction();
    }
    function snapToCenter() {
      if (celebrating || completed) return;
      gateLevel = 0.53;
      sound.playWaterFlow(0.45, 0.65);
      callbacks.showToast(`\u3061\u3087\u3046\u3069\u3044\u3044 ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u306E\u305F\u304B\u3055\u306B \u3042\u308F\u305B\u305F\u3088\uFF01 \u305D\u306E\u307E\u307E\u304A\u3061\u3064\u304F\u306E\u3092\u307E\u3068\u3046\uFF01`, true);
      updateInstruction();
    }
    function setGateFromPointerY(y) {
      const { gateRect } = getLayout();
      const norm = 1 - (y - gateRect.y) / gateRect.h;
      gateLevel = Math.max(0.12, Math.min(0.92, norm));
    }
    function handlePointerDown(ev) {
      if (!canvas || celebrating || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      const { gateRect, wellX, wellW } = getLayout();
      if (x >= gateRect.x - 16 && x <= gateRect.x + gateRect.w + 24) {
        draggingGate = true;
        setGateFromPointerY(y);
        sound.playPipeClick(true);
        return;
      }
      if (x >= wellX && x <= wellX + wellW) {
        const targetNorm = 1 - (y - gateRect.y) / gateRect.h;
        gateLevel = Math.max(0.12, Math.min(0.92, gateLevel + (targetNorm - gateLevel) * 0.55));
        sound.playBubble(1, 0.13);
      }
    }
    function handlePointerMove(ev) {
      if (!canvas || !draggingGate || celebrating || completed) return;
      const { y } = getCanvasPointerPos(canvas, ev);
      setGateFromPointerY(y);
    }
    function handlePointerUp() {
      draggingGate = false;
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { wellX, wellY, wellW, wellH, gateRect, meterRect } = getLayout();
      const bg = c.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#dff5ff");
      bg.addColorStop(1, "#c3e8fb");
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, gateRect.x, gateRect.y, gateRect.w, gateRect.h, 14);
      c.fillStyle = "#eceff1";
      c.fill();
      c.strokeStyle = "#607d8b";
      c.lineWidth = 3;
      c.stroke();
      const trackX = gateRect.x + gateRect.w / 2;
      c.strokeStyle = "#b0bec5";
      c.lineWidth = 10;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(trackX, gateRect.y + 34);
      c.lineTo(trackX, gateRect.y + gateRect.h - 24);
      c.stroke();
      const gTop = gateRect.y + (1 - targetMax) * gateRect.h;
      const gBot = gateRect.y + (1 - targetMin) * gateRect.h;
      c.strokeStyle = "rgba(102, 187, 106, 0.65)";
      c.lineWidth = 14;
      c.beginPath();
      c.moveTo(trackX, gTop);
      c.lineTo(trackX, gBot);
      c.stroke();
      const handleY = gateRect.y + (1 - gateLevel) * gateRect.h;
      drawRoundedRect(c, gateRect.x + 8, handleY - 18, gateRect.w - 16, 36, 10);
      c.fillStyle = isInTargetZone() ? "#43a047" : "#ff9800";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.font = "bold 12px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u3059\u3044\u3082\u3093", trackX, handleY);
      c.fillStyle = "#37474f";
      c.font = "bold 12px sans-serif";
      c.fillText("\u25B2 \u3046\u3048", trackX, gateRect.y + 16);
      c.fillText("\u25BC \u3057\u305F", trackX, gateRect.y + gateRect.h - 10);
      drawRoundedRect(c, wellX - 8, wellY - 6, wellW + 16, wellH + 12, 16);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.strokeStyle = "#78909c";
      c.lineWidth = 3;
      c.stroke();
      drawRoundedRect(c, wellX, wellY, wellW, wellH, 10);
      c.fillStyle = "#e8f6fc";
      c.fill();
      c.save();
      drawRoundedRect(c, wellX, wellY, wellW, wellH, 10);
      c.clip();
      const surfaceY = wellY + (1 - waterLevel) * wellH;
      const waveAmp = 3 + waveEnergy * 16;
      const waterGrad = c.createLinearGradient(0, surfaceY, 0, wellY + wellH);
      waterGrad.addColorStop(0, isInTargetZone() ? "#6ec6e8" : "#7ea8b8");
      waterGrad.addColorStop(1, "#4b8ba8");
      c.beginPath();
      c.moveTo(wellX, wellY + wellH);
      for (let wx = 0; wx <= wellW; wx += 10) {
        const wy = surfaceY + Math.sin(time * (4.5 + waveEnergy * 4) + wx * 0.038) * waveAmp + Math.cos(time * 3.1 - wx * 0.024) * (waveAmp * 0.45);
        c.lineTo(wellX + wx, wy);
      }
      c.lineTo(wellX + wellW, wellY + wellH);
      c.closePath();
      c.fillStyle = waterGrad;
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.75)";
      c.lineWidth = 3.5;
      c.stroke();
      const zTop = wellY + (1 - targetMax) * wellH;
      const zH = (targetMax - targetMin) * wellH;
      c.fillStyle = isInTargetZone() ? "rgba(102, 187, 106, 0.28)" : "rgba(129, 199, 132, 0.22)";
      c.fillRect(wellX, zTop, wellW, zH);
      c.strokeStyle = isInTargetZone() ? "#a5d6a7" : "#ffffff";
      c.lineWidth = 3;
      c.setLineDash([8, 6]);
      c.strokeRect(wellX + 3, zTop, wellW - 6, zH);
      c.setLineDash([]);
      drawRoundedRect(c, wellX + 12, zTop + 8, 152, 26, 9);
      c.fillStyle = "rgba(255,255,255,0.95)";
      c.fill();
      c.strokeStyle = "#43a047";
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = "#2e7d32";
      c.font = "bold 12px sans-serif";
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillText("\u2605 \u3061\u3087\u3046\u3069\u3044\u3044 \u305F\u304B\u3055", wellX + 20, zTop + 21);
      const sx = wellX + wellW * 0.54;
      const sy = surfaceY - 10 + Math.sin(time * 4.5) * (waveAmp * 0.45);
      const sz = Math.min(82, wellH * 0.34);
      if (!celebrating) {
        drawSpriteFitted(c, shizukuImg, sx, sy, sz, sz);
      }
      c.restore();
      drawRoundedRect(c, meterRect.x, meterRect.y, meterRect.w, meterRect.h, 14);
      c.fillStyle = "rgba(255,255,255,0.95)";
      c.fill();
      c.strokeStyle = calmProgress >= 1 ? "#43a047" : "#0288d1";
      c.lineWidth = 3;
      c.stroke();
      const mcx = meterRect.x + meterRect.w / 2;
      c.fillStyle = "#01579b";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u304A\u3061\u3064\u304D", mcx, meterRect.y + 20);
      c.fillText(`${Math.round(calmProgress * 100)}%`, mcx, meterRect.y + 38);
      const barW = 28;
      const barX = mcx - barW / 2;
      const barY = meterRect.y + 54;
      const barH = Math.max(80, meterRect.h - 92);
      drawRoundedRect(c, barX, barY, barW, barH, 12);
      c.fillStyle = "#e1f5fe";
      c.fill();
      const fillH = Math.max(0, barH * calmProgress);
      if (fillH > 0) {
        drawRoundedRect(c, barX, barY + barH - fillH, barW, fillH, 12);
        c.fillStyle = calmProgress >= 1 ? "#43a047" : "#29b6f6";
        c.fill();
      }
      c.fillStyle = isInTargetZone() ? "#2e7d32" : "#e65100";
      c.font = "bold 12px sans-serif";
      c.fillText(isInTargetZone() ? "\u3044\u3044\u304B\u3093\u3058\uFF01" : "\u3061\u3087\u3046\u305B\u3044\u4E2D", mcx, meterRect.y + meterRect.h - 16);
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuImg, sx, sy, sz, sz);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[3];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 3 / 9</span>
              <span class="pattern-pill">${pattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-primary" data-up-btn>\u25B2 ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092\u3042\u3052\u308B</button>
            <button class="btn btn-primary" data-down-btn>\u25BC ${r("\u6C34\u9580", "\u3059\u3044\u3082\u3093")}\u3092\u3055\u3052\u308B</button>
            <button class="btn btn-soft" data-auto-btn>\u{1F4A1} \u3061\u3087\u3046\u3069\u3088\u304F\u3059\u308B\uFF08\u304A\u305F\u3059\u3051\uFF09</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        upBtn = container.querySelector("[data-up-btn]");
        downBtn = container.querySelector("[data-down-btn]");
        autoBtn = container.querySelector("[data-auto-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(3);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        upBtn?.addEventListener("click", () => adjustGate(0.12));
        downBtn?.addEventListener("click", () => adjustGate(-0.12));
        autoBtn?.addEventListener("click", snapToCenter);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          downHandler = handlePointerDown;
          moveHandler = handlePointerMove;
          upHandler = handlePointerUp;
          canvas.addEventListener("pointerdown", downHandler);
          window.addEventListener("pointermove", moveHandler);
          window.addEventListener("pointerup", upHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        const surge = Math.sin(time * pattern.freq) * pattern.amp * (0.35 + 0.65 * (1 - calmProgress));
        const targetLevel = Math.max(0.12, Math.min(0.92, gateLevel + surge * 0.55));
        waterLevel += (targetLevel - waterLevel) * Math.min(1, dt * 4.5);
        const prevPct = Math.round(calmProgress * 100);
        if (!celebrating && !completed) {
          if (isInTargetZone()) {
            calmProgress = Math.min(1, calmProgress + dt * 0.24);
            waveEnergy = Math.max(0.08, waveEnergy - dt * 0.65);
            sound.updateAmbienceParams(0.45 + (1 - calmProgress) * 0.25, 1 + calmProgress * 0.5);
          } else {
            waveEnergy = Math.min(1, waveEnergy + dt * 0.55);
          }
          if (Math.round(calmProgress * 100) !== prevPct) {
            if (Math.round(calmProgress * 100) % 25 === 0 && calmProgress > 0.1) {
              sound.playBubble(1.1 + calmProgress * 0.4, 0.13);
            }
            updateInstruction();
          }
          if (calmProgress >= 1) {
            celebrating = true;
            celebrateTimer = 0;
            const { wellX, wellY, wellW, wellH } = getLayout();
            const sx = wellX + wellW * 0.54;
            const sy = wellY + (1 - waterLevel) * wellH - 10;
            celebration.trigger(
              sx,
              sy,
              [
                { x: wellX + wellW * 0.25, y: sy + 12 },
                { x: wellX + wellW * 0.8, y: sy + 12 }
              ],
              { label: "\u304A\u3061\u3064\u3044\u305F\uFF01" }
            );
            updateInstruction();
          }
        }
        if (celebrating) {
          const { wellX, wellY, wellW, wellH } = getLayout();
          celebration.update(dt, wellX + wellW * 0.54, wellY + (1 - waterLevel) * wellH - 10);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(3);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && downHandler) canvas.removeEventListener("pointerdown", downHandler);
        if (moveHandler) window.removeEventListener("pointermove", moveHandler);
        if (upHandler) window.removeEventListener("pointerup", upHandler);
      }
    };
  }

  // src/stages/stage4RapidMixing.ts
  var MIX_PATTERNS = [
    { id: "cw", label: "\u307F\u304E\u307E\u308F\u308A \u30DF\u30C3\u30AF\u30B9", dir: 1 },
    { id: "ccw", label: "\u3072\u3060\u308A\u307E\u308F\u308A \u30DF\u30C3\u30AF\u30B9", dir: -1 },
    { id: "turbo", label: "\u30CF\u30A4\u30B9\u30D4\u30FC\u30C9 \u3053\u3093\u308F", dir: 1 },
    { id: "swirl", label: "\u3050\u308B\u3050\u308B \u3046\u305A\u307E\u304D", dir: -1 }
  ];
  var lastMixPatternIdx = -1;
  function pickMixPatternIndex() {
    const candidates = MIX_PATTERNS.map((_, i) => i).filter((i) => i !== lastMixPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastMixPatternIdx = chosen;
    return chosen;
  }
  function createStage4RapidMixing(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let chemBtn = null;
    let mixBtn = null;
    const patternIdx = pickMixPatternIndex();
    const pattern = MIX_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    let chemAdded = 0;
    const chemNeeded = 3;
    let bladeAngle = 0;
    let spinSpeed = 0;
    let mixProgress = 0;
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    const celebration = new StageCelebrationFx();
    const specks = [];
    for (let i = 0; i < 34; i++) {
      specks.push({
        angle: Math.random() * Math.PI * 2,
        radius: 0.16 + Math.random() * 0.72,
        size: 3.5 + Math.random() * 3.5,
        coated: 0
      });
    }
    const chemDrops = [];
    const shizukuBefore = loadSprite("assets/sprites/shizuku_stage1.png");
    const shizukuAfter = loadSprite("assets/sprites/shizuku_stage2.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function getLayout() {
      const tankR = Math.min(height * 0.4, width * 0.26, 145);
      const cx = width * 0.44;
      const cy = height * 0.54;
      const rightX = Math.min(width - 108, cx + tankR + 118);
      return { cx, cy, tankR, rightX };
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(mixProgress * 100);
      if (chemAdded < chemNeeded) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D71\uFF1A<strong>\u300C${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3044\u308C\u308B\u300D</strong>\u3092${chemNeeded}${r("\u56DE", "\u304B\u3044")}\u30BF\u30C3\u30D7\u3057\u3066${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3092\u3044\u308C\u3088\u3046\uFF01</span><span>${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\uFF1A<strong>${chemAdded} / ${chemNeeded}</strong></span>`;
      } else if (mixProgress < 1) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D72\uFF1A${r("\u6C60", "\u3044\u3051")}\u3084\u30DC\u30BF\u30F3\u3092<strong>\u3059\u3070\u3084\u304F\u30BF\u30C3\u30D7</strong>\u3057\u3066\u3001${r("\u85AC\u54C1", "\u3084\u304F\u3072\u3093")}\u3068\u3088\u3054\u308C\u3092\u3088\u304F\u307E\u305C\u3088\u3046\uFF01</span><span>\u307E\u3056\u308A\u3050\u3042\u3044\uFF1A<strong>${pct}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u3070\u3063\u3061\u308A\uFF01 ${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u304C${r("\u7D30", "\u3053\u307E")}\u304B\u3044\u3088\u3054\u308C\u306B\u3057\u3063\u304B\u308A\u307E\u3056\u3063\u305F\u3088\uFF01</span><span>\u307E\u3056\u308A\u3050\u3042\u3044\uFF1A<strong>100%</strong></span>`;
      }
      if (chemBtn) chemBtn.style.display = chemAdded < chemNeeded ? "inline-flex" : "none";
      if (mixBtn) mixBtn.style.display = chemAdded >= chemNeeded && !celebrating && !completed ? "inline-flex" : "none";
    }
    function dropChemical() {
      if (chemAdded >= chemNeeded || celebrating || completed) return;
      chemAdded++;
      const { cx, cy, tankR } = getLayout();
      for (let i = 0; i < 6; i++) {
        chemDrops.push({
          x: cx + (Math.random() - 0.5) * tankR * 0.45,
          y: cy - tankR - 18 - i * 8,
          vy: 150 + Math.random() * 60
        });
      }
      sound.playWaterSplash(0.8);
      sound.playBubble(1.15 + chemAdded * 0.15, 0.15);
      if (chemAdded >= chemNeeded) {
        callbacks.showToast(
          `${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u304C\u306F\u3044\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F\u30DD\u30F3\u30DD\u30F3\u3059\u3070\u3084\u304F\u30BF\u30C3\u30D7\u3057\u3066\u3088\u304F\u307E\u305C\u3088\u3046\uFF01`,
          true
        );
      }
      updateInstruction();
    }
    function stirFast() {
      if (chemAdded < chemNeeded || celebrating || completed) return;
      spinSpeed = Math.min(14, spinSpeed + 3.4);
      mixProgress = Math.min(1, mixProgress + 0.085);
      sound.playStirSwirl(Math.min(1, spinSpeed / 11));
      sound.updateAmbienceParams(0.65 + mixProgress * 0.3, 1.5 + mixProgress * 0.8);
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || celebrating || completed) return;
      getCanvasPointerPos(canvas, ev);
      if (chemAdded < chemNeeded) {
        dropChemical();
      } else {
        stirFast();
      }
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { cx, cy, tankR, rightX } = getLayout();
      const bg = c.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#dff5ff");
      bg.addColorStop(1, "#bce6fb");
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, cx - 96, 8, 192, 36, 12);
      c.fillStyle = chemAdded >= chemNeeded ? "#43a047" : "#ff9800";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.font = "bold 14px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(
        chemAdded >= chemNeeded ? "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044 OK!" : `\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044 (${chemAdded}/${chemNeeded})`,
        cx,
        26
      );
      c.beginPath();
      c.arc(cx, cy, tankR + 10, 0, Math.PI * 2);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.strokeStyle = "#78909c";
      c.lineWidth = 4;
      c.stroke();
      c.save();
      c.beginPath();
      c.arc(cx, cy, tankR, 0, Math.PI * 2);
      const wGrad = c.createRadialGradient(cx, cy, 10, cx, cy, tankR);
      wGrad.addColorStop(0, chemAdded >= chemNeeded ? "#8ad2ee" : "#9eb8c2");
      wGrad.addColorStop(1, chemAdded >= chemNeeded ? "#5ea9cc" : "#7b949e");
      c.fillStyle = wGrad;
      c.fill();
      c.clip();
      if (spinSpeed > 0.6) {
        c.strokeStyle = `rgba(255, 249, 196, ${Math.min(0.65, spinSpeed / 12)})`;
        c.lineWidth = 4;
        for (let i = 0; i < 4; i++) {
          const a0 = bladeAngle + i * Math.PI / 2;
          c.beginPath();
          c.arc(cx, cy, tankR * (0.42 + i % 2 * 0.28), a0, a0 + 0.9);
          c.stroke();
        }
      }
      for (const sp of specks) {
        const sx = cx + Math.cos(sp.angle) * sp.radius * tankR;
        const sy = cy + Math.sin(sp.angle) * sp.radius * tankR;
        if (sp.coated > 0.2) {
          c.beginPath();
          c.arc(sx, sy, sp.size + 4, 0, Math.PI * 2);
          c.fillStyle = `rgba(255, 241, 118, ${sp.coated * 0.55})`;
          c.fill();
        }
        c.beginPath();
        c.arc(sx, sy, sp.size, 0, Math.PI * 2);
        c.fillStyle = "#6d4c41";
        c.fill();
      }
      c.save();
      c.translate(cx, cy);
      c.rotate(bladeAngle);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        drawRoundedRect(c, 8, -7, tankR * 0.66, 14, 7);
        c.fillStyle = "#0288d1";
        c.fill();
        c.strokeStyle = "#ffffff";
        c.lineWidth = 2;
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, 18, 0, Math.PI * 2);
      c.fillStyle = "#01579b";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.stroke();
      c.restore();
      c.restore();
      for (const d of chemDrops) {
        c.beginPath();
        c.arc(d.x, d.y, 7, 0, Math.PI * 2);
        c.fillStyle = "#ffd54f";
        c.fill();
        c.strokeStyle = "#ffffff";
        c.lineWidth = 2;
        c.stroke();
      }
      const meterW = 152;
      drawRoundedRect(c, rightX - meterW / 2, 24, meterW, 64, 14);
      c.fillStyle = "rgba(255,255,255,0.95)";
      c.fill();
      c.strokeStyle = mixProgress >= 1 ? "#43a047" : "#0288d1";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#01579b";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(`\u307E\u3056\u308A\u3050\u3042\u3044 ${Math.round(mixProgress * 100)}%`, rightX, 44);
      drawRoundedRect(c, rightX - 60, 60, 120, 16, 8);
      c.fillStyle = "#e1f5fe";
      c.fill();
      if (mixProgress > 0) {
        drawRoundedRect(c, rightX - 60, 60, Math.max(12, 120 * mixProgress), 16, 8);
        c.fillStyle = mixProgress >= 1 ? "#43a047" : "#ffb300";
        c.fill();
      }
      const sImg = mixProgress >= 0.7 || celebrating ? shizukuAfter : shizukuBefore;
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuAfter, rightX, height * 0.58, 108, 108);
      } else {
        drawSpriteFitted(c, sImg, rightX, height * 0.58 + Math.sin(time * 3.2) * 6, 108, 108);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[4];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 4 / 9</span>
              <span class="pattern-pill">${pattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-chem-btn>\u2460 ${r("\u51DD\u96C6\u5264", "\u304E\u3087\u3046\u3057\u3085\u3046\u3056\u3044")}\u3092\u3044\u308C\u308B</button>
            <button class="btn btn-primary" data-mix-btn style="display:none;">\u2461 \u3050\u308B\u3050\u308B \u3059\u3070\u3084\u304F\u307E\u305C\u308B\uFF01</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        chemBtn = container.querySelector("[data-chem-btn]");
        mixBtn = container.querySelector("[data-mix-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(4);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        chemBtn?.addEventListener("click", dropChemical);
        mixBtn?.addEventListener("click", stirFast);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        const { cy } = getLayout();
        for (let i = chemDrops.length - 1; i >= 0; i--) {
          chemDrops[i].y += chemDrops[i].vy * dt;
          if (chemDrops[i].y >= cy) {
            chemDrops.splice(i, 1);
          }
        }
        bladeAngle += spinSpeed * pattern.dir * dt;
        spinSpeed = Math.max(0.35, spinSpeed * Math.pow(0.28, dt));
        for (const sp of specks) {
          sp.angle += (0.4 + spinSpeed * 0.55) * pattern.dir * dt;
          if (chemAdded >= chemNeeded) {
            sp.coated = Math.min(1, mixProgress * 1.15);
          }
        }
        if (chemAdded >= chemNeeded && spinSpeed > 4.2 && !celebrating && !completed) {
          const prevPct = Math.round(mixProgress * 100);
          mixProgress = Math.min(1, mixProgress + dt * 0.14);
          if (Math.round(mixProgress * 100) !== prevPct) {
            updateInstruction();
          }
        }
        if (mixProgress >= 1 && !celebrating) {
          celebrating = true;
          celebrateTimer = 0;
          const { cx, cy: ty, rightX } = getLayout();
          celebration.trigger(rightX, height * 0.58, [{ x: cx, y: ty }], { label: "\u307E\u3056\u3063\u305F\u3088\uFF01" });
          updateInstruction();
        }
        if (celebrating) {
          const { rightX } = getLayout();
          celebration.update(dt, rightX, height * 0.58);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(4);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage5Flocculation.ts
  var FLOC_PATTERNS = [
    { id: "gentle", label: "\u3075\u3093\u308F\u308A \u3046\u305A" },
    { id: "twin", label: "\u3075\u305F\u3054\u306E \u306A\u304C\u308C" },
    { id: "arc", label: "\u3086\u3063\u304F\u308A \u30AB\u30FC\u30D6" },
    { id: "sparkle", label: "\u304D\u3089\u304D\u3089 \u304B\u305F\u307E\u308A" }
  ];
  var lastFlocPatternIdx = -1;
  function pickFlocPatternIndex() {
    const candidates = FLOC_PATTERNS.map((_, i) => i).filter((i) => i !== lastFlocPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastFlocPatternIdx = chosen;
    return chosen;
  }
  function createStage5Flocculation(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let stirBtn = null;
    let autoBtn = null;
    const patternIdx = pickFlocPatternIndex();
    const pattern = FLOC_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    const sweetMin = 0.28;
    const sweetMax = 0.72;
    let stirPower = 0;
    let paddleAngle = 0;
    let flocGrowth = 0;
    let autoGuideTimer = 0;
    let tooFastWarnCooldown = 0;
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    const celebration = new StageCelebrationFx();
    const flocs = [];
    for (let i = 0; i < 16; i++) {
      flocs.push({
        angle: Math.PI * 2 * i / 16 + Math.random() * 0.25,
        orbitR: 0.22 + i % 4 * 0.17,
        baseSize: 4 + i % 3 * 1.5,
        phase: Math.random() * Math.PI * 2
      });
    }
    const shizukuImg = loadSprite("assets/sprites/shizuku_stage2.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function getLayout() {
      const basinPad = Math.max(24, width * 0.06);
      const rightW = Math.min(180, Math.max(138, width * 0.22));
      const basinW = Math.max(220, width - basinPad * 2 - rightW - 18);
      const basinH = Math.max(190, height - 44);
      const basinX = basinPad;
      const basinY = 22;
      const rightX = basinX + basinW + 18 + rightW / 2;
      return { basinX, basinY, basinW, basinH, rightX, rightW };
    }
    function isSweetSpot() {
      return stirPower >= sweetMin && stirPower <= sweetMax;
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(flocGrowth * 100);
      if (celebrating || completed) {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 \u3088\u3054\u308C\u304C\u304F\u3063\u3064\u304D\u3042\u3063\u3066 ${r("\u5927", "\u304A\u304A")}\u304D\u306A<strong>\u300C\u30D5\u30ED\u30C3\u30AF\u300D</strong>\u304C\u3067\u304D\u305F\u3088\uFF01</span><span>\u30D5\u30ED\u30C3\u30AF\uFF1A<strong>100%</strong></span>`;
      } else if (stirPower > sweetMax) {
        instructionEl.innerHTML = `<span>\u306F\u3084\u3059\u304E\u308B\u3088\uFF01 \u3061\u3087\u3063\u3068\u307E\u3063\u3066\u3001<strong>\u3086\u3063\u304F\u308A</strong>\u30BF\u30C3\u30D7\u3057\u3088\u3046\uFF01</span><span>\u30D5\u30ED\u30C3\u30AF\uFF1A<strong>${pct}%</strong></span>`;
      } else if (isSweetSpot()) {
        instructionEl.innerHTML = `<span>\u3044\u3044\u30EA\u30BA\u30E0\uFF01 \u305D\u306E\u307E\u307E<strong>\u3086\u3063\u304F\u308A</strong>\u304B\u304D\u307E\u305C\u3066 \u30D5\u30ED\u30C3\u30AF\u3092\u5927\u304D\u304F\u305D\u3060\u3066\u3088\u3046\uFF01</span><span>\u30D5\u30ED\u30C3\u30AF\uFF1A<strong>${pct}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>${r("\u6C60", "\u3044\u3051")}\u3084\u30DC\u30BF\u30F3\u3092<strong>\u3086\u3063\u304F\u308A\u30BF\u30C3\u30D7</strong>\u3057\u3066\u3001\u307F\u3069\u308A\u306E\u30BE\u30FC\u30F3\u3067\u30D5\u30ED\u30C3\u30AF\u3092\u3064\u304F\u308D\u3046\uFF01</span><span>\u30D5\u30ED\u30C3\u30AF\uFF1A<strong>${pct}%</strong></span>`;
      }
    }
    function gentleTap() {
      if (celebrating || completed) return;
      stirPower = Math.min(1, stirPower + 0.28);
      if (stirPower > sweetMax) {
        sound.playWrong();
        if (tooFastWarnCooldown <= 0) {
          tooFastWarnCooldown = 2;
          callbacks.showToast(
            `\u306F\u3084\u3059\u304E\u308B\u3068 \u30D5\u30ED\u30C3\u30AF\u304C \u3070\u3089\u3070\u3089\u306B\u306A\u3063\u3061\u3083\u3046\u3088\uFF01 <strong>\u3086\u3063\u304F\u308A</strong>\u30EA\u30BA\u30E0\u3067\u30BF\u30C3\u30D7\u3057\u3088\u3046\uFF01`
          );
        }
      } else {
        sound.playStirSwirl(0.32);
        flocGrowth = Math.min(1, flocGrowth + 0.04);
      }
      updateInstruction();
    }
    function startAutoGuide() {
      if (celebrating || completed) return;
      autoGuideTimer = 2.6;
      stirPower = 0.5;
      sound.playPokoPoko(3, 0.5);
      callbacks.showToast(`\u3086\u3063\u304F\u308A\u30EA\u30BA\u30E0\u306E \u304A\u3066\u307B\u3093\u3060\u3088\uFF01 \u3053\u306E\u306F\u3084\u3055\u3067\u30D5\u30ED\u30C3\u30AF\u304C\u305D\u3060\u3064\u3088\uFF01`, true);
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || celebrating || completed) return;
      getCanvasPointerPos(canvas, ev);
      gentleTap();
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { basinX, basinY, basinW, basinH, rightX, rightW } = getLayout();
      const bg = c.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, "#dff5ff");
      bg.addColorStop(1, "#bce6fb");
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, basinX - 8, basinY - 6, basinW + 16, basinH + 12, 16);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.strokeStyle = "#78909c";
      c.lineWidth = 3;
      c.stroke();
      drawRoundedRect(c, basinX, basinY, basinW, basinH, 10);
      const waterGrad = c.createLinearGradient(0, basinY, 0, basinY + basinH);
      waterGrad.addColorStop(0, "#8ecbe4");
      waterGrad.addColorStop(1, "#5fa8c9");
      c.fillStyle = waterGrad;
      c.fill();
      const cx = basinX + basinW * 0.5;
      const cy = basinY + basinH * 0.52;
      const wheelR = Math.min(basinW * 0.32, basinH * 0.36);
      c.save();
      drawRoundedRect(c, basinX, basinY, basinW, basinH, 10);
      c.clip();
      const rhythmPulse = time * 1.1 % 1;
      c.beginPath();
      c.arc(cx, cy, wheelR * (0.55 + rhythmPulse * 0.55), 0, Math.PI * 2);
      c.strokeStyle = `rgba(255, 255, 255, ${(1 - rhythmPulse) * 0.38})`;
      c.lineWidth = 3;
      c.stroke();
      c.save();
      c.translate(cx, cy);
      c.rotate(paddleAngle);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        c.strokeStyle = "#0277bd";
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(wheelR, 0);
        c.stroke();
        drawRoundedRect(c, wheelR - 14, -14, 18, 28, 6);
        c.fillStyle = isSweetSpot() ? "#66bb6a" : stirPower > sweetMax ? "#ff7043" : "#29b6f6";
        c.fill();
        c.strokeStyle = "#ffffff";
        c.lineWidth = 2;
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, 14, 0, Math.PI * 2);
      c.fillStyle = "#01579b";
      c.fill();
      c.restore();
      const growthScale = 1 + flocGrowth * 2.4;
      const maxOrbit = Math.min(basinW, basinH) * 0.43;
      for (const f of flocs) {
        const fx = cx + Math.cos(f.angle) * f.orbitR * maxOrbit * 1.25;
        const fy = cy + Math.sin(f.angle) * f.orbitR * maxOrbit * 0.92;
        const rad = f.baseSize * growthScale;
        if (isSweetSpot()) {
          c.beginPath();
          c.arc(fx, fy, rad + 4, 0, Math.PI * 2);
          c.fillStyle = "rgba(255, 245, 157, 0.35)";
          c.fill();
        }
        c.fillStyle = "#795548";
        c.strokeStyle = "#4e342e";
        c.lineWidth = 1.8;
        c.beginPath();
        c.arc(fx, fy, rad, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        if (flocGrowth > 0.25) {
          const bumpR = rad * 0.56;
          c.beginPath();
          c.arc(fx - rad * 0.55, fy - rad * 0.28, bumpR, 0, Math.PI * 2);
          c.arc(fx + rad * 0.52, fy + rad * 0.24, bumpR, 0, Math.PI * 2);
          c.fillStyle = "#6d4c41";
          c.fill();
        }
        if (flocGrowth > 0.6) {
          c.beginPath();
          c.arc(fx + rad * 0.2, fy - rad * 0.58, rad * 0.48, 0, Math.PI * 2);
          c.fillStyle = "#8d6e63";
          c.fill();
        }
      }
      drawRoundedRect(c, basinX + 12, basinY + 10, 212, 28, 10);
      c.fillStyle = "rgba(255,255,255,0.92)";
      c.fill();
      c.fillStyle = "#01579b";
      c.font = "bold 13px sans-serif";
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillText(`\u30D5\u30ED\u30C3\u30AF\u306E\u304A\u304A\u304D\u3055\uFF1A${Math.round(flocGrowth * 100)}%`, basinX + 22, basinY + 24);
      c.restore();
      const panelX = rightX - rightW / 2;
      drawRoundedRect(c, panelX, basinY, rightW, basinH, 16);
      c.fillStyle = "rgba(255,255,255,0.95)";
      c.fill();
      c.strokeStyle = isSweetSpot() ? "#43a047" : stirPower > sweetMax ? "#ff7043" : "#0288d1";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#01579b";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u307E\u305C\u308B \u306F\u3084\u3055", rightX, basinY + 20);
      const barW = rightW - 28;
      const barX = panelX + 14;
      const barY = basinY + 34;
      const barH = 22;
      drawRoundedRect(c, barX, barY, barW, barH, 10);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.fillStyle = "#81c784";
      c.fillRect(barX + barW * sweetMin, barY, barW * (sweetMax - sweetMin), barH);
      c.fillStyle = "#ffab91";
      c.fillRect(barX + barW * sweetMax, barY, barW * (1 - sweetMax), barH);
      const needleX = barX + Math.max(4, Math.min(barW - 4, barW * stirPower));
      c.fillStyle = "#01579b";
      c.fillRect(needleX - 3, barY - 4, 6, barH + 8);
      c.font = "bold 11px sans-serif";
      c.fillStyle = isSweetSpot() ? "#2e7d32" : stirPower > sweetMax ? "#d84315" : "#546e7a";
      c.fillText(
        isSweetSpot() ? "\u2605 \u3061\u3087\u3046\u3069\u3044\u3044 \u3086\u3063\u304F\u308A\uFF01" : stirPower > sweetMax ? "\u306F\u3084\u3059\u304E\uFF01 \u307E\u3063\u3066\u306D" : "\u3086\u3063\u304F\u308A\u30BF\u30C3\u30D7\u3057\u3066\u306D",
        rightX,
        barY + 36
      );
      const sy = basinY + basinH * 0.66;
      const sz = Math.min(92, rightW * 0.62);
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuImg, rightX, sy, sz, sz);
      } else {
        drawSpriteFitted(c, shizukuImg, rightX, sy + Math.sin(time * 2.8) * 5, sz, sz);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[5];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 5 / 9</span>
              <span class="pattern-pill">${pattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-stir-btn>\u{1FAE7} \u3086\u3063\u304F\u308A \u304B\u304D\u307E\u305C\u308B</button>
            <button class="btn btn-soft" data-auto-btn>\u{1F4A1} \u3086\u3063\u304F\u308A\u30EA\u30BA\u30E0\uFF08\u304A\u305F\u3059\u3051\uFF09</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        stirBtn = container.querySelector("[data-stir-btn]");
        autoBtn = container.querySelector("[data-auto-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(5);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        stirBtn?.addEventListener("click", gentleTap);
        autoBtn?.addEventListener("click", startAutoGuide);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        if (tooFastWarnCooldown > 0) tooFastWarnCooldown = Math.max(0, tooFastWarnCooldown - dt);
        if (autoGuideTimer > 0 && !celebrating && !completed) {
          autoGuideTimer -= dt;
          stirPower += (0.5 - stirPower) * Math.min(1, dt * 6);
        } else {
          stirPower = Math.max(0, stirPower - dt * 0.24);
        }
        const angSpeed = 0.25 + stirPower * 2.8;
        paddleAngle += angSpeed * dt;
        for (const f of flocs) {
          f.angle += (0.2 + stirPower * 1.4) * dt;
        }
        const prevPct = Math.round(flocGrowth * 100);
        if (!celebrating && !completed) {
          if (isSweetSpot()) {
            flocGrowth = Math.min(1, flocGrowth + dt * 0.17);
            sound.updateAmbienceParams(0.55, 2 + flocGrowth * 0.5);
          } else if (stirPower > sweetMax) {
            flocGrowth = Math.max(0, flocGrowth - dt * 0.05);
          }
          if (Math.round(flocGrowth * 100) !== prevPct) {
            if (Math.round(flocGrowth * 100) % 25 === 0 && flocGrowth > 0.1) {
              sound.playBubble(1 + flocGrowth * 0.4, 0.12);
            }
            updateInstruction();
          }
          if (flocGrowth >= 1) {
            celebrating = true;
            celebrateTimer = 0;
            const { basinX, basinY, basinW, basinH, rightX } = getLayout();
            celebration.trigger(
              rightX,
              basinY + basinH * 0.66,
              [{ x: basinX + basinW * 0.5, y: basinY + basinH * 0.52 }],
              { label: "\u304A\u304A\u304D\u306A\u30D5\u30ED\u30C3\u30AF\uFF01" }
            );
            updateInstruction();
          }
        }
        if (celebrating) {
          const { basinY, basinH, rightX } = getLayout();
          celebration.update(dt, rightX, basinY + basinH * 0.66);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(5);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage6Sedimentation.ts
  var DRIFT_PATTERNS = [
    { id: "wave", label: "\u3086\u3089\u3086\u3089 \u306A\u307F" },
    { id: "swirl", label: "\u304F\u308B\u304F\u308B \u3046\u305A" },
    { id: "clusters", label: "\u3075\u305F\u3064\u306E \u304F\u3082" },
    { id: "scatter", label: "\u3075\u308F\u3075\u308F \u30E9\u30F3\u30C0\u30E0" }
  ];
  var lastSedimentPatternIdx = -1;
  function pickSedimentPatternIndex() {
    const candidates = DRIFT_PATTERNS.map((_, i) => i).filter((i) => i !== lastSedimentPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastSedimentPatternIdx = chosen;
    return chosen;
  }
  function createStage6Sedimentation(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let calmBtn = null;
    const patternIdx = pickSedimentPatternIndex();
    const driftPattern = DRIFT_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    let poolCalmed = false;
    let settledCount = 0;
    const totalParticles = 16 + Math.floor(Math.random() * 5);
    let celebrating = false;
    let completed = false;
    let clearDelay = 0;
    let disturb = 0;
    let lastDisturbToastAt = -10;
    const celebration = new StageCelebrationFx();
    const particles = [];
    const ripples = [];
    const swirlDir = Math.random() < 0.5 ? 1 : -1;
    const cluster1 = { x: 0.2 + Math.random() * 0.1, y: 0.25 + Math.random() * 0.15 };
    const cluster2 = { x: 0.56 + Math.random() * 0.12, y: 0.42 + Math.random() * 0.18 };
    function makeParticle(base) {
      const sizeTier = 9 + Math.floor(Math.random() * 9);
      const sizeNorm = (sizeTier - 9) / 8;
      return {
        x: 0.4,
        y: 0.4,
        vx: 0,
        vy: 0,
        radius: sizeTier,
        state: "floating",
        clumpSize: 1,
        phase: Math.random() * Math.PI * 2,
        sinkDelay: 0.3 + (1 - sizeNorm) * 1.4 + Math.random() * 0.5,
        sinkSpeed: 0.05 + sizeNorm * 0.1,
        ...base
      };
    }
    for (let i = 0; i < totalParticles; i++) {
      if (driftPattern.id === "swirl") {
        const orbitAngle = Math.PI * 2 * i / totalParticles + (Math.random() - 0.5) * 0.3;
        const orbitRx = 0.08 + Math.random() * 0.24;
        const orbitRy = 0.08 + Math.random() * 0.2;
        const orbitSpeed = (0.28 + Math.random() * 0.22) * swirlDir;
        const cx = 0.42;
        const cy = 0.4;
        particles.push(
          makeParticle({
            x: Math.max(0.08, Math.min(0.76, cx + Math.cos(orbitAngle) * orbitRx)),
            y: Math.max(0.12, Math.min(0.68, cy + Math.sin(orbitAngle) * orbitRy)),
            orbitAngle,
            orbitRx,
            orbitRy,
            orbitSpeed
          })
        );
      } else if (driftPattern.id === "clusters") {
        const center = i % 2 === 0 ? cluster1 : cluster2;
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 0.13;
        particles.push(
          makeParticle({
            x: Math.max(0.08, Math.min(0.76, center.x + Math.cos(angle) * dist)),
            y: Math.max(0.12, Math.min(0.68, center.y + Math.sin(angle) * dist)),
            vx: (Math.random() - 0.5) * 0.06,
            vy: (Math.random() - 0.5) * 0.04
          })
        );
      } else if (driftPattern.id === "wave") {
        const cols = Math.ceil(totalParticles / 3);
        const col = i % cols;
        const row = Math.floor(i / cols);
        particles.push(
          makeParticle({
            x: Math.max(0.08, Math.min(0.75, 0.1 + col / Math.max(1, cols - 1) * 0.62 + (Math.random() - 0.5) * 0.06)),
            y: Math.max(0.12, Math.min(0.66, 0.18 + row * 0.2 + (Math.random() - 0.5) * 0.06)),
            vx: (0.025 + Math.random() * 0.03) * (row % 2 === 0 ? 1 : -1),
            vy: (Math.random() - 0.5) * 0.02
          })
        );
      } else {
        particles.push(
          makeParticle({
            x: 0.09 + Math.random() * 0.67,
            y: 0.12 + Math.random() * 0.56,
            vx: (Math.random() - 0.5) * 0.11,
            vy: (Math.random() - 0.5) * 0.075
          })
        );
      }
    }
    const shizukuMuddy = loadSprite("assets/sprites/shizuku_stage2.png");
    const shizukuBrighter = loadSprite("assets/sprites/shizuku_stage3.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function getPoolRect() {
      const padX = Math.max(28, width * 0.07);
      const topY = 58;
      const poolW = width - padX * 2;
      const poolH = Math.max(180, height - topY - 22);
      return { x: padX, y: topY, w: poolW, h: poolH };
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(settledCount / totalParticles * 100);
      if (!poolCalmed) {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D71\uFF1A<strong>\u300C${r("\u6C60", "\u3044\u3051")}\u3092\u3057\u305A\u304B\u306B\u3059\u308B\u300D</strong>\u3092\u304A\u3057\u3066\u3001\u3067\u304D\u305F\u30D5\u30ED\u30C3\u30AF\u304C\u3057\u305A\u307F\u3084\u3059\u3044\u3088\u3046\u306B\u3057\u3088\u3046\uFF01</span><span>\u304D\u308C\u3044${r("\u5EA6", "\u3069")}\uFF1A0%</span>`;
      } else if (settledCount < totalParticles) {
        const stirNote = disturb > 0.25 ? ` <span style="color:#e65100;">\uFF08\u3086\u308C\u3066\u3044\u308B\u3088\u2026\u3057\u305A\u304B\u306B \u307E\u3063\u3066\u307F\u3088\u3046\uFF09</span>` : "";
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D72\uFF1A\u30D5\u30ED\u30C3\u30AF\u304C<strong>\u3086\u3063\u304F\u308A</strong>\u3057\u305A\u3093\u3067\u3044\u308B\u3088\u3002${r("\u5927", "\u304A\u304A")}\u304D\u306A\u30D5\u30ED\u30C3\u30AF\u307B\u3069 \u306F\u3084\u3044\u3088\u3002\u3057\u305A\u304B\u306B\u898B\u307E\u3082\u308D\u3046\uFF01${stirNote}</span><span>\u304D\u308C\u3044${r("\u5EA6", "\u3069")}\uFF1A<strong>${pct}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 \u30D5\u30ED\u30C3\u30AF\u304C${r("\u5E95", "\u305D\u3053")}\u306B\u3057\u305A\u3093\u3067\u3001${r("\u4E0A", "\u3046\u3048")}\u306E\u307B\u3046\u306B\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u306E\u3053\u3063\u305F\u3088\uFF01</span><span>\u304D\u308C\u3044${r("\u5EA6", "\u3069")}\uFF1A<strong>100%</strong></span>`;
      }
      if (calmBtn) calmBtn.style.display = poolCalmed ? "none" : "inline-flex";
    }
    function calmPool() {
      if (poolCalmed) return;
      poolCalmed = true;
      sound.playWaterSplash(0.85);
      sound.playPokoPoko(3, 0.42);
      sound.updateAmbienceParams(0.65, 2.2);
      const pool = getPoolRect();
      for (let i = 0; i < 6; i++) {
        ripples.push({
          x: pool.x + pool.w * (0.15 + i * 0.14),
          y: pool.y + 24,
          r: 6,
          alpha: 1
        });
      }
      callbacks.showToast(`${r("\u6C60", "\u3044\u3051")}\u304C\u3057\u305A\u304B\u306B\u306A\u3063\u305F\u3088\uFF01 \u30D5\u30ED\u30C3\u30AF\u304C\u3086\u3063\u304F\u308A\u3057\u305A\u3093\u3067\u3044\u304F\u3088\u3002\u3057\u305A\u304B\u306B\u898B\u307E\u3082\u308D\u3046\uFF01`, true);
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      if (!poolCalmed) {
        calmPool();
        return;
      }
      ripples.push({ x, y, r: 10, alpha: 1 });
      disturb = Math.min(1, disturb + 0.3);
      sound.playBubble(0.92, 0.13);
      if (time - lastDisturbToastAt > 5 && settledCount < totalParticles) {
        lastDisturbToastAt = time;
        callbacks.showToast(`\u3086\u3089\u3059\u3068\u3057\u305A\u307F\u306B\u304F\u304F\u306A\u308B\u3088\u3002\u3057\u305A\u304B\u306B\u898B\u307E\u3082\u3063\u3066\u307F\u3088\u3046\uFF01`);
      }
    }
    function lerpColor(a, b, t) {
      const rCh = Math.round(a[0] + (b[0] - a[0]) * t);
      const gCh = Math.round(a[1] + (b[1] - a[1]) * t);
      const bCh = Math.round(a[2] + (b[2] - a[2]) * t);
      return `rgb(${rCh}, ${gCh}, ${bCh})`;
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const pool = getPoolRect();
      const clarity = settledCount / totalParticles;
      const bgGrad = c.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#dff5ff");
      bgGrad.addColorStop(1, "#bce6fb");
      c.fillStyle = bgGrad;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, pool.x - 10, pool.y - 8, pool.w + 20, pool.h + 18, 16);
      c.fillStyle = "#cfd8dc";
      c.fill();
      c.strokeStyle = "#78909c";
      c.lineWidth = 3;
      c.stroke();
      const topWater = lerpColor([168, 140, 104], [140, 214, 248], clarity);
      const botWater = lerpColor([124, 96, 65], [90, 178, 224], clarity);
      const waterGrad = c.createLinearGradient(0, pool.y, 0, pool.y + pool.h);
      waterGrad.addColorStop(0, topWater);
      waterGrad.addColorStop(1, botWater);
      drawRoundedRect(c, pool.x, pool.y, pool.w, pool.h, 10);
      c.fillStyle = waterGrad;
      c.fill();
      const mudHeight = 12 + clarity * Math.min(44, pool.h * 0.22);
      c.save();
      drawRoundedRect(c, pool.x, pool.y, pool.w, pool.h, 10);
      c.clip();
      c.fillStyle = "#795548";
      c.beginPath();
      c.moveTo(pool.x, pool.y + pool.h);
      for (let x = 0; x <= pool.w; x += 24) {
        const wave = Math.sin(x * 0.03) * 4;
        c.lineTo(pool.x + x, pool.y + pool.h - mudHeight + wave);
      }
      c.lineTo(pool.x + pool.w, pool.y + pool.h);
      c.closePath();
      c.fill();
      if (clarity > 0.15) {
        c.fillStyle = "rgba(255,248,225,0.92)";
        c.font = "bold 14px sans-serif";
        c.textAlign = "center";
        c.fillText("\u3057\u305A\u3093\u3060 \u3069\u308D\uFF08\u306B\u3054\u308A\uFF09", pool.x + pool.w / 2, pool.y + pool.h - 10);
      }
      const shizukuImg = clarity >= 0.65 || celebrating ? shizukuBrighter : shizukuMuddy;
      const sz = Math.min(86, pool.h * 0.36);
      const sx = pool.x + pool.w * 0.84;
      const sy = pool.y + pool.h * 0.36;
      if (!celebrating) {
        drawSpriteFitted(c, shizukuImg, sx, sy + Math.sin(time * 2.6) * 6, sz, sz);
      }
      for (const p of particles) {
        const px = pool.x + p.x * pool.w;
        const py = pool.y + p.y * pool.h;
        const rad = p.radius * p.clumpSize;
        c.beginPath();
        c.arc(px, py, rad, 0, Math.PI * 2);
        c.fillStyle = p.state === "settled" ? "#5d4037" : p.state === "sinking" ? "#6d4c41" : "#8d6e63";
        c.fill();
        c.strokeStyle = "#4e342e";
        c.lineWidth = 2;
        c.stroke();
        if (p.state === "sinking" || p.state === "settled") {
          c.beginPath();
          c.arc(px - rad * 0.45, py - rad * 0.25, rad * 0.45, 0, Math.PI * 2);
          c.arc(px + rad * 0.45, py + rad * 0.2, rad * 0.42, 0, Math.PI * 2);
          c.fillStyle = "#5d4037";
          c.fill();
        }
      }
      for (const rip of ripples) {
        c.beginPath();
        c.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
        c.strokeStyle = `rgba(255, 255, 255, ${rip.alpha})`;
        c.lineWidth = 3;
        c.stroke();
      }
      c.restore();
      const nozzleX = pool.x + pool.w * 0.5;
      drawRoundedRect(c, nozzleX - 96, 8, 192, 40, 12);
      c.fillStyle = poolCalmed ? "#43a047" : "#ff9800";
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.font = "bold 14px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(poolCalmed ? "\u3057\u305A\u304B\u306B \u3057\u305A\u3081\u3066\u3044\u308B\u3088\uFF01" : "\u3044\u3051\u3092 \u3057\u305A\u304B\u306B\u3057\u3088\u3046", nozzleX, 28);
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuBrighter, sx, sy, sz, sz);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[6];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 6 / 9</span>
              <span class="pattern-pill">${driftPattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-calm-btn>\u2460 ${r("\u6C60", "\u3044\u3051")}\u3092\u3057\u305A\u304B\u306B\u3059\u308B</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        calmBtn = container.querySelector("[data-calm-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(6);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        calmBtn?.addEventListener("click", calmPool);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        disturb = Math.max(0, disturb - dt * 0.12);
        let newSettled = 0;
        let settledThisFrame = 0;
        const sinkMult = 1 - 0.55 * disturb;
        for (const p of particles) {
          if (p.state === "floating") {
            if (poolCalmed) {
              p.sinkDelay -= dt;
              p.vx *= Math.max(0, 1 - dt * 1.6);
              p.vy *= Math.max(0, 1 - dt * 1.6);
              if (p.sinkDelay <= 0) {
                p.state = "sinking";
                p.clumpSize = 1.45;
                p.vx = 0;
                p.vy = p.sinkSpeed;
              }
            }
            if (driftPattern.id === "swirl" && p.orbitAngle !== void 0 && p.orbitRx && p.orbitRy && p.orbitSpeed) {
              p.orbitAngle += p.orbitSpeed * dt * (poolCalmed ? 0.25 : 1);
              p.x = Math.max(0.07, Math.min(0.77, 0.42 + Math.cos(p.orbitAngle) * p.orbitRx));
              p.y = Math.max(0.11, Math.min(0.69, 0.4 + Math.sin(p.orbitAngle) * p.orbitRy));
            } else if (driftPattern.id === "wave") {
              p.x += p.vx * dt;
              p.y += (p.vy + Math.sin(time * 2.2 + p.phase) * 0.032) * dt;
              if (p.x < 0.07 || p.x > 0.77) p.vx *= -1;
              if (p.y < 0.1 || p.y > 0.7) {
                p.y = Math.max(0.1, Math.min(0.7, p.y));
                p.vy *= -1;
              }
            } else {
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              if (p.x < 0.07 || p.x > 0.78) p.vx *= -1;
              if (p.y < 0.1 || p.y > 0.7) p.vy *= -1;
            }
          } else if (p.state === "sinking") {
            p.y += p.vy * sinkMult * dt;
            p.vy += 0.02 * dt;
            if (p.y >= 0.88) {
              p.y = 0.88 + Math.random() * 0.04;
              p.state = "settled";
              settledThisFrame++;
            }
          }
          if (p.state === "settled") newSettled++;
        }
        if (newSettled !== settledCount) {
          settledCount = newSettled;
          const clarity = settledCount / totalParticles;
          sound.updateAmbienceParams(0.65 + clarity * 0.25, 2 + clarity * 1.2);
          if (settledThisFrame > 0) {
            sound.playBubble(1.05 + clarity * 0.45, 0.12);
            if (settledCount % 3 === 0 || settledCount >= totalParticles) {
              sound.playSparkle();
            }
          }
          updateInstruction();
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
          ripples[i].r += dt * 70;
          ripples[i].alpha -= dt * 1.6;
          if (ripples[i].alpha <= 0) ripples.splice(i, 1);
        }
        if (settledCount >= totalParticles && !celebrating) {
          celebrating = true;
          clearDelay = 0;
          const pool = getPoolRect();
          const sx = pool.x + pool.w * 0.84;
          const sy = pool.y + pool.h * 0.36;
          celebration.trigger(
            sx,
            sy,
            [
              { x: pool.x + pool.w * 0.32, y: pool.y + pool.h * 0.44 },
              { x: pool.x + pool.w * 0.58, y: pool.y + pool.h * 0.38 }
            ],
            { label: "\u30D4\u30AB\u30D4\u30AB\uFF01" }
          );
        }
        if (celebrating) {
          const pool = getPoolRect();
          celebration.update(dt, pool.x + pool.w * 0.84, pool.y + pool.h * 0.36);
          if (!completed) {
            clearDelay += dt;
            if (clearDelay >= 1.25) {
              completed = true;
              callbacks.onComplete(6);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage7Filtration.ts
  var FLOW_SPEEDS = {
    slow: { label: "\u3086\u3063\u304F\u308A", dropSpeed: 0.12, trapRate: 2.6, spawnGap: 0.34 },
    normal: { label: "\u3075\u3064\u3046", dropSpeed: 0.2, trapRate: 1.4, spawnGap: 0.24 },
    fast: { label: "\u306F\u3084\u304F", dropSpeed: 0.32, trapRate: 0.65, spawnGap: 0.17 }
  };
  var FILTER_PATTERNS = [
    { id: "few", label: "\u3088\u3054\u308C \u3059\u304F\u306A\u3081", dirtTotal: 16, requiredTrapped: 11 },
    { id: "normal", label: "\u3088\u3054\u308C \u3075\u3064\u3046", dirtTotal: 18, requiredTrapped: 12 },
    { id: "many", label: "\u3088\u3054\u308C \u304A\u304A\u3081", dirtTotal: 20, requiredTrapped: 14 },
    { id: "plenty", label: "\u3088\u3054\u308C \u305F\u3063\u3077\u308A", dirtTotal: 22, requiredTrapped: 15 }
  ];
  var lastFiltrationPatternIdx = -1;
  function pickFiltrationPatternIndex() {
    const candidates = FILTER_PATTERNS.map((_, i) => i).filter((i) => i !== lastFiltrationPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastFiltrationPatternIdx = chosen;
    return chosen;
  }
  var CLEAN_DROPS_NEEDED = 36;
  function createStage7Filtration(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let controlsBar = null;
    const patternIdx = pickFiltrationPatternIndex();
    const filterPattern = FILTER_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    let phase = "ready";
    let flowSpeed = "slow";
    let cleanFill = 0;
    let trappedCount = 0;
    let missedCount = 0;
    let dirtSpawned = 0;
    let dirtResolved = 0;
    let dirtTotal = filterPattern.dirtTotal;
    let outletDirection = "drain";
    let celebrating = false;
    let celebrateTimer = 0;
    let completed = false;
    const celebration = new StageCelebrationFx();
    const sparkles = [];
    const cleanDrops = [];
    const dirt = [];
    const passedDots = [];
    let dropSpawnTimer = 0;
    let dirtSpawnTimer = 0.6;
    const shizukuBefore = loadSprite("assets/sprites/shizuku_stage1.png");
    const shizukuAfter = loadSprite("assets/sprites/shizuku_stage2.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function getLayout() {
      const isNarrow = width < 580;
      const valveW = isNarrow ? Math.min(180, width * 0.34) : Math.min(240, Math.max(195, width * 0.27));
      const gap = isNarrow ? 16 : 28;
      const tankW = Math.min(540, Math.max(220, width - valveW - gap - 32));
      const tankH = Math.max(210, height - 38);
      const totalW = tankW + gap + valveW;
      const tankX = Math.max(14, (width - totalW) / 2);
      const tankY = 19;
      const pipeY = tankY + tankH * 0.9;
      const valveH = 74;
      const valveRect = {
        x: tankX + tankW + gap,
        y: Math.min(tankY + tankH - valveH, pipeY - valveH / 2),
        w: valveW,
        h: valveH
      };
      return { tankX, tankY, tankW, tankH, valveRect };
    }
    function spawnSparkles(x, y, color = "#ffeb3b", count = 10) {
      for (let i = 0; i < count; i++) {
        const ang = Math.PI * 2 * i / count + Math.random() * 0.3;
        const spd = 40 + Math.random() * 65;
        sparkles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.65,
          color
        });
      }
    }
    function renderControls() {
      if (!controlsBar) return;
      if (phase === "ready") {
        controlsBar.innerHTML = `
        <button class="btn btn-gold" data-act="pour">\u2460 ${r("\u7802", "\u3059\u306A")}\u306E\u30D5\u30A3\u30EB\u30BF\u30FC\u306B${r("\u6C34", "\u307F\u305A")}\u3092${r("\u6D41", "\u306A\u304C")}\u3059</button>
      `;
        controlsBar.querySelector('[data-act="pour"]')?.addEventListener("click", startPour);
      } else if (phase === "filtering") {
        const speedBtn = (key, label) => `<button class="btn ${flowSpeed === key ? "btn-primary" : "btn-soft"}" data-speed="${key}">${label}</button>`;
        controlsBar.innerHTML = `
        <span style="font-weight:800;color:#01579b;font-size:14px;">${r("\u6D41", "\u306A\u304C")}\u3059 \u306F\u3084\u3055\uFF1A</span>
        ${speedBtn("slow", "\u{1F422} \u3086\u3063\u304F\u308A")}
        ${speedBtn("normal", "\u{1F6B6} \u3075\u3064\u3046")}
        ${speedBtn("fast", "\u{1F4A8} \u306F\u3084\u304F")}
      `;
        controlsBar.querySelectorAll("[data-speed]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const next = btn.dataset.speed;
            if (next !== flowSpeed) {
              flowSpeed = next;
              sound.playBubble(1 + (next === "fast" ? 0.2 : 0), 0.13);
              renderControls();
            }
          });
        });
      } else {
        controlsBar.innerHTML = `
        <button class="btn btn-soft" data-act="switch">\u2461 ${r("\u51FA\u53E3", "\u3067\u3050\u3061")}\u30D1\u30A4\u30D7\u306E\u3080\u304D\u3092\u304B\u3048\u308B</button>
        <button class="btn ${outletDirection === "next" ? "btn-gold" : "btn-primary"}" data-act="send">\u2462 \u3064\u304E\u306E${r("\u8A2D\u5099", "\u305B\u3064\u3073")}\u3078\u304A\u304F\u308B\uFF01</button>
      `;
        controlsBar.querySelector('[data-act="switch"]')?.addEventListener("click", toggleValve);
        controlsBar.querySelector('[data-act="send"]')?.addEventListener("click", trySendWater);
      }
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const pct = Math.round(cleanFill * 100);
      if (phase === "ready") {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D71\uFF1A<strong>\u300C${r("\u6C34", "\u307F\u305A")}\u3092${r("\u6D41", "\u306A\u304C")}\u3059\u300D</strong>\u3092\u304A\u3057\u3066\u3001${r("\u7802", "\u3059\u306A")}\u3068${r("\u7802\u5229", "\u3058\u3083\u308A")}\u306E\u30D5\u30A3\u30EB\u30BF\u30FC\u3092${r("\u901A", "\u3068\u304A")}\u3057\u3066\u307F\u3088\u3046\uFF01</span>`;
      } else if (phase === "filtering") {
        const speedHint = flowSpeed === "slow" ? "\u3086\u3063\u304F\u308A\u6D41\u3059\u3068 \u3088\u3054\u308C\u304C \u3059\u306A\u306B \u3064\u304B\u307E\u308A\u3084\u3059\u3044\u3088\uFF01" : flowSpeed === "fast" ? "\u306F\u3084\u304F\u6D41\u3059\u3068 \u304D\u308C\u3044\u306A\u6C34\u306F \u305F\u307E\u308B\u3051\u3069\u3001\u3088\u3054\u308C\u304C \u3059\u308A\u306C\u3051\u3084\u3059\u3044\u3088\uFF01" : "\u3075\u3064\u3046\u306E\u306F\u3084\u3055\u3067 \u6D41\u308C\u3066\u3044\u308B\u3088\uFF01";
        instructionEl.innerHTML = `<span>${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u304C \u3088\u3054\u308C\u3092 \u3064\u304B\u307E\u3048\u3066\u3044\u308B\u3088\u3002${speedHint}</span><span>\u3064\u304B\u307E\u3048\u305F\uFF1A<strong>${trappedCount}/${filterPattern.requiredTrapped}</strong> \u30FB \u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\uFF1A<strong>${pct}%</strong></span>`;
      } else if (outletDirection !== "next") {
        instructionEl.innerHTML = `<span>\u30B9\u30C6\u30C3\u30D72\uFF1A${r("\u53F3", "\u307F\u304E")}\u306E<strong>\u300C${r("\u51FA\u53E3", "\u3067\u3050\u3061")}\u30D1\u30A4\u30D7\u300D</strong>\u3092\u30BF\u30C3\u30D7\u3057\u3066\u3001${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u306E\u307B\u3046\u3078\u3080\u304D\u3092\u304B\u3048\u3088\u3046\uFF01</span><span>\u308D${r("\u904E", "\u304B")}\uFF1A<strong>100%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u3058\u3085\u3093\u3073OK\uFF01 <strong>\u300C\u3064\u304E\u306E${r("\u8A2D\u5099", "\u305B\u3064\u3073")}\u3078\u304A\u304F\u308B\uFF01\u300D</strong>\u3092\u304A\u305D\u3046\uFF01</span><span>\u308D${r("\u904E", "\u304B")}\uFF1A<strong>100%</strong></span>`;
      }
    }
    function startPour() {
      if (phase !== "ready") return;
      phase = "filtering";
      cleanFill = 0;
      trappedCount = 0;
      missedCount = 0;
      dirtSpawned = 0;
      dirtResolved = 0;
      cleanDrops.length = 0;
      dirt.length = 0;
      passedDots.length = 0;
      dropSpawnTimer = 0.2;
      dirtSpawnTimer = 0.6;
      sound.playSandFilterPour();
      sound.updateAmbienceParams(0.88, 1.5);
      callbacks.showToast(
        `${r("\u6C34", "\u307F\u305A")}\u304C${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u3092\u3068\u304A\u3063\u3066\u3044\u308B\u3088\uFF01 \u3088\u3054\u308C\u304C\u3059\u306A\u306B\u3064\u304B\u307E\u308B\u306E\u3092 \u3088\u304F\u898B\u3066\u307F\u3088\u3046\uFF01`,
        true
      );
      renderControls();
      updateInstruction();
    }
    function toggleValve() {
      if (celebrating || completed) return;
      if (phase === "ready") {
        startPour();
        return;
      }
      if (phase !== "valve") return;
      outletDirection = outletDirection === "drain" ? "next" : "drain";
      sound.playPipeClick(true);
      if (outletDirection === "next") {
        sound.playWaterFlow(0.48, 0.88);
        sound.playSparkle();
        callbacks.showToast(`${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u306E\u307B\u3046\u3078\u30D1\u30A4\u30D7\u304C\u3064\u306A\u304C\u3063\u305F\u3088\uFF01`, true);
      }
      renderControls();
      updateInstruction();
    }
    function trySendWater() {
      if (completed || celebrating || phase !== "valve") return;
      if (outletDirection !== "next") {
        sound.playWrong();
        callbacks.showToast(
          `\u3061\u304C\u3046\u3088\uFF01 \u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092\u300C${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u300D\u3078\u304A\u304F\u308D\u3046\u3002\u3082\u3046\u3044\u3061\u3069\u30D1\u30A4\u30D7\u306E\u3080\u304D\u3092\u304B\u3048\u3066\u307F\u3088\u3046\uFF01`
        );
        return;
      }
      celebrating = true;
      celebrateTimer = 0;
      const { tankX, tankY, tankW, tankH, valveRect } = getLayout();
      const rightCenterX = valveRect.x + valveRect.w / 2;
      const meterY = tankY + 12;
      const syBase = meterY + 56 + (valveRect.y - (meterY + 56)) * 0.5;
      celebration.trigger(
        rightCenterX,
        syBase,
        [
          { x: valveRect.x + valveRect.w * 0.5, y: valveRect.y + valveRect.h * 0.5 },
          { x: tankX + tankW * 0.5, y: tankY + tankH * 0.88 }
        ],
        { label: "\u30AD\u30E9\u30AD\u30E9\uFF01" }
      );
      sound.playWaterFlow(0.65, 0.95);
      if (instructionEl) {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 \u3059\u304D\u3068\u304A\u3063\u305F\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u3092${r("\u6D88\u6BD2\u8A2D\u5099", "\u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073")}\u3078\u304A\u304F\u3063\u305F\u3088\uFF01</span><span>\u308D${r("\u904E", "\u304B")}\uFF1A<strong>100%</strong></span>`;
      }
    }
    function handlePointerDown(ev) {
      if (!canvas || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      const { tankX, tankY, tankW, tankH, valveRect } = getLayout();
      if (phase === "ready" && x >= tankX && x <= tankX + tankW && y >= tankY && y <= tankY + tankH) {
        startPour();
        return;
      }
      if (phase === "valve" && x >= valveRect.x - 12 && x <= valveRect.x + valveRect.w + 12 && y >= valveRect.y - 24 && y <= valveRect.y + valveRect.h + 24) {
        toggleValve();
      }
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { tankX, tankY, tankW, tankH, valveRect } = getLayout();
      c.fillStyle = "#e3f5ff";
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, tankX - 8, tankY - 6, tankW + 16, tankH + 12, 16);
      c.fillStyle = "#b0bec5";
      c.fill();
      c.strokeStyle = "#607d8b";
      c.lineWidth = 3;
      c.stroke();
      const ySand = tankY + tankH * 0.24;
      const yGravel = tankY + tankH * 0.54;
      const yClean = tankY + tankH * 0.78;
      c.fillStyle = phase !== "ready" ? "#b6d5e0" : "#d8e9f0";
      c.fillRect(tankX, tankY, tankW, ySand - tankY);
      c.fillStyle = "#f3d9a4";
      c.fillRect(tankX, ySand, tankW, yGravel - ySand);
      c.fillStyle = "#d4b072";
      for (let i = 0; i < 60; i++) {
        const sx = tankX + i * 53 % Math.max(10, Math.floor(tankW - 12)) + 6;
        const sy = ySand + i * 29 % Math.max(10, Math.floor(yGravel - ySand - 8)) + 4;
        c.fillRect(sx, sy, 3, 3);
      }
      c.fillStyle = "#b8b2a6";
      c.fillRect(tankX, yGravel, tankW, yClean - yGravel);
      for (let i = 0; i < 24; i++) {
        const gx = tankX + 14 + i * 41 % Math.max(20, Math.floor(tankW - 28));
        const gy = yGravel + 10 + i * 19 % Math.max(12, Math.floor(yClean - yGravel - 20));
        c.beginPath();
        c.ellipse(gx, gy, 9, 6, i % 3 * 0.5, 0, Math.PI * 2);
        c.fillStyle = i % 2 === 0 ? "#9e978b" : "#ccc5b9";
        c.fill();
      }
      const cleanH = (tankY + tankH - yClean) * cleanFill;
      if (cleanFill > 0) {
        c.fillStyle = "rgba(79, 195, 247, 0.85)";
        c.fillRect(tankX, tankY + tankH - cleanH, tankW, cleanH);
      } else {
        c.fillStyle = "rgba(79, 195, 247, 0.16)";
        c.fillRect(tankX, yClean, tankW, tankY + tankH - yClean);
      }
      for (const d of passedDots) {
        c.beginPath();
        c.arc(tankX + d.x * tankW, tankY + tankH - 8 - d.y * 10, 4, 0, Math.PI * 2);
        c.fillStyle = "#795548";
        c.fill();
      }
      for (const d of dirt) {
        if (d.state !== "trapped") continue;
        c.beginPath();
        c.arc(tankX + d.trapX * tankW, ySand + d.trapY * (yGravel - ySand), 4.5, 0, Math.PI * 2);
        c.fillStyle = "#5d4037";
        c.fill();
        c.beginPath();
        c.arc(tankX + d.trapX * tankW, ySand + d.trapY * (yGravel - ySand), 7, 0, Math.PI * 2);
        c.strokeStyle = "rgba(93, 64, 55, 0.4)";
        c.lineWidth = 1.5;
        c.stroke();
      }
      if (phase !== "ready") {
        for (const drop of cleanDrops) {
          const dx = tankX + drop.x * tankW;
          const dy = tankY + drop.y * tankH;
          const isClean = drop.y > 0.54;
          c.beginPath();
          c.arc(dx, dy, isClean ? 5 : 4, 0, Math.PI * 2);
          c.fillStyle = isClean ? "#29b6f6" : "#90a4ae";
          c.fill();
        }
        for (const d of dirt) {
          if (d.state !== "falling") continue;
          const dx = tankX + d.x * tankW;
          const dy = tankY + d.y * tankH;
          c.beginPath();
          c.arc(dx, dy, 5, 0, Math.PI * 2);
          c.fillStyle = "#795548";
          c.fill();
          c.strokeStyle = "#4e342e";
          c.lineWidth = 1.5;
          c.stroke();
        }
      }
      const labels = [
        ["\u306B\u3054\u3063\u305F\u6C34", tankY + (ySand - tankY) / 2, "#455a64"],
        ["\u7802\uFF08\u3059\u306A\uFF09\u306E\u5C64", ySand + (yGravel - ySand) / 2, "#6d4c41"],
        ["\u7802\u5229\uFF08\u3058\u3083\u308A\uFF09\u306E\u5C64", yGravel + (yClean - yGravel) / 2, "#4e342e"],
        ["\u304D\u308C\u3044\u306A\u6C34", yClean + (tankY + tankH - yClean) / 2, "#01579b"]
      ];
      for (const [text, ly, color] of labels) {
        const pw = 148;
        const ph = 24;
        drawRoundedRect(c, tankX + 6, ly - ph / 2, pw, ph, 8);
        c.fillStyle = "rgba(255,255,255,0.9)";
        c.fill();
        c.fillStyle = color;
        c.font = "bold 12px sans-serif";
        c.textAlign = "left";
        c.textBaseline = "middle";
        c.fillText(text, tankX + 12, ly);
      }
      for (const sp of sparkles) {
        c.save();
        c.globalAlpha = Math.max(0, sp.life / 0.65);
        c.fillStyle = sp.color;
        c.beginPath();
        c.arc(sp.x, sp.y, 4.5, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      const pipeY = yClean + (tankY + tankH - yClean) * 0.5;
      c.strokeStyle = "#546e7a";
      c.lineWidth = 22;
      c.beginPath();
      c.moveTo(tankX + tankW, pipeY);
      c.lineTo(valveRect.x + 12, pipeY);
      c.stroke();
      c.strokeStyle = phase === "valve" ? "#29b6f6" : "#cfd8dc";
      c.lineWidth = 14;
      c.stroke();
      const rightCenterX = valveRect.x + valveRect.w / 2;
      const meterW = valveRect.w - 16;
      const meterX = valveRect.x + 8;
      const meterY = tankY + 12;
      drawRoundedRect(c, meterX, meterY, meterW, 56, 12);
      c.fillStyle = "rgba(255, 255, 255, 0.94)";
      c.fill();
      c.strokeStyle = phase === "valve" ? "#43a047" : "#0288d1";
      c.lineWidth = 2.5;
      c.stroke();
      const meterLabel = phase === "valve" ? "\u308D\u304B \u304B\u3093\u308A\u3087\u3046\uFF01 100%" : `\u304D\u308C\u3044\u306A\u6C34 ${Math.round(cleanFill * 100)}% \u30FB \u3088\u3054\u308C ${trappedCount}/${filterPattern.requiredTrapped}`;
      c.fillStyle = "#01579b";
      c.font = "bold 12px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(meterLabel, rightCenterX, meterY + 17);
      const barX = meterX + 12;
      const barY = meterY + 32;
      const barW = meterW - 24;
      drawRoundedRect(c, barX, barY, barW, 14, 7);
      c.fillStyle = "#e1f5fe";
      c.fill();
      if (cleanFill > 0) {
        drawRoundedRect(c, barX, barY, Math.max(12, barW * cleanFill), 14, 7);
        c.fillStyle = phase === "valve" ? "#43a047" : "#29b6f6";
        c.fill();
      }
      const shizukuImg = phase === "valve" || celebrating ? shizukuAfter : shizukuBefore;
      const syBase = meterY + 56 + (valveRect.y - (meterY + 56)) * 0.5;
      const maxS = Math.min(84, Math.max(46, valveRect.y - (meterY + 66)));
      if (!celebrating) {
        drawSpriteFitted(c, shizukuImg, rightCenterX, syBase + Math.sin(time * 2.8) * 5, maxS, maxS);
      }
      drawRoundedRect(c, valveRect.x, valveRect.y, valveRect.w, valveRect.h, 16);
      c.fillStyle = phase !== "valve" ? "#eceff1" : outletDirection === "next" ? "#e8f5e9" : "#fff8e1";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = phase !== "valve" ? "#90a4ae" : outletDirection === "next" ? "#43a047" : "#ff9800";
      c.stroke();
      c.fillStyle = phase !== "valve" ? "#546e7a" : outletDirection === "next" ? "#2e7d32" : "#e65100";
      c.font = "bold 14px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(
        phase !== "valve" ? "\u308D\u304B \u3061\u3085\u3046\u2026" : outletDirection === "next" ? "\u27A1 \u3057\u3087\u3046\u3069\u304F\u305B\u3064\u3073\u3078" : "\u2B07 \u306F\u3044\u3059\u3044\u3053\u3046\uFF08\u3061\u304C\u3046\u3088\uFF09",
        rightCenterX,
        valveRect.y + valveRect.h * 0.38
      );
      c.fillStyle = "#546e7a";
      c.font = "bold 11px sans-serif";
      c.fillText(
        phase !== "valve" ? "\u3059\u306A\u306E\u5C64\u3067 \u3088\u3054\u308C\u3092 \u3064\u304B\u307E\u3048\u3088\u3046" : "\u30BF\u30C3\u30D7\u3057\u3066 \u3080\u304D\u3092\u304D\u308A\u304B\u3048",
        rightCenterX,
        valveRect.y + valveRect.h * 0.74
      );
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuAfter, rightCenterX, syBase, maxS, maxS);
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[7];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 7 / 9</span>
              <span class="pattern-pill">${filterPattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar" data-controls></div>
          <div class="stage-note">\u3053\u306E\u30B2\u30FC\u30E0\u3067\u306F\u3001${r("\u6D41", "\u306A\u304C")}\u3059${r("\u901F", "\u306F\u3084")}\u3055\u306B\u3088\u308B${r("\u9055", "\u3061\u304C")}\u3044\u3092${r("\u7C21\u5358", "\u304B\u3093\u305F\u3093")}\u306B${r("\u8868", "\u3042\u3089\u308F")}\u3057\u3066\u3044\u308B\u3088\u3002${r("\u5B9F\u969B", "\u3058\u3063\u3055\u3044")}\u306E${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u3067\u306F\u3001\u3061\u3087\u3046\u3069\u3088\u3044${r("\u901F", "\u306F\u3084")}\u3055\u304C${r("\u6C7A", "\u304D")}\u3081\u3089\u308C\u3066\u3044\u308B\u3088\u3002</div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        controlsBar = container.querySelector("[data-controls]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(7);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        renderControls();
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        for (let i = sparkles.length - 1; i >= 0; i--) {
          sparkles[i].x += sparkles[i].vx * dt;
          sparkles[i].y += sparkles[i].vy * dt;
          sparkles[i].life -= dt;
          if (sparkles[i].life <= 0) sparkles.splice(i, 1);
        }
        if (phase === "filtering") {
          const flow = FLOW_SPEEDS[flowSpeed];
          const { tankX, tankY, tankW, tankH } = getLayout();
          const sandTop = 0.24;
          const sandBottom = 0.54;
          dropSpawnTimer -= dt;
          if (dropSpawnTimer <= 0) {
            cleanDrops.push({ x: 0.08 + Math.random() * 0.84, y: 0.03, speed: flow.dropSpeed });
            dropSpawnTimer = flow.spawnGap * (0.8 + Math.random() * 0.4);
          }
          dirtSpawnTimer -= dt;
          if (dirtSpawnTimer <= 0 && dirtSpawned < dirtTotal) {
            dirt.push({
              x: 0.08 + Math.random() * 0.84,
              y: 0.03,
              state: "falling",
              trapX: 0,
              trapY: 0
            });
            dirtSpawned++;
            dirtSpawnTimer = 0.85 + Math.random() * 0.4;
          }
          for (let i = cleanDrops.length - 1; i >= 0; i--) {
            const d = cleanDrops[i];
            d.y += d.speed * dt;
            if (d.y >= 0.96) {
              cleanDrops.splice(i, 1);
              if (cleanFill < 1) {
                cleanFill = Math.min(1, cleanFill + 1 / CLEAN_DROPS_NEEDED);
              }
            }
          }
          let trappedNow = 0;
          for (const d of dirt) {
            if (d.state !== "falling") continue;
            d.y += flow.dropSpeed * dt;
            if (d.y >= sandTop && d.y <= sandBottom) {
              const trapP = 1 - Math.exp(-flow.trapRate * dt);
              if (Math.random() < trapP) {
                d.state = "trapped";
                d.trapX = d.x;
                d.trapY = (d.y - sandTop) / (sandBottom - sandTop);
                trappedCount++;
                dirtResolved++;
                trappedNow++;
                spawnSparkles(tankX + d.x * tankW, tankY + d.y * tankH, "#ffeb3b", 5);
              }
            } else if (d.y > sandBottom && d.y >= 0.96) {
              d.state = "passed";
              missedCount++;
              dirtResolved++;
              if (passedDots.length < 14) {
                passedDots.push({ x: d.x, y: Math.random() });
              }
            }
          }
          if (trappedNow > 0) {
            sound.playBubble(1 + trappedCount * 0.02, 0.1);
            updateInstruction();
          }
          if (dirtResolved >= dirtSpawned && dirtSpawned >= dirtTotal && trappedCount < filterPattern.requiredTrapped) {
            dirtTotal += 6;
          }
          const prevPct = Math.round(cleanFill * 100);
          if (trappedCount >= filterPattern.requiredTrapped && cleanFill >= 1) {
            phase = "valve";
            sound.updateAmbienceParams(0.6, 2.5);
            sound.playWaterFlow(0.6, 0.9);
            sound.playSparkle();
            callbacks.showToast(
              `\u3059\u3054\u3044\uFF01 ${r("\u7802", "\u3059\u306A")}\u306E${r("\u5C64", "\u305D\u3046")}\u304C\u3088\u3054\u308C\u3092 ${trappedCount}\u3064 \u3064\u304B\u307E\u3048\u3066\u3001\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u305F\u307E\u3063\u305F\u3088\uFF01 \u3064\u304E\u306F${r("\u51FA\u53E3", "\u3067\u3050\u3061")}\u30D1\u30A4\u30D7\u3092\u304D\u308A\u304B\u3048\u3088\u3046\uFF01`,
              true
            );
            renderControls();
            updateInstruction();
          } else if (Math.round(cleanFill * 100) !== prevPct) {
            updateInstruction();
          }
        }
        if (celebrating) {
          const { tankY, valveRect } = getLayout();
          const rightCenterX = valveRect.x + valveRect.w / 2;
          const meterY = tankY + 12;
          const syBase = meterY + 56 + (valveRect.y - (meterY + 56)) * 0.5;
          celebration.update(dt, rightCenterX, syBase);
          if (!completed) {
            celebrateTimer += dt;
            if (celebrateTimer >= 1.25) {
              completed = true;
              callbacks.onComplete(7);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage8Disinfection.ts
  var GERM_PATTERNS = [
    { id: "float", label: "\u3075\u308F\u3075\u308F \u3070\u3044\u304D\u3093" },
    { id: "orbit", label: "\u3050\u308B\u3050\u308B \u3070\u3044\u304D\u3093" },
    { id: "zigzag", label: "\u3074\u3087\u3093\u3074\u3087\u3093 \u3070\u3044\u304D\u3093" },
    { id: "pairs", label: "\u30DA\u30A2\u3067 \u3059\u3044\u3059\u3044" }
  ];
  var lastDisinfectPatternIdx = -1;
  function pickDisinfectPatternIndex() {
    const candidates = GERM_PATTERNS.map((_, i) => i).filter((i) => i !== lastDisinfectPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastDisinfectPatternIdx = chosen;
    return chosen;
  }
  function createStage8Disinfection(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let controlsBar = null;
    const patternIdx = pickDisinfectPatternIndex();
    const germPattern = GERM_PATTERNS[patternIdx];
    let width = 800;
    let height = 420;
    let time = 0;
    let phase = "inspect";
    let celebrating = false;
    let completed = false;
    let doneTimer = 0;
    const celebration = new StageCelebrationFx();
    let chlorineSpread = 0;
    const chlorineLevel = 1;
    let spreadUsesLeft = 2;
    const germCount = germPattern.id === "pairs" ? 6 : 5 + Math.floor(Math.random() * 3);
    const germs = [];
    const orbitDir = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < germCount; i++) {
      const size = 48 + Math.floor(Math.random() * 14);
      const phaseVal = Math.random() * Math.PI * 2;
      if (germPattern.id === "orbit") {
        const orbitAngle = Math.PI * 2 * i / germCount + (Math.random() - 0.5) * 0.25;
        const orbitRadius = i % 2 === 0 ? 0.34 + Math.random() * 0.1 : 0.54 + Math.random() * 0.1;
        const orbitSpeed = (0.55 + Math.random() * 0.3) * (i % 2 === 0 ? orbitDir : -orbitDir);
        germs.push({
          x: Math.cos(orbitAngle) * orbitRadius,
          y: Math.sin(orbitAngle) * orbitRadius,
          vx: 0,
          vy: 0,
          resting: false,
          size,
          phase: phaseVal,
          health: 1,
          orbitAngle,
          orbitRadius,
          orbitSpeed
        });
      } else if (germPattern.id === "pairs") {
        const pairIdx = Math.floor(i / 2);
        const isSecond = i % 2 === 1;
        const baseAngle = Math.PI * 2 * pairIdx / 3 + Math.random() * 0.5;
        const baseR = 0.28 + Math.random() * 0.22;
        const vx = Math.cos(baseAngle + 1.2) * 0.22;
        const vy = Math.sin(baseAngle + 1.2) * 0.22;
        const offset = isSecond ? 0.14 : 0;
        germs.push({
          x: Math.max(-0.62, Math.min(0.62, Math.cos(baseAngle) * baseR + offset)),
          y: Math.max(-0.62, Math.min(0.62, Math.sin(baseAngle) * baseR - offset * 0.5)),
          vx,
          vy,
          resting: false,
          size,
          phase: phaseVal,
          health: 1
        });
      } else {
        const angle = Math.PI * 2 * i / germCount + Math.random() * 0.5;
        const dist = 0.2 + Math.random() * 0.42;
        const spd = 0.18 + Math.random() * 0.12;
        const moveAng = Math.random() * Math.PI * 2;
        germs.push({
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          vx: Math.cos(moveAng) * spd,
          vy: Math.sin(moveAng) * spd,
          resting: false,
          size,
          phase: phaseVal,
          health: 1
        });
      }
    }
    const choiceOrder = ["chlorine", "sand", "nothing"];
    for (let i = choiceOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [choiceOrder[i], choiceOrder[j]] = [choiceOrder[j], choiceOrder[i]];
    }
    const sparkles = [];
    const germImg = loadSprite("assets/sprites/germ.png");
    const shizukuBefore = loadSprite("assets/sprites/shizuku_stage2.png");
    const shizukuSafe = loadSprite("assets/sprites/shizuku_stage3.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function restingCount() {
      return germs.filter((g) => g.resting).length;
    }
    function contactPercent() {
      if (germs.length === 0) return 100;
      const total = germs.reduce((sum, g) => sum + Math.max(0, g.health), 0);
      return Math.round((1 - total / germs.length) * 100);
    }
    function getLensCircle() {
      const rLens = Math.min(height * 0.4, width * 0.25, 138);
      const cx = width * 0.42;
      const cy = height * 0.52;
      return { cx, cy, r: rLens };
    }
    function spawnSparkles(x, y) {
      for (let i = 0; i < 10; i++) {
        const ang = Math.PI * 2 * i / 10;
        const spd = 45 + Math.random() * 65;
        sparkles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.7
        });
      }
    }
    function renderControls() {
      if (!controlsBar) return;
      if (phase === "inspect") {
        controlsBar.innerHTML = `
        <button class="btn btn-gold" data-act="lens">\u2460 \u3051\u3093\u3073\u304D\u3087\u3046\u3067 ${r("\u6C34", "\u307F\u305A")}\u306E${r("\u4E2D", "\u306A\u304B")}\u3092\u306E\u305E\u304F</button>
      `;
        controlsBar.querySelector('[data-act="lens"]')?.addEventListener("click", openMicroscope);
      } else if (phase === "choose") {
        const btnHtmlMap = {
          chlorine: `<button class="btn btn-soft" data-act="chlorine">${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092${r("\u5165", "\u3044")}\u308C\u3066${r("\u6D88\u6BD2", "\u3057\u3087\u3046\u3069\u304F")}\u3059\u308B</button>`,
          sand: `<button class="btn btn-soft" data-act="sand">${r("\u7802", "\u3059\u306A")}\u3092${r("\u5165", "\u3044")}\u308C\u308B</button>`,
          nothing: `<button class="btn btn-soft" data-act="nothing">\u305D\u306E\u307E\u307E\u306B\u3059\u308B</button>`
        };
        controlsBar.innerHTML = choiceOrder.map((k) => btnHtmlMap[k]).join("");
        controlsBar.querySelector('[data-act="chlorine"]')?.addEventListener("click", chooseChlorine);
        controlsBar.querySelector('[data-act="sand"]')?.addEventListener("click", () => {
          sound.playWrong();
          callbacks.showToast(`\u3061\u304C\u3046\u3088\uFF01 ${r("\u7802", "\u3059\u306A")}\u306F\u306B\u3054\u308A\u3092\u3068\u308B\u3082\u306E\u3060\u3088\u3002${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306B\u306F\u300C${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u300D\u3092\u3064\u304B\u304A\u3046\uFF01`);
        });
        controlsBar.querySelector('[data-act="nothing"]')?.addEventListener("click", () => {
          sound.playWrong();
          callbacks.showToast(`\u3061\u304C\u3046\u3088\uFF01 \u305D\u306E\u307E\u307E\u3067\u306F${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u304C\u306E\u3053\u3063\u3066\u3057\u307E\u3046\u3088\u3002\u300C${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u300D\u3092\u3048\u3089\u3093\u3067\u307F\u3088\u3046\uFF01`);
        });
      } else if (phase === "contact") {
        controlsBar.innerHTML = `
        <button class="btn btn-green" data-act="spread" ${spreadUsesLeft <= 0 ? "disabled" : ""}>\u2461 ${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092 \u307E\u3093\u3079\u3093\u306A\u304F \u3044\u304D\u308F\u305F\u3089\u305B\u308B\uFF08\u3042\u3068${spreadUsesLeft}${r("\u56DE", "\u304B\u3044")}\uFF09</button>
      `;
        controlsBar.querySelector('[data-act="spread"]')?.addEventListener("click", spreadChlorine);
      } else {
        controlsBar.innerHTML = "";
      }
    }
    function updateInstruction() {
      if (!instructionEl) return;
      if (phase === "inspect") {
        instructionEl.innerHTML = `<span>${r("\u6C34", "\u307F\u305A")}\u306F\u3082\u3046${r("\u898B", "\u307F")}\u305F${r("\u76EE", "\u3081")}\u304C\u304D\u308C\u3044\u3060\u3051\u3069\u3001\u307B\u3093\u3068\u3046\u306B${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u304B\u306A\uFF1F \u3051\u3093\u3073\u304D\u3087\u3046\u3067\u306E\u305E\u3044\u3066\u307F\u3088\u3046\uFF01</span>`;
      } else if (phase === "choose") {
        instructionEl.innerHTML = `<span>\u3042\u3063\uFF01 ${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044<strong>${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}</strong>\u304C\u3044\u308B\u3088\uFF01 \u3069\u3046\u3084\u3063\u3066${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u3059\u308B\uFF1F</span>`;
      } else if (phase === "contact") {
        const spreadPct = Math.round(chlorineSpread * 100);
        instructionEl.innerHTML = `<span>${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u304C${r("\u6C34", "\u307F\u305A")}\u305C\u3093\u305F\u3044\u306B\u5E83\u304C\u3063\u3066\u3044\u308B\u3088\uFF01 \u3057\u3070\u3089\u304F\u5F85\u3064\u3068\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306E${r("\u52D5", "\u3046\u3054")}\u304D\u304C\u3088\u308F\u304F\u306A\u3063\u3066\u3044\u304F\u3088\u3002</span><span>${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u306E\u5E83\u304C\u308A\uFF1A<strong>${spreadPct}%</strong> \u30FB \u306F\u305F\u3089\u304D\u3092\u304A\u3055\u3048\u305F\uFF1A<strong>${contactPercent()}%</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u30D4\u30AB\u30D4\u30AB\u306E${r("\u5B89\u5168", "\u3042\u3093\u305C\u3093")}\u306A${r("\u6C34", "\u307F\u305A")}\u306B\u306A\u3063\u305F\u3088\uFF01 ${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306E\u3059\u304C\u305F\u306F \u306E\u3053\u3063\u3066\u3044\u308B\u3051\u308C\u3069\u3001\u306F\u305F\u3089\u304D\u306F \u304A\u3084\u3059\u307F\u3057\u3066\u3044\u308B\u3088\u3002</span><span>\u306F\u305F\u3089\u304D\u3092\u304A\u3055\u3048\u305F\uFF1A<strong>100%</strong></span>`;
      }
    }
    function openMicroscope() {
      if (phase !== "inspect") return;
      phase = "choose";
      sound.playPlop();
      callbacks.showToast(`\u3046\u308F\u3063\uFF01 \u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u306E${r("\u4E2D", "\u306A\u304B")}\u306B\u3082\u3001${r("\u76EE", "\u3081")}\u306B${r("\u898B", "\u307F")}\u3048\u306A\u3044${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u304C\u3044\u305F\u3088\uFF01`);
      renderControls();
      updateInstruction();
    }
    function chooseChlorine() {
      if (phase !== "choose") return;
      phase = "contact";
      chlorineSpread = 0;
      sound.playChlorineFizz();
      sound.updateAmbienceParams(0.85, 3);
      callbacks.showToast(`\u305B\u3044\u304B\u3044\uFF01 ${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u304C${r("\u6C34", "\u307F\u305A")}\u305C\u3093\u305F\u3044\u306B\u5E83\u304C\u3063\u3066\u3001${r("\u75C5\u539F\u83CC", "\u3073\u3087\u3046\u3052\u3093\u304D\u3093")}\u306A\u3069\u304C${r("\u75C5\u6C17", "\u3073\u3087\u3046\u304D")}\u3092${r("\u8D77", "\u304A")}\u3053\u3059${r("\u50CD", "\u306F\u305F\u3089")}\u304D\u3092\u304A\u3055\u3048\u308B\u3088\u3002\u3057\u3070\u3089\u304F\u5F85\u3063\u3066\u307F\u3088\u3046\uFF01`, true);
      renderControls();
      updateInstruction();
    }
    function spreadChlorine() {
      if (phase !== "contact" || spreadUsesLeft <= 0) return;
      spreadUsesLeft--;
      chlorineSpread = Math.min(1, chlorineSpread + 0.4);
      sound.playChlorineFizz();
      sound.playSparkle();
      callbacks.showToast(`${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u3092 \u307E\u3093\u3079\u3093\u306A\u304F \u3044\u304D\u308F\u305F\u3089\u305B\u305F\u3088\uFF01 ${r("\u91CF", "\u308A\u3087\u3046")}\u306F ${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E \u304D\u307E\u308A\u3067 ${r("\u6C7A", "\u304D")}\u307E\u3063\u3066\u3044\u308B\u3088\u3002`, true);
      renderControls();
      updateInstruction();
    }
    function weakenGerm(g) {
      if (g.resting) return;
      g.resting = true;
      g.health = 0;
      const lens = getLensCircle();
      spawnSparkles(lens.cx + g.x * lens.r * 0.78, lens.cy + g.y * lens.r * 0.78);
      sound.playBubble(1.32, 0.13);
      sound.playSparkle();
      updateInstruction();
      if (restingCount() === germs.length) {
        phase = "done";
        celebrating = true;
        doneTimer = 0;
        const rightX = Math.min(width - 115, lens.cx + lens.r + 125);
        celebration.trigger(rightX, height * 0.48, [{ x: lens.cx, y: lens.cy }], { label: "\u30D4\u30AB\u30D4\u30AB\uFF01" });
        sound.playWaterFlow(0.65, 1);
        sound.updateAmbienceParams(0.65, 3.8);
        renderControls();
        updateInstruction();
      }
    }
    function handlePointerDown(ev) {
      if (!canvas || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      if (phase === "inspect") {
        openMicroscope();
        return;
      }
      if (phase === "contact") {
        sound.playPokoPoko(2, 0.85);
        spawnSparkles(x, y);
      }
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const bgGrad = c.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#e1f5fe");
      bgGrad.addColorStop(1, "#b3e5fc");
      c.fillStyle = bgGrad;
      c.fillRect(0, 0, width, height);
      drawRoundedRect(c, 24, 24, width - 48, height - 48, 22);
      c.fillStyle = "rgba(79, 195, 247, 0.34)";
      c.fill();
      c.strokeStyle = "#0288d1";
      c.lineWidth = 4;
      c.stroke();
      if (phase === "contact" || phase === "done") {
        for (let i = 0; i < 16; i++) {
          const bx = 50 + i * 97 % Math.max(100, width - 100);
          const by = height - 40 - (time * 55 + i * 37) % Math.max(80, height - 80);
          c.beginPath();
          c.arc(bx, by, 5 + i % 4 * 2, 0, Math.PI * 2);
          c.fillStyle = "rgba(255, 255, 255, 0.7)";
          c.fill();
          c.strokeStyle = "#00bcd4";
          c.lineWidth = 1.5;
          c.stroke();
        }
      }
      const lens = getLensCircle();
      c.save();
      c.beginPath();
      c.arc(lens.cx, lens.cy, lens.r, 0, Math.PI * 2);
      c.fillStyle = phase === "inspect" ? "rgba(179, 229, 252, 0.75)" : "rgba(225, 245, 254, 0.94)";
      c.fill();
      c.clip();
      if (phase === "inspect") {
        c.fillStyle = "#01579b";
        c.font = "bold 17px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("\u307F\u305F\u3081\u306F \u304D\u308C\u3044\u2026", lens.cx, lens.cy - 14);
        c.fillStyle = "#0288d1";
        c.font = "bold 15px sans-serif";
        c.fillText("\u30BF\u30C3\u30D7\u3057\u3066 \u306E\u305E\u3044\u3066\u307F\u3088\u3046\uFF01", lens.cx, lens.cy + 16);
      } else {
        c.strokeStyle = "rgba(2, 136, 209, 0.14)";
        c.lineWidth = 1;
        for (let g = -3; g <= 3; g++) {
          c.beginPath();
          c.moveTo(lens.cx + g * 36, lens.cy - lens.r);
          c.lineTo(lens.cx + g * 36, lens.cy + lens.r);
          c.moveTo(lens.cx - lens.r, lens.cy + g * 36);
          c.lineTo(lens.cx + lens.r, lens.cy + g * 36);
          c.stroke();
        }
        if (phase === "contact" || phase === "done") {
          const spreadR = lens.r * Math.min(1, chlorineSpread);
          const wash = c.createRadialGradient(lens.cx, lens.cy, 0, lens.cx, lens.cy, Math.max(1, spreadR));
          wash.addColorStop(0, `rgba(0, 188, 212, ${phase === "done" ? 0.22 : 0.3})`);
          wash.addColorStop(1, "rgba(0, 188, 212, 0)");
          c.beginPath();
          c.arc(lens.cx, lens.cy, Math.max(1, spreadR), 0, Math.PI * 2);
          c.fillStyle = wash;
          c.fill();
        }
        for (const g of germs) {
          const gx = lens.cx + g.x * lens.r * 0.78;
          const gy = lens.cy + g.y * lens.r * 0.78;
          const size = g.size * (0.85 + 0.15 * g.health);
          const alpha = 0.45 + 0.55 * g.health;
          if (phase === "contact" && !g.resting) {
            const pulse = 0.5 + 0.5 * Math.sin(time * 6 + g.phase);
            c.beginPath();
            c.arc(gx, gy, size * 0.56, 0, Math.PI * 2);
            c.strokeStyle = `rgba(0, 188, 212, ${pulse * 0.8})`;
            c.lineWidth = 3;
            c.stroke();
          }
          c.save();
          c.globalAlpha = alpha;
          drawSpriteFitted(c, germImg, gx, gy, size, size);
          c.restore();
          if (g.resting) {
            c.fillStyle = "#78909c";
            c.font = "bold 13px sans-serif";
            c.textAlign = "center";
            c.textBaseline = "middle";
            c.fillText("Z Z", gx, gy - size * 0.62);
          }
        }
        if (phase === "done") {
          const pillW = 150;
          const pillH = 26;
          const pillX = lens.cx - pillW / 2;
          const pillY = lens.cy + lens.r * 0.72 - pillH / 2;
          drawRoundedRect(c, pillX, pillY, pillW, pillH, 13);
          c.fillStyle = "rgba(232, 245, 233, 0.95)";
          c.fill();
          c.strokeStyle = "#43a047";
          c.lineWidth = 2;
          c.stroke();
          c.fillStyle = "#2e7d32";
          c.font = "bold 13px sans-serif";
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.fillText("\u306F\u305F\u3089\u304D \u304A\u3084\u3059\u307F\u4E2D", lens.cx, pillY + pillH / 2);
        }
      }
      c.restore();
      c.beginPath();
      c.arc(lens.cx, lens.cy, lens.r, 0, Math.PI * 2);
      c.lineWidth = 8;
      c.strokeStyle = phase === "done" ? "#43a047" : "#0288d1";
      c.stroke();
      drawRoundedRect(c, lens.cx - 88, lens.cy - lens.r - 18, 176, 30, 12);
      c.fillStyle = phase === "done" ? "#43a047" : "#01579b";
      c.fill();
      c.fillStyle = "#ffffff";
      c.font = "bold 14px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(phase === "done" ? "\u3057\u3087\u3046\u3069\u304F \u304B\u3093\u308A\u3087\u3046\uFF01" : "\u3051\u3093\u3073\u304D\u3087\u3046 \u30D3\u30E5\u30FC", lens.cx, lens.cy - lens.r - 3);
      for (const sp of sparkles) {
        c.save();
        c.globalAlpha = Math.max(0, sp.life / 0.7);
        c.fillStyle = "#ffeb3b";
        c.beginPath();
        c.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      const rightX = Math.min(width - 115, lens.cx + lens.r + 125);
      const shizukuImg = phase === "done" ? shizukuSafe : shizukuBefore;
      if (celebrating) {
        celebration.drawShizukuCelebrating(c, shizukuSafe, rightX, height * 0.48, 118, 118);
      } else {
        drawSpriteFitted(c, shizukuImg, rightX, height * 0.48 + Math.sin(time * 3) * 6, 118, 118);
      }
      drawRoundedRect(c, rightX - 92, height * 0.76, 184, 44, 12);
      c.fillStyle = "rgba(255,255,255,0.94)";
      c.fill();
      c.strokeStyle = phase === "done" ? "#43a047" : "#0288d1";
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = "#01579b";
      c.font = "bold 13px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(
        phase === "done" ? "\u30D4\u30AB\u30D4\u30AB \u3042\u3093\u305C\u3093\uFF01" : "\u307F\u305F\u3081\u3067\u306F\u306A\u304F \u3042\u3093\u305C\u3093\u306B\uFF01",
        rightX,
        height * 0.76 + 22
      );
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[8];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 8 / 9</span>
              <span class="pattern-pill">${germPattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar" data-controls></div>
          <div class="stage-note">${r("\u5869\u7D20", "\u3048\u3093\u305D")}\u306E${r("\u91CF", "\u308A\u3087\u3046")}\u306F ${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u306E \u304D\u307E\u308A\u3067 ${r("\u6C7A", "\u304D")}\u307E\u3063\u3066\u3044\u308B\u3088\u3002${r("\u591A", "\u304A\u304A")}\u304F${r("\u5165", "\u3044")}\u308C\u308C\u3070\u3044\u3044\u308F\u3051\u3058\u3083\u306A\u3044\u3088\u3002</div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        controlsBar = container.querySelector("[data-controls]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(8);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        renderControls();
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        for (const g of germs) {
          const slowFactor = g.health <= 0 ? 0 : phase === "contact" || phase === "done" ? 0.25 + 0.75 * g.health : 1;
          if (germPattern.id === "orbit" && g.orbitAngle !== void 0 && g.orbitRadius && g.orbitSpeed) {
            g.orbitAngle += g.orbitSpeed * slowFactor * dt;
            const wobble = Math.sin(time * 2.5 + g.phase) * 0.06;
            g.x = Math.cos(g.orbitAngle) * (g.orbitRadius + wobble);
            g.y = Math.sin(g.orbitAngle) * (g.orbitRadius + wobble);
          } else {
            const zigzagBoost = germPattern.id === "zigzag" ? Math.sin(time * 5 + g.phase) * 0.14 : 0;
            g.x += (g.vx * slowFactor + zigzagBoost * 0.5 * slowFactor) * dt;
            g.y += (g.vy * slowFactor + Math.cos(time * 4.2 + g.phase) * (germPattern.id === "zigzag" ? 0.12 : 0) * slowFactor) * dt;
            const dist = Math.hypot(g.x, g.y);
            if (dist > 0.72) {
              const nx = g.x / dist;
              const ny = g.y / dist;
              g.x = nx * 0.72;
              g.y = ny * 0.72;
              g.vx = -g.vx;
              g.vy = -g.vy;
            }
          }
        }
        if (phase === "contact") {
          chlorineSpread = Math.min(1, chlorineSpread + dt / 2.5);
          const weakenRate = (0.1 + 0.22 * chlorineLevel) * chlorineSpread;
          let weakenedNow = 0;
          for (const g of germs) {
            if (g.resting) continue;
            g.health -= weakenRate * dt;
            if (g.health <= 0) {
              g.health = 0;
              weakenGerm(g);
              weakenedNow++;
            }
          }
          if (weakenedNow === 0 && Math.floor(time * 2) !== Math.floor((time - dt) * 2)) {
            updateInstruction();
          }
        }
        for (let i = sparkles.length - 1; i >= 0; i--) {
          sparkles[i].x += sparkles[i].vx * dt;
          sparkles[i].y += sparkles[i].vy * dt;
          sparkles[i].life -= dt;
          if (sparkles[i].life <= 0) sparkles.splice(i, 1);
        }
        if (celebrating) {
          const lens = getLensCircle();
          const rightX = Math.min(width - 115, lens.cx + lens.r + 125);
          celebration.update(dt, rightX, height * 0.48);
        }
        if (phase === "done" && !completed) {
          doneTimer += dt;
          if (doneTimer >= 1.25) {
            completed = true;
            callbacks.onComplete(8);
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/stages/stage9Distribution.ts
  var ROWS = 3;
  var COLS = 4;
  var OPPOSITE = [2, 3, 0, 1];
  var DR = [-1, 0, 1, 0];
  var DC = [0, 1, 0, -1];
  function openPorts(kind, rot) {
    if (kind === "empty") return [];
    if (kind === "cross") return [0, 1, 2, 3];
    const base = kind === "straight" ? [1, 3] : kind === "corner" ? [1, 2] : [1, 2, 3];
    return base.map((d) => (d + rot) % 4);
  }
  var E = (decor) => ({ kind: "empty", targetRots: [0], locked: true, decor });
  var S_LR = () => ({ kind: "straight", targetRots: [0, 2] });
  var C_RB = () => ({ kind: "corner", targetRots: [0] });
  var C_LT = () => ({ kind: "corner", targetRots: [2] });
  var C_TR = () => ({ kind: "corner", targetRots: [3] });
  var T_RBL = () => ({ kind: "tee", targetRots: [0] });
  var T_BLT = () => ({ kind: "tee", targetRots: [1] });
  var T_LTR = () => ({ kind: "tee", targetRots: [2] });
  var T_TRB = () => ({ kind: "tee", targetRots: [3] });
  var CROSS = () => ({ kind: "cross", targetRots: [0], locked: true });
  var DISTRIBUTION_PATTERNS = [
    {
      name: "\u307E\u3093\u306A\u304B \u3076\u3093\u304D",
      sourceRow: 1,
      buildings: [
        { row: 0, label: "\u304A\u3046\u3061", toastName: `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\uFF08\u304A\u3046\u3061\uFF09`, isSchool: false, roof: "#ff8a65" },
        { row: 1, label: "\u3057\u3087\u3046\u304C\u3063\u3053\u3046", toastName: `${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}`, isSchool: true, roof: "#42a5f5" },
        { row: 2, label: "\u3053\u3046\u3058\u3087\u3046", toastName: `${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}`, isSchool: false, roof: "#66bb6a" }
      ],
      layout: [
        [E("tree"), C_RB(), S_LR(), S_LR()],
        [S_LR(), CROSS(), S_LR(), S_LR()],
        [E("park"), C_TR(), S_LR(), S_LR()]
      ]
    },
    {
      name: "\u3046\u3048\u304B\u3089 \u3050\u308B\u3063\u3068",
      sourceRow: 0,
      buildings: [
        { row: 0, label: "\u3057\u3087\u3046\u304C\u3063\u3053\u3046", toastName: `${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}`, isSchool: true, roof: "#42a5f5" },
        { row: 1, label: "\u304A\u3046\u3061", toastName: `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\uFF08\u304A\u3046\u3061\uFF09`, isSchool: false, roof: "#ff8a65" },
        { row: 2, label: "\u3053\u3046\u3058\u3087\u3046", toastName: `${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}`, isSchool: false, roof: "#66bb6a" }
      ],
      layout: [
        [S_LR(), T_RBL(), S_LR(), S_LR()],
        [E("tree"), C_TR(), T_RBL(), S_LR()],
        [E(), E("park"), C_TR(), S_LR()]
      ]
    },
    {
      name: "\u3057\u305F\u304B\u3089 \u306E\u307C\u308B\u3088",
      sourceRow: 2,
      buildings: [
        { row: 0, label: "\u3053\u3046\u3058\u3087\u3046", toastName: `${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}`, isSchool: false, roof: "#66bb6a" },
        { row: 1, label: "\u304A\u3046\u3061", toastName: `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\uFF08\u304A\u3046\u3061\uFF09`, isSchool: false, roof: "#ff8a65" },
        { row: 2, label: "\u3057\u3087\u3046\u304C\u3063\u3053\u3046", toastName: `${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}`, isSchool: true, roof: "#42a5f5" }
      ],
      layout: [
        [E(), E("park"), C_RB(), S_LR()],
        [E("tree"), C_RB(), T_LTR(), S_LR()],
        [S_LR(), T_LTR(), S_LR(), S_LR()]
      ]
    },
    {
      name: "\u3053\u3046\u3048\u3093\u3092 \u3088\u3051\u3066",
      sourceRow: 1,
      buildings: [
        { row: 0, label: "\u304A\u3046\u3061", toastName: `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\uFF08\u304A\u3046\u3061\uFF09`, isSchool: false, roof: "#ff8a65" },
        { row: 1, label: "\u3053\u3046\u3058\u3087\u3046", toastName: `${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}`, isSchool: false, roof: "#66bb6a" },
        { row: 2, label: "\u3057\u3087\u3046\u304C\u3063\u3053\u3046", toastName: `${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}`, isSchool: true, roof: "#42a5f5" }
      ],
      layout: [
        [C_RB(), S_LR(), T_RBL(), S_LR()],
        [C_LT(), E("park"), T_TRB(), S_LR()],
        [E("tree"), E(), C_TR(), S_LR()]
      ]
    },
    {
      name: "\u3075\u305F\u3064\u306E \u308F\u304B\u308C\u307F\u3061",
      sourceRow: 1,
      buildings: [
        { row: 0, label: "\u3057\u3087\u3046\u304C\u3063\u3053\u3046", toastName: `${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}`, isSchool: true, roof: "#42a5f5" },
        { row: 1, label: "\u3053\u3046\u3058\u3087\u3046", toastName: `${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}`, isSchool: false, roof: "#66bb6a" },
        { row: 2, label: "\u304A\u3046\u3061", toastName: `${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\uFF08\u304A\u3046\u3061\uFF09`, isSchool: false, roof: "#ff8a65" }
      ],
      layout: [
        [C_RB(), S_LR(), S_LR(), S_LR()],
        [T_BLT(), E("tree"), C_RB(), S_LR()],
        [C_TR(), S_LR(), T_LTR(), S_LR()]
      ]
    }
  ];
  var lastDistPatternIdx = -1;
  function pickDistributionPatternIndex() {
    const candidates = DISTRIBUTION_PATTERNS.map((_, i) => i).filter((i) => i !== lastDistPatternIdx);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    lastDistPatternIdx = chosen;
    return chosen;
  }
  function buildScrambledGrid(pattern) {
    const rotatableCoords = [];
    const grid = pattern.layout.map(
      (rowArr, r0) => rowArr.map((tpl, c0) => {
        if (tpl.locked || tpl.kind === "empty") {
          const rot2 = tpl.targetRots[0];
          return {
            row: r0,
            col: c0,
            kind: tpl.kind,
            rot: rot2,
            visualAngle: rot2 * Math.PI / 2,
            targetRots: [...tpl.targetRots],
            locked: tpl.locked,
            decor: tpl.decor
          };
        }
        rotatableCoords.push([r0, c0]);
        const wrongRots = [0, 1, 2, 3].filter((rot2) => !tpl.targetRots.includes(rot2));
        const rot = wrongRots[Math.floor(Math.random() * wrongRots.length)];
        return {
          row: r0,
          col: c0,
          kind: tpl.kind,
          rot,
          visualAngle: rot * Math.PI / 2,
          targetRots: [...tpl.targetRots],
          locked: false
        };
      })
    );
    const nonSource = rotatableCoords.filter(([r0, c0]) => !(r0 === pattern.sourceRow && c0 === 0));
    for (let i = nonSource.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nonSource[i], nonSource[j]] = [nonSource[j], nonSource[i]];
    }
    const preAlignCount = Math.min(2, Math.max(0, nonSource.length - 5));
    for (let i = 0; i < preAlignCount; i++) {
      const [r0, c0] = nonSource[i];
      const tile = grid[r0][c0];
      tile.rot = tile.targetRots[0];
      tile.visualAngle = tile.rot * Math.PI / 2;
    }
    return grid;
  }
  function computeHintOrder(pattern) {
    const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const order = [];
    const queue = [[pattern.sourceRow, 0]];
    visited[pattern.sourceRow][0] = true;
    while (queue.length > 0) {
      const [r0, c0] = queue.shift();
      order.push([r0, c0]);
      const tpl = pattern.layout[r0][c0];
      const ports = openPorts(tpl.kind, tpl.targetRots[0]);
      for (const dir of ports) {
        const nr = r0 + DR[dir];
        const nc = c0 + DC[dir];
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || visited[nr][nc]) continue;
        const nTpl = pattern.layout[nr][nc];
        if (nTpl.kind === "empty") continue;
        if (openPorts(nTpl.kind, nTpl.targetRots[0]).includes(OPPOSITE[dir])) {
          visited[nr][nc] = true;
          queue.push([nr, nc]);
        }
      }
    }
    return order;
  }
  function createStage9Distribution(callbacks) {
    let canvas = null;
    let ctx = null;
    let wrapEl = null;
    let instructionEl = null;
    let deliverBtn = null;
    let hintBtn = null;
    const patternIdx = pickDistributionPatternIndex();
    const pattern = DISTRIBUTION_PATTERNS[patternIdx];
    const grid = buildScrambledGrid(pattern);
    const hintOrder = computeHintOrder(pattern);
    let width = 800;
    let height = 420;
    let time = 0;
    let delivering = false;
    let deliverTimer = 0;
    let completed = false;
    let warnTimer = 0;
    let hintCell = null;
    let prevReached = [false, false, false];
    const sparkles = [];
    const celebration = new StageCelebrationFx();
    const shizukuImg = loadSprite("assets/sprites/shizuku_stage3.png");
    const shizukuCrown = loadSprite("assets/sprites/shizuku_stage4.png");
    let resizeHandler = null;
    let pointerHandler = null;
    function spawnSparkles(x, y, color = "#29b6f6", count = 12) {
      for (let i = 0; i < count; i++) {
        const ang = Math.PI * 2 * i / count + Math.random() * 0.25;
        const spd = 45 + Math.random() * 65;
        sparkles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.75,
          color
        });
      }
    }
    function computeFlow() {
      const wet = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
      const queue = [];
      const sr = pattern.sourceRow;
      if (openPorts(grid[sr][0].kind, grid[sr][0].rot).includes(3)) {
        wet[sr][0] = true;
        queue.push([sr, 0]);
      }
      while (queue.length > 0) {
        const [r0, c0] = queue.shift();
        const ports = openPorts(grid[r0][c0].kind, grid[r0][c0].rot);
        for (const dir of ports) {
          const nr = r0 + DR[dir];
          const nc = c0 + DC[dir];
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (wet[nr][nc]) continue;
          const nPorts = openPorts(grid[nr][nc].kind, grid[nr][nc].rot);
          if (nPorts.includes(OPPOSITE[dir])) {
            wet[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }
      const reached = [
        wet[0][3] && openPorts(grid[0][3].kind, grid[0][3].rot).includes(1),
        wet[1][3] && openPorts(grid[1][3].kind, grid[1][3].rot).includes(1),
        wet[2][3] && openPorts(grid[2][3].kind, grid[2][3].rot).includes(1)
      ];
      return { wet, reached };
    }
    function getLayout() {
      const leftW = Math.min(165, Math.max(110, width * 0.2));
      const rightW = Math.min(195, Math.max(128, width * 0.24));
      const midW = Math.max(220, width - leftW - rightW - 20);
      const cellSize = Math.min(Math.floor(midW / COLS), Math.floor((height - 26) / ROWS), 108);
      const gridW = cellSize * COLS;
      const gridH = cellSize * ROWS;
      const gridX = leftW + (width - leftW - rightW - gridW) / 2;
      const gridY = (height - gridH) / 2;
      return { leftW, rightW, cellSize, gridX, gridY, gridW, gridH };
    }
    function updateInstruction() {
      if (!instructionEl) return;
      const { reached } = computeFlow();
      const doneCount = reached.filter(Boolean).length;
      if (delivering) {
        instructionEl.innerHTML = `<span>\u3084\u3063\u305F\u306D\uFF01 ${r("\u5BB6\u5EAD", "\u304B\u3066\u3044")}\u30FB${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u30FB${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u306B\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u3068\u3069\u3044\u305F\u3088\uFF01</span><span><strong>3 / 3</strong></span>`;
      } else if (doneCount < 3) {
        instructionEl.innerHTML = `<span>${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}\u3092\u30BF\u30C3\u30D7\u3057\u3066\u307E\u308F\u3057\u3001\u304A\u3046\u3061\u30FB${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u30FB${r("\u5DE5\u5834", "\u3053\u3046\u3058\u3087\u3046")}\u3059\u3079\u3066\u306B${r("\u6C34", "\u307F\u305A")}\u3092\u3064\u306A\u3052\u3088\u3046\uFF01</span><span>\u3064\u306A\u304C\u3063\u305F\uFF1A<strong>${doneCount} / 3</strong></span>`;
      } else {
        instructionEl.innerHTML = `<span>\u305C\u3093\u3076\u3064\u306A\u304C\u3063\u305F\u3088\uFF01 <strong>\u300C\u307F\u3093\u306A\u306B${r("\u6C34", "\u307F\u305A")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\uFF01\u300D</strong>\u3092\u304A\u305D\u3046\uFF01</span><span>\u3064\u306A\u304C\u3063\u305F\uFF1A<strong>3 / 3</strong></span>`;
      }
      if (deliverBtn) {
        deliverBtn.className = doneCount === 3 ? "btn btn-gold" : "btn btn-primary";
      }
      if (hintBtn) {
        hintBtn.style.display = doneCount < 3 && !delivering ? "inline-flex" : "none";
      }
    }
    function showHint() {
      if (delivering || completed) return;
      for (const [r0, c0] of hintOrder) {
        const tile = grid[r0][c0];
        if (!tile.locked && !tile.targetRots.includes(tile.rot)) {
          hintCell = { row: r0, col: c0, timer: 3 };
          sound.playPlop();
          callbacks.showToast(
            `\u30D2\u30F3\u30C8\uFF01 \u304D\u3044\u308D\u304F${r("\u5149", "\u3072\u304B")}\u3063\u3066\u3044\u308B${r("\u6C34\u9053\u7BA1", "\u3059\u3044\u3069\u3046\u304B\u3093")}\u3092\u30BF\u30C3\u30D7\u3057\u3066\u307E\u308F\u3057\u3066\u307F\u3088\u3046\uFF01`
          );
          return;
        }
      }
      callbacks.showToast(`\u305C\u3093\u3076\u3064\u306A\u304C\u3063\u3066\u3044\u308B\u3088\uFF01 \u300C\u307F\u3093\u306A\u306B${r("\u6C34", "\u307F\u305A")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\uFF01\u300D\u3092\u304A\u305D\u3046\uFF01`, true);
    }
    function tryDeliver() {
      if (delivering || completed) return;
      const { reached } = computeFlow();
      if (!reached[0] || !reached[1] || !reached[2]) {
        sound.playWrong();
        warnTimer = 1.4;
        const missing = [];
        for (let i = 0; i < 3; i++) {
          if (!reached[i]) missing.push(pattern.buildings[i].toastName);
        }
        callbacks.showToast(
          `\u3042\u3068\u3059\u3053\u3057\uFF01 \u307E\u3060\u300C${missing.join("\u30FB")}\u300D\u306B${r("\u6C34", "\u307F\u305A")}\u304C\u3068\u3069\u3044\u3066\u3044\u306A\u3044\u3088\u3002\u30D1\u30A4\u30D7\u3092\u30BF\u30C3\u30D7\u3057\u3066\u3064\u306A\u3052\u3066\u307F\u3088\u3046\uFF01`
        );
        return;
      }
      delivering = true;
      hintCell = null;
      sound.updateAmbienceParams(1, 4);
      sound.playWaterDeliver();
      const { leftW, rightW, cellSize, gridY } = getLayout();
      const towerX = 12;
      const towerW = leftW - 22;
      const midRowY = gridY + cellSize * 1.5;
      const destCenterX = width - rightW / 2;
      celebration.trigger(
        towerX + towerW / 2,
        midRowY + 18,
        [0, 1, 2].map((i) => ({ x: destCenterX, y: gridY + (i + 0.5) * cellSize })),
        { playSound: false, label: "\u3084\u3063\u305F\u306D\uFF01", intensity: 1.1 }
      );
      for (let i = 0; i < 3; i++) {
        spawnSparkles(destCenterX, gridY + (i + 0.5) * cellSize, "#ffca28", 14);
      }
      callbacks.showToast(
        `\u3060\u3044\u305B\u3044\u3053\u3046\uFF01 \u307F\u3093\u306A\u306E${r("\u5BB6", "\u3044\u3048")}\u3068${r("\u5B66\u6821", "\u304C\u3063\u3053\u3046")}\u306B${r("\u914D\u6C34", "\u306F\u3044\u3059\u3044")}\u3057\u305F\u3088\uFF01`,
        true
      );
      updateInstruction();
    }
    function handlePointerDown(ev) {
      if (!canvas || delivering || completed) return;
      const { x, y } = getCanvasPointerPos(canvas, ev);
      const { rightW, cellSize, gridX, gridY } = getLayout();
      const col = Math.floor((x - gridX) / cellSize);
      const row = Math.floor((y - gridY) / cellSize);
      if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
        const tile = grid[row][col];
        if (!tile.locked && tile.kind !== "empty") {
          tile.rot = (tile.rot + 1) % 4;
          if (hintCell && hintCell.row === row && hintCell.col === col && tile.targetRots.includes(tile.rot)) {
            hintCell = null;
          }
          const { wet, reached } = computeFlow();
          sound.playPipeClick(wet[row][col]);
          const destCenterX = width - rightW / 2;
          let newlyConnected = false;
          for (let i = 0; i < 3; i++) {
            if (reached[i] && !prevReached[i]) {
              newlyConnected = true;
              spawnSparkles(destCenterX, gridY + (i + 0.5) * cellSize, "#29b6f6", 12);
              if (!(reached[0] && reached[1] && reached[2])) {
                callbacks.showToast(
                  `\u3084\u3063\u305F\u306D\uFF01 \u300C${pattern.buildings[i].toastName}\u300D\u306B\u304D\u308C\u3044\u306A${r("\u6C34", "\u307F\u305A")}\u304C\u3064\u306A\u304C\u3063\u305F\u3088\uFF01`,
                  true
                );
              }
            }
          }
          const doneCount = reached.filter(Boolean).length;
          sound.updateAmbienceParams(0.5 + doneCount * 0.15, 3 + doneCount * 0.33);
          if (reached[0] && reached[1] && reached[2]) {
            sound.playWaterFlow(0.55, 1);
            sound.playSparkle();
            callbacks.showToast(
              `\u305C\u3093\u3076\u3064\u306A\u304C\u3063\u305F\u3088\uFF01 \u4E0B\u306E\u300C\u307F\u3093\u306A\u306B${r("\u6C34", "\u307F\u305A")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\uFF01\u300D\u30DC\u30BF\u30F3\u3092\u304A\u305D\u3046\uFF01`,
              true
            );
          } else if (newlyConnected) {
            sound.playWaterFlow(0.45, 0.95);
            sound.playPokoPoko(3, 0.85);
            sound.playSparkle();
          }
          prevReached = [...reached];
          updateInstruction();
        }
      }
    }
    function drawEmptyDecor(c, decor, x, y, size) {
      const cx = x + size / 2;
      const cy = y + size / 2;
      drawRoundedRect(c, x + 8, y + 8, size - 16, size - 16, 14);
      c.fillStyle = "rgba(200, 238, 196, 0.65)";
      c.fill();
      c.strokeStyle = "rgba(129, 199, 132, 0.75)";
      c.lineWidth = 2;
      c.stroke();
      if (decor === "tree") {
        c.fillStyle = "#8d6e63";
        c.fillRect(cx - 4, cy + 4, 8, 14);
        c.beginPath();
        c.arc(cx, cy - 4, size * 0.19, 0, Math.PI * 2);
        c.fillStyle = "#66bb6a";
        c.fill();
        c.beginPath();
        c.arc(cx - 8, cy + 2, size * 0.13, 0, Math.PI * 2);
        c.arc(cx + 8, cy + 2, size * 0.13, 0, Math.PI * 2);
        c.fillStyle = "#81c784";
        c.fill();
      } else {
        c.beginPath();
        c.arc(cx - 10, cy - 4, 5, 0, Math.PI * 2);
        c.fillStyle = "#ff8a65";
        c.fill();
        c.beginPath();
        c.arc(cx + 10, cy + 4, 5, 0, Math.PI * 2);
        c.fillStyle = "#ffca28";
        c.fill();
        c.beginPath();
        c.arc(cx + 2, cy - 10, 4.5, 0, Math.PI * 2);
        c.fillStyle = "#f48fb1";
        c.fill();
        c.fillStyle = "#2e7d32";
        c.font = "bold 10px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("\u3053\u3046\u3048\u3093", cx, cy + 19);
      }
    }
    function drawTile(c, tile, x, y, size, isWet) {
      if (tile.kind === "empty") {
        if (tile.decor) {
          drawEmptyDecor(c, tile.decor, x, y, size);
        }
        return;
      }
      const isHinted = hintCell !== null && hintCell.row === tile.row && hintCell.col === tile.col;
      drawRoundedRect(c, x + 4, y + 4, size - 8, size - 8, 12);
      c.fillStyle = isWet ? "#e1f5fe" : isHinted ? "#fffde7" : "#ffffff";
      c.fill();
      c.lineWidth = isHinted ? 4.5 : 3;
      c.strokeStyle = isHinted ? "#ffb300" : isWet ? "#0288d1" : tile.locked ? "#607d8b" : "#90caf9";
      c.stroke();
      if (isHinted) {
        const pulse = 0.45 + 0.45 * Math.sin(time * 7);
        drawRoundedRect(c, x + 1, y + 1, size - 2, size - 2, 14);
        c.strokeStyle = `rgba(255, 179, 0, ${pulse})`;
        c.lineWidth = 4;
        c.stroke();
      }
      const cx = x + size / 2;
      const cy = y + size / 2;
      const half = size / 2 - 4;
      const pipeW = Math.max(18, size * 0.28);
      c.save();
      c.translate(cx, cy);
      c.rotate(tile.visualAngle);
      c.lineCap = "butt";
      c.lineJoin = "round";
      c.strokeStyle = "#455a64";
      c.lineWidth = pipeW + 7;
      c.beginPath();
      if (tile.kind === "straight") {
        c.moveTo(-half, 0);
        c.lineTo(half, 0);
      } else if (tile.kind === "corner") {
        c.moveTo(half, 0);
        c.lineTo(0, 0);
        c.lineTo(0, half);
      } else if (tile.kind === "tee") {
        c.moveTo(-half, 0);
        c.lineTo(half, 0);
        c.moveTo(0, 0);
        c.lineTo(0, half);
      } else if (tile.kind === "cross") {
        c.moveTo(-half, 0);
        c.lineTo(half, 0);
        c.moveTo(0, -half);
        c.lineTo(0, half);
      }
      c.stroke();
      c.strokeStyle = isWet ? "#29b6f6" : "#cfd8dc";
      c.lineWidth = pipeW;
      c.stroke();
      if (isWet) {
        c.strokeStyle = "#ffffff";
        c.lineWidth = pipeW * 0.34;
        c.setLineDash([8, 10]);
        c.lineDashOffset = -time * (delivering ? 95 : 52);
        c.stroke();
        c.setLineDash([]);
      }
      if (tile.locked && tile.kind === "cross") {
        c.beginPath();
        c.arc(0, 0, 12, 0, Math.PI * 2);
        c.fillStyle = isWet ? "#0288d1" : "#78909c";
        c.fill();
        c.strokeStyle = "#ffffff";
        c.lineWidth = 2.5;
        c.stroke();
      } else if (!tile.locked) {
        c.beginPath();
        c.arc(0, 0, 11, 0, Math.PI * 2);
        c.fillStyle = isHinted ? "#fff8e1" : "rgba(255,255,255,0.94)";
        c.fill();
        c.strokeStyle = isHinted ? "#ff9800" : "#0288d1";
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = isHinted ? "#e65100" : "#0288d1";
        c.font = "bold 13px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("\u21BB", 0, 1);
      }
      c.restore();
    }
    function drawBuildingCard(c, x, y, w, h, b, ok) {
      const cy = y + h / 2;
      drawRoundedRect(c, x, y, w, h, 14);
      c.fillStyle = ok ? "#e8f5e9" : warnTimer > 0 ? "#ffebee" : "#ffffff";
      c.fill();
      c.lineWidth = 3.5;
      c.strokeStyle = ok ? "#43a047" : warnTimer > 0 ? "#ff7043" : b.roof;
      c.stroke();
      const bx = x + w * 0.34;
      const by = cy - 6;
      if (b.isSchool) {
        drawRoundedRect(c, bx - 22, by - 14, 44, 28, 4);
        c.fillStyle = "#fff9c4";
        c.fill();
        c.strokeStyle = b.roof;
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = b.roof;
        c.fillRect(bx - 24, by - 18, 48, 7);
        c.beginPath();
        c.arc(bx, by - 14, 5, 0, Math.PI * 2);
        c.fillStyle = "#ffffff";
        c.fill();
        c.strokeStyle = "#01579b";
        c.lineWidth = 1.5;
        c.stroke();
        c.fillStyle = ok ? "#ffeb3b" : "#b3e5fc";
        c.fillRect(bx - 16, by - 6, 9, 8);
        c.fillRect(bx + 7, by - 6, 9, 8);
        c.fillStyle = "#8d6e63";
        c.fillRect(bx - 4, by + 2, 8, 12);
      } else {
        c.fillStyle = "#fff8e1";
        c.fillRect(bx - 16, by - 6, 32, 20);
        c.strokeStyle = b.roof;
        c.lineWidth = 2;
        c.strokeRect(bx - 16, by - 6, 32, 20);
        c.beginPath();
        c.moveTo(bx - 20, by - 5);
        c.lineTo(bx, by - 21);
        c.lineTo(bx + 20, by - 5);
        c.closePath();
        c.fillStyle = b.roof;
        c.fill();
        c.fillStyle = ok ? "#ffeb3b" : "#b3e5fc";
        c.fillRect(bx - 11, by - 1, 9, 8);
        c.fillStyle = "#8d6e63";
        c.fillRect(bx + 3, by + 1, 8, 13);
      }
      const fx = x + w * 0.76;
      const fy = cy + 6;
      if (ok) {
        drawRoundedRect(c, fx - 14, fy, 28, 8, 4);
        c.fillStyle = "#0288d1";
        c.fill();
        const speed = delivering ? 3.2 : 2.1;
        for (let i = 0; i < 6; i++) {
          const phase = (time * speed + i * 0.17) % 1;
          const side = i % 2 === 0 ? -1 : 1;
          const spread = (8 + i % 3 * 4) * side;
          const dx = fx + spread * phase;
          const dy = fy - Math.sin(phase * Math.PI) * (delivering ? 26 : 19);
          c.beginPath();
          c.arc(dx, dy, 3.2, 0, Math.PI * 2);
          c.fillStyle = "#29b6f6";
          c.fill();
        }
      } else {
        c.fillStyle = "#b0bec5";
        c.font = "bold 12px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("\u307E\u3060\u2026", fx, fy - 6);
      }
      c.fillStyle = ok ? "#2e7d32" : "#12334d";
      c.font = "bold 12px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(ok ? `${b.label} \u{1F4A7}OK!` : b.label, x + w / 2, y + h - 13);
    }
    function render() {
      if (!ctx) return;
      const c = ctx;
      c.clearRect(0, 0, width, height);
      const { leftW, rightW, cellSize, gridX, gridY, gridW } = getLayout();
      const { wet, reached } = computeFlow();
      const bgGrad = c.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "#d8f3ff");
      bgGrad.addColorStop(1, "#dcf4d4");
      c.fillStyle = bgGrad;
      c.fillRect(0, 0, width, height);
      const towerX = 12;
      const towerW = leftW - 22;
      const midRowY = gridY + cellSize * 1.5;
      const sourceRowY = gridY + (pattern.sourceRow + 0.5) * cellSize;
      c.strokeStyle = "#455a64";
      c.lineWidth = 24;
      c.beginPath();
      c.moveTo(towerX + towerW - 6, sourceRowY);
      c.lineTo(gridX + 6, sourceRowY);
      c.stroke();
      c.strokeStyle = "#29b6f6";
      c.lineWidth = 16;
      c.stroke();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 5;
      c.setLineDash([7, 9]);
      c.lineDashOffset = -time * 52;
      c.stroke();
      c.setLineDash([]);
      const towerH = cellSize * 3 - 20;
      const towerY = gridY + 10;
      drawRoundedRect(c, towerX, towerY, towerW, towerH, 18);
      c.fillStyle = "#ffffff";
      c.fill();
      c.strokeStyle = "#0288d1";
      c.lineWidth = 4;
      c.stroke();
      c.save();
      drawRoundedRect(c, towerX + 8, towerY + 56, towerW - 16, towerH - 64, 12);
      c.clip();
      const waterTop = towerY + 72;
      c.fillStyle = "#e1f5fe";
      c.fillRect(towerX + 8, towerY + 56, towerW - 16, towerH - 64);
      c.beginPath();
      c.moveTo(towerX + 8, towerY + towerH);
      for (let wx = 0; wx <= towerW - 16; wx += 8) {
        const wy = waterTop + Math.sin(time * 3 + wx * 0.08) * 4;
        c.lineTo(towerX + 8 + wx, wy);
      }
      c.lineTo(towerX + towerW - 8, towerY + towerH);
      c.closePath();
      c.fillStyle = "rgba(79, 195, 247, 0.45)";
      c.fill();
      c.restore();
      drawRoundedRect(c, towerX + 10, towerY + 10, towerW - 20, 40, 14);
      c.fillStyle = "#0288d1";
      c.fill();
      c.fillStyle = "#ffffff";
      c.font = "bold 11px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("\u3058\u3087\u3046\u3059\u3044\u30FB\u306F\u3044\u3059\u3044", towerX + towerW / 2, towerY + 30);
      if (!delivering) {
        drawSpriteFitted(
          c,
          shizukuImg,
          towerX + towerW / 2,
          midRowY + 18 + Math.sin(time * 3.2) * 5,
          Math.min(82, towerW - 14),
          82
        );
      }
      for (let r0 = 0; r0 < ROWS; r0++) {
        for (let c0 = 0; c0 < COLS; c0++) {
          const px = gridX + c0 * cellSize;
          const py = gridY + r0 * cellSize;
          drawTile(c, grid[r0][c0], px, py, cellSize, wet[r0][c0]);
        }
      }
      const destX = width - rightW + 8;
      const destW = rightW - 18;
      pattern.buildings.forEach((b, idx) => {
        const by = gridY + b.row * cellSize;
        const cy = by + cellSize / 2;
        const ok = reached[idx];
        c.strokeStyle = "#455a64";
        c.lineWidth = 22;
        c.beginPath();
        c.moveTo(gridX + gridW - 6, cy);
        c.lineTo(destX + 6, cy);
        c.stroke();
        c.strokeStyle = ok ? "#29b6f6" : "#cfd8dc";
        c.lineWidth = 14;
        c.stroke();
        if (ok) {
          c.strokeStyle = "#ffffff";
          c.lineWidth = 4.5;
          c.setLineDash([6, 8]);
          c.lineDashOffset = -time * (delivering ? 95 : 52);
          c.stroke();
          c.setLineDash([]);
        }
        drawBuildingCard(c, destX, by + 6, destW, cellSize - 12, b, ok);
      });
      for (const sp of sparkles) {
        c.save();
        c.globalAlpha = Math.max(0, sp.life / 0.75);
        c.fillStyle = sp.color;
        c.beginPath();
        c.arc(sp.x, sp.y, 4.5, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      if (delivering) {
        celebration.drawShizukuCelebrating(
          c,
          shizukuCrown,
          towerX + towerW / 2,
          midRowY + 18,
          Math.min(82, towerW - 14),
          82
        );
      }
      celebration.drawFront(c);
    }
    return {
      mount(container) {
        const meta = STAGES[9];
        container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">\u3053\u3046\u3066\u3044 9 / 9</span>
              <span class="pattern-pill">\u30D1\u30BF\u30FC\u30F3 ${patternIdx + 1}/${DISTRIBUTION_PATTERNS.length}\u30FB${pattern.name}</span>
              <h2 class="stage-heading">${meta.nameHtml}\u300C${meta.missionTitleHtml}\u300D</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>\u21BB \u3084\u308A\u306A\u304A\u3059</button>
              <button class="btn btn-soft" data-back-map>\u30DE\u30C3\u30D7\u306B\u3082\u3069\u308B</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-soft" data-hint-btn>\u{1F4A1} \u30D2\u30F3\u30C8\u3092\u307F\u308B</button>
            <button class="btn btn-primary" data-deliver-btn>\u307F\u3093\u306A\u306B${r("\u6C34", "\u307F\u305A")}\u3092${r("\u5C4A", "\u3068\u3069")}\u3051\u308B\uFF01</button>
          </div>
        </div>
      `;
        instructionEl = container.querySelector("[data-inst]");
        wrapEl = container.querySelector("[data-canvas-wrap]");
        canvas = container.querySelector("canvas");
        ctx = canvas ? canvas.getContext("2d") : null;
        deliverBtn = container.querySelector("[data-deliver-btn]");
        hintBtn = container.querySelector("[data-hint-btn]");
        container.querySelector("[data-restart-stage]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onRestart?.(9);
        });
        container.querySelector("[data-back-map]")?.addEventListener("click", () => {
          sound.playPlop();
          callbacks.onBackToMap();
        });
        hintBtn?.addEventListener("click", showHint);
        deliverBtn?.addEventListener("click", tryDeliver);
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
          pointerHandler = handlePointerDown;
          canvas.addEventListener("pointerdown", pointerHandler);
        }
        resizeHandler = () => {
          if (canvas && wrapEl) {
            const res = resizeCanvasToContainer(canvas, wrapEl);
            width = res.width;
            height = res.height;
          }
        };
        window.addEventListener("resize", resizeHandler);
        prevReached = computeFlow().reached;
        updateInstruction();
        render();
      },
      update(dt) {
        time += dt;
        if (warnTimer > 0) warnTimer = Math.max(0, warnTimer - dt);
        if (hintCell) {
          hintCell.timer -= dt;
          if (hintCell.timer <= 0) hintCell = null;
        }
        for (let r0 = 0; r0 < ROWS; r0++) {
          for (let c0 = 0; c0 < COLS; c0++) {
            const tile = grid[r0][c0];
            const target = tile.rot * Math.PI / 2;
            let diff = target - tile.visualAngle;
            while (diff < -Math.PI) diff += Math.PI * 2;
            while (diff > Math.PI) diff -= Math.PI * 2;
            if (Math.abs(diff) < 5e-3) {
              tile.visualAngle = target;
            } else {
              tile.visualAngle += diff * Math.min(1, dt * 18);
            }
          }
        }
        for (let i = sparkles.length - 1; i >= 0; i--) {
          sparkles[i].x += sparkles[i].vx * dt;
          sparkles[i].y += sparkles[i].vy * dt;
          sparkles[i].life -= dt;
          if (sparkles[i].life <= 0) sparkles.splice(i, 1);
        }
        if (delivering) {
          const { leftW, cellSize, gridY } = getLayout();
          const towerX = 12;
          const towerW = leftW - 22;
          const midRowY = gridY + cellSize * 1.5;
          celebration.update(dt, towerX + towerW / 2, midRowY + 18);
          if (!completed) {
            deliverTimer += dt;
            if (deliverTimer >= 1.35) {
              completed = true;
              callbacks.onComplete(9);
            }
          }
        }
        render();
      },
      destroy() {
        if (resizeHandler) window.removeEventListener("resize", resizeHandler);
        if (canvas && pointerHandler) canvas.removeEventListener("pointerdown", pointerHandler);
      }
    };
  }

  // src/main.ts
  var hudBar = document.getElementById("hud-bar");
  var mainStage = document.getElementById("main-stage");
  var mudVignette = document.getElementById("mud-vignette");
  var mode = "title";
  var paused = false;
  var toastTimer = null;
  var toastEl = null;
  var stageElapsedSec = 0;
  function makeInitialCleared() {
    return { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false, 8: false, 9: false };
  }
  function makeInitialRecords() {
    return {
      1: { clearCount: 0, bestTimeSec: null },
      2: { clearCount: 0, bestTimeSec: null },
      3: { clearCount: 0, bestTimeSec: null },
      4: { clearCount: 0, bestTimeSec: null },
      5: { clearCount: 0, bestTimeSec: null },
      6: { clearCount: 0, bestTimeSec: null },
      7: { clearCount: 0, bestTimeSec: null },
      8: { clearCount: 0, bestTimeSec: null },
      9: { clearCount: 0, bestTimeSec: null }
    };
  }
  var progress = {
    cleared: makeInitialCleared(),
    records: makeInitialRecords(),
    quizRecord: {
      plays: 0,
      bestFirstTry: 0,
      totalQuestions: 9
    },
    currentStage: null,
    shizukuLevel: 0,
    muted: false
  };
  var activeMapView = null;
  var activeGoalView = null;
  var activeQuizView = null;
  var activeStageCtrl = null;
  var activeModalFx = null;
  var activeModalBackdrop = null;
  function countStamps() {
    return STAGE_ORDER.filter((id) => progress.cleared[id]).length;
  }
  function updateVignette() {
    const cleared = countStamps();
    const opacity = Math.max(0, 0.72 * (1 - cleared / 8));
    mudVignette.style.opacity = opacity.toFixed(2);
  }
  function renderHud() {
    const earnedCount = countStamps();
    const stampsHtml = STAGE_ORDER.map((id) => {
      const earned = progress.cleared[id];
      const meta = STAGES[id];
      return `
      <div class="stamp-slot stamp-slot-compact ${earned ? "earned" : ""}" title="${id}. ${meta.plainName}">
        <span class="stamp-dot">${earned ? "\u2605" : id}</span>
      </div>
    `;
    }).join("");
    const isQuiz = mode === "quiz";
    hudBar.innerHTML = `
    <div class="hud-brand">
      <img class="hud-shizuku-mini" src="${getShizukuSprite(progress.shizukuLevel)}" alt="\u3057\u305A\u304F\u3061\u3083\u3093">
      <span class="hud-brand-text">${r("\u6D44\u6C34\u5834", "\u3058\u3087\u3046\u3059\u3044\u3058\u3087\u3046")}\u305F\u3093\u3051\u3093</span>
    </div>
    <div class="stamp-rack stamp-rack-9" aria-label="\u63A2\u691C\u30B9\u30BF\u30F3\u30D7">
      <span class="stamp-counter-pill">\u2605 ${earnedCount}/9</span>
      ${stampsHtml}
    </div>
    <div class="hud-actions">
      <button class="btn ${isQuiz ? "btn-gold" : "btn-soft"} btn-hud-quiz" data-quiz-btn aria-label="\u30AF\u30A4\u30BA\u30B3\u30FC\u30CA\u30FC">
        <span class="quiz-q-badge">?</span> <span class="hud-quiz-label">\u30AF\u30A4\u30BA</span>
      </button>
      <button class="btn btn-soft btn-icon" data-mute-btn aria-label="\u304A\u3068\u306E\u304D\u308A\u304B\u3048">
        ${sound.isMuted() ? "\u{1F507}" : "\u{1F50A}"}
      </button>
    </div>
  `;
    hudBar.querySelector("[data-quiz-btn]")?.addEventListener("click", () => {
      sound.unlock();
      sound.playPlop();
      if (mode === "quiz") {
        openMap(false);
      } else {
        openQuiz();
      }
    });
    hudBar.querySelector("[data-mute-btn]")?.addEventListener("click", () => {
      sound.unlock();
      progress.muted = sound.toggleMute();
      renderHud();
    });
    updateVignette();
    syncWindowGameState();
  }
  function showToast(html, isGood = false) {
    if (toastEl) {
      toastEl.remove();
      toastEl = null;
    }
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    const el = document.createElement("div");
    el.className = `feedback-toast ${isGood ? "is-good" : ""}`;
    el.innerHTML = html;
    mainStage.appendChild(el);
    toastEl = el;
    toastTimer = window.setTimeout(() => {
      if (toastEl === el) {
        el.remove();
        toastEl = null;
      }
    }, 3400);
  }
  function clearModalFx() {
    if (activeModalFx) {
      activeModalFx.destroy();
      activeModalFx = null;
    }
    if (activeModalBackdrop) {
      activeModalBackdrop.remove();
      activeModalBackdrop = null;
    }
  }
  function clearActiveViews() {
    clearModalFx();
    if (activeMapView) {
      activeMapView.destroy();
      activeMapView = null;
    }
    if (activeGoalView) {
      activeGoalView.destroy();
      activeGoalView = null;
    }
    if (activeQuizView) {
      activeQuizView.destroy();
      activeQuizView = null;
    }
    if (activeStageCtrl) {
      activeStageCtrl.destroy();
      activeStageCtrl = null;
    }
    if (toastEl) {
      toastEl.remove();
      toastEl = null;
    }
  }
  function syncWindowGameState() {
    if (!window.game) return;
    const stamps = countStamps();
    window.game.state = {
      screen: mode === "title" ? "title" : mode === "goal" ? "gameover" : "playing",
      mode,
      score: stamps * 100 + progress.quizRecord.bestFirstTry * 20,
      lives: 3,
      player: {
        shizukuLevel: progress.shizukuLevel,
        stamps,
        currentStage: progress.currentStage
      },
      cleared: { ...progress.cleared },
      quizBest: progress.quizRecord.bestFirstTry
    };
  }
  function openMap(showTitle = false) {
    clearActiveViews();
    mode = showTitle ? "title" : "map";
    progress.currentStage = null;
    renderHud();
    sound.setAmbience(showTitle ? "none" : "map", 0.5, progress.shizukuLevel);
    activeMapView = new MapView(progress);
    activeMapView.mount(mainStage, progress, showTitle, {
      onStartFromTitle: () => {
        openMap(false);
      },
      onSelectStage: (stageId) => {
        openStage(stageId);
      },
      onOpenGoal: () => {
        openGoal();
      },
      onOpenQuiz: () => {
        openQuiz();
      },
      showToast
    });
    syncWindowGameState();
  }
  function openQuiz() {
    clearActiveViews();
    mode = "quiz";
    progress.currentStage = null;
    renderHud();
    sound.setAmbience("map", 0.45, Math.max(2, progress.shizukuLevel));
    activeQuizView = new QuizView(progress, {
      onBackToMap: () => {
        openMap(false);
      },
      onQuizFinish: (firstTryCorrect, total) => {
        progress.quizRecord.plays += 1;
        progress.quizRecord.totalQuestions = total;
        if (firstTryCorrect > progress.quizRecord.bestFirstTry) {
          progress.quizRecord.bestFirstTry = firstTryCorrect;
        }
        saveGameProgress(progress);
        syncWindowGameState();
      },
      showToast
    });
    activeQuizView.mount(mainStage);
    syncWindowGameState();
  }
  function openGoal() {
    clearActiveViews();
    mode = "goal";
    progress.currentStage = null;
    progress.shizukuLevel = 4;
    renderHud();
    sound.setAmbience("goal", 0.85, 4);
    sound.playGoalFanfare();
    activeGoalView = new GoalView();
    activeGoalView.mount(mainStage, {
      onReplayAll: () => {
        for (const id of STAGE_ORDER) {
          progress.cleared[id] = false;
        }
        progress.shizukuLevel = 0;
        saveGameProgress(progress);
        openMap(false);
      },
      onBackToMap: () => {
        openMap(false);
      },
      onOpenQuiz: () => {
        openQuiz();
      }
    });
    syncWindowGameState();
  }
  function showStageClearModal(stageId) {
    clearModalFx();
    const meta = STAGES[stageId];
    const prevLevel = progress.shizukuLevel;
    const wasAlreadyCleared = progress.cleared[stageId];
    progress.cleared[stageId] = true;
    if (meta.evolveToLevel > progress.shizukuLevel) {
      progress.shizukuLevel = meta.evolveToLevel;
    }
    const rec = progress.records[stageId];
    const clearTime = Math.max(1, Math.round(stageElapsedSec * 10) / 10);
    const isNewBest = rec.bestTimeSec === null || clearTime < rec.bestTimeSec;
    rec.clearCount += 1;
    if (isNewBest) {
      rec.bestTimeSec = clearTime;
    }
    saveGameProgress(progress);
    renderHud();
    sound.updateAmbienceParams(0.65, progress.shizukuLevel);
    sound.playStageClear();
    const evolved = progress.shizukuLevel > prevLevel;
    const isFinal = stageId === 9 && countStamps() === STAGE_ORDER.length;
    const bestLabel = rec.bestTimeSec !== null ? `${rec.bestTimeSec.toFixed(1)}\u3073\u3087\u3046` : "-";
    const backdrop = document.createElement("div");
    backdrop.className = "clear-modal-backdrop";
    backdrop.innerHTML = `
    <div class="clear-modal">
      <div class="clear-stamp-banner">
        ${wasAlreadyCleared ? `\u2728 ${meta.stampLabelHtml} \u30EA\u30D7\u30EC\u30A4\u30AF\u30EA\u30A2\uFF01` : `\u2605 ${meta.stampLabelHtml} \u30B2\u30C3\u30C8\uFF01\uFF08${countStamps()}/9\uFF09`}
      </div>
      <h2 style="margin:0;color:#01579b;font-size:clamp(20px,2.5vw,27px);">
        ${meta.circleNum} ${meta.nameHtml} \u30AF\u30EA\u30A2\uFF01
      </h2>
      <div class="clear-record-pill">
        <span>\u23F1 \u30BF\u30A4\u30E0\uFF1A<strong>${clearTime.toFixed(1)}\u3073\u3087\u3046</strong></span>
        <span>\u{1F3C6} \u30D9\u30B9\u30C8\uFF1A<strong>${bestLabel}</strong>${isNewBest && rec.clearCount > 1 ? " \u{1F389}NEW!" : ""}</span>
        <span>\u2B50 \u30AF\u30EA\u30A2\uFF1A<strong>${rec.clearCount}${r("\u56DE", "\u304B\u3044")}\u3081</strong></span>
      </div>
      <div class="clear-evolve-row">
        ${evolved ? `<img class="clear-shizuku clear-shizuku-prev" src="${getShizukuSprite(prevLevel)}" alt="\u307E\u3048\u306E\u3057\u305A\u304F\u3061\u3083\u3093"><span class="clear-evolve-arrow">\u27A1</span>` : ""}
        <div class="clear-shizuku-stage" data-celebrate-target>
          <div class="clear-shizuku-rays" aria-hidden="true"></div>
          <div class="clear-shizuku-halo" aria-hidden="true"></div>
          <span class="clear-sparkle-orb orb-1" aria-hidden="true">\u2726</span>
          <span class="clear-sparkle-orb orb-2" aria-hidden="true">\u2727</span>
          <span class="clear-sparkle-orb orb-3" aria-hidden="true">\u2726</span>
          <img class="clear-shizuku is-celebrating" src="${getShizukuSprite(progress.shizukuLevel)}" alt="\u3088\u308D\u3053\u3076\u3057\u305A\u304F\u3061\u3083\u3093">
        </div>
      </div>
      <div style="font-weight:800;color:#0277bd;font-size:clamp(14px,1.55vw,17px);line-height:1.6;">
        \u300C${meta.shizukuClearLineHtml}\u300D
      </div>
      <div class="clear-navi-row">
        <img src="${getNaviForStage(stageId).file}" alt="${getNaviForStage(stageId).name}">
        <span>${getNaviForStage(stageId).name}\uFF08${getNaviForStage(stageId).role}\uFF09\u300C${getNaviForStage(stageId).clearLine}\u300D</span>
      </div>
      <div class="clear-learn-box">
        <div class="clear-learn-tag">\u304A\u307C\u3048\u3088\u3046\uFF01 ${meta.learnWordHtml}</div>
        <div>${meta.learnSummaryHtml}</div>
      </div>
      <div class="clear-modal-actions">
        <button class="btn btn-soft" data-replay-stage-btn>\u21BB \u3082\u3046\u3044\u3061\u3069\u3042\u305D\u3076</button>
        <button class="btn ${isFinal ? "btn-gold" : "btn-primary"}" data-next-btn>
          ${isFinal ? `\u{1F3C6} \u30B4\u30FC\u30EB${r("\u753B\u9762", "\u304C\u3081\u3093")}\u3078\u3059\u3059\u3080\uFF01` : `\u30DE\u30C3\u30D7\u306B\u3082\u3069\u3063\u3066 \u3064\u304E\u3078\u3059\u3059\u3080\uFF01`}
        </button>
      </div>
    </div>
  `;
    backdrop.querySelector("[data-replay-stage-btn]")?.addEventListener("click", () => {
      sound.playPlop();
      clearModalFx();
      openStage(stageId);
    });
    backdrop.querySelector("[data-next-btn]")?.addEventListener("click", () => {
      sound.playPlop();
      clearModalFx();
      if (isFinal) {
        openGoal();
      } else {
        openMap(false);
      }
    });
    mainStage.appendChild(backdrop);
    activeModalBackdrop = backdrop;
    const targetEl = backdrop.querySelector("[data-celebrate-target]");
    activeModalFx = new ModalCelebrationOverlay(backdrop, targetEl);
  }
  function openStage(stageId) {
    clearActiveViews();
    mode = "stage";
    progress.currentStage = stageId;
    stageElapsedSec = 0;
    renderHud();
    const stageAmbience = {
      1: { scene: "intake", intensity: 0.55 },
      2: { scene: "intake", intensity: 0.5 },
      3: { scene: "sedimentation", intensity: 0.52 },
      4: { scene: "sedimentation", intensity: 0.6 },
      5: { scene: "sedimentation", intensity: 0.45 },
      6: { scene: "sedimentation", intensity: 0.5 },
      7: { scene: "filtration", intensity: 0.44 },
      8: { scene: "disinfection", intensity: 0.46 },
      9: { scene: "distribution", intensity: 0.5 }
    }[stageId];
    sound.setAmbience(stageAmbience.scene, stageAmbience.intensity, progress.shizukuLevel);
    const callbacks = {
      onComplete: (id) => {
        showStageClearModal(id);
      },
      onRestart: (id) => {
        openStage(id);
      },
      onBackToMap: () => {
        openMap(false);
      },
      showToast
    };
    if (stageId === 1) activeStageCtrl = createStage1Intake(callbacks);
    else if (stageId === 2) activeStageCtrl = createStage2GritChamber(callbacks);
    else if (stageId === 3) activeStageCtrl = createStage3ReceivingWell(callbacks);
    else if (stageId === 4) activeStageCtrl = createStage4RapidMixing(callbacks);
    else if (stageId === 5) activeStageCtrl = createStage5Flocculation(callbacks);
    else if (stageId === 6) activeStageCtrl = createStage6Sedimentation(callbacks);
    else if (stageId === 7) activeStageCtrl = createStage7Filtration(callbacks);
    else if (stageId === 8) activeStageCtrl = createStage8Disinfection(callbacks);
    else activeStageCtrl = createStage9Distribution(callbacks);
    activeStageCtrl.mount(mainStage);
    syncWindowGameState();
  }
  function step(dt) {
    if (paused) return;
    const clamped = Math.min(0.05, Math.max(0, dt));
    if (mode === "stage" && !activeModalBackdrop) {
      stageElapsedSec += clamped;
    }
    activeMapView?.update(clamped);
    activeGoalView?.update(clamped);
    activeQuizView?.update(clamped);
    activeStageCtrl?.update(clamped);
    activeModalFx?.update(clamped);
  }
  var lastTs = performance.now();
  function loop(ts) {
    const dt = (ts - lastTs) / 1e3;
    lastTs = ts;
    step(dt);
    requestAnimationFrame(loop);
  }
  window.game = {
    state: {
      screen: "title",
      mode: "title",
      score: 0,
      lives: 3,
      player: { shizukuLevel: 0, stamps: 0, currentStage: null },
      cleared: makeInitialCleared(),
      quizBest: 0
    },
    sim(seconds) {
      const steps = Math.max(1, Math.ceil(seconds / 0.016));
      const dt = seconds / steps;
      for (let i = 0; i < steps; i++) step(dt);
      syncWindowGameState();
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    openStage(stageId) {
      openStage(stageId);
    },
    openQuiz() {
      openQuiz();
    },
    quizCorrectIndex() {
      return activeQuizView?.getCurrentCorrectIndex() ?? null;
    },
    completeCurrentStage() {
      if (progress.currentStage) {
        showStageClearModal(progress.currentStage);
      }
    },
    goToGoal() {
      for (const id of STAGE_ORDER) progress.cleared[id] = true;
      progress.shizukuLevel = 4;
      openGoal();
    }
  };
  preloadAllSprites();
  openMap(true);
  requestAnimationFrame(loop);
  void loadSavedState().then((saved) => {
    if (!saved) return;
    for (const id of STAGE_ORDER) {
      if (saved.cleared?.[id]) progress.cleared[id] = true;
      if (saved.records?.[id]) {
        progress.records[id] = {
          clearCount: saved.records[id].clearCount ?? 0,
          bestTimeSec: saved.records[id].bestTimeSec ?? null
        };
      }
    }
    if (saved.quizRecord) {
      progress.quizRecord = {
        plays: saved.quizRecord.plays ?? 0,
        bestFirstTry: saved.quizRecord.bestFirstTry ?? 0,
        totalQuestions: saved.quizRecord.totalQuestions ?? 9
      };
    }
    if (typeof saved.shizukuLevel === "number") {
      progress.shizukuLevel = Math.max(0, Math.min(4, saved.shizukuLevel));
    }
    renderHud();
    if (mode === "map") {
      openMap(false);
    }
  });
})();
