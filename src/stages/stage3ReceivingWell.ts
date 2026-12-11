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

type SurgePatternId = 'bigWave' | 'sway' | 'rush' | 'rhythm';

const SURGE_PATTERNS: Array<{ id: SurgePatternId; label: string; freq: number; amp: number }> = [
  { id: 'bigWave', label: 'おおなみ ちょうせい', freq: 0.9, amp: 0.16 },
  { id: 'sway', label: 'ゆらゆら ながれ', freq: 1.25, amp: 0.14 },
  { id: 'rush', label: 'どんどん ながれこみ', freq: 0.75, amp: 0.18 },
  { id: 'rhythm', label: 'リズムなみ', freq: 1.45, amp: 0.12 },
];

let lastWellPatternIdx = -1;

function pickWellPatternIndex(): number {
  const candidates = SURGE_PATTERNS.map((_, i) => i).filter((i) => i !== lastWellPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastWellPatternIdx = chosen;
  return chosen;
}

export function createStage3ReceivingWell(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let upBtn: HTMLButtonElement | null = null;
  let downBtn: HTMLButtonElement | null = null;
  let autoBtn: HTMLButtonElement | null = null;

  const patternIdx = pickWellPatternIndex();
  const pattern = SURGE_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;

  // Water level 0..1 (target band is 0.42 .. 0.64)
  const targetMin = 0.42;
  const targetMax = 0.64;
  let gateLevel = 0.85; // starts too high/fast so player adjusts it
  let waterLevel = 0.78;
  let calmProgress = 0; // 0..1
  let waveEnergy = 1.0; // 1 = choppy, 0 = calm
  let draggingGate = false;
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  const celebration = new StageCelebrationFx();

  const shizukuImg = loadSprite('assets/sprites/shizuku_stage1.png');

  let resizeHandler: (() => void) | null = null;
  let downHandler: ((e: PointerEvent) => void) | null = null;
  let moveHandler: ((e: PointerEvent) => void) | null = null;
  let upHandler: (() => void) | null = null;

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

  function isInTargetZone(): boolean {
    return waterLevel >= targetMin && waterLevel <= targetMax;
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round(calmProgress * 100);
    if (celebrating || completed) {
      instructionEl.innerHTML = `<span>やったね！ ${r('水', 'みず')}の${r('量', 'りょう')}と${r('流', 'なが')}れがぴったりおちついたよ！</span><span>おちつき：<strong>100%</strong></span>`;
    } else if (isInTargetZone()) {
      instructionEl.innerHTML = `<span>いいぞ！ みどりの<strong>「ちょうどいい ところ」</strong>をキープして${r('波', 'なみ')}をおちつかせよう！</span><span>おちつき：<strong>${pct}%</strong></span>`;
    } else if (waterLevel > targetMax) {
      instructionEl.innerHTML = `<span>${r('水', 'みず')}がおおすぎるよ！ ${r('水門', 'すいもん')}を<strong>「▼ さげる」</strong>（またはスライド）してちょうせいしよう！</span><span>おちつき：<strong>${pct}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>${r('水', 'みず')}がすくないよ！ ${r('水門', 'すいもん')}を<strong>「▲ あげる」</strong>（またはスライド）してちょうせいしよう！</span><span>おちつき：<strong>${pct}%</strong></span>`;
    }
  }

  function adjustGate(delta: number): void {
    if (celebrating || completed) return;
    gateLevel = Math.max(0.12, Math.min(0.92, gateLevel + delta));
    sound.playPipeClick(true);
    updateInstruction();
  }

  function snapToCenter(): void {
    if (celebrating || completed) return;
    gateLevel = 0.53;
    sound.playWaterFlow(0.45, 0.65);
    callbacks.showToast(`ちょうどいい ${r('水門', 'すいもん')}のたかさに あわせたよ！ そのままおちつくのをまとう！`, true);
    updateInstruction();
  }

  function setGateFromPointerY(y: number): void {
    const { gateRect } = getLayout();
    const norm = 1 - (y - gateRect.y) / gateRect.h;
    gateLevel = Math.max(0.12, Math.min(0.92, norm));
  }

  function handlePointerDown(ev: PointerEvent): void {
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
      // Tap upper half -> raise gate, lower half -> lower gate
      const targetNorm = 1 - (y - gateRect.y) / gateRect.h;
      gateLevel = Math.max(0.12, Math.min(0.92, gateLevel + (targetNorm - gateLevel) * 0.55));
      sound.playBubble(1.0, 0.13);
    }
  }

  function handlePointerMove(ev: PointerEvent): void {
    if (!canvas || !draggingGate || celebrating || completed) return;
    const { y } = getCanvasPointerPos(canvas, ev);
    setGateFromPointerY(y);
  }

  function handlePointerUp(): void {
    draggingGate = false;
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { wellX, wellY, wellW, wellH, gateRect, meterRect } = getLayout();

    // Backdrop
    const bg = c.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#dff5ff');
    bg.addColorStop(1, '#c3e8fb');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    // Left Sluice Gate Control (水門)
    drawRoundedRect(c, gateRect.x, gateRect.y, gateRect.w, gateRect.h, 14);
    c.fillStyle = '#eceff1';
    c.fill();
    c.strokeStyle = '#607d8b';
    c.lineWidth = 3;
    c.stroke();

    // Gate track
    const trackX = gateRect.x + gateRect.w / 2;
    c.strokeStyle = '#b0bec5';
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(trackX, gateRect.y + 34);
    c.lineTo(trackX, gateRect.y + gateRect.h - 24);
    c.stroke();

    // Green ideal hint band on gate track
    const gTop = gateRect.y + (1 - targetMax) * gateRect.h;
    const gBot = gateRect.y + (1 - targetMin) * gateRect.h;
    c.strokeStyle = 'rgba(102, 187, 106, 0.65)';
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(trackX, gTop);
    c.lineTo(trackX, gBot);
    c.stroke();

    // Draggable handle
    const handleY = gateRect.y + (1 - gateLevel) * gateRect.h;
    drawRoundedRect(c, gateRect.x + 8, handleY - 18, gateRect.w - 16, 36, 10);
    c.fillStyle = isInTargetZone() ? '#43a047' : '#ff9800';
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('すいもん', trackX, handleY);

    c.fillStyle = '#37474f';
    c.font = 'bold 12px sans-serif';
    c.fillText('▲ うえ', trackX, gateRect.y + 16);
    c.fillText('▼ した', trackX, gateRect.y + gateRect.h - 10);

    // Receiving Well Basin (着水井)
    drawRoundedRect(c, wellX - 8, wellY - 6, wellW + 16, wellH + 12, 16);
    c.fillStyle = '#cfd8dc';
    c.fill();
    c.strokeStyle = '#78909c';
    c.lineWidth = 3;
    c.stroke();

    drawRoundedRect(c, wellX, wellY, wellW, wellH, 10);
    c.fillStyle = '#e8f6fc';
    c.fill();

    // Animated water surface inside well
    c.save();
    drawRoundedRect(c, wellX, wellY, wellW, wellH, 10);
    c.clip();

    const surfaceY = wellY + (1 - waterLevel) * wellH;
    const waveAmp = 3 + waveEnergy * 16;
    const waterGrad = c.createLinearGradient(0, surfaceY, 0, wellY + wellH);
    waterGrad.addColorStop(0, isInTargetZone() ? '#6ec6e8' : '#7ea8b8');
    waterGrad.addColorStop(1, '#4b8ba8');

    c.beginPath();
    c.moveTo(wellX, wellY + wellH);
    for (let wx = 0; wx <= wellW; wx += 10) {
      const wy =
        surfaceY +
        Math.sin(time * (4.5 + waveEnergy * 4) + wx * 0.038) * waveAmp +
        Math.cos(time * 3.1 - wx * 0.024) * (waveAmp * 0.45);
      c.lineTo(wellX + wx, wy);
    }
    c.lineTo(wellX + wellW, wellY + wellH);
    c.closePath();
    c.fillStyle = waterGrad;
    c.fill();

    // Bright foam crest
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 3.5;
    c.stroke();

    // Target green zone overlay (always visible above water so kids know where to aim)
    const zTop = wellY + (1 - targetMax) * wellH;
    const zH = (targetMax - targetMin) * wellH;
    c.fillStyle = isInTargetZone() ? 'rgba(102, 187, 106, 0.28)' : 'rgba(129, 199, 132, 0.22)';
    c.fillRect(wellX, zTop, wellW, zH);
    c.strokeStyle = isInTargetZone() ? '#a5d6a7' : '#ffffff';
    c.lineWidth = 3;
    c.setLineDash([8, 6]);
    c.strokeRect(wellX + 3, zTop, wellW - 6, zH);
    c.setLineDash([]);

    // Target label
    drawRoundedRect(c, wellX + 12, zTop + 8, 152, 26, 9);
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.fill();
    c.strokeStyle = '#43a047';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#2e7d32';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText('★ ちょうどいい たかさ', wellX + 20, zTop + 21);

    // Shizuku-chan riding the water surface
    const sx = wellX + wellW * 0.54;
    const sy = surfaceY - 10 + Math.sin(time * 4.5) * (waveAmp * 0.45);
    const sz = Math.min(82, wellH * 0.34);
    if (!celebrating) {
      drawSpriteFitted(c, shizukuImg, sx, sy, sz, sz);
    }

    c.restore();

    // Right Calmness Meter
    drawRoundedRect(c, meterRect.x, meterRect.y, meterRect.w, meterRect.h, 14);
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.fill();
    c.strokeStyle = calmProgress >= 1 ? '#43a047' : '#0288d1';
    c.lineWidth = 3;
    c.stroke();

    const mcx = meterRect.x + meterRect.w / 2;
    c.fillStyle = '#01579b';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('おちつき', mcx, meterRect.y + 20);
    c.fillText(`${Math.round(calmProgress * 100)}%`, mcx, meterRect.y + 38);

    const barW = 28;
    const barX = mcx - barW / 2;
    const barY = meterRect.y + 54;
    const barH = Math.max(80, meterRect.h - 92);
    drawRoundedRect(c, barX, barY, barW, barH, 12);
    c.fillStyle = '#e1f5fe';
    c.fill();

    const fillH = Math.max(0, barH * calmProgress);
    if (fillH > 0) {
      drawRoundedRect(c, barX, barY + barH - fillH, barW, fillH, 12);
      c.fillStyle = calmProgress >= 1 ? '#43a047' : '#29b6f6';
      c.fill();
    }

    c.fillStyle = isInTargetZone() ? '#2e7d32' : '#e65100';
    c.font = 'bold 12px sans-serif';
    c.fillText(isInTargetZone() ? 'いいかんじ！' : 'ちょうせい中', mcx, meterRect.y + meterRect.h - 16);

    if (celebrating) {
      celebration.drawShizukuCelebrating(c, shizukuImg, sx, sy, sz, sz);
    }
    celebration.drawFront(c);
  }

  return {
    mount(container: HTMLElement) {
      const meta = STAGES[3];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 3 / 9</span>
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
            <button class="btn btn-primary" data-up-btn>▲ ${r('水門', 'すいもん')}をあげる</button>
            <button class="btn btn-primary" data-down-btn>▼ ${r('水門', 'すいもん')}をさげる</button>
            <button class="btn btn-soft" data-auto-btn>💡 ちょうどよくする（おたすけ）</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      upBtn = container.querySelector('[data-up-btn]');
      downBtn = container.querySelector('[data-down-btn]');
      autoBtn = container.querySelector('[data-auto-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(3);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      upBtn?.addEventListener('click', () => adjustGate(0.12));
      downBtn?.addEventListener('click', () => adjustGate(-0.12));
      autoBtn?.addEventListener('click', snapToCenter);

      if (canvas && wrapEl) {
        const res = resizeCanvasToContainer(canvas, wrapEl);
        width = res.width;
        height = res.height;
        downHandler = handlePointerDown;
        moveHandler = handlePointerMove;
        upHandler = handlePointerUp;
        canvas.addEventListener('pointerdown', downHandler);
        window.addEventListener('pointermove', moveHandler);
        window.addEventListener('pointerup', upHandler);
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

      // Incoming raw water fluctuates gently; calming reduces the surge
      const surge = Math.sin(time * pattern.freq) * pattern.amp * (0.35 + 0.65 * (1 - calmProgress));
      const targetLevel = Math.max(0.12, Math.min(0.92, gateLevel + surge * 0.55));
      waterLevel += (targetLevel - waterLevel) * Math.min(1, dt * 4.5);

      const prevPct = Math.round(calmProgress * 100);
      if (!celebrating && !completed) {
        if (isInTargetZone()) {
          calmProgress = Math.min(1, calmProgress + dt * 0.24);
          waveEnergy = Math.max(0.08, waveEnergy - dt * 0.65);
          sound.updateAmbienceParams(0.45 + (1 - calmProgress) * 0.25, 1.0 + calmProgress * 0.5);
        } else {
          waveEnergy = Math.min(1.0, waveEnergy + dt * 0.55);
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
              { x: wellX + wellW * 0.8, y: sy + 12 },
            ],
            { label: 'おちついた！' }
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && downHandler) canvas.removeEventListener('pointerdown', downHandler);
      if (moveHandler) window.removeEventListener('pointermove', moveHandler);
      if (upHandler) window.removeEventListener('pointerup', upHandler);
    },
  };
}
