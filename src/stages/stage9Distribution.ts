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
type TileKind = 'straight' | 'corner' | 'tee' | 'cross' | 'empty';

interface TileTemplate {
  kind: TileKind;
  targetRots: number[];
  locked?: boolean;
  decor?: 'tree' | 'park';
}

interface BuildingSpec {
  row: 0 | 1 | 2;
  label: string;
  toastName: string;
  isSchool: boolean;
  roof: string;
}

interface PipePuzzlePattern {
  name: string;
  sourceRow: 0 | 1 | 2;
  buildings: [BuildingSpec, BuildingSpec, BuildingSpec];
  layout: TileTemplate[][];
}

interface GridTile {
  row: number;
  col: number;
  kind: TileKind;
  rot: number;
  visualAngle: number; // smoothly animated radians
  targetRots: number[]; // valid rotations for hint system
  locked?: boolean;
  decor?: 'tree' | 'park';
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const ROWS = 3;
const COLS = 4;
const OPPOSITE = [2, 3, 0, 1];
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];

function openPorts(kind: TileKind, rot: number): number[] {
  if (kind === 'empty') return [];
  if (kind === 'cross') return [0, 1, 2, 3];
  const base =
    kind === 'straight'
      ? [1, 3] // L-R at rot 0
      : kind === 'corner'
        ? [1, 2] // R-B at rot 0
        : [1, 2, 3]; // tee: R-B-L at rot 0
  return base.map((d) => (d + rot) % 4);
}

const E = (decor?: 'tree' | 'park'): TileTemplate => ({ kind: 'empty', targetRots: [0], locked: true, decor });
const S_LR = (): TileTemplate => ({ kind: 'straight', targetRots: [0, 2] });
const C_RB = (): TileTemplate => ({ kind: 'corner', targetRots: [0] }); // rot 0: R-B
const C_LT = (): TileTemplate => ({ kind: 'corner', targetRots: [2] }); // rot 2: L-T
const C_TR = (): TileTemplate => ({ kind: 'corner', targetRots: [3] }); // rot 3: T-R
const T_RBL = (): TileTemplate => ({ kind: 'tee', targetRots: [0] }); // rot 0: R-B-L
const T_BLT = (): TileTemplate => ({ kind: 'tee', targetRots: [1] }); // rot 1: B-L-T
const T_LTR = (): TileTemplate => ({ kind: 'tee', targetRots: [2] }); // rot 2: L-T-R
const T_TRB = (): TileTemplate => ({ kind: 'tee', targetRots: [3] }); // rot 3: T-R-B
const CROSS = (): TileTemplate => ({ kind: 'cross', targetRots: [0], locked: true });

