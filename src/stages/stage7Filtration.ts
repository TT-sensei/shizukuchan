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

interface FilterDrop {
  x: number;
  y: number;
  speed: number;
  dirty: boolean;
}

interface FallingEntity {
  id: number;
  lane: 0 | 1 | 2;
  y: number; // 0..1 normalized inside tank
  speed: number;
  kind: 'germ' | 'bubble';
  wobblePhase: number;
  collected?: boolean;
}

interface SparkleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

type Stage3Phase = 'ready' | 'action' | 'valve';
type WaveCourseId = 'zigzag' | 'centerSplit' | 'sweep' | 'remix';

const WAVE_COURSES: Array<{ id: WaveCourseId; label: string }> = [
  { id: 'zigzag', label: 'ジグザグ コース' },
  { id: 'centerSplit', label: 'まんなか とっぱ' },
  { id: 'sweep', label: 'なみのり レーン' },
  { id: 'remix', label: 'ランダム チャレンジ' },
];

let lastFiltrationCourseIdx = -1;

function pickFiltrationCourseIndex(): number {
  const candidates = WAVE_COURSES.map((_, i) => i).filter((i) => i !== lastFiltrationCourseIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastFiltrationCourseIdx = chosen;
  return chosen;
}

export function createStage7Filtration(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let controlsBar: HTMLElement | null = null;

  const courseIdx = pickFiltrationCourseIndex();
  const waveCourse = WAVE_COURSES[courseIdx];
  const reverseSweep = Math.random() < 0.5;

  let width = 800;
  let height = 420;
  let time = 0;

  let phase: Stage3Phase = 'ready';
  let filterProgress = 0; // 0..1
  let outletDirection: 'drain' | 'next' = 'drain';
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  const celebration = new StageCelebrationFx();

  // Mini action game state (3 filter-gap lanes: 0=left, 1=center, 2=right)
  let playerLane: 0 | 1 | 2 = 1;
  let playerLaneVisual = 1; // smooth interpolation 0..2
  let invulnTimer = 0;
  let hitFlashTimer = 0;
  let spawnTimer = 0.7;
  let waveStep = 0;
  let nextEntityId = 1;
  let dodgedCount = 0;
  const entities: FallingEntity[] = [];
  const sparkles: SparkleParticle[] = [];

  const drops: FilterDrop[] = [];
  for (let i = 0; i < 28; i++) {
    drops.push({
      x: 0.08 + Math.random() * 0.84,
      y: Math.random() * 0.26,
      speed: 0.15 + Math.random() * 0.13,
      dirty: i % 2 === 0,
    });
  }

  const shizukuBefore = loadSprite('assets/sprites/shizuku_stage1.png');
  const shizukuAfter = loadSprite('assets/sprites/shizuku_stage2.png');
  const germImg = loadSprite('assets/sprites/germ.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;
  let keyHandler: ((e: KeyboardEvent) => void) | null = null;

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
      h: valveH,
    };
    const lanePad = Math.max(12, tankW * 0.06);
    const laneAreaW = tankW - lanePad * 2;
    const laneW = laneAreaW / 3;
    const laneCenterX = (lane: number) => tankX + lanePad + laneW * (lane + 0.5);
    return { tankX, tankY, tankW, tankH, valveRect, lanePad, laneW, laneCenterX };
  }

  function spawnSparkles(x: number, y: number, color = '#ffeb3b', count = 10): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 40 + Math.random() * 65;
      sparkles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.65,
        color,
      });
    }
  }

  function renderControls(): void {
    if (!controlsBar) return;
    if (phase === 'ready') {
      controlsBar.innerHTML = `
        <button class="btn btn-gold" data-act="pour">① ${r('砂', 'すな')}のフィルターに${r('水', 'みず')}を${r('流', 'なが')}す</button>
      `;
      controlsBar.querySelector('[data-act="pour"]')?.addEventListener('click', startPour);
    } else if (phase === 'action') {
      controlsBar.innerHTML = `
        <button class="btn btn-soft" data-lane="0">◀ ひだり</button>
        <button class="btn btn-soft" data-lane="1">● まんなか</button>
        <button class="btn btn-soft" data-lane="2">みぎ ▶</button>
      `;
      controlsBar.querySelectorAll<HTMLButtonElement>('[data-lane]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lane = Number(btn.dataset.lane) as 0 | 1 | 2;
          moveToLane(lane);
        });
      });
      highlightLaneButtons();
    } else {
      controlsBar.innerHTML = `
        <button class="btn btn-soft" data-act="switch">② ${r('出口', 'でぐち')}パイプのむきをかえる</button>
        <button class="btn ${outletDirection === 'next' ? 'btn-gold' : 'btn-primary'}" data-act="send">③ つぎの${r('設備', 'せつび')}へおくる！</button>
      `;
      controlsBar.querySelector('[data-act="switch"]')?.addEventListener('click', toggleValve);
      controlsBar.querySelector('[data-act="send"]')?.addEventListener('click', trySendWater);
    }
  }

  function highlightLaneButtons(): void {
    if (!controlsBar || phase !== 'action') return;
    controlsBar.querySelectorAll<HTMLButtonElement>('[data-lane]').forEach((btn) => {
      const lane = Number(btn.dataset.lane);
      btn.className = lane === playerLane ? 'btn btn-primary' : 'btn btn-soft';
    });
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round(filterProgress * 100);
    if (phase === 'ready') {
      instructionEl.innerHTML = `<span>ステップ1：<strong>「${r('水', 'みず')}を${r('流', 'なが')}す」</strong>をおして、${r('砂', 'すな')}と${r('砂利', 'じゃり')}のフィルターを${r('通', 'とお')}してみよう！</span>`;
    } else if (phase === 'action') {
      instructionEl.innerHTML = `<span>${r('砂', 'すな')}がにごりをキャッチ！ すきまを${r('通', 'とお')}る<strong>ばい${r('菌', 'きん')}</strong>をレーンタップでよけよう！（あたってもやりなおせるよ）</span><span>ろ${r('過', 'か')}：<strong>${pct}%</strong></span>`;
    } else if (outletDirection !== 'next') {
      instructionEl.innerHTML = `<span>ステップ2：${r('右', 'みぎ')}の<strong>「${r('出口', 'でぐち')}パイプ」</strong>をタップして、${r('消毒設備', 'しょうどくせつび')}のほうへむきをかえよう！</span><span>ろ${r('過', 'か')}：<strong>100%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>じゅんびOK！ <strong>「つぎの${r('設備', 'せつび')}へおくる！」</strong>をおそう！</span><span>ろ${r('過', 'か')}：<strong>100%</strong></span>`;
    }
  }

  function moveToLane(lane: 0 | 1 | 2): void {
    if (phase !== 'action' || completed) return;
    if (playerLane !== lane) {
      playerLane = lane;
      sound.playBubble(1.0 + lane * 0.12, 0.13);
      highlightLaneButtons();
    }
  }

  function startPour(): void {
    if (phase !== 'ready') return;
    phase = 'action';
    filterProgress = 0;
    entities.length = 0;
    spawnTimer = 0.55;
    waveStep = 0;
    playerLane = 1;
    playerLaneVisual = 1;
    invulnTimer = 0;
    dodgedCount = 0;
    sound.playSandFilterPour();
    sound.updateAmbienceParams(0.88, 1.5);
    callbacks.showToast(
      `すきまを${r('通', 'とお')}ってくるばい${r('菌', 'きん')}をよけながら、きれいな${r('水', 'みず')}になろう！ レーンをタップしてうごかせるよ！`,
      true
    );
    renderControls();
    updateInstruction();
  }

  function toggleValve(): void {
    if (celebrating || completed) return;
    if (phase === 'ready') {
      startPour();
      return;
    }
    if (phase !== 'valve') return;
    outletDirection = outletDirection === 'drain' ? 'next' : 'drain';
    sound.playPipeClick(true);
    if (outletDirection === 'next') {
      sound.playWaterFlow(0.48, 0.88);
      sound.playSparkle();
      callbacks.showToast(`${r('消毒設備', 'しょうどくせつび')}のほうへパイプがつながったよ！`, true);
    }
    renderControls();
    updateInstruction();
  }

  function trySendWater(): void {
    if (completed || celebrating || phase !== 'valve') return;
    if (outletDirection !== 'next') {
      sound.playWrong();
      callbacks.showToast(
        `ちがうよ！ きれいな${r('水', 'みず')}を「${r('消毒設備', 'しょうどくせつび')}」へおくろう。もういちどパイプのむきをかえてみよう！`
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
        { x: tankX + tankW * 0.5, y: tankY + tankH * 0.88 },
      ],
      { label: 'キラキラ！' }
    );
    sound.playWaterFlow(0.65, 0.95);
    if (instructionEl) {
      instructionEl.innerHTML = `<span>やったね！ すきとおったきれいな${r('水', 'みず')}を${r('消毒設備', 'しょうどくせつび')}へおくったよ！</span><span>ろ${r('過', 'か')}：<strong>100%</strong></span>`;
    }
  }

  function spawnWave(): void {
    // Always leave at least 1 lane completely safe so 4th graders can always dodge fairly
    const allLanes: Array<0 | 1 | 2> = [0, 1, 2];
    const step = waveStep++;
    let safeLane: 0 | 1 | 2 = 1;
    let chosenGerms: Array<0 | 1 | 2> = [];
    let bubbleLanes: Array<0 | 1 | 2> = [];
    const baseSpeed = 0.26 + Math.random() * 0.06 + filterProgress * 0.06;

    if (waveCourse.id === 'zigzag') {
      const seq: Array<0 | 1 | 2> = reverseSweep ? [2, 1, 0, 1] : [0, 1, 2, 1];
      safeLane = seq[step % seq.length];
      const others = allLanes.filter((l) => l !== safeLane);
      chosenGerms = step % 2 === 1 && filterProgress > 0.2 ? others : [others[step % others.length]];
      bubbleLanes = Math.random() < 0.78 ? [safeLane] : [];
    } else if (waveCourse.id === 'centerSplit') {
      if (step % 2 === 0) {
        // Safe center, germs on outer lanes
        safeLane = 1;
        chosenGerms = filterProgress > 0.22 ? [0, 2] : [Math.random() < 0.5 ? 0 : 2];
        bubbleLanes = [1];
      } else {
        // Germ in center, safe outer lanes
        chosenGerms = [1];
        safeLane = (Math.random() < 0.5 ? 0 : 2) as 0 | 1 | 2;
        bubbleLanes = Math.random() < 0.7 ? [safeLane] : [];
      }
    } else if (waveCourse.id === 'sweep') {
      const seq: Array<0 | 1 | 2> = reverseSweep ? [2, 1, 0, 1, 2] : [0, 1, 2, 1, 0];
      safeLane = seq[step % seq.length];
      const others = allLanes.filter((l) => l !== safeLane);
      chosenGerms = filterProgress > 0.3 && step % 3 === 2 ? others : [others[Math.floor(Math.random() * others.length)]];
      // Occasionally reward with a bubble trail in the safe lane
      bubbleLanes = Math.random() < 0.75 ? [safeLane] : [];
    } else {
      // Fresh randomized remix
      safeLane = allLanes[Math.floor(Math.random() * 3)];
      const germLanes = allLanes.filter((l) => l !== safeLane);
      const count = Math.random() < 0.48 && filterProgress > 0.2 ? 2 : 1;
      chosenGerms = count === 2 ? germLanes : [germLanes[Math.floor(Math.random() * germLanes.length)]];
      if (Math.random() < 0.68) {
        bubbleLanes = [safeLane];
      }
    }

    for (let i = 0; i < chosenGerms.length; i++) {
      const lane = chosenGerms[i];
      entities.push({
        id: nextEntityId++,
        lane,
        y: 0.05 + (i === 1 && waveCourse.id === 'remix' ? 0.04 : 0),
        speed: baseSpeed + (i === 1 ? 0.02 : 0),
        kind: 'germ',
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }

    for (const lane of bubbleLanes) {
      entities.push({
        id: nextEntityId++,
        lane,
        y: 0.04,
        speed: 0.24 + Math.random() * 0.03,
        kind: 'bubble',
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    const { tankX, tankY, tankW, tankH, valveRect, lanePad, laneW } = getLayout();

    if (phase === 'ready' && x >= tankX && x <= tankX + tankW && y >= tankY && y <= tankY + tankH) {
      startPour();
      return;
    }

    if (phase === 'action' && x >= tankX && x <= tankX + tankW && y >= tankY && y <= tankY + tankH) {
      const rel = x - (tankX + lanePad);
      const laneIdx = Math.max(0, Math.min(2, Math.floor(rel / laneW))) as 0 | 1 | 2;
      moveToLane(laneIdx);
      return;
    }

    if (
      phase === 'valve' &&
      x >= valveRect.x - 12 &&
      x <= valveRect.x + valveRect.w + 12 &&
      y >= valveRect.y - 24 &&
      y <= valveRect.y + valveRect.h + 24
    ) {
      toggleValve();
    }
  }

  function handleKeyDown(ev: KeyboardEvent): void {
    if (phase !== 'action' || completed) return;
    if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
      ev.preventDefault();
      moveToLane(Math.max(0, playerLane - 1) as 0 | 1 | 2);
    } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
      ev.preventDefault();
      moveToLane(Math.min(2, playerLane + 1) as 0 | 1 | 2);
    } else if (ev.key === '1') {
      moveToLane(0);
    } else if (ev.key === '2') {
      moveToLane(1);
    } else if (ev.key === '3') {
      moveToLane(2);
    }
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { tankX, tankY, tankW, tankH, valveRect, lanePad, laneW, laneCenterX } = getLayout();

    // Background
    c.fillStyle = '#e3f5ff';
    c.fillRect(0, 0, width, height);

    // Filter tank walls
    drawRoundedRect(c, tankX - 8, tankY - 6, tankW + 16, tankH + 12, 16);
    c.fillStyle = '#b0bec5';
    c.fill();
    c.strokeStyle = '#607d8b';
    c.lineWidth = 3;
    c.stroke();

    // 4 horizontal layers inside tank
    const ySand = tankY + tankH * 0.24;
    const yGravel = tankY + tankH * 0.54;
    const yClean = tankY + tankH * 0.78;

    // Upper water
    c.fillStyle = phase !== 'ready' ? '#b6d5e0' : '#d8e9f0';
    c.fillRect(tankX, tankY, tankW, ySand - tankY);

    // Fine sand layer
    c.fillStyle = '#f3d9a4';
    c.fillRect(tankX, ySand, tankW, yGravel - ySand);
    c.fillStyle = '#d4b072';
    for (let i = 0; i < 60; i++) {
      const sx = tankX + ((i * 53) % Math.max(10, Math.floor(tankW - 12))) + 6;
      const sy = ySand + ((i * 29) % Math.max(10, Math.floor(yGravel - ySand - 8))) + 4;
      c.fillRect(sx, sy, 3, 3);
    }

    // Gravel layer
    c.fillStyle = '#b8b2a6';
    c.fillRect(tankX, yGravel, tankW, yClean - yGravel);
    for (let i = 0; i < 24; i++) {
      const gx = tankX + 14 + ((i * 41) % Math.max(20, Math.floor(tankW - 28)));
      const gy = yGravel + 10 + ((i * 19) % Math.max(12, Math.floor(yClean - yGravel - 20)));
      c.beginPath();
      c.ellipse(gx, gy, 9, 6, (i % 3) * 0.5, 0, Math.PI * 2);
      c.fillStyle = i % 2 === 0 ? '#9e978b' : '#ccc5b9';
      c.fill();
    }

    // Bottom clean water chamber
    const cleanFillAlpha = phase !== 'ready' ? 0.35 + 0.65 * filterProgress : 0.22;
    c.fillStyle = `rgba(79, 195, 247, ${cleanFillAlpha})`;
    c.fillRect(tankX, yClean, tankW, tankY + tankH - yClean);

    // 3 Vertical Filter-Gap Lanes overlay during action phase
    if (phase === 'action') {
      for (let l = 0; l < 3; l++) {
        const lx = tankX + lanePad + l * laneW;
        const isCurrent = l === playerLane;
        c.fillStyle = isCurrent ? 'rgba(225, 245, 254, 0.32)' : 'rgba(255, 255, 255, 0.14)';
        c.fillRect(lx + 4, tankY + 4, laneW - 8, tankH - 8);

        c.strokeStyle = isCurrent ? 'rgba(2, 136, 209, 0.55)' : 'rgba(255, 255, 255, 0.45)';
        c.lineWidth = isCurrent ? 2.5 : 1.5;
        c.setLineDash([6, 6]);
        c.strokeRect(lx + 4, tankY + 4, laneW - 8, tankH - 8);
        c.setLineDash([]);

        const pillY = tankY + tankH - 22;
        drawRoundedRect(c, lx + 8, pillY - 11, laneW - 16, 22, 8);
        c.fillStyle = isCurrent ? 'rgba(2, 136, 209, 0.88)' : 'rgba(255, 255, 255, 0.78)';
        c.fill();
        c.fillStyle = isCurrent ? '#ffffff' : '#01579b';
        c.font = 'bold 11px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(l === 0 ? 'ひだり' : l === 1 ? 'まんなか' : 'みぎ', lx + laneW / 2, pillY);
      }
    }

    // Flowing water drops & trapped fine dirt particles
    if (phase !== 'ready') {
      for (const d of drops) {
        const dx = tankX + d.x * tankW;
        const dy = tankY + d.y * tankH;
        if (d.dirty && d.y >= 0.28) {
          c.beginPath();
          c.arc(dx, tankY + 0.29 * tankH + d.x * 20, 4, 0, Math.PI * 2);
          c.fillStyle = '#795548';
          c.fill();
        } else {
          const isClean = d.y > 0.54;
          c.beginPath();
          c.arc(dx, dy, isClean ? 5 : 4, 0, Math.PI * 2);
          c.fillStyle = isClean ? '#29b6f6' : '#90a4ae';
          c.fill();
        }
      }
    }

    // Layer labels
    const showFullLabels = phase !== 'action';
    const labels: Array<[string, number, string]> = [
      ['にごった水', tankY + (ySand - tankY) / 2, '#455a64'],
      ['砂（すな）の層', ySand + (yGravel - ySand) / 2, '#6d4c41'],
      ['砂利（じゃり）の層', yGravel + (yClean - yGravel) / 2, '#4e342e'],
      ['きれいな水', yClean + (tankY + tankH - yClean) / 2, '#01579b'],
    ];
    for (const [text, ly, color] of labels) {
      const pw = showFullLabels ? 148 : 96;
      const ph = showFullLabels ? 24 : 20;
      drawRoundedRect(c, tankX + 6, ly - ph / 2, pw, ph, 8);
      c.fillStyle = showFullLabels ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.68)';
      c.fill();
      c.fillStyle = color;
      c.font = showFullLabels ? 'bold 12px sans-serif' : 'bold 10px sans-serif';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(text, tankX + 12, ly);
    }

    // Action mini-game entities & Shizuku-chan inside tank
    if (phase === 'action') {
      for (const e of entities) {
        const ex = laneCenterX(e.lane) + Math.sin(time * 5 + e.wobblePhase) * 5;
        const ey = tankY + e.y * tankH;
        if (e.kind === 'germ') {
          if (e.y < 0.18) {
            c.beginPath();
            c.arc(laneCenterX(e.lane), tankY + 22, 16, 0, Math.PI * 2);
            c.fillStyle = 'rgba(255, 112, 67, 0.35)';
            c.fill();
            c.fillStyle = '#d84315';
            c.font = 'bold 14px sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('!', laneCenterX(e.lane), tankY + 22);
          }
          c.beginPath();
          c.arc(ex, ey, 22, 0, Math.PI * 2);
          c.fillStyle = 'rgba(255, 112, 67, 0.22)';
          c.fill();
          drawSpriteFitted(c, germImg, ex, ey, 42, 42);
        } else {
          c.beginPath();
          c.arc(ex, ey, 16, 0, Math.PI * 2);
          c.fillStyle = 'rgba(225, 245, 254, 0.92)';
          c.fill();
          c.strokeStyle = '#0288d1';
          c.lineWidth = 2.5;
          c.stroke();
          c.fillStyle = '#0288d1';
          c.font = 'bold 15px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('💧', ex, ey + 1);
        }
      }

      const px = laneCenterX(playerLaneVisual);
      const py = tankY + tankH * 0.72 + Math.sin(time * 5.5) * 4;
      const blinkHide = invulnTimer > 0 && Math.floor(invulnTimer * 12) % 2 === 0;

      if (!blinkHide) {
        c.save();
        if (invulnTimer > 0) {
          c.beginPath();
          c.arc(px, py, 32, 0, Math.PI * 2);
          c.fillStyle = 'rgba(255, 245, 157, 0.45)';
          c.fill();
          c.strokeStyle = '#ffb300';
          c.lineWidth = 2.5;
          c.stroke();
        }
        const img = filterProgress >= 0.7 ? shizukuAfter : shizukuBefore;
        const size = Math.min(62, laneW * 0.75);
        drawSpriteFitted(c, img, px, py, size, size);
        c.restore();
      }

      if (hitFlashTimer > 0) {
        c.save();
        c.strokeStyle = `rgba(255, 112, 67, ${Math.min(0.75, hitFlashTimer * 1.4)})`;
        c.lineWidth = 8;
        c.strokeRect(tankX + 2, tankY + 2, tankW - 4, tankH - 4);
        c.restore();
      }
    }

    // Sparkles
    for (const sp of sparkles) {
      c.save();
      c.globalAlpha = Math.max(0, sp.life / 0.65);
      c.fillStyle = sp.color;
      c.beginPath();
      c.arc(sp.x, sp.y, 4.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Outlet pipe & switchable valve on the right
    const pipeY = yClean + (tankY + tankH - yClean) * 0.5;
    c.strokeStyle = '#546e7a';
    c.lineWidth = 22;
    c.beginPath();
    c.moveTo(tankX + tankW, pipeY);
    c.lineTo(valveRect.x + 12, pipeY);
    c.stroke();

    c.strokeStyle = filterProgress >= 1 ? '#29b6f6' : '#cfd8dc';
    c.lineWidth = 14;
    c.stroke();

    // Right side panel: Filtration Progress Bar + Shizuku-chan preview
    const rightCenterX = valveRect.x + valveRect.w / 2;
    const meterW = valveRect.w - 16;
    const meterX = valveRect.x + 8;
    const meterY = tankY + 12;

    drawRoundedRect(c, meterX, meterY, meterW, 56, 12);
    c.fillStyle = 'rgba(255, 255, 255, 0.94)';
    c.fill();
    c.strokeStyle = filterProgress >= 1 ? '#43a047' : '#0288d1';
    c.lineWidth = 2.5;
    c.stroke();

    c.fillStyle = '#01579b';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(
      filterProgress >= 1 ? 'ろか かんりょう！ 100%' : `ろか ゲージ ${Math.round(filterProgress * 100)}%`,
      rightCenterX,
      meterY + 17
    );

    const barX = meterX + 12;
    const barY = meterY + 32;
    const barW = meterW - 24;
    drawRoundedRect(c, barX, barY, barW, 14, 7);
    c.fillStyle = '#e1f5fe';
    c.fill();
    if (filterProgress > 0) {
      drawRoundedRect(c, barX, barY, Math.max(12, barW * filterProgress), 14, 7);
      c.fillStyle = filterProgress >= 1 ? '#43a047' : '#29b6f6';
      c.fill();
    }

    const shizukuImg = filterProgress >= 0.85 || celebrating ? shizukuAfter : shizukuBefore;
    const syBase = meterY + 56 + (valveRect.y - (meterY + 56)) * 0.5;
    const maxS = Math.min(84, Math.max(46, valveRect.y - (meterY + 66)));
    if (!celebrating) {
      drawSpriteFitted(c, shizukuImg, rightCenterX, syBase + Math.sin(time * 2.8) * 5, maxS, maxS);
    }

    drawRoundedRect(c, valveRect.x, valveRect.y, valveRect.w, valveRect.h, 16);
    c.fillStyle =
      phase !== 'valve'
        ? '#eceff1'
        : outletDirection === 'next'
          ? '#e8f5e9'
          : '#fff8e1';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle =
      phase !== 'valve'
        ? '#90a4ae'
        : outletDirection === 'next'
          ? '#43a047'
          : '#ff9800';
    c.stroke();

    c.fillStyle =
      phase !== 'valve'
        ? '#546e7a'
        : outletDirection === 'next'
          ? '#2e7d32'
          : '#e65100';
    c.font = 'bold 14px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(
      phase !== 'valve'
        ? 'ろか ちゅう…'
        : outletDirection === 'next'
          ? '➡ しょうどくせつびへ'
          : '⬇ はいすいこう（ちがうよ）',
      rightCenterX,
      valveRect.y + valveRect.h * 0.38
    );
    c.fillStyle = '#546e7a';
    c.font = 'bold 11px sans-serif';
    c.fillText(
      phase !== 'valve' ? 'ばい菌をよけて 100%にしよう' : 'タップして むきをきりかえ',
      rightCenterX,
      valveRect.y + valveRect.h * 0.74
    );

    if (celebrating) {
      celebration.drawShizukuCelebrating(c, shizukuAfter, rightCenterX, syBase, maxS, maxS);
    }
    celebration.drawFront(c);
  }

  return {
    mount(container: HTMLElement) {
      const meta = STAGES[7];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 7 / 9</span>
              <span class="pattern-pill">${waveCourse.label}</span>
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
          <div class="stage-controls-bar" data-controls></div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      controlsBar = container.querySelector('[data-controls]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(7);
      });
      container.querySelector('[data-back-map]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onBackToMap();
      });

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
      keyHandler = handleKeyDown;
      window.addEventListener('resize', resizeHandler);
      window.addEventListener('keydown', keyHandler);

      renderControls();
      updateInstruction();
      render();
    },

    update(dt: number) {
      time += dt;
      if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
      if (hitFlashTimer > 0) hitFlashTimer = Math.max(0, hitFlashTimer - dt);

      playerLaneVisual += (playerLane - playerLaneVisual) * Math.min(1, dt * 16);

      for (let i = sparkles.length - 1; i >= 0; i--) {
        sparkles[i].x += sparkles[i].vx * dt;
        sparkles[i].y += sparkles[i].vy * dt;
        sparkles[i].life -= dt;
        if (sparkles[i].life <= 0) sparkles.splice(i, 1);
      }

      if (phase !== 'ready') {
        for (const d of drops) {
          if (d.dirty && d.y >= 0.29) continue;
          d.y += d.speed * dt;
          if (d.y > 0.96) d.y = 0.04;
        }
      }

      if (phase === 'action') {
        const prevPct = Math.round(filterProgress * 100);
        filterProgress = Math.min(1, filterProgress + dt * 0.09);

        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnWave();
          spawnTimer = (waveCourse.id === 'sweep' ? 0.98 : 1.05) - filterProgress * 0.18;
        }

        const { tankY, tankH, laneCenterX } = getLayout();
        const playerYNorm = 0.72;

        for (let i = entities.length - 1; i >= 0; i--) {
          const e = entities[i];
          e.y += e.speed * dt;

          const sameLane = Math.abs(e.lane - playerLaneVisual) < 0.42;
          const hitY = Math.abs(e.y - playerYNorm) < 0.095;
          if (sameLane && hitY) {
            const ex = laneCenterX(e.lane);
            const ey = tankY + e.y * tankH;
            if (e.kind === 'bubble') {
              filterProgress = Math.min(1, filterProgress + 0.1);
              sound.playCleanBubbleCollect(filterProgress);
              spawnSparkles(ex, ey, '#29b6f6', 10);
              entities.splice(i, 1);
              continue;
            } else if (e.kind === 'germ' && invulnTimer <= 0) {
              invulnTimer = 1.25;
              hitFlashTimer = 0.55;
              filterProgress = Math.max(0, filterProgress - 0.07);
              sound.playWrong();
              spawnSparkles(ex, ey, '#ff7043', 8);
              callbacks.showToast(
                `あっ！ ばい${r('菌', 'きん')}にあたっちゃった！ だいじょうぶ、べつのレーンをタップしてよけよう！`
              );
              entities.splice(i, 1);
              continue;
            }
          }

          if (e.y > 0.98) {
            if (e.kind === 'germ') {
              dodgedCount++;
              filterProgress = Math.min(1, filterProgress + 0.03);
            }
            entities.splice(i, 1);
          }
        }

        if (filterProgress >= 1) {
          for (const e of entities) {
            spawnSparkles(laneCenterX(e.lane), tankY + e.y * tankH, '#ffeb3b', 6);
          }
          entities.length = 0;
          phase = 'valve';
          sound.updateAmbienceParams(0.6, 2.5);
          sound.playWaterFlow(0.6, 0.9);
          sound.playSparkle();
          callbacks.showToast(
            `すごい！ ばい${r('菌', 'きん')}を${dodgedCount}${r('回', 'かい')}よけてろ${r('過', 'か')}かんりょう！ つぎは${r('出口', 'でぐち')}パイプをきりかえよう！`,
            true
          );
          renderControls();
          updateInstruction();
        } else if (Math.round(filterProgress * 100) !== prevPct) {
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
      if (keyHandler) window.removeEventListener('keydown', keyHandler);
    },
  };
}
