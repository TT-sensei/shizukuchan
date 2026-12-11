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

interface SandGrain {
  x: number; // 0..1 inside basin
  y: number; // 0..1 inside basin
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  rot: number;
  vRot: number;
  color: string;
  stroke: string;
  state: 'tumbling' | 'sinking' | 'settled';
  phase: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

type GritPatternId = 'river' | 'boulders' | 'waves' | 'plenty';

const GRIT_PATTERNS: Array<{ id: GritPatternId; label: string; count: number }> = [
  { id: 'river', label: 'かわの ながれ', count: 14 },
  { id: 'boulders', label: 'ごろごろ すな', count: 12 },
  { id: 'waves', label: 'ざぶざぶ なみ', count: 15 },
  { id: 'plenty', label: 'たっぷり すな', count: 16 },
];

let lastGritPatternIdx = -1;

function pickGritPatternIndex(): number {
  const candidates = GRIT_PATTERNS.map((_, i) => i).filter((i) => i !== lastGritPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastGritPatternIdx = chosen;
  return chosen;
}

export function createStage2GritChamber(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let slowBtn: HTMLButtonElement | null = null;
  let assistBtn: HTMLButtonElement | null = null;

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

  const grains: SandGrain[] = [];
  const ripples: Ripple[] = [];

  const sandPalette: Array<[string, string]> = [
    ['#a1887f', '#5d4037'],
    ['#bcaaa4', '#6d4c41'],
    ['#8d6e63', '#4e342e'],
    ['#c5a880', '#795548'],
  ];

  for (let i = 0; i < pattern.count; i++) {
    const [color, stroke] = sandPalette[i % sandPalette.length];
    const bigBoost = pattern.id === 'boulders' ? 1.25 : 1.0;
    grains.push({
      x: 0.1 + ((i * 0.19) % 0.72) + (Math.random() - 0.5) * 0.06,
      y: 0.16 + ((i * 0.23) % 0.48),
      vx: 0.14 + Math.random() * 0.1,
      vy: (Math.random() - 0.5) * 0.04,
      rx: (10 + Math.random() * 7) * bigBoost,
      ry: (8 + Math.random() * 5) * bigBoost,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 2.4,
      color,
      stroke,
      state: 'tumbling',
      phase: Math.random() * Math.PI * 2,
    });
  }

  const shizukuMuddy = loadSprite('assets/sprites/shizuku_stage0.png');
  const shizukuBrighter = loadSprite('assets/sprites/shizuku_stage1.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function getBasinRect() {
    const padX = Math.max(28, width * 0.07);
    const topY = 56;
    const w = width - padX * 2;
    const h = Math.max(180, height - topY - 22);
    return { x: padX, y: topY, w, h };
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round((settledCount / grains.length) * 100);
    if (!flowSlowed) {
      instructionEl.innerHTML = `<span>ステップ1：<strong>「${r('流', 'なが')}れを ゆっくりにする」</strong>をおして、${r('原水', 'げんすい')}のいきおいをよわめよう！</span><span>すな${r('取', 'と')}り：0%</span>`;
    } else if (settledCount < grains.length) {
      instructionEl.innerHTML = `<span>ステップ2：${r('水', 'みず')}の${r('中', 'なか')}の<strong>${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}</strong>をタップして、${r('底', 'そこ')}にしずめよう！</span><span>すな${r('取', 'と')}り：<strong>${pct}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>やったね！ ${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}が${r('底', 'そこ')}にしずんだよ！</span><span>すな${r('取', 'と')}り：<strong>100%</strong></span>`;
    }
    if (slowBtn) slowBtn.style.display = flowSlowed ? 'none' : 'inline-flex';
    if (assistBtn) assistBtn.style.display = flowSlowed && !completed && !celebrating ? 'inline-flex' : 'none';
  }

  function slowFlow(): void {
    if (flowSlowed) return;
    flowSlowed = true;
    sound.playGateOpen();
    sound.updateAmbienceParams(0.55, 0.4);
    callbacks.showToast(
      `${r('流', 'なが')}れがゆっくりになったよ！ ${r('大', 'おお')}きな${r('砂', 'すな')}や${r('土', 'つち')}をタップしてしずめよう！`,
      true
    );
    updateInstruction();
  }

  function sinkNear(px: number, py: number, radiusPx: number): number {
    const basin = getBasinRect();
    let hit = 0;
    for (const g of grains) {
      if (g.state !== 'tumbling') continue;
      const gx = basin.x + g.x * basin.w;
      const gy = basin.y + g.y * basin.h;
      if (Math.hypot(gx - px, gy - py) <= radiusPx) {
        g.state = 'sinking';
        g.vx *= 0.25;
        g.vy = 0.28 + Math.random() * 0.14;
        hit++;
      }
    }
    return hit;
  }

  function triggerAssist(): void {
    if (!flowSlowed || completed || celebrating) return;
    const basin = getBasinRect();
    let count = 0;
    for (const g of grains) {
      if (g.state === 'tumbling' && count < 4) {
        g.state = 'sinking';
        g.vx *= 0.2;
        g.vy = 0.32;
        ripples.push({
          x: basin.x + g.x * basin.w,
          y: basin.y + g.y * basin.h,
          r: 8,
          alpha: 0.9,
        });
        count++;
      }
    }
    if (count > 0) {
      sound.playPokoPoko(3, 0.45);
    }
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || completed || celebrating) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    if (!flowSlowed) {
      slowFlow();
      return;
    }
    const hits = sinkNear(x, y, 72);
    ripples.push({ x, y, r: 10, alpha: 1 });
    if (hits > 0) {
      sound.playWaterSplash(0.75);
    } else {
      sound.playBubble(0.95, 0.13);
    }
  }

  function lerpRgb(a: [number, number, number], b: [number, number, number], t: number): string {
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)})`;
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const basin = getBasinRect();
    const ratio = settledCount / grains.length;

    // Sky backdrop
    const bg = c.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#dff5ff');
    bg.addColorStop(1, '#bfe6fb');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    // Concrete basin wall with tapered bottom grit pit
    drawRoundedRect(c, basin.x - 10, basin.y - 8, basin.w + 20, basin.h + 18, 16);
    c.fillStyle = '#cfd8dc';
    c.fill();
    c.strokeStyle = '#78909c';
    c.lineWidth = 3;
    c.stroke();

    // Water gradient (murky raw water -> slightly clearer)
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

    // Flow streaks (faster before slowed, gentle after slowed)
    const flowSpd = flowSlowed ? 26 : 115;
    c.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    c.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      const fy = basin.y + 24 + i * ((basin.h - 70) / 6);
      const fx = basin.x + ((time * flowSpd + i * 110) % (basin.w + 90)) - 90;
      c.beginPath();
      c.moveTo(fx, fy);
      c.lineTo(fx + (flowSlowed ? 36 : 70), fy);
      c.stroke();
    }

    // Grit hopper pile at bottom
    const sandH = 14 + ratio * Math.min(46, basin.h * 0.24);
    c.fillStyle = '#8d6e63';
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
      c.fillStyle = 'rgba(255, 248, 225, 0.94)';
      c.font = 'bold 13px sans-serif';
      c.textAlign = 'center';
      c.fillText('しずんだ おおきな すな・つち', basin.x + basin.w / 2, basin.y + basin.h - 10);
    }

    // Draw Shizuku-chan
    const sx = basin.x + basin.w * 0.86;
    const sy = basin.y + basin.h * 0.36;
    const sz = Math.min(82, basin.h * 0.35);
    const shizukuImg = ratio >= 0.6 || celebrating ? shizukuBrighter : shizukuMuddy;
    if (!celebrating) {
      drawSpriteFitted(c, shizukuImg, sx, sy + Math.sin(time * 2.8) * 5, sz, sz);
    }

    // Draw sand & pebbles
    for (const g of grains) {
      const gx = basin.x + g.x * basin.w;
      const gy = basin.y + g.y * basin.h;

      if (g.state === 'tumbling' && flowSlowed) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 5 + g.phase);
        c.beginPath();
        c.arc(gx, gy, Math.max(g.rx, g.ry) + 6, 0, Math.PI * 2);
        c.strokeStyle = `rgba(255, 235, 59, ${pulse})`;
        c.lineWidth = 3;
        c.stroke();
      }

      c.save();
      c.translate(gx, gy);
      c.rotate(g.rot);
      c.beginPath();
      c.ellipse(0, 0, g.rx, g.ry, 0, 0, Math.PI * 2);
      c.fillStyle = g.state === 'settled' ? '#6d4c41' : g.color;
      c.fill();
      c.strokeStyle = g.stroke;
      c.lineWidth = 2;
      c.stroke();
      // Tiny rock speckle
      c.beginPath();
      c.arc(-g.rx * 0.28, -g.ry * 0.2, 2.2, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fill();
      c.restore();
    }

    // Ripples
    for (const rip of ripples) {
      c.beginPath();
      c.arc(rip.x, rip.y, rip.r, 0, Math.PI * 2);
      c.strokeStyle = `rgba(255,255,255,${rip.alpha})`;
      c.lineWidth = 3;
      c.stroke();
    }

    c.restore();

    // Top flow-slowing weir badge
    const badgeW = 192;
    const bx = basin.x + basin.w * 0.5 - badgeW / 2;
    drawRoundedRect(c, bx, 8, badgeW, 38, 12);
    c.fillStyle = flowSlowed ? '#43a047' : '#ff9800';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 14px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(flowSlowed ? 'ゆっくり ながれているよ！' : 'ながれを ゆっくりにしよう', bx + badgeW / 2, 27);

    // Left inlet baffle indicator
    const gateY = basin.y + 8 + gateAnim * 26;
    drawRoundedRect(c, basin.x - 6, gateY, 16, 46, 6);
    c.fillStyle = flowSlowed ? '#29b6f6' : '#ff9800';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.stroke();

    if (celebrating) {
      celebration.drawShizukuCelebrating(c, shizukuBrighter, sx, sy, sz, sz);
    }
    celebration.drawFront(c);
  }

  return {
    mount(container: HTMLElement) {
      const meta = STAGES[2];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 2 / 9</span>
              <span class="pattern-pill">${pattern.label}</span>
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
            <button class="btn btn-gold" data-slow-btn>① ${r('流', 'なが')}れを ゆっくりにする</button>
            <button class="btn btn-primary" data-assist-btn style="display:none;">すなを しずめる（おたすけ）</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      slowBtn = container.querySelector('[data-slow-btn]');
      assistBtn = container.querySelector('[data-assist-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(2);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      slowBtn?.addEventListener('click', slowFlow);
      assistBtn?.addEventListener('click', triggerAssist);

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
      if (flowSlowed && gateAnim < 1) {
        gateAnim = Math.min(1, gateAnim + dt * 2.4);
      }

      let newSettled = 0;
      let newlySettled = 0;
      const speedMult = flowSlowed ? 0.25 : 1.0;

      for (const g of grains) {
        if (g.state === 'tumbling') {
          g.x += g.vx * speedMult * dt;
          const waveY = pattern.id === 'waves' ? Math.sin(time * 3.5 + g.phase) * 0.05 : Math.sin(time * 2 + g.phase) * 0.02;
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
        } else if (g.state === 'sinking') {
          g.x += g.vx * dt;
          g.y += g.vy * dt;
          g.vy += 0.36 * dt;
          g.rot += g.vRot * 0.3 * dt;
          if (g.y >= 0.87) {
            g.y = 0.87 + Math.random() * 0.04;
            g.state = 'settled';
            newlySettled++;
          }
        }
        if (g.state === 'settled') newSettled++;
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
            { x: basin.x + basin.w * 0.6, y: basin.y + basin.h * 0.4 },
          ],
          { label: 'すっきり！' }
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
