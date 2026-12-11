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

// Depth filtration, observed — not a dodge game.
// Water flows down through sand and gravel layers. Fine dirt carried by the
// water gets caught in the sand layer; clean water gathers at the bottom.
// Flowing slowly catches dirt better; flowing fast fills the clean chamber
// sooner but lets more dirt slip through. Nothing here is "avoided".

interface WaterDrop {
  x: number;
  y: number;
  speed: number;
}

interface DirtParticle {
  x: number;
  y: number;
  state: 'falling' | 'trapped' | 'passed';
  trapX: number;
  trapY: number;
}

interface SparkleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

type FilterPhase = 'ready' | 'filtering' | 'valve';
type FlowSpeed = 'slow' | 'normal' | 'fast';

const FLOW_SPEEDS: Record<FlowSpeed, { label: string; dropSpeed: number; trapRate: number; spawnGap: number }> = {
  slow: { label: 'ゆっくり', dropSpeed: 0.12, trapRate: 2.6, spawnGap: 0.34 },
  normal: { label: 'ふつう', dropSpeed: 0.2, trapRate: 1.4, spawnGap: 0.24 },
  fast: { label: 'はやく', dropSpeed: 0.32, trapRate: 0.65, spawnGap: 0.17 },
};

type FilterPatternId = 'few' | 'normal' | 'many' | 'plenty';

const FILTER_PATTERNS: Array<{ id: FilterPatternId; label: string; dirtTotal: number; requiredTrapped: number }> = [
  { id: 'few', label: 'よごれ すくなめ', dirtTotal: 16, requiredTrapped: 11 },
  { id: 'normal', label: 'よごれ ふつう', dirtTotal: 18, requiredTrapped: 12 },
  { id: 'many', label: 'よごれ おおめ', dirtTotal: 20, requiredTrapped: 14 },
  { id: 'plenty', label: 'よごれ たっぷり', dirtTotal: 22, requiredTrapped: 15 },
];

let lastFiltrationPatternIdx = -1;