// 5 distinct, mathematically verified 100%-solvable 3x4 pipe patterns
const DISTRIBUTION_PATTERNS: PipePuzzlePattern[] = [
  {
    name: 'まんなか ぶんき',
    sourceRow: 1,
    buildings: [
      { row: 0, label: 'おうち', toastName: `${r('家庭', 'かてい')}（おうち）`, isSchool: false, roof: '#ff8a65' },
      { row: 1, label: 'しょうがっこう', toastName: `${r('学校', 'がっこう')}`, isSchool: true, roof: '#42a5f5' },
      { row: 2, label: 'こうじょう', toastName: `${r('工場', 'こうじょう')}`, isSchool: false, roof: '#66bb6a' },
    ],
    layout: [
      [E('tree'), C_RB(), S_LR(), S_LR()],
      [S_LR(), CROSS(), S_LR(), S_LR()],
      [E('park'), C_TR(), S_LR(), S_LR()],
    ],
  },
  {
    name: 'うえから ぐるっと',
    sourceRow: 0,
    buildings: [
      { row: 0, label: 'しょうがっこう', toastName: `${r('学校', 'がっこう')}`, isSchool: true, roof: '#42a5f5' },
      { row: 1, label: 'おうち', toastName: `${r('家庭', 'かてい')}（おうち）`, isSchool: false, roof: '#ff8a65' },
      { row: 2, label: 'こうじょう', toastName: `${r('工場', 'こうじょう')}`, isSchool: false, roof: '#66bb6a' },
    ],
    layout: [
      [S_LR(), T_RBL(), S_LR(), S_LR()],
      [E('tree'), C_TR(), T_RBL(), S_LR()],
      [E(), E('park'), C_TR(), S_LR()],
    ],
  },
  {
    name: 'したから のぼるよ',
    sourceRow: 2,
    buildings: [
      { row: 0, label: 'こうじょう', toastName: `${r('工場', 'こうじょう')}`, isSchool: false, roof: '#66bb6a' },
      { row: 1, label: 'おうち', toastName: `${r('家庭', 'かてい')}（おうち）`, isSchool: false, roof: '#ff8a65' },
      { row: 2, label: 'しょうがっこう', toastName: `${r('学校', 'がっこう')}`, isSchool: true, roof: '#42a5f5' },
    ],
    layout: [
      [E(), E('park'), C_RB(), S_LR()],
      [E('tree'), C_RB(), T_LTR(), S_LR()],
      [S_LR(), T_LTR(), S_LR(), S_LR()],
    ],
  },
  {
    name: 'こうえんを よけて',
    sourceRow: 1,
    buildings: [
      { row: 0, label: 'おうち', toastName: `${r('家庭', 'かてい')}（おうち）`, isSchool: false, roof: '#ff8a65' },
      { row: 1, label: 'こうじょう', toastName: `${r('工場', 'こうじょう')}`, isSchool: false, roof: '#66bb6a' },
      { row: 2, label: 'しょうがっこう', toastName: `${r('学校', 'がっこう')}`, isSchool: true, roof: '#42a5f5' },
    ],
    layout: [
      [C_RB(), S_LR(), T_RBL(), S_LR()],
      [C_LT(), E('park'), T_TRB(), S_LR()],
      [E('tree'), E(), C_TR(), S_LR()],
    ],
  },
  {
    name: 'ふたつの わかれみち',
    sourceRow: 1,
    buildings: [
      { row: 0, label: 'しょうがっこう', toastName: `${r('学校', 'がっこう')}`, isSchool: true, roof: '#42a5f5' },
      { row: 1, label: 'こうじょう', toastName: `${r('工場', 'こうじょう')}`, isSchool: false, roof: '#66bb6a' },
      { row: 2, label: 'おうち', toastName: `${r('家庭', 'かてい')}（おうち）`, isSchool: false, roof: '#ff8a65' },
    ],
    layout: [
      [C_RB(), S_LR(), S_LR(), S_LR()],
      [T_BLT(), E('tree'), C_RB(), S_LR()],
      [C_TR(), S_LR(), T_LTR(), S_LR()],
    ],
  },
];

let lastDistPatternIdx = -1;

function pickDistributionPatternIndex(): number {
  const candidates = DISTRIBUTION_PATTERNS.map((_, i) => i).filter((i) => i !== lastDistPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastDistPatternIdx = chosen;
  return chosen;
}

function buildScrambledGrid(pattern: PipePuzzlePattern): GridTile[][] {
  const rotatableCoords: Array<[number, number]> = [];
  const grid: GridTile[][] = pattern.layout.map((rowArr, r0) =>
    rowArr.map((tpl, c0) => {
      if (tpl.locked || tpl.kind === 'empty') {
        const rot = tpl.targetRots[0];
        return {
          row: r0,
          col: c0,
          kind: tpl.kind,
          rot,
          visualAngle: (rot * Math.PI) / 2,
          targetRots: [...tpl.targetRots],
          locked: tpl.locked,
          decor: tpl.decor,
        };
      }
      rotatableCoords.push([r0, c0]);
      const wrongRots = [0, 1, 2, 3].filter((rot) => !tpl.targetRots.includes(rot));
      const rot = wrongRots[Math.floor(Math.random() * wrongRots.length)];
      return {
        row: r0,
        col: c0,
        kind: tpl.kind,
        rot,
        visualAngle: (rot * Math.PI) / 2,
        targetRots: [...tpl.targetRots],
        locked: false,
      };
    })
  );

  // Pre-align 2 random rotatable tiles (never the source entry tile) so the puzzle feels friendly and varied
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
    tile.visualAngle = (tile.rot * Math.PI) / 2;
  }

  return grid;
}

