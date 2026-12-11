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

interface FlocCluster {
  angle: number;
  orbitR: number;
  baseSize: number;
  phase: number;
}

type FlocPatternId = 'gentle' | 'twin' | 'arc' | 'sparkle';

const FLOC_PATTERNS: Array<{ id: FlocPatternId; label: string }> = [
  { id: 'gentle', label: 'ふんわり うず' },
  { id: 'twin', label: 'ふたごの ながれ' },
  { id: 'arc', label: 'ゆっくり カーブ' },
  { id: 'sparkle', label: 'きらきら かたまり' },
];

let lastFlocPatternIdx = -1;

function pickFlocPatternIndex(): number {
  const candidates = FLOC_PATTERNS.map((_, i) => i).filter((i) => i !== lastFlocPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastFlocPatternIdx = chosen;
  return chosen;
}

export function createStage5Flocculation(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let stirBtn: HTMLButtonElement | null = null;
  let autoBtn: HTMLButtonElement | null = null;

  const patternIdx = pickFlocPatternIndex();
  const pattern = FLOC_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;

  // Paddle speed meter 0..1; sweet spot is 0.28..0.72 ("ちょうどいい ゆっくり")
  const sweetMin = 0.28;
  const sweetMax = 0.72;
  let stirPower = 0.0;
  let paddleAngle = 0;
  let flocGrowth = 0; // 0..1
  let autoGuideTimer = 0;
  let tooFastWarnCooldown = 0;
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  const celebration = new StageCelebrationFx();

  const flocs: FlocCluster[] = [];
  for (let i = 0; i < 16; i++) {
    flocs.push({
      angle: (Math.PI * 2 * i) / 16 + Math.random() * 0.25,
      orbitR: 0.22 + (i % 4) * 0.17,
      baseSize: 4 + (i % 3) * 1.5,
      phase: Math.random() * Math.PI * 2,
    });
  }

  const shizukuImg = loadSprite('assets/sprites/shizuku_stage2.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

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

  function isSweetSpot(): boolean {
    return stirPower >= sweetMin && stirPower <= sweetMax;
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round(flocGrowth * 100);
    if (celebrating || completed) {
      instructionEl.innerHTML = `<span>やったね！ よごれがくっつきあって ${r('大', 'おお')}きな<strong>「フロック」</strong>ができたよ！</span><span>フロック：<strong>100%</strong></span>`;
    } else if (stirPower > sweetMax) {
      instructionEl.innerHTML = `<span>はやすぎるよ！ ちょっとまって、<strong>ゆっくり</strong>タップしよう！</span><span>フロック：<strong>${pct}%</strong></span>`;
    } else if (isSweetSpot()) {
      instructionEl.innerHTML = `<span>いいリズム！ そのまま<strong>ゆっくり</strong>かきまぜて フロックを大きくそだてよう！</span><span>フロック：<strong>${pct}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>${r('池', 'いけ')}やボタンを<strong>ゆっくりタップ</strong>して、みどりのゾーンでフロックをつくろう！</span><span>フロック：<strong>${pct}%</strong></span>`;
    }
  }

  function gentleTap(): void {
    if (celebrating || completed) return;
    stirPower = Math.min(1.0, stirPower + 0.28);
    if (stirPower > sweetMax) {
      sound.playWrong();
      if (tooFastWarnCooldown <= 0) {
        tooFastWarnCooldown = 2.0;
        callbacks.showToast(
          `はやすぎると フロックが ばらばらになっちゃうよ！ <strong>ゆっくり</strong>リズムでタップしよう！`
        );
      }
    } else {
      sound.playStirSwirl(0.32);
      flocGrowth = Math.min(1, flocGrowth + 0.04);
    }
    updateInstruction();
  }

  function startAutoGuide(): void {
    if (celebrating || completed) return;
    autoGuideTimer = 2.6;
    stirPower = 0.5;
    sound.playPokoPoko(3, 0.5);
    callbacks.showToast(`ゆっくりリズムの おてほんだよ！ このはやさでフロックがそだつよ！`, true);
    updateInstruction();
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || celebrating || completed) return;
    getCanvasPointerPos(canvas, ev);
    gentleTap();
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { basinX, basinY, basinW, basinH, rightX, rightW } = getLayout();

    const bg = c.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#dff5ff');
    bg.addColorStop(1, '#bce6fb');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    // Flocculation Basin
    drawRoundedRect(c, basinX - 8, basinY - 6, basinW + 16, basinH + 12, 16);
    c.fillStyle = '#cfd8dc';
    c.fill();
    c.strokeStyle = '#78909c';
    c.lineWidth = 3;
    c.stroke();

    drawRoundedRect(c, basinX, basinY, basinW, basinH, 10);
    const waterGrad = c.createLinearGradient(0, basinY, 0, basinY + basinH);
    waterGrad.addColorStop(0, '#8ecbe4');
    waterGrad.addColorStop(1, '#5fa8c9');
    c.fillStyle = waterGrad;
    c.fill();

    const cx = basinX + basinW * 0.5;
    const cy = basinY + basinH * 0.52;
    const wheelR = Math.min(basinW * 0.32, basinH * 0.36);

    c.save();
    drawRoundedRect(c, basinX, basinY, basinW, basinH, 10);
    c.clip();

    // Gentle rhythm guide pulse ring
    const rhythmPulse = (time * 1.1) % 1;
    c.beginPath();
    c.arc(cx, cy, wheelR * (0.55 + rhythmPulse * 0.55), 0, Math.PI * 2);
    c.strokeStyle = `rgba(255, 255, 255, ${(1 - rhythmPulse) * 0.38})`;
    c.lineWidth = 3;
    c.stroke();

    // Slow paddle wheel
    c.save();
    c.translate(cx, cy);
    c.rotate(paddleAngle);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.strokeStyle = '#0277bd';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(wheelR, 0);
      c.stroke();
      drawRoundedRect(c, wheelR - 14, -14, 18, 28, 6);
      c.fillStyle = isSweetSpot() ? '#66bb6a' : stirPower > sweetMax ? '#ff7043' : '#29b6f6';
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.stroke();
    }
    c.beginPath();
    c.arc(0, 0, 14, 0, Math.PI * 2);
    c.fillStyle = '#01579b';
    c.fill();
    c.restore();

    // Growing flocs (tiny specks -> big fluffy brown clusters!)
    const growthScale = 1 + flocGrowth * 2.4;
    const maxOrbit = Math.min(basinW, basinH) * 0.43;
    for (const f of flocs) {
      const fx = cx + Math.cos(f.angle) * f.orbitR * maxOrbit * 1.25;
      const fy = cy + Math.sin(f.angle) * f.orbitR * maxOrbit * 0.92;
      const rad = f.baseSize * growthScale;

      // Soft halo when growing
      if (isSweetSpot()) {
        c.beginPath();
        c.arc(fx, fy, rad + 4, 0, Math.PI * 2);
        c.fillStyle = 'rgba(255, 245, 157, 0.35)';
        c.fill();
      }

      // Main floc body + clustered bumps as it grows
      c.fillStyle = '#795548';
      c.strokeStyle = '#4e342e';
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
        c.fillStyle = '#6d4c41';
        c.fill();
      }
      if (flocGrowth > 0.6) {
        c.beginPath();
        c.arc(fx + rad * 0.2, fy - rad * 0.58, rad * 0.48, 0, Math.PI * 2);
        c.fillStyle = '#8d6e63';
        c.fill();
      }
    }

    // Label pill at top of basin
    drawRoundedRect(c, basinX + 12, basinY + 10, 212, 28, 10);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.fill();
    c.fillStyle = '#01579b';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(`フロックのおおきさ：${Math.round(flocGrowth * 100)}%`, basinX + 22, basinY + 24);

    c.restore();

    // Right Panel: Slow-Speed Sweet-Spot Meter + Shizuku-chan
    const panelX = rightX - rightW / 2;
    drawRoundedRect(c, panelX, basinY, rightW, basinH, 16);
    c.fillStyle = 'rgba(255,255,255,0.95)';
    c.fill();
    c.strokeStyle = isSweetSpot() ? '#43a047' : stirPower > sweetMax ? '#ff7043' : '#0288d1';
    c.lineWidth = 3;
    c.stroke();

    c.fillStyle = '#01579b';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('まぜる はやさ', rightX, basinY + 20);

    // Speed bar with 3 zones
    const barW = rightW - 28;
    const barX = panelX + 14;
    const barY = basinY + 34;
    const barH = 22;
    drawRoundedRect(c, barX, barY, barW, barH, 10);
    c.fillStyle = '#cfd8dc';
    c.fill();

    // Green sweet spot
    c.fillStyle = '#81c784';
    c.fillRect(barX + barW * sweetMin, barY, barW * (sweetMax - sweetMin), barH);
    // Red/coral too fast zone
    c.fillStyle = '#ffab91';
    c.fillRect(barX + barW * sweetMax, barY, barW * (1 - sweetMax), barH);

    // Indicator needle
    const needleX = barX + Math.max(4, Math.min(barW - 4, barW * stirPower));
    c.fillStyle = '#01579b';
    c.fillRect(needleX - 3, barY - 4, 6, barH + 8);

    c.font = 'bold 11px sans-serif';
    c.fillStyle = isSweetSpot() ? '#2e7d32' : stirPower > sweetMax ? '#d84315' : '#546e7a';
    c.fillText(
      isSweetSpot() ? '★ ちょうどいい ゆっくり！' : stirPower > sweetMax ? 'はやすぎ！ まってね' : 'ゆっくりタップしてね',
      rightX,
      barY + 36
    );

    // Shizuku-chan in right panel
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
    mount(container: HTMLElement) {
      const meta = STAGES[5];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 5 / 9</span>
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
            <button class="btn btn-gold" data-stir-btn>🫧 ゆっくり かきまぜる</button>
            <button class="btn btn-soft" data-auto-btn>💡 ゆっくりリズム（おたすけ）</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      stirBtn = container.querySelector('[data-stir-btn]');
      autoBtn = container.querySelector('[data-auto-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(5);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      stirBtn?.addEventListener('click', gentleTap);
      autoBtn?.addEventListener('click', startAutoGuide);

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
          sound.updateAmbienceParams(0.55, 2.0 + flocGrowth * 0.5);
        } else if (stirPower > sweetMax) {
          flocGrowth = Math.max(0, flocGrowth - dt * 0.05);
        }

        if (Math.round(flocGrowth * 100) !== prevPct) {
          if (Math.round(flocGrowth * 100) % 25 === 0 && flocGrowth > 0.1) {
            sound.playBubble(1.0 + flocGrowth * 0.4, 0.12);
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
            { label: 'おおきなフロック！' }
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