function pickFiltrationPatternIndex(): number {
  const candidates = FILTER_PATTERNS.map((_, i) => i).filter((i) => i !== lastFiltrationPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastFiltrationPatternIdx = chosen;
  return chosen;
}

const CLEAN_DROPS_NEEDED = 36;

export function createStage7Filtration(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let controlsBar: HTMLElement | null = null;

  const patternIdx = pickFiltrationPatternIndex();
  const filterPattern = FILTER_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;

  let phase: FilterPhase = 'ready';
  let flowSpeed: FlowSpeed = 'slow';
  let cleanFill = 0; // 0..1 clean water gathered at the bottom
  let trappedCount = 0;
  let missedCount = 0;
  let dirtSpawned = 0;
  let dirtResolved = 0;
  // Local copy: the batch can grow if too little dirt was caught (never mutates the shared pattern).
  let dirtTotal = filterPattern.dirtTotal;
  let outletDirection: 'drain' | 'next' = 'drain';
  let celebrating = false;
  let celebrateTimer = 0;
  let completed = false;
  const celebration = new StageCelebrationFx();

  const sparkles: SparkleParticle[] = [];
  const cleanDrops: WaterDrop[] = [];
  const dirt: DirtParticle[] = [];
  const passedDots: Array<{ x: number; y: number }> = [];
  let dropSpawnTimer = 0;
  let dirtSpawnTimer = 0.6;

  const shizukuBefore = loadSprite('assets/sprites/shizuku_stage1.png');
  const shizukuAfter = loadSprite('assets/sprites/shizuku_stage2.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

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
    return { tankX, tankY, tankW, tankH, valveRect };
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
    } else if (phase === 'filtering') {
      const speedBtn = (key: FlowSpeed, label: string) =>
        `<button class="btn ${flowSpeed === key ? 'btn-primary' : 'btn-soft'}" data-speed="${key}">${label}</button>`;
      controlsBar.innerHTML = `
        <span style="font-weight:800;color:#01579b;font-size:14px;">${r('流', 'なが')}す はやさ：</span>
        ${speedBtn('slow', '🐢 ゆっくり')}
        ${speedBtn('normal', '🚶 ふつう')}
        ${speedBtn('fast', '💨 はやく')}
      `;
      controlsBar.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.speed as FlowSpeed;
          if (next !== flowSpeed) {
            flowSpeed = next;
            sound.playBubble(1.0 + (next === 'fast' ? 0.2 : 0), 0.13);
            renderControls();
          }
        });
      });
    } else {
      controlsBar.innerHTML = `
        <button class="btn btn-soft" data-act="switch">② ${r('出口', 'でぐち')}パイプのむきをかえる</button>
        <button class="btn ${outletDirection === 'next' ? 'btn-gold' : 'btn-primary'}" data-act="send">③ つぎの${r('設備', 'せつび')}へおくる！</button>
      `;
      controlsBar.querySelector('[data-act="switch"]')?.addEventListener('click', toggleValve);
      controlsBar.querySelector('[data-act="send"]')?.addEventListener('click', trySendWater);
    }
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    const pct = Math.round(cleanFill * 100);
    if (phase === 'ready') {
      instructionEl.innerHTML = `<span>ステップ1：<strong>「${r('水', 'みず')}を${r('流', 'なが')}す」</strong>をおして、${r('砂', 'すな')}と${r('砂利', 'じゃり')}のフィルターを${r('通', 'とお')}してみよう！</span>`;
    } else if (phase === 'filtering') {
      const speedHint =
        flowSpeed === 'slow'
          ? 'ゆっくり流すと よごれが すなに つかまりやすいよ！'
          : flowSpeed === 'fast'
            ? 'はやく流すと きれいな水は たまるけど、よごれが すりぬけやすいよ！'
            : 'ふつうのはやさで 流れているよ！';
      instructionEl.innerHTML = `<span>${r('砂', 'すな')}の${r('層', 'そう')}が よごれを つかまえているよ。${speedHint}</span><span>つかまえた：<strong>${trappedCount}/${filterPattern.requiredTrapped}</strong> ・ きれいな${r('水', 'みず')}：<strong>${pct}%</strong></span>`;
    } else if (outletDirection !== 'next') {
      instructionEl.innerHTML = `<span>ステップ2：${r('右', 'みぎ')}の<strong>「${r('出口', 'でぐち')}パイプ」</strong>をタップして、${r('消毒設備', 'しょうどくせつび')}のほうへむきをかえよう！</span><span>ろ${r('過', 'か')}：<strong>100%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>じゅんびOK！ <strong>「つぎの${r('設備', 'せつび')}へおくる！」</strong>をおそう！</span><span>ろ${r('過', 'か')}：<strong>100%</strong></span>`;
    }
  }

  function startPour(): void {
    if (phase !== 'ready') return;
    phase = 'filtering';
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
      `${r('水', 'みず')}が${r('砂', 'すな')}の${r('層', 'そう')}をとおっているよ！ よごれがすなにつかまるのを よく見てみよう！`,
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

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);
    const { tankX, tankY, tankW, tankH, valveRect } = getLayout();

    if (phase === 'ready' && x >= tankX && x <= tankX + tankW && y >= tankY && y <= tankY + tankH) {
      startPour();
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

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    const { tankX, tankY, tankW, tankH, valveRect } = getLayout();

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

    // Bottom clean water chamber (fills up as clean drops arrive)
    const cleanH = (tankY + tankH - yClean) * cleanFill;
    if (cleanFill > 0) {
      c.fillStyle = 'rgba(79, 195, 247, 0.85)';
      c.fillRect(tankX, tankY + tankH - cleanH, tankW, cleanH);
    } else {
      c.fillStyle = 'rgba(79, 195, 247, 0.16)';
      c.fillRect(tankX, yClean, tankW, tankY + tankH - yClean);
    }

    // Dirt that slipped through settles at the very bottom of the clean chamber
    for (const d of passedDots) {
      c.beginPath();
      c.arc(tankX + d.x * tankW, tankY + tankH - 8 - d.y * 10, 4, 0, Math.PI * 2);
      c.fillStyle = '#795548';
      c.fill();
    }

    // Trapped dirt stuck inside the sand layer
    for (const d of dirt) {
      if (d.state !== 'trapped') continue;
      c.beginPath();
      c.arc(tankX + d.trapX * tankW, ySand + d.trapY * (yGravel - ySand), 4.5, 0, Math.PI * 2);
      c.fillStyle = '#5d4037';
      c.fill();
      c.beginPath();
      c.arc(tankX + d.trapX * tankW, ySand + d.trapY * (yGravel - ySand), 7, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(93, 64, 55, 0.4)';
      c.lineWidth = 1.5;
      c.stroke();
    }

    // Falling clean drops and dirt particles
    if (phase !== 'ready') {
      for (const drop of cleanDrops) {
        const dx = tankX + drop.x * tankW;
        const dy = tankY + drop.y * tankH;
        const isClean = drop.y > 0.54;
        c.beginPath();
        c.arc(dx, dy, isClean ? 5 : 4, 0, Math.PI * 2);
        c.fillStyle = isClean ? '#29b6f6' : '#90a4ae';
        c.fill();
      }
      for (const d of dirt) {
        if (d.state !== 'falling') continue;
        const dx = tankX + d.x * tankW;
        const dy = tankY + d.y * tankH;
        c.beginPath();
        c.arc(dx, dy, 5, 0, Math.PI * 2);
        c.fillStyle = '#795548';
        c.fill();
        c.strokeStyle = '#4e342e';
        c.lineWidth = 1.5;
        c.stroke();
      }
    }

    // Layer labels
    const labels: Array<[string, number, string]> = [
      ['にごった水', tankY + (ySand - tankY) / 2, '#455a64'],
      ['砂（すな）の層', ySand + (yGravel - ySand) / 2, '#6d4c41'],
      ['砂利（じゃり）の層', yGravel + (yClean - yGravel) / 2, '#4e342e'],
      ['きれいな水', yClean + (tankY + tankH - yClean) / 2, '#01579b'],
    ];
    for (const [text, ly, color] of labels) {
      const pw = 148;
      const ph = 24;
      drawRoundedRect(c, tankX + 6, ly - ph / 2, pw, ph, 8);
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.fill();
      c.fillStyle = color;
      c.font = 'bold 12px sans-serif';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(text, tankX + 12, ly);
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

    c.strokeStyle = phase === 'valve' ? '#29b6f6' : '#cfd8dc';
    c.lineWidth = 14;
    c.stroke();

    // Right side panel: filtration progress + Shizuku-chan preview
    const rightCenterX = valveRect.x + valveRect.w / 2;
    const meterW = valveRect.w - 16;
    const meterX = valveRect.x + 8;
    const meterY = tankY + 12;

    drawRoundedRect(c, meterX, meterY, meterW, 56, 12);
    c.fillStyle = 'rgba(255, 255, 255, 0.94)';
    c.fill();
    c.strokeStyle = phase === 'valve' ? '#43a047' : '#0288d1';
    c.lineWidth = 2.5;
    c.stroke();

    const meterLabel =
      phase === 'valve'
        ? 'ろか かんりょう！ 100%'
        : `きれいな水 ${Math.round(cleanFill * 100)}% ・ よごれ ${trappedCount}/${filterPattern.requiredTrapped}`;
    c.fillStyle = '#01579b';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(meterLabel, rightCenterX, meterY + 17);

    const barX = meterX + 12;
    const barY = meterY + 32;
    const barW = meterW - 24;
    drawRoundedRect(c, barX, barY, barW, 14, 7);
    c.fillStyle = '#e1f5fe';
    c.fill();
    if (cleanFill > 0) {
      drawRoundedRect(c, barX, barY, Math.max(12, barW * cleanFill), 14, 7);
      c.fillStyle = phase === 'valve' ? '#43a047' : '#29b6f6';
      c.fill();
    }

    const shizukuImg = phase === 'valve' || celebrating ? shizukuAfter : shizukuBefore;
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
      phase !== 'valve' ? 'すなの層で よごれを つかまえよう' : 'タップして むきをきりかえ',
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
              <span class="pattern-pill">${filterPattern.label}</span>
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
          <div class="stage-note">このゲームでは、${r('流', 'なが')}す${r('速', 'はや')}さによる${r('違', 'ちが')}いを${r('簡単', 'かんたん')}に${r('表', 'あらわ')}しているよ。${r('実際', 'じっさい')}の${r('浄水場', 'じょうすいじょう')}では、ちょうどよい${r('速', 'はや')}さが${r('決', 'き')}められているよ。</div>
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
      window.addEventListener('resize', resizeHandler);

      renderControls();
      updateInstruction();
      render();
    },

    update(dt: number) {
      time += dt;

      for (let i = sparkles.length - 1; i >= 0; i--) {
        sparkles[i].x += sparkles[i].vx * dt;
        sparkles[i].y += sparkles[i].vy * dt;
        sparkles[i].life -= dt;
        if (sparkles[i].life <= 0) sparkles.splice(i, 1);
      }

      if (phase === 'filtering') {
        const flow = FLOW_SPEEDS[flowSpeed];
        const { tankX, tankY, tankW, tankH } = getLayout();
        const sandTop = 0.24;
        const sandBottom = 0.54;

        // Spawn clean water drops and fine dirt carried by the water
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
            state: 'falling',
            trapX: 0,
            trapY: 0,
          });
          dirtSpawned++;
          dirtSpawnTimer = 0.85 + Math.random() * 0.4;
        }

        // Clean drops fall through and gather at the bottom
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

        // Dirt falls with the water; inside the sand layer it may get caught.
        // Slow flow = more time in the layer = better catching.
        let trappedNow = 0;
        for (const d of dirt) {
          if (d.state !== 'falling') continue;
          d.y += flow.dropSpeed * dt;
          if (d.y >= sandTop && d.y <= sandBottom) {
            const trapP = 1 - Math.exp(-flow.trapRate * dt);
            if (Math.random() < trapP) {
              d.state = 'trapped';
              d.trapX = d.x;
              d.trapY = (d.y - sandTop) / (sandBottom - sandTop);
              trappedCount++;
              dirtResolved++;
              trappedNow++;
              spawnSparkles(tankX + d.x * tankW, tankY + d.y * tankH, '#ffeb3b', 5);
            }
          } else if (d.y > sandBottom && d.y >= 0.96) {
            d.state = 'passed';
            missedCount++;
            dirtResolved++;
            if (passedDots.length < 14) {
              passedDots.push({ x: d.x, y: Math.random() });
            }
          }
        }
        if (trappedNow > 0) {
          sound.playBubble(1.0 + trappedCount * 0.02, 0.1);
          updateInstruction();
        }

        // Not enough dirt caught yet but the batch ran out: send a little more.
        if (dirtResolved >= dirtSpawned && dirtSpawned >= dirtTotal && trappedCount < filterPattern.requiredTrapped) {
          dirtTotal += 6;
        }

        const prevPct = Math.round(cleanFill * 100);
        if (trappedCount >= filterPattern.requiredTrapped && cleanFill >= 1) {
          phase = 'valve';
          sound.updateAmbienceParams(0.6, 2.5);
          sound.playWaterFlow(0.6, 0.9);
          sound.playSparkle();
          callbacks.showToast(
            `すごい！ ${r('砂', 'すな')}の${r('層', 'そう')}がよごれを ${trappedCount}つ つかまえて、きれいな${r('水', 'みず')}がたまったよ！ つぎは${r('出口', 'でぐち')}パイプをきりかえよう！`,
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
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && pointerHandler) canvas.removeEventListener('pointerdown', pointerHandler);
    },
  };
}
