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

interface FineSpeck {
  angle: number;
  radius: number; // 0.12 .. 0.88
  size: number;
  coated: number; // 0..1 coagulant coating
}

interface ChemDrop {
  x: number;
  y: number;
  vy: number;
}

type MixPatternId = 'cw' | 'ccw' | 'turbo' | 'swirl';

const MIX_PATTERNS: Array<{ id: MixPatternId; label: string; dir: 1 | -1 }> = [
  { id: 'cw', label: 'みぎまわり ミックス', dir: 1 },
  { id: 'ccw', label: 'ひだりまわり ミックス', dir: -1 },
  { id: 'turbo', label: 'ハイスピード こんわ', dir: 1 },
  { id: 'swirl', label: 'ぐるぐる うずまき', dir: -1 },
];

let lastMixPatternIdx = -1;

function pickMixPatternIndex(): number {
  const candidates = MIX_PATTERNS.map((_, i) => i).filter((i) => i !== lastMixPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastMixPatternIdx = chosen;
  return chosen;
}

export function createStage4RapidMixing(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let chemBtn: HTMLButtonElement | null = null;
  let mixBtn: HTMLButtonElement | null = null;

  const patternIdx = pickMixPatternIndex();
  const pattern = MIX_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;

  let chemAdded = 0;
  const chemNeeded = 3;
  let bladeAngle = 0;
  let spinSpeed = 0; // rad/s
  let mixProgress = 0; // 0..1
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  const celebration = new StageCelebrationFx();

  const specks: FineSpeck[] = [];
  for (let i = 0; i < 34; i++) {
    specks.push({
      angle: Math.random() * Math.PI * 2,
      radius: 0.16 + Math.random() * 0.72,
      size: 3.5 + Math.random() * 3.5,
      coated: 0,
    });
  }
  const chemDrops: ChemDrop[] = [];

  const shizukuBefore = loadSprite('assets/sprites/shizuku_stage1.png');
  const shizukuAfter = loadSprite('assets/sprites/shizuku_stage2.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function getLayout() {
    const tankR = Math.min(height * 0.4, width * 0.26, 145);
    const cx = width * 0.44;
    const cy = height * 0.54;
    const rightX = Math.min(width - 108, cx + tankR + 118);
    return { cx, cy, tankR, rightX };
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round(mixProgress * 100);
    if (chemAdded < chemNeeded) {
      instructionEl.innerHTML = `<span>ステップ1：<strong>「${r('凝集剤', 'ぎょうしゅうざい')}をいれる」</strong>を${chemNeeded}${r('回', 'かい')}タップして${r('薬品', 'やくひん')}をいれよう！</span><span>${r('薬品', 'やくひん')}：<strong>${chemAdded} / ${chemNeeded}</strong></span>`;
    } else if (mixProgress < 1) {
      instructionEl.innerHTML = `<span>ステップ2：${r('池', 'いけ')}やボタンを<strong>すばやくタップ</strong>して、${r('薬品', 'やくひん')}とよごれをよくまぜよう！</span><span>まざりぐあい：<strong>${pct}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>ばっちり！ ${r('凝集剤', 'ぎょうしゅうざい')}が${r('細', 'こま')}かいよごれにしっかりまざったよ！</span><span>まざりぐあい：<strong>100%</strong></span>`;
    }
    if (chemBtn) chemBtn.style.display = chemAdded < chemNeeded ? 'inline-flex' : 'none';
    if (mixBtn) mixBtn.style.display = chemAdded >= chemNeeded && !celebrating && !completed ? 'inline-flex' : 'none';
  }

  function dropChemical(): void {
    if (chemAdded >= chemNeeded || celebrating || completed) return;
    chemAdded++;
    const { cx, cy, tankR } = getLayout();
    for (let i = 0; i < 6; i++) {
      chemDrops.push({
        x: cx + (Math.random() - 0.5) * tankR * 0.45,
        y: cy - tankR - 18 - i * 8,
        vy: 150 + Math.random() * 60,
      });
    }
    sound.playWaterSplash(0.8);
    sound.playBubble(1.15 + chemAdded * 0.15, 0.15);
    if (chemAdded >= chemNeeded) {
      callbacks.showToast(
        `${r('凝集剤', 'ぎょうしゅうざい')}がはいったよ！ つぎはポンポンすばやくタップしてよくまぜよう！`,
        true
      );
    }
    updateInstruction();
  }

  function stirFast(): void {
    if (chemAdded < chemNeeded || celebrating || completed) return;
    spinSpeed = Math.min(14, spinSpeed + 3.4);
    mixProgress = Math.min(1, mixProgress + 0.085);
    sound.playStirSwirl(Math.min(1, spinSpeed / 11));
    sound.updateAmbienceParams(0.65 + mixProgress * 0.3, 1.5 + mixProgress * 0.8);
    updateInstruction();
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || celebrating || completed) return;
    getCanvasPointerPos(canvas, ev);
    if (chemAdded < chemNeeded) {
      dropChemical();
    } else {
      stirFast();
    }
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { cx, cy, tankR, rightX } = getLayout();

    const bg = c.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#dff5ff');
    bg.addColorStop(1, '#bce6fb');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    // Top dispenser nozzle
    drawRoundedRect(c, cx - 96, 8, 192, 36, 12);
    c.fillStyle = chemAdded >= chemNeeded ? '#43a047' : '#ff9800';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 14px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(
      chemAdded >= chemNeeded ? 'ぎょうしゅうざい OK!' : `ぎょうしゅうざい (${chemAdded}/${chemNeeded})`,
      cx,
      26
    );

    // Circular rapid-mixing tank
    c.beginPath();
    c.arc(cx, cy, tankR + 10, 0, Math.PI * 2);
    c.fillStyle = '#cfd8dc';
    c.fill();
    c.strokeStyle = '#78909c';
    c.lineWidth = 4;
    c.stroke();

    c.save();
    c.beginPath();
    c.arc(cx, cy, tankR, 0, Math.PI * 2);
    const wGrad = c.createRadialGradient(cx, cy, 10, cx, cy, tankR);
    wGrad.addColorStop(0, chemAdded >= chemNeeded ? '#8ad2ee' : '#9eb8c2');
    wGrad.addColorStop(1, chemAdded >= chemNeeded ? '#5ea9cc' : '#7b949e');
    c.fillStyle = wGrad;
    c.fill();
    c.clip();

    // Swirl arcs
    if (spinSpeed > 0.6) {
      c.strokeStyle = `rgba(255, 249, 196, ${Math.min(0.65, spinSpeed / 12)})`;
      c.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const a0 = bladeAngle + (i * Math.PI) / 2;
        c.beginPath();
        c.arc(cx, cy, tankR * (0.42 + (i % 2) * 0.28), a0, a0 + 0.9);
        c.stroke();
      }
    }

    // Fine dirt specks getting coated with golden-aqua coagulant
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
      c.fillStyle = '#6d4c41';
      c.fill();
    }

    // Spinning rapid-mix paddle blades
    c.save();
    c.translate(cx, cy);
    c.rotate(bladeAngle);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      drawRoundedRect(c, 8, -7, tankR * 0.66, 14, 7);
      c.fillStyle = '#0288d1';
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.stroke();
    }
    c.beginPath();
    c.arc(0, 0, 18, 0, Math.PI * 2);
    c.fillStyle = '#01579b';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.stroke();
    c.restore();

    c.restore();

    // Falling coagulant drops
    for (const d of chemDrops) {
      c.beginPath();
      c.arc(d.x, d.y, 7, 0, Math.PI * 2);
      c.fillStyle = '#ffd54f';
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.stroke();
    }

    // Right side progress + Shizuku-chan
    const meterW = 152;
    drawRoundedRect(c, rightX - meterW / 2, 24, meterW, 64, 14);
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.fill();
    c.strokeStyle = mixProgress >= 1 ? '#43a047' : '#0288d1';
    c.lineWidth = 3;
    c.stroke();

    c.fillStyle = '#01579b';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(`まざりぐあい ${Math.round(mixProgress * 100)}%`, rightX, 44);

    drawRoundedRect(c, rightX - 60, 60, 120, 16, 8);
    c.fillStyle = '#e1f5fe';
    c.fill();
    if (mixProgress > 0) {
      drawRoundedRect(c, rightX - 60, 60, Math.max(12, 120 * mixProgress), 16, 8);
      c.fillStyle = mixProgress >= 1 ? '#43a047' : '#ffb300';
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
    mount(container: HTMLElement) {
      const meta = STAGES[4];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 4 / 9</span>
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
            <button class="btn btn-gold" data-chem-btn>① ${r('凝集剤', 'ぎょうしゅうざい')}をいれる</button>
            <button class="btn btn-primary" data-mix-btn style="display:none;">② ぐるぐる すばやくまぜる！</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      chemBtn = container.querySelector('[data-chem-btn]');
      mixBtn = container.querySelector('[data-mix-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(4);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      chemBtn?.addEventListener('click', dropChemical);
      mixBtn?.addEventListener('click', stirFast);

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

      // Update falling chemical drops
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
        celebration.trigger(rightX, height * 0.58, [{ x: cx, y: ty }], { label: 'まざったよ！' });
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
