import { sound } from '../audio';
import { StageCelebrationFx } from '../celebrationFx';
import { r, STAGES } from '../ruby';
import type { StageCallbacks, StageController } from '../types';
import {
  drawRoundedRect,
  drawSpriteFitted,
  getCanvasPointerPos,
  loadSprite,
  resizeCanvasToContainer,
} from './canvasUtils';

interface MudParticle {
  x: number; // normalized 0..1 inside pool
  y: number; // normalized 0..1 inside pool
  vx: number;
  vy: number;
  radius: number;
  state: 'floating' | 'clumping' | 'sinking' | 'settled';
  clumpSize: number;
  phase: number;
  orbitAngle?: number;
  orbitRx?: number;
  orbitRy?: number;
  orbitSpeed?: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

type DriftPattern = 'wave' | 'swirl' | 'clusters' | 'scatter';

const DRIFT_PATTERNS: Array<{ id: DriftPattern; label: string }> = [
  { id: 'wave', label: 'ゆらゆら なみ' },
  { id: 'swirl', label: 'くるくる うず' },
  { id: 'clusters', label: 'ふたつの くも' },
  { id: 'scatter', label: 'ふわふわ ランダム' },
];

let lastSedimentPatternIdx = -1;

function pickSedimentPatternIndex(): number {
  const candidates = DRIFT_PATTERNS.map((_, i) => i).filter((i) => i !== lastSedimentPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastSedimentPatternIdx = chosen;
  return chosen;
}

export function createStage6Sedimentation(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let coagBtn: HTMLButtonElement | null = null;
  let settleWaveBtn: HTMLButtonElement | null = null;

  const patternIdx = pickSedimentPatternIndex();
  const driftPattern = DRIFT_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;
  let coagulantAdded = false;
  let settledCount = 0;
  const totalParticles = 16 + Math.floor(Math.random() * 5); // 16..20 particles each run
  let celebrating = false;
  let completed = false;
  let clearDelay = 0;
  const celebration = new StageCelebrationFx();

  const particles: MudParticle[] = [];
  const ripples: Ripple[] = [];

  // Build varied initial positions, sizes, and drift behaviors per pattern
  const swirlDir = Math.random() < 0.5 ? 1 : -1;
  const cluster1 = { x: 0.2 + Math.random() * 0.1, y: 0.25 + Math.random() * 0.15 };
  const cluster2 = { x: 0.56 + Math.random() * 0.12, y: 0.42 + Math.random() * 0.18 };

  for (let i = 0; i < totalParticles; i++) {
    const sizeTier = 9 + Math.floor(Math.random() * 9); // 9..17 px radius
    const phase = Math.random() * Math.PI * 2;

    if (driftPattern.id === 'swirl') {
      const orbitAngle = (Math.PI * 2 * i) / totalParticles + (Math.random() - 0.5) * 0.3;
      const orbitRx = 0.08 + Math.random() * 0.24;
      const orbitRy = 0.08 + Math.random() * 0.2;
      const orbitSpeed = (0.28 + Math.random() * 0.22) * swirlDir;
      const cx = 0.42;
      const cy = 0.4;
      particles.push({
        x: Math.max(0.08, Math.min(0.76, cx + Math.cos(orbitAngle) * orbitRx)),
        y: Math.max(0.12, Math.min(0.68, cy + Math.sin(orbitAngle) * orbitRy)),
        vx: 0,
        vy: 0,
        radius: sizeTier,
        state: 'floating',
        clumpSize: 1,
        phase,
        orbitAngle,
        orbitRx,
        orbitRy,
        orbitSpeed,
      });
    } else if (driftPattern.id === 'clusters') {
      const center = i % 2 === 0 ? cluster1 : cluster2;
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * 0.13;
      particles.push({
        x: Math.max(0.08, Math.min(0.76, center.x + Math.cos(angle) * dist)),
        y: Math.max(0.12, Math.min(0.68, center.y + Math.sin(angle) * dist)),
        vx: (Math.random() - 0.5) * 0.06,
        vy: (Math.random() - 0.5) * 0.04,
        radius: sizeTier,
        state: 'floating',
        clumpSize: 1,
        phase,
      });
    } else if (driftPattern.id === 'wave') {
      const cols = Math.ceil(totalParticles / 3);
      const col = i % cols;
      const row = Math.floor(i / cols);
      particles.push({
        x: Math.max(0.08, Math.min(0.75, 0.1 + (col / Math.max(1, cols - 1)) * 0.62 + (Math.random() - 0.5) * 0.06)),
        y: Math.max(0.12, Math.min(0.66, 0.18 + row * 0.2 + (Math.random() - 0.5) * 0.06)),
        vx: (0.025 + Math.random() * 0.03) * (row % 2 === 0 ? 1 : -1),
        vy: (Math.random() - 0.5) * 0.02,
        radius: sizeTier,
        state: 'floating',
        clumpSize: 1,
        phase,
      });
    } else {
      particles.push({
        x: 0.09 + Math.random() * 0.67,
        y: 0.12 + Math.random() * 0.56,
        vx: (Math.random() - 0.5) * 0.11,
        vy: (Math.random() - 0.5) * 0.075,
        radius: sizeTier,
        state: 'floating',
        clumpSize: 1,
        phase,
      });
    }
  }

  const shizukuMuddy = loadSprite('assets/sprites/shizuku_stage2.png');
  const shizukuBrighter = loadSprite('assets/sprites/shizuku_stage3.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function getPoolRect() {
    const padX = Math.max(28, width * 0.07);
    const topY = 58;
    const poolW = width - padX * 2;
    const poolH = Math.max(180, height - topY - 22);
    return { x: padX, y: topY, w: poolW, h: poolH };
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round((settledCount / totalParticles) * 100);
    if (!coagulantAdded) {
      instructionEl.innerHTML = `<span>ステップ1：<strong>「${r('池', 'いけ')}をしずかにする」</strong>をおして、できたフロックがしずみやすいようにしよう！</span><span>きれい${r('度', 'ど')}：0%</span>`;
    } else if (settledCount < totalParticles) {
      instructionEl.innerHTML = `<span>ステップ2：うかんでいる<strong>フロック</strong>をタップして${r('底', 'そこ')}にしずめ、${r('上', 'うえ')}のきれいな${r('水', 'みず')}をのこそう！</span><span>きれい${r('度', 'ど')}：<strong>${pct}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>やったね！ フロックが${r('底', 'そこ')}にしずんで、${r('上', 'うえ')}のほうにきれいな${r('水', 'みず')}がのこったよ！</span><span>きれい${r('度', 'ど')}：<strong>100%</strong></span>`;
    }
    if (coagBtn) coagBtn.style.display = coagulantAdded ? 'none' : 'inline-flex';
    if (settleWaveBtn) settleWaveBtn.style.display = coagulantAdded && !completed ? 'inline-flex' : 'none';
  }

  function addCoagulant(): void {
    if (coagulantAdded) return;
    coagulantAdded = true;
    sound.playWaterSplash(0.85);
    sound.playPokoPoko(3, 0.42);
    sound.updateAmbienceParams(0.65, 2.2);
    const pool = getPoolRect();
    for (let i = 0; i < 6; i++) {
      ripples.push({
        x: pool.x + pool.w * (0.15 + i * 0.14),
        y: pool.y + 24,
        r: 6,
        alpha: 1,
      });
    }
    callbacks.showToast(`${r('池', 'いけ')}がしずかになったよ！ うかんでいるフロックをタップして${r('底', 'そこ')}にしずめよう！`, true);
    updateInstruction();
  }

  function sinkNearby(px: number, py: number, radiusPx: number): number {
    const pool = getPoolRect();
    let hit = 0;
    for (const p of particles) {
      if (p.state !== 'floating') continue;
      const sx = pool.x + p.x * pool.w;
      const sy = pool.y + p.y * pool.h;
      const dist = Math.hypot(sx - px, sy - py);
      if (dist <= radiusPx) {
        p.state = 'sinking';
        p.clumpSize = 1.45;
        p.vx *= 0.2;
        p.vy = 0.24 + Math.random() * 0.14;
        hit++;
      }
    }
    return hit;
  }

  function triggerSettleAssist(): void {
    if (!coagulantAdded || completed) return;
    const pool = getPoolRect();
    let count = 0;
    for (const p of particles) {
      if (p.state === 'floating' && count < 4) {
        p.state = 'sinking';
        p.clumpSize = 1.4;
        p.vx = 0;
        p.vy = 0.26;
        ripples.push({
          x: pool.x + p.x * pool.w,
          y: pool.y + p.y * pool.h,
          r: 8,
          alpha: 0.9,
        });
        count++;
      }
    }
    if (count > 0) {
      sound.playPokoPoko(3, 0.55);
    }
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    if (!coagulantAdded) {
      addCoagulant();
      return;
    }
    const hits = sinkNearby(x, y, 68);
    ripples.push({ x, y, r: 10, alpha: 1 });
    if (hits > 0) {
      sound.playWaterSplash(0.75);
    } else {
      sound.playBubble(0.92, 0.13);
    }
  }

  function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
    const rCh = Math.round(a[0] + (b[0] - a[0]) * t);
    const gCh = Math.round(a[1] + (b[1] - a[1]) * t);
    const bCh = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${rCh}, ${gCh}, ${bCh})`;
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const pool = getPoolRect();
    const clarity = settledCount / totalParticles;

    // Sky/facility backdrop
    const bgGrad = c.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#dff5ff');
    bgGrad.addColorStop(1, '#bce6fb');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    // Concrete basin outer wall
    drawRoundedRect(c, pool.x - 10, pool.y - 8, pool.w + 20, pool.h + 18, 16);
    c.fillStyle = '#cfd8dc';
    c.fill();
    c.strokeStyle = '#78909c';
    c.lineWidth = 3;
    c.stroke();

    // Water fill transitions from murky brown to clear pale blue!
    const topWater = lerpColor([168, 140, 104], [140, 214, 248], clarity);
    const botWater = lerpColor([124, 96, 65], [90, 178, 224], clarity);
    const waterGrad = c.createLinearGradient(0, pool.y, 0, pool.y + pool.h);
    waterGrad.addColorStop(0, topWater);
    waterGrad.addColorStop(1, botWater);
    drawRoundedRect(c, pool.x, pool.y, pool.w, pool.h, 10);
    c.fillStyle = waterGrad;
    c.fill();

    // Accumulated mud layer at the bottom of the basin
    const mudHeight = 12 + clarity * Math.min(44, pool.h * 0.22);
    c.save();
    drawRoundedRect(c, pool.x, pool.y, pool.w, pool.h, 10);
    c.clip();

    c.fillStyle = '#795548';
    c.beginPath();
    c.moveTo(pool.x, pool.y + pool.h);
    for (let x = 0; x <= pool.w; x += 24) {
      const wave = Math.sin(x * 0.03) * 4;
      c.lineTo(pool.x + x, pool.y + pool.h - mudHeight + wave);
    }
    c.lineTo(pool.x + pool.w, pool.y + pool.h);
    c.closePath();
    c.fill();

    // Mud bottom label
    if (clarity > 0.15) {
      c.fillStyle = 'rgba(255,248,225,0.92)';
      c.font = 'bold 14px sans-serif';
      c.textAlign = 'center';
      c.fillText('しずんだ どろ（にごり）', pool.x + pool.w / 2, pool.y + pool.h - 10);
    }

    // Draw Shizuku-chan floating gently in the upper water (when celebrating, drawn after clip so jumps/splashes soar freely!)
    const shizukuImg = clarity >= 0.65 || celebrating ? shizukuBrighter : shizukuMuddy;
    const sz = Math.min(86, pool.h * 0.36);
    const sx = pool.x + pool.w * 0.84;
    const sy = pool.y + pool.h * 0.36;
    if (!celebrating) {
      drawSpriteFitted(c, shizukuImg, sx, sy + Math.sin(time * 2.6) * 6, sz, sz);
    }

    // Draw mud particles
    for (const p of particles) {
      const px = pool.x + p.x * pool.w;
      const py = pool.y + p.y * pool.h;
      const rad = p.radius * p.clumpSize;

      if (p.state === 'floating' && coagulantAdded) {
        // Soft pulsing ring inviting tap
        const pulse = 0.55 + 0.45 * Math.sin(time * 5 + p.phase);
        c.beginPath();
        c.arc(px, py, rad + 6, 0, Math.PI * 2);
        c.strokeStyle = `rgba(255, 235, 59, ${pulse})`;
        c.lineWidth = 3;
        c.stroke();
      }

      c.beginPath();
      c.arc(px, py, rad, 0, Math.PI * 2);
      c.fillStyle = p.state === 'settled' ? '#5d4037' : p.state === 'sinking' ? '#6d4c41' : '#8d6e63';
      c.fill();
      c.strokeStyle = '#4e342e';
      c.lineWidth = 2;
      c.stroke();

      // Tiny clump bumps when sinking
      if (p.state === 'sinking' || p.state === 'settled') {
        c.beginPath();
        c.arc(px - rad * 0.45, py - rad * 0.25, rad * 0.45, 0, Math.PI * 2);
        c.arc(px + rad * 0.45, py + rad * 0.2, rad * 0.42, 0, Math.PI * 2);
        c.fillStyle = '#5d4037';
        c.fill();
      }
    }

    // Tap ripples
    for (const rip of ripples) {
      c.beginPath();
      c.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
      c.strokeStyle = `rgba(255, 255, 255, ${rip.alpha})`;
      c.lineWidth = 3;
      c.stroke();
    }

    c.restore();

    // Top calming weir badge
    const nozzleX = pool.x + pool.w * 0.5;
    drawRoundedRect(c, nozzleX - 96, 8, 192, 40, 12);
    c.fillStyle = coagulantAdded ? '#43a047' : '#ff9800';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 14px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(coagulantAdded ? 'しずかに しずめているよ！' : 'いけを しずかにしよう', nozzleX, 28);

    if (celebrating) {
      celebration.drawShizukuCelebrating(c, shizukuBrighter, sx, sy, sz, sz);
    }
    celebration.drawFront(c);
  }

  return {
    mount(container: HTMLElement) {
      const meta = STAGES[6];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 6 / 9</span>
              <span class="pattern-pill">${driftPattern.label}</span>
              <h2 class="stage-heading">${meta.nameHtml}「${meta.missionTitleHtml}」</h2>
            </div>
            <div class="stage-header-actions">
              <button class="btn btn-soft" data-restart-stage>↻ やりなおす</button>
              <button class="btn btn-soft" data-back-map>マップにもどる</button>
            </div>
          </div>
          <div class="stage-instruction" data-inst></div>
          <div class="stage-canvas-wrap" data-canvas-wrap>
            <canvas class="stage-canvas"></canvas>
          </div>
          <div class="stage-controls-bar">
            <button class="btn btn-gold" data-coag-btn>① ${r('池', 'いけ')}をしずかにする</button>
            <button class="btn btn-primary" data-wave-btn style="display:none;">ゆっくりしずめる（おたすけ）</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      coagBtn = container.querySelector('[data-coag-btn]');
      settleWaveBtn = container.querySelector('[data-wave-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(6);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      coagBtn?.addEventListener('click', addCoagulant);
      settleWaveBtn?.addEventListener('click', triggerSettleAssist);

      if (canvas && wrapEl) {
        const res = resizeCanvasToContainer(canvas, wrapEl);
        width = res.width;
        height = res.height;
        pointerHandler = handlePointerDown;
        canvas.addEventListener('pointerdown', pointerHandler);
      }

      resizeHandler = () => {
        if (canvas && wrapEl) {
          const res = resizeCanvasToContainer(canvas, wrapEl);
          width = res.width;
          height = res.height;
        }
      };
      window.addEventListener('resize', resizeHandler);
      updateInstruction();
      render();
    },

    update(dt: number) {
      time += dt;
      let newSettled = 0;

      let settledThisFrame = 0;
      for (const p of particles) {
        if (p.state === 'floating') {
          if (driftPattern.id === 'swirl' && p.orbitAngle !== undefined && p.orbitRx && p.orbitRy && p.orbitSpeed) {
            p.orbitAngle += p.orbitSpeed * dt;
            p.x = Math.max(0.07, Math.min(0.77, 0.42 + Math.cos(p.orbitAngle) * p.orbitRx));
            p.y = Math.max(0.11, Math.min(0.69, 0.4 + Math.sin(p.orbitAngle) * p.orbitRy));
          } else if (driftPattern.id === 'wave') {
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
        } else if (p.state === 'sinking') {
          p.y += p.vy * dt;
          p.vy += 0.25 * dt;
          if (p.y >= 0.88) {
            p.y = 0.88 + Math.random() * 0.04;
            p.state = 'settled';
            settledThisFrame++;
          }
        }
        if (p.state === 'settled') newSettled++;
      }

      if (newSettled !== settledCount) {
        settledCount = newSettled;
        const clarity = settledCount / totalParticles;
        sound.updateAmbienceParams(0.65 + clarity * 0.25, 2.0 + clarity * 1.2);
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
            { x: pool.x + pool.w * 0.58, y: pool.y + pool.h * 0.38 },
          ],
          { label: 'ピカピカ！' }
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