function computeHintOrder(pattern: PipePuzzlePattern): Array<[number, number]> {
  // BFS from (sourceRow, 0) following the solved connections so hints guide the player in water-flow order
  const visited = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const order: Array<[number, number]> = [];
  const queue: Array<[number, number]> = [[pattern.sourceRow, 0]];
  visited[pattern.sourceRow][0] = true;

  while (queue.length > 0) {
    const [r0, c0] = queue.shift()!;
    order.push([r0, c0]);
    const tpl = pattern.layout[r0][c0];
    const ports = openPorts(tpl.kind, tpl.targetRots[0]);
    for (const dir of ports) {
      const nr = r0 + DR[dir];
      const nc = c0 + DC[dir];
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || visited[nr][nc]) continue;
      const nTpl = pattern.layout[nr][nc];
      if (nTpl.kind === 'empty') continue;
      if (openPorts(nTpl.kind, nTpl.targetRots[0]).includes(OPPOSITE[dir])) {
        visited[nr][nc] = true;
        queue.push([nr, nc]);
      }
    }
  }
  return order;
}

export function createStage9Distribution(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let deliverBtn: HTMLButtonElement | null = null;
  let hintBtn: HTMLButtonElement | null = null;

  const patternIdx = pickDistributionPatternIndex();
  const pattern = DISTRIBUTION_PATTERNS[patternIdx];
  const grid: GridTile[][] = buildScrambledGrid(pattern);
  const hintOrder = computeHintOrder(pattern);

  let width = 800;
  let height = 420;
  let time = 0;
  let delivering = false;
  let deliverTimer = 0;
  let completed = false;
  let warnTimer = 0;
  let hintCell: { row: number; col: number; timer: number } | null = null;
  let prevReached: [boolean, boolean, boolean] = [false, false, false];
  const sparkles: Sparkle[] = [];
  const celebration = new StageCelebrationFx();

  const shizukuImg = loadSprite('assets/sprites/shizuku_stage3.png');
  const shizukuCrown = loadSprite('assets/sprites/shizuku_stage4.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function spawnSparkles(x: number, y: number, color = '#29b6f6', count = 12): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.25;
      const spd = 45 + Math.random() * 65;
      sparkles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.75,
        color,
      });
    }
  }

  function computeFlow(): { wet: boolean[][]; reached: [boolean, boolean, boolean] } {
    const wet: boolean[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const queue: Array<[number, number]> = [];

    // Water enters (pattern.sourceRow, 0) from Left (port 3)
    const sr = pattern.sourceRow;
    if (openPorts(grid[sr][0].kind, grid[sr][0].rot).includes(3)) {
      wet[sr][0] = true;
      queue.push([sr, 0]);
    }

    while (queue.length > 0) {
      const [r0, c0] = queue.shift()!;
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

    const reached: [boolean, boolean, boolean] = [
      wet[0][3] && openPorts(grid[0][3].kind, grid[0][3].rot).includes(1),
      wet[1][3] && openPorts(grid[1][3].kind, grid[1][3].rot).includes(1),
      wet[2][3] && openPorts(grid[2][3].kind, grid[2][3].rot).includes(1),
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

  function updateInstruction(): void {
    if (!instructionEl) return;
    const { reached } = computeFlow();
    const doneCount = reached.filter(Boolean).length;
    if (delivering) {
      instructionEl.innerHTML = `<span>やったね！ ${r('家庭', 'かてい')}・${r('学校', 'がっこう')}・${r('工場', 'こうじょう')}にきれいな${r('水', 'みず')}がとどいたよ！</span><span><strong>3 / 3</strong></span>`;
    } else if (doneCount < 3) {
      instructionEl.innerHTML = `<span>${r('水道管', 'すいどうかん')}をタップしてまわし、おうち・${r('学校', 'がっこう')}・${r('工場', 'こうじょう')}すべてに${r('水', 'みず')}をつなげよう！</span><span>つながった：<strong>${doneCount} / 3</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>ぜんぶつながったよ！ <strong>「みんなに${r('水', 'みず')}を${r('届', 'とど')}ける！」</strong>をおそう！</span><span>つながった：<strong>3 / 3</strong></span>`;
    }
    if (deliverBtn) {
      deliverBtn.className = doneCount === 3 ? 'btn btn-gold' : 'btn btn-primary';
    }
    if (hintBtn) {
      hintBtn.style.display = doneCount < 3 && !delivering ? 'inline-flex' : 'none';
    }
  }

  function showHint(): void {
    if (delivering || completed) return;
    for (const [r0, c0] of hintOrder) {
      const tile = grid[r0][c0];
      if (!tile.locked && !tile.targetRots.includes(tile.rot)) {
        hintCell = { row: r0, col: c0, timer: 3.0 };
        sound.playPlop();
        callbacks.showToast(
          `ヒント！ きいろく${r('光', 'ひか')}っている${r('水道管', 'すいどうかん')}をタップしてまわしてみよう！`
        );
        return;
      }
    }
    callbacks.showToast(`ぜんぶつながっているよ！ 「みんなに${r('水', 'みず')}を${r('届', 'とど')}ける！」をおそう！`, true);
  }

  function tryDeliver(): void {
    if (delivering || completed) return;
    const { reached } = computeFlow();
    if (!reached[0] || !reached[1] || !reached[2]) {
      sound.playWrong();
      warnTimer = 1.4;
      const missing: string[] = [];
      for (let i = 0; i < 3; i++) {
        if (!reached[i]) missing.push(pattern.buildings[i].toastName);
      }
      callbacks.showToast(
        `あとすこし！ まだ「${missing.join('・')}」に${r('水', 'みず')}がとどいていないよ。パイプをタップしてつなげてみよう！`
      );
      return;
    }
    delivering = true;
    hintCell = null;
    sound.updateAmbienceParams(1.0, 4);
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
      { playSound: false, label: 'やったね！', intensity: 1.1 }
    );
    for (let i = 0; i < 3; i++) {
      spawnSparkles(destCenterX, gridY + (i + 0.5) * cellSize, '#ffca28', 14);
    }

    callbacks.showToast(
      `だいせいこう！ みんなの${r('家', 'いえ')}と${r('学校', 'がっこう')}に${r('配水', 'はいすい')}したよ！`,
      true
    );
    updateInstruction();
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || delivering || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    const { rightW, cellSize, gridX, gridY } = getLayout();

    const col = Math.floor((x - gridX) / cellSize);
    const row = Math.floor((y - gridY) / cellSize);
    if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
      const tile = grid[row][col];
      if (!tile.locked && tile.kind !== 'empty') {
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
            spawnSparkles(destCenterX, gridY + (i + 0.5) * cellSize, '#29b6f6', 12);
            if (!(reached[0] && reached[1] && reached[2])) {
              callbacks.showToast(
                `やったね！ 「${pattern.buildings[i].toastName}」にきれいな${r('水', 'みず')}がつながったよ！`,
                true
              );
            }
          }
        }
        const doneCount = reached.filter(Boolean).length;
        sound.updateAmbienceParams(0.5 + doneCount * 0.15, 3 + doneCount * 0.33);
        if (reached[0] && reached[1] && reached[2]) {
          sound.playWaterFlow(0.55, 1.0);
          sound.playSparkle();
          callbacks.showToast(
            `ぜんぶつながったよ！ 下の「みんなに${r('水', 'みず')}を${r('届', 'とど')}ける！」ボタンをおそう！`,
            true
          );
        } else if (newlyConnected) {
          sound.playWaterFlow(0.45, 0.95);
          sound.playPokoPoko(3, 0.85);
          sound.playSparkle();
        }
        prevReached = [...reached] as [boolean, boolean, boolean];
        updateInstruction();
      }
    }
  }

  function drawEmptyDecor(
    c: CanvasRenderingContext2D,
    decor: 'tree' | 'park',
    x: number,
    y: number,
    size: number
  ): void {
    const cx = x + size / 2;
    const cy = y + size / 2;
    drawRoundedRect(c, x + 8, y + 8, size - 16, size - 16, 14);
    c.fillStyle = 'rgba(200, 238, 196, 0.65)';
    c.fill();
    c.strokeStyle = 'rgba(129, 199, 132, 0.75)';
    c.lineWidth = 2;
    c.stroke();

    if (decor === 'tree') {
      // Cute mini tree
      c.fillStyle = '#8d6e63';
      c.fillRect(cx - 4, cy + 4, 8, 14);
      c.beginPath();
      c.arc(cx, cy - 4, size * 0.19, 0, Math.PI * 2);
      c.fillStyle = '#66bb6a';
      c.fill();
      c.beginPath();
      c.arc(cx - 8, cy + 2, size * 0.13, 0, Math.PI * 2);
      c.arc(cx + 8, cy + 2, size * 0.13, 0, Math.PI * 2);
      c.fillStyle = '#81c784';
      c.fill();
    } else {
      // Cute flower park patch
      c.beginPath();
      c.arc(cx - 10, cy - 4, 5, 0, Math.PI * 2);
      c.fillStyle = '#ff8a65';
      c.fill();
      c.beginPath();
      c.arc(cx + 10, cy + 4, 5, 0, Math.PI * 2);
      c.fillStyle = '#ffca28';
      c.fill();
      c.beginPath();
      c.arc(cx + 2, cy - 10, 4.5, 0, Math.PI * 2);
      c.fillStyle = '#f48fb1';
      c.fill();
      c.fillStyle = '#2e7d32';
      c.font = 'bold 10px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('こうえん', cx, cy + 19);
    }
  }

  function drawTile(
    c: CanvasRenderingContext2D,
    tile: GridTile,
    x: number,
    y: number,
    size: number,
    isWet: boolean
  ): void {
    if (tile.kind === 'empty') {
      if (tile.decor) {
        drawEmptyDecor(c, tile.decor, x, y, size);
      }
      return;
    }

    const isHinted = hintCell !== null && hintCell.row === tile.row && hintCell.col === tile.col;

    // Tile base card
    drawRoundedRect(c, x + 4, y + 4, size - 8, size - 8, 12);
    c.fillStyle = isWet ? '#e1f5fe' : isHinted ? '#fffde7' : '#ffffff';
    c.fill();
    c.lineWidth = isHinted ? 4.5 : 3;
    c.strokeStyle = isHinted
      ? '#ffb300'
      : isWet
        ? '#0288d1'
        : tile.locked
          ? '#607d8b'
          : '#90caf9';
    c.stroke();

    // Pulsing hint halo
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

    c.lineCap = 'butt';
    c.lineJoin = 'round';

    // Outer pipe casing
    c.strokeStyle = '#455a64';
    c.lineWidth = pipeW + 7;
    c.beginPath();
    if (tile.kind === 'straight') {
      c.moveTo(-half, 0);
      c.lineTo(half, 0);
    } else if (tile.kind === 'corner') {
      c.moveTo(half, 0);
      c.lineTo(0, 0);
      c.lineTo(0, half);
    } else if (tile.kind === 'tee') {
      c.moveTo(-half, 0);
      c.lineTo(half, 0);
      c.moveTo(0, 0);
      c.lineTo(0, half);
    } else if (tile.kind === 'cross') {
      c.moveTo(-half, 0);
      c.lineTo(half, 0);
      c.moveTo(0, -half);
      c.lineTo(0, half);
    }
    c.stroke();

    // Inner pipe water / empty channel
    c.strokeStyle = isWet ? '#29b6f6' : '#cfd8dc';
    c.lineWidth = pipeW;
    c.stroke();

    // Animated rushing water flow dashes
    if (isWet) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = pipeW * 0.34;
      c.setLineDash([8, 10]);
      c.lineDashOffset = -time * (delivering ? 95 : 52);
      c.stroke();
      c.setLineDash([]);
    }

    // Center hub / rotate indicator
    if (tile.locked && tile.kind === 'cross') {
      c.beginPath();
      c.arc(0, 0, 12, 0, Math.PI * 2);
      c.fillStyle = isWet ? '#0288d1' : '#78909c';
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.5;
      c.stroke();
    } else if (!tile.locked) {
      c.beginPath();
      c.arc(0, 0, 11, 0, Math.PI * 2);
      c.fillStyle = isHinted ? '#fff8e1' : 'rgba(255,255,255,0.94)';
      c.fill();
      c.strokeStyle = isHinted ? '#ff9800' : '#0288d1';
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = isHinted ? '#e65100' : '#0288d1';
      c.font = 'bold 13px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('↻', 0, 1);
    }

    c.restore();
  }

  function drawBuildingCard(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    b: BuildingSpec,
    ok: boolean
  ): void {
    const cy = y + h / 2;

    drawRoundedRect(c, x, y, w, h, 14);
    c.fillStyle = ok ? '#e8f5e9' : warnTimer > 0 ? '#ffebee' : '#ffffff';
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = ok ? '#43a047' : warnTimer > 0 ? '#ff7043' : b.roof;
    c.stroke();

    const bx = x + w * 0.34;
    const by = cy - 6;
    if (b.isSchool) {
      drawRoundedRect(c, bx - 22, by - 14, 44, 28, 4);
      c.fillStyle = '#fff9c4';
      c.fill();
      c.strokeStyle = b.roof;
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = b.roof;
      c.fillRect(bx - 24, by - 18, 48, 7);
      c.beginPath();
      c.arc(bx, by - 14, 5, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      c.strokeStyle = '#01579b';
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = ok ? '#ffeb3b' : '#b3e5fc';
      c.fillRect(bx - 16, by - 6, 9, 8);
      c.fillRect(bx + 7, by - 6, 9, 8);
      c.fillStyle = '#8d6e63';
      c.fillRect(bx - 4, by + 2, 8, 12);
    } else {
      c.fillStyle = '#fff8e1';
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
      c.fillStyle = ok ? '#ffeb3b' : '#b3e5fc';
      c.fillRect(bx - 11, by - 1, 9, 8);
      c.fillStyle = '#8d6e63';
      c.fillRect(bx + 3, by + 1, 8, 13);
    }

    const fx = x + w * 0.76;
    const fy = cy + 6;
    if (ok) {
      drawRoundedRect(c, fx - 14, fy, 28, 8, 4);
      c.fillStyle = '#0288d1';
      c.fill();
      const speed = delivering ? 3.2 : 2.1;
      for (let i = 0; i < 6; i++) {
        const phase = (time * speed + i * 0.17) % 1;
        const side = i % 2 === 0 ? -1 : 1;
        const spread = (8 + (i % 3) * 4) * side;
        const dx = fx + spread * phase;
        const dy = fy - Math.sin(phase * Math.PI) * (delivering ? 26 : 19);
        c.beginPath();
        c.arc(dx, dy, 3.2, 0, Math.PI * 2);
        c.fillStyle = '#29b6f6';
        c.fill();
      }
    } else {
      c.fillStyle = '#b0bec5';
      c.font = 'bold 12px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('まだ…', fx, fy - 6);
    }

    c.fillStyle = ok ? '#2e7d32' : '#12334d';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(ok ? `${b.label} 💧OK!` : b.label, x + w / 2, y + h - 13);
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { leftW, rightW, cellSize, gridX, gridY, gridW } = getLayout();
    const { wet, reached } = computeFlow();

    // Soft sunny ground backdrop
    const bgGrad = c.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#d8f3ff');
    bgGrad.addColorStop(1, '#dcf4d4');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    // Left Water Tower (配水塔 / 配水池)
    const towerX = 12;
    const towerW = leftW - 22;
    const midRowY = gridY + cellSize * 1.5;
    const sourceRowY = gridY + (pattern.sourceRow + 0.5) * cellSize;

    // Connecting stub from tower to (pattern.sourceRow, 0)
    c.strokeStyle = '#455a64';
    c.lineWidth = 24;
    c.beginPath();
    c.moveTo(towerX + towerW - 6, sourceRowY);
    c.lineTo(gridX + 6, sourceRowY);
    c.stroke();
    c.strokeStyle = '#29b6f6';
    c.lineWidth = 16;
    c.stroke();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 5;
    c.setLineDash([7, 9]);
    c.lineDashOffset = -time * 52;
    c.stroke();
    c.setLineDash([]);

    // Tower card
    const towerH = cellSize * 3 - 20;
    const towerY = gridY + 10;
    drawRoundedRect(c, towerX, towerY, towerW, towerH, 18);
    c.fillStyle = '#ffffff';
    c.fill();
    c.strokeStyle = '#0288d1';
    c.lineWidth = 4;
    c.stroke();

    // Animated water level inside tower tank
    c.save();
    drawRoundedRect(c, towerX + 8, towerY + 56, towerW - 16, towerH - 64, 12);
    c.clip();
    const waterTop = towerY + 72;
    c.fillStyle = '#e1f5fe';
    c.fillRect(towerX + 8, towerY + 56, towerW - 16, towerH - 64);
    c.beginPath();
    c.moveTo(towerX + 8, towerY + towerH);
    for (let wx = 0; wx <= towerW - 16; wx += 8) {
      const wy = waterTop + Math.sin(time * 3 + wx * 0.08) * 4;
      c.lineTo(towerX + 8 + wx, wy);
    }
    c.lineTo(towerX + towerW - 8, towerY + towerH);
    c.closePath();
    c.fillStyle = 'rgba(79, 195, 247, 0.45)';
    c.fill();
    c.restore();

    // Blue water tank dome header
    drawRoundedRect(c, towerX + 10, towerY + 10, towerW - 20, 40, 14);
    c.fillStyle = '#0288d1';
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 11px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('じょうすい・はいすい', towerX + towerW / 2, towerY + 30);

    // Shizuku-chan at water tower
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

    // Draw 3x4 Pipe Grid
    for (let r0 = 0; r0 < ROWS; r0++) {
      for (let c0 = 0; c0 < COLS; c0++) {
        const px = gridX + c0 * cellSize;
        const py = gridY + r0 * cellSize;
        drawTile(c, grid[r0][c0], px, py, cellSize, wet[r0][c0]);
      }
    }

    // Right side Destinations (pattern-specific building positions)
    const destX = width - rightW + 8;
    const destW = rightW - 18;

    pattern.buildings.forEach((b, idx) => {
      const by = gridY + b.row * cellSize;
      const cy = by + cellSize / 2;
      const ok = reached[idx];

      // Stub pipe from (row, 3) to building
      c.strokeStyle = '#455a64';
      c.lineWidth = 22;
      c.beginPath();
      c.moveTo(gridX + gridW - 6, cy);
      c.lineTo(destX + 6, cy);
      c.stroke();
      c.strokeStyle = ok ? '#29b6f6' : '#cfd8dc';
      c.lineWidth = 14;
      c.stroke();
      if (ok) {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 4.5;
        c.setLineDash([6, 8]);
        c.lineDashOffset = -time * (delivering ? 95 : 52);
        c.stroke();
        c.setLineDash([]);
      }

      drawBuildingCard(c, destX, by + 6, destW, cellSize - 12, b, ok);
    });

    // Celebration sparkles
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
    mount(container: HTMLElement) {
      const meta = STAGES[9];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 9 / 9</span>
              <span class="pattern-pill">パターン ${patternIdx + 1}/${DISTRIBUTION_PATTERNS.length}・${pattern.name}</span>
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
            <button class="btn btn-soft" data-hint-btn>💡 ヒントをみる</button>
            <button class="btn btn-primary" data-deliver-btn>みんなに${r('水', 'みず')}を${r('届', 'とど')}ける！</button>
          </div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      deliverBtn = container.querySelector('[data-deliver-btn]');
      hintBtn = container.querySelector('[data-hint-btn]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(9);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });
      hintBtn?.addEventListener('click', showHint);
      deliverBtn?.addEventListener('click', tryDeliver);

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
      prevReached = computeFlow().reached;
      updateInstruction();
      render();
    },

    update(dt: number) {
      time += dt;
      if (warnTimer > 0) warnTimer = Math.max(0, warnTimer - dt);
      if (hintCell) {
        hintCell.timer -= dt;
        if (hintCell.timer <= 0) hintCell = null;
      }

      for (let r0 = 0; r0 < ROWS; r0++) {
        for (let c0 = 0; c0 < COLS; c0++) {
          const tile = grid[r0][c0];
          const target = (tile.rot * Math.PI) / 2;
          let diff = target - tile.visualAngle;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          if (Math.abs(diff) < 0.005) {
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
