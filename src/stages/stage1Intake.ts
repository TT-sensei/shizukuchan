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

// Directions: 0=Top, 1=Right, 2=Bottom, 3=Left
type PipeShape = 'straight' | 'corner';

interface PipeStepTemplate {
  row: number;
  col: number;
  shape: PipeShape;
  inDir: number;
  outDir: number;
  targetRots: number[];
}

interface IntakePattern {
  name: string;
  entryRow: 0 | 1;
  exitRow: 0 | 1;
  steps: PipeStepTemplate[];
}

interface PipeCell extends PipeStepTemplate {
  rot: number; // 0..3 clockwise 90deg steps
  rotatable: boolean;
}

// 4 distinct, verified-solvable pipe paths on the 3x2 grid
const INTAKE_PATTERNS: IntakePattern[] = [
  {
    name: 'うえから したへ',
    entryRow: 0,
    exitRow: 1,
    steps: [
      { row: 0, col: 0, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
      { row: 0, col: 1, shape: 'corner', inDir: 3, outDir: 2, targetRots: [1] },
      { row: 1, col: 1, shape: 'corner', inDir: 0, outDir: 1, targetRots: [3] },
      { row: 1, col: 2, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
    ],
  },
  {
    name: 'したから うえへ',
    entryRow: 1,
    exitRow: 0,
    steps: [
      { row: 1, col: 0, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
      { row: 1, col: 1, shape: 'corner', inDir: 3, outDir: 0, targetRots: [2] },
      { row: 0, col: 1, shape: 'corner', inDir: 2, outDir: 1, targetRots: [0] },
      { row: 0, col: 2, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
    ],
  },
  {
    name: 'ぐるっと したまわり',
    entryRow: 0,
    exitRow: 0,
    steps: [
      { row: 0, col: 0, shape: 'corner', inDir: 3, outDir: 2, targetRots: [1] },
      { row: 1, col: 0, shape: 'corner', inDir: 0, outDir: 1, targetRots: [3] },
      { row: 1, col: 1, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
      { row: 1, col: 2, shape: 'corner', inDir: 3, outDir: 0, targetRots: [2] },
      { row: 0, col: 2, shape: 'corner', inDir: 2, outDir: 1, targetRots: [0] },
    ],
  },
  {
    name: 'ぐるっと うえまわり',
    entryRow: 1,
    exitRow: 1,
    steps: [
      { row: 1, col: 0, shape: 'corner', inDir: 3, outDir: 0, targetRots: [2] },
      { row: 0, col: 0, shape: 'corner', inDir: 2, outDir: 1, targetRots: [0] },
      { row: 0, col: 1, shape: 'straight', inDir: 3, outDir: 1, targetRots: [0, 2] },
      { row: 0, col: 2, shape: 'corner', inDir: 3, outDir: 2, targetRots: [1] },
      { row: 1, col: 2, shape: 'corner', inDir: 0, outDir: 1, targetRots: [3] },
    ],
  },
];

let lastIntakePatternIdx = -1;

function pickIntakePatternIndex(): number {
  const candidates = INTAKE_PATTERNS.map((_, i) => i).filter((i) => i !== lastIntakePatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastIntakePatternIdx = chosen;
  return chosen;
}

function getOpenPorts(shape: PipeShape, rot: number): number[] {
  const base = shape === 'straight' ? [1, 3] : [1, 2]; // straight: L-R; corner: R-B
  return base.map((d) => (d + rot) % 4);
}

function buildScrambledPipes(pattern: IntakePattern): PipeCell[] {
  const cells: PipeCell[] = pattern.steps.map((step) => {
    const wrongRots = [0, 1, 2, 3].filter((rot) => !step.targetRots.includes(rot));
    const startRot = wrongRots[Math.floor(Math.random() * wrongRots.length)];
    return {
      ...step,
      rot: startRot,
      rotatable: true,
    };
  });

  // For 5-pipe patterns, optionally pre-align 1 random pipe so difficulty stays friendly for 4th graders
  if (cells.length >= 5 && Math.random() < 0.65) {
    const idx = Math.floor(Math.random() * cells.length);
    cells[idx].rot = cells[idx].targetRots[0];
  }
  return cells;
}

export function createStage1Intake(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let gateBtn: HTMLButtonElement | null = null;
  let hintBtn: HTMLButtonElement | null = null;
  let flowBtn: HTMLButtonElement | null = null;

  const patternIdx = pickIntakePatternIndex();
  const pattern = INTAKE_PATTERNS[patternIdx];
  const pipes: PipeCell[] = buildScrambledPipes(pattern);

  let width = 800;
  let height = 420;
  let time = 0;
  let gateOpen = false;
  let gateAnim = 0; // 0 closed -> 1 open
  let flowing = false;
  let flowProgress = 0; // 0..1
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  let highlightWrong = 0;
  let hintIdx: number | null = null;
  let hintTimer = 0;
  const celebration = new StageCelebrationFx();

  const shizukuImg = loadSprite('assets/sprites/shizuku_stage0.png');
  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function computeConnected(): boolean[] {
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

  function isFullyConnected(): boolean {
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
      h: cellSize * 0.84,
    };
    return { riverW, plantW, cellSize, gridX, gridY, gridW, gridH, gateRect };
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const fully = isFullyConnected();
    if (flowing) {
      instructionEl.innerHTML = `<span>${r('川', 'かわ')}の${r('水', 'みず')}が${r('浄水場', 'じょうすいじょう')}へどんどん${r('流', 'なが')}れこんでいるよ！</span>`;
    } else if (!gateOpen) {
      instructionEl.innerHTML = `<span>ステップ1：${r('左', 'ひだり')}の<strong>「${r('取水口', 'しゅすいこう')}」</strong>をタップして${r('水門', 'すいもん')}をあけよう！</span>`;
    } else if (!fully) {
      instructionEl.innerHTML = `<span>ステップ2：パイプをタップしてまわし、${r('川', 'かわ')}から${r('浄水場', 'じょうすいじょう')}までつなげよう！</span>`;
    } else {
      instructionEl.innerHTML = `<span>ばっちりつながったよ！<strong>「${r('水', 'みず')}をながす！」</strong>をおして${r('取水', 'しゅすい')}しよう！</span>`;
    }
    if (gateBtn) {
      gateBtn.style.display = gateOpen ? 'none' : 'inline-flex';
    }
    if (hintBtn) {
      hintBtn.style.display = gateOpen && !fully && !flowing ? 'inline-flex' : 'none';
    }
    if (flowBtn) {
      flowBtn.style.display = gateOpen && !flowing ? 'inline-flex' : 'none';
      flowBtn.className = fully ? 'btn btn-gold' : 'btn btn-primary';
    }
  }

  function showHint(): void {
    if (!gateOpen || flowing || completed) return;
    for (let i = 0; i < pipes.length; i++) {
      if (!pipes[i].targetRots.includes(pipes[i].rot)) {
        hintIdx = i;
        hintTimer = 3.0;
        sound.playPlop();
        callbacks.showToast(
          `ヒント！ きいろく${r('光', 'ひか')}っているパイプをタップしてまわしてみよう！`
        );
        return;
      }
    }
    callbacks.showToast(`ばっちりつながっているよ！「${r('水', 'みず')}をながす！」をおそう！`, true);
  }

  function openGate(): void {
    if (gateOpen) return;
    gateOpen = true;
    sound.playGateOpen();
    sound.updateAmbienceParams(0.78, 0);
    callbacks.showToast(`${r('取水口', 'しゅすいこう')}があいたよ！ つぎはパイプをつなげよう！`, true);
    updateInstruction();
  }

  function tryStartFlow(): void {
    if (flowing || completed) return;
    if (!gateOpen) {
      sound.playWrong();
      callbacks.showToast(`まずは${r('左', 'ひだり')}の「${r('取水口', 'しゅすいこう')}」をあけてみよう！`);
      return;
    }
    if (!isFullyConnected()) {
      sound.playWrong();
      highlightWrong = 1.4;
      callbacks.showToast(`ちがうよ。パイプのむきをたしかめて、もういちどやってみよう！（パイプをタップするとまわるよ）`);
      return;
    }
    flowing = true;
    hintIdx = null;
    sound.updateAmbienceParams(1.0, 0.8);
    sound.playWaterFlow(1.15, 0.45);
    sound.playPokoPoko(4, 0.4);
    callbacks.showToast(`だいせいこう！ ${r('川', 'かわ')}の${r('水', 'みず')}を${r('取水', 'しゅすい')}しているよ！`, true);
    updateInstruction();
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || flowing || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    const { cellSize, gridX, gridY, gateRect } = getLayout();

    // Check intake gate tap
    if (
      x >= gateRect.x - 16 &&
      x <= gateRect.x + gateRect.w + 16 &&
      y >= gateRect.y - 16 &&
      y <= gateRect.y + gateRect.h + 16
    ) {
      if (!gateOpen) {
        openGate();
      } else {
        sound.playPokoPoko(2, 0.35);
      }
      return;
    }

    // Check pipe cell taps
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

  function drawPipeCell(
    c: CanvasRenderingContext2D,
    p: PipeCell,
    x: number,
    y: number,
    size: number,
    hasWater: boolean,
    warn: boolean,
    isHinted: boolean
  ): void {
    // Card background
    drawRoundedRect(c, x + 5, y + 5, size - 10, size - 10, 14);
    c.fillStyle = hasWater ? '#e1f5fe' : isHinted ? '#fffde7' : warn ? '#ffebee' : '#ffffff';
    c.fill();
    c.lineWidth = isHinted || warn ? 4 : 3;
    c.strokeStyle = isHinted ? '#ffb300' : hasWater ? '#0288d1' : warn ? '#ff7043' : '#90caf9';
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
    c.rotate((p.rot * Math.PI) / 2);

    // Outer pipe wall
    c.lineCap = 'butt';
    c.lineJoin = 'round';
    c.strokeStyle = '#546e7a';
    c.lineWidth = pipeW + 8;
    c.beginPath();
    if (p.shape === 'straight') {
      c.moveTo(-half, 0);
      c.lineTo(half, 0);
    } else {
      c.moveTo(half, 0);
      c.lineTo(0, 0);
      c.lineTo(0, half);
    }
    c.stroke();

    // Inner pipe channel
    c.strokeStyle = hasWater ? '#a1887f' : '#cfd8dc';
    c.lineWidth = pipeW;
    c.stroke();

    // Flowing water shimmer inside connected pipes
    if (hasWater) {
      c.strokeStyle = '#8d6e63';
      c.lineWidth = pipeW * 0.55;
      c.setLineDash([10, 10]);
      c.lineDashOffset = -time * 42;
      c.stroke();
      c.setLineDash([]);
    }

    // Center tap hint badge
    c.beginPath();
    c.arc(0, 0, 11, 0, Math.PI * 2);
    c.fillStyle = isHinted ? '#fff8e1' : 'rgba(255,255,255,0.92)';
    c.fill();
    c.strokeStyle = isHinted ? '#ff9800' : '#0288d1';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = isHinted ? '#e65100' : '#0288d1';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('↻', 0, 1);

    c.restore();
  }

  function render(): void {
    if (!ctx || !canvas) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { riverW, plantW, cellSize, gridX, gridY, gridW, gateRect } = getLayout();
    const entryCenterY = gridY + (pattern.entryRow + 0.5) * cellSize;
    const exitCenterY = gridY + (pattern.exitRow + 0.5) * cellSize;

    // Grassy ground
    const groundGrad = c.createLinearGradient(0, 0, 0, height);
    groundGrad.addColorStop(0, '#c8f2b8');
    groundGrad.addColorStop(1, '#a5e19a');
    c.fillStyle = groundGrad;
    c.fillRect(0, 0, width, height);

    // River on the left (murky river blue-brown)
    const riverGrad = c.createLinearGradient(0, 0, riverW, 0);
    riverGrad.addColorStop(0, '#6d8a96');
    riverGrad.addColorStop(0.7, '#8d9b94');
    riverGrad.addColorStop(1, '#a89f8d');
    c.fillStyle = riverGrad;
    c.fillRect(0, 0, riverW, height);

    // Animated river ripples
    c.strokeStyle = 'rgba(255,255,255,0.4)';
    c.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const ry = ((i * 80 + time * 48) % (height + 40)) - 20;
      const rx = 24 + (i % 3) * 38;
      c.beginPath();
      c.moveTo(rx, ry);
      c.quadraticCurveTo(rx + 18, ry + 14, rx + 8, ry + 30);
      c.stroke();
    }

    // River bank concrete wall
    c.fillStyle = '#b0bec5';
    c.fillRect(riverW - 12, 0, 16, height);

    // Label: 川 (River)
    drawRoundedRect(c, 16, 14, 110, 34, 12);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.fill();
    c.fillStyle = '#01579b';
    c.font = 'bold 16px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('かわ (川)', 71, 31);

    // Plant building on the right
    const plantX = width - plantW;
    drawRoundedRect(c, plantX, 26, plantW - 14, height - 52, 18);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#0288d1';
    c.stroke();

    // Plant roof
    drawRoundedRect(c, plantX + 10, 36, plantW - 34, 38, 10);
    c.fillStyle = '#4fc3f7';
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 16px sans-serif';
    c.fillText('じょうすいじょう', plantX + (plantW - 14) / 2, 56);

    // Receiving pool inside plant (aligned to exitRow)
    const poolY = gridY + pattern.exitRow * cellSize;
    drawRoundedRect(c, plantX + 18, poolY + 8, plantW - 50, cellSize - 16, 12);
    c.fillStyle = flowing && flowProgress > 0.7 ? '#9c8c78' : '#e1f5fe';
    c.fill();
    c.strokeStyle = '#0288d1';
    c.lineWidth = 3;
    c.stroke();

    // Connecting stub pipes from gate to entry cell and from exit cell to plant
    c.strokeStyle = '#546e7a';
    c.lineWidth = 30;
    c.beginPath();
    c.moveTo(gateRect.x + gateRect.w, entryCenterY);
    c.lineTo(gridX + 6, entryCenterY);
    c.moveTo(gridX + gridW - 6, exitCenterY);
    c.lineTo(plantX + 20, exitCenterY);
    c.stroke();

    c.strokeStyle = gateOpen ? '#a1887f' : '#cfd8dc';
    c.lineWidth = 22;
    c.beginPath();
    c.moveTo(gateRect.x + gateRect.w, entryCenterY);
    c.lineTo(gridX + 6, entryCenterY);
    c.stroke();

    c.strokeStyle = flowing && flowProgress > 0.75 ? '#a1887f' : '#cfd8dc';
    c.beginPath();
    c.moveTo(gridX + gridW - 6, exitCenterY);
    c.lineTo(plantX + 20, exitCenterY);
    c.stroke();

    // Draw Intake Gate (取水口)
    drawRoundedRect(c, gateRect.x, gateRect.y, gateRect.w, gateRect.h, 10);
    c.fillStyle = '#eceff1';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = !gateOpen ? '#ff9800' : '#43a047';
    c.stroke();

    // Sliding sluice door
    const doorH = gateRect.h * (1 - gateAnim * 0.78);
    c.fillStyle = '#0288d1';
    c.fillRect(gateRect.x + 8, gateRect.y + 6, gateRect.w - 16, doorH - 6);
    if (!gateOpen) {
      const pulse = 0.6 + 0.4 * Math.sin(time * 5);
      c.strokeStyle = `rgba(255, 152, 0, ${pulse})`;
      c.lineWidth = 5;
      drawRoundedRect(c, gateRect.x - 5, gateRect.y - 5, gateRect.w + 10, gateRect.h + 10, 14);
      c.stroke();
    }
    // Gate label (positioned above or below gate so it never clips)
    const labelAbove = gateRect.y >= 46;
    const labelY = labelAbove ? gateRect.y - 34 : gateRect.y + gateRect.h + 8;
    drawRoundedRect(c, gateRect.x - 24, labelY, 106, 26, 10);
    c.fillStyle = gateOpen ? '#43a047' : '#ff9800';
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 13px sans-serif';
    c.fillText(gateOpen ? 'あいたよ！' : 'しゅすいこう', gateRect.x + 29, labelY + 14);

    // Draw the rotatable pipe cells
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

    // Draw Shizuku-chan traveling along the active pattern path when flowing, or waiting in river
    let sx = riverW * 0.48;
    let sy = entryCenterY + Math.sin(time * 3) * 6;
    if (flowing) {
      const waypoints = [
        { x: riverW * 0.5, y: entryCenterY },
        ...pipes.map((p) => ({
          x: gridX + (p.col + 0.5) * cellSize,
          y: gridY + (p.row + 0.5) * cellSize,
        })),
        { x: plantX + (plantW - 14) * 0.5, y: exitCenterY },
      ];
      const segs = waypoints.length - 1;
      const scaled = Math.min(segs - 0.0001, flowProgress * segs);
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
    mount(container: HTMLElement) {
      const meta = STAGES[1];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 1 / 9</span>
              <span class="pattern-pill">パターン ${patternIdx + 1}/${INTAKE_PATTERNS.length}・${pattern.name}</span>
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
            <button class="btn btn-gold" data-open-gate>① ${r('取水口', 'しゅすいこう')}をあける</button>
            <button class="btn btn-soft" data-hint-btn style="display:none;">💡 ヒントをみる</button>
            <button class="btn btn-primary" data-flow-btn style="display:none;">② ${r('水', 'みず')}をながす！</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      gateBtn = container.querySelector('[data-open-gate]');
      hintBtn = container.querySelector('[data-hint-btn]');
      flowBtn = container.querySelector('[data-flow-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(1);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      gateBtn?.addEventListener('click', openGate);
      hintBtn?.addEventListener('click', showHint);
      flowBtn?.addEventListener('click', tryStartFlow);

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
            { label: 'やったー！' }
          );
          if (instructionEl) {
            instructionEl.innerHTML = `<span>やったね！ ${r('浄水場', 'じょうすいじょう')}に${r('到着', 'とうちゃく')}したよ！</span>`;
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
