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

// Disinfection is chlorine + contact time — never tap-to-kill.
// Chlorine is added once, spreads through the whole tank, and over time
// the germs slow down, fade and stop working — but they stay visible:
// their shape remains while their power to cause illness is held back.
// The extra button only spreads the chlorine evenly (never adds more):
// the amount is fixed by the plant's rules.
// The wording follows the same idea: chlorine "holds back" germs,
// it does not "remove" or "erase" them one by one.

interface Germ {
  x: number; // -1..1 inside lens circle
  y: number;
  vx: number;
  vy: number;
  // resting = chlorine has held this germ's power back. It stays visible
  // (pale and still) — it never disappears from the water.
  resting: boolean;
  size: number;
  phase: number;
  // 1 = full power, 0 = power held back by chlorine
  health: number;
  orbitAngle?: number;
  orbitRadius?: number;
  orbitSpeed?: number;
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

type GermPatternId = 'float' | 'orbit' | 'zigzag' | 'pairs';

const GERM_PATTERNS: Array<{ id: GermPatternId; label: string }> = [
  { id: 'float', label: 'ふわふわ ばいきん' },
  { id: 'orbit', label: 'ぐるぐる ばいきん' },
  { id: 'zigzag', label: 'ぴょんぴょん ばいきん' },
  { id: 'pairs', label: 'ペアで すいすい' },
];

let lastDisinfectPatternIdx = -1;

function pickDisinfectPatternIndex(): number {
  const candidates = GERM_PATTERNS.map((_, i) => i).filter((i) => i !== lastDisinfectPatternIdx);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastDisinfectPatternIdx = chosen;
  return chosen;
}

export function createStage8Disinfection(callbacks: StageCallbacks): StageController {
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let wrapEl: HTMLElement | null = null;
  let instructionEl: HTMLElement | null = null;
  let controlsBar: HTMLElement | null = null;

  const patternIdx = pickDisinfectPatternIndex();
  const germPattern = GERM_PATTERNS[patternIdx];

  let width = 800;
  let height = 420;
  let time = 0;

  let phase: 'inspect' | 'choose' | 'contact' | 'done' = 'inspect';
  let celebrating = false;
  let completed = false;
  let doneTimer = 0;
  const celebration = new StageCelebrationFx();

  // Chlorine contact state: spread 0..1 across the tank, then germs weaken.
  // The amount of chlorine never grows: chlorineLevel stays 1.
  let chlorineSpread = 0;
  const chlorineLevel = 1;
  let spreadUsesLeft = 2;

  // Build varied germs (5 to 7) with pattern-specific motion
  const germCount = germPattern.id === 'pairs' ? 6 : 5 + Math.floor(Math.random() * 3);
  const germs: Germ[] = [];
  const orbitDir = Math.random() < 0.5 ? 1 : -1;

  for (let i = 0; i < germCount; i++) {
    const size = 48 + Math.floor(Math.random() * 14); // 48..61 px
    const phaseVal = Math.random() * Math.PI * 2;
    if (germPattern.id === 'orbit') {
      const orbitAngle = (Math.PI * 2 * i) / germCount + (Math.random() - 0.5) * 0.25;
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
        orbitSpeed,
      });
    } else if (germPattern.id === 'pairs') {
      const pairIdx = Math.floor(i / 2);
      const isSecond = i % 2 === 1;
      const baseAngle = (Math.PI * 2 * pairIdx) / 3 + Math.random() * 0.5;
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
        health: 1,
      });
    } else {
      const angle = (Math.PI * 2 * i) / germCount + Math.random() * 0.5;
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
        health: 1,
      });
    }
  }

  // Shuffle the 3 disinfection choice buttons each playthrough so kids read the options
  const choiceOrder: Array<'chlorine' | 'sand' | 'nothing'> = ['chlorine', 'sand', 'nothing'];
  for (let i = choiceOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choiceOrder[i], choiceOrder[j]] = [choiceOrder[j], choiceOrder[i]];
  }

  const sparkles: Sparkle[] = [];

  const germImg = loadSprite('assets/sprites/germ.png');
  const shizukuBefore = loadSprite('assets/sprites/shizuku_stage2.png');
  const shizukuSafe = loadSprite('assets/sprites/shizuku_stage3.png');

  let resizeHandler: (() => void) | null = null;
  let pointerHandler: ((e: PointerEvent) => void) | null = null;

  function restingCount(): number {
    return germs.filter((g) => g.resting).length;
  }

  function contactPercent(): number {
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

  function spawnSparkles(x: number, y: number): void {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      const spd = 45 + Math.random() * 65;
      sparkles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.7,
      });
    }
  }

  function renderControls(): void {
    if (!controlsBar) return;
    if (phase === 'inspect') {
      controlsBar.innerHTML = `
        <button class="btn btn-gold" data-act="lens">① けんびきょうで ${r('水', 'みず')}の${r('中', 'なか')}をのぞく</button>
      `;
      controlsBar.querySelector('[data-act="lens"]')?.addEventListener('click', openMicroscope);
    } else if (phase === 'choose') {
      const btnHtmlMap: Record<'chlorine' | 'sand' | 'nothing', string> = {
        chlorine: `<button class="btn btn-soft" data-act="chlorine">${r('塩素', 'えんそ')}を${r('入', 'い')}れて${r('消毒', 'しょうどく')}する</button>`,
        sand: `<button class="btn btn-soft" data-act="sand">${r('砂', 'すな')}を${r('入', 'い')}れる</button>`,
        nothing: `<button class="btn btn-soft" data-act="nothing">そのままにする</button>`,
      };
      controlsBar.innerHTML = choiceOrder.map((k) => btnHtmlMap[k]).join('');
      controlsBar.querySelector('[data-act="chlorine"]')?.addEventListener('click', chooseChlorine);
      controlsBar.querySelector('[data-act="sand"]')?.addEventListener('click', () => {
        sound.playWrong();
        callbacks.showToast(`ちがうよ！ ${r('砂', 'すな')}はにごりをとるものだよ。${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}には「${r('塩素', 'えんそ')}」をつかおう！`);
      });
      controlsBar.querySelector('[data-act="nothing"]')?.addEventListener('click', () => {
        sound.playWrong();
        callbacks.showToast(`ちがうよ！ そのままでは${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きがのこってしまうよ。「${r('塩素', 'えんそ')}」をえらんでみよう！`);
      });
    } else if (phase === 'contact') {
      controlsBar.innerHTML = `
        <button class="btn btn-green" data-act="spread" ${spreadUsesLeft <= 0 ? 'disabled' : ''}>② ${r('塩素', 'えんそ')}を まんべんなく いきわたらせる（あと${spreadUsesLeft}${r('回', 'かい')}）</button>
      `;
      controlsBar.querySelector('[data-act="spread"]')?.addEventListener('click', spreadChlorine);
    } else {
      controlsBar.innerHTML = '';
    }
  }

  function updateInstruction(): void {
    if (!instructionEl) return;
    if (phase === 'inspect') {
      instructionEl.innerHTML = `<span>${r('水', 'みず')}はもう${r('見', 'み')}た${r('目', 'め')}がきれいだけど、ほんとうに${r('安全', 'あんぜん')}かな？ けんびきょうでのぞいてみよう！</span>`;
    } else if (phase === 'choose') {
      instructionEl.innerHTML = `<span>あっ！ ${r('目', 'め')}に${r('見', 'み')}えない<strong>${r('病原菌', 'びょうげんきん')}</strong>がいるよ！ どうやって${r('安全', 'あんぜん')}な${r('水', 'みず')}にする？</span>`;
    } else if (phase === 'contact') {
      const spreadPct = Math.round(chlorineSpread * 100);
      instructionEl.innerHTML = `<span>${r('塩素', 'えんそ')}が${r('水', 'みず')}ぜんたいに広がっているよ！ しばらく待つと、${r('病原菌', 'びょうげんきん')}の${r('動', 'うご')}きがよわくなっていくよ。</span><span>${r('塩素', 'えんそ')}の広がり：<strong>${spreadPct}%</strong> ・ はたらきをおさえた：<strong>${contactPercent()}%</strong></span>`;
    } else {
      instructionEl.innerHTML = `<span>ピカピカの${r('安全', 'あんぜん')}な${r('水', 'みず')}になったよ！ ${r('病原菌', 'びょうげんきん')}のすがたは のこっているけれど、はたらきは おやすみしているよ。</span><span>はたらきをおさえた：<strong>100%</strong></span>`;
    }
  }

  function openMicroscope(): void {
    if (phase !== 'inspect') return;
    phase = 'choose';
    sound.playPlop();
    callbacks.showToast(`うわっ！ きれいな${r('水', 'みず')}の${r('中', 'なか')}にも、${r('目', 'め')}に${r('見', 'み')}えない${r('病原菌', 'びょうげんきん')}がいたよ！`);
    renderControls();
    updateInstruction();
  }

  function chooseChlorine(): void {
    if (phase !== 'choose') return;
    phase = 'contact';
    chlorineSpread = 0;
    sound.playChlorineFizz();
    sound.updateAmbienceParams(0.85, 3.0);
    callbacks.showToast(`せいかい！ ${r('塩素', 'えんそ')}が${r('水', 'みず')}ぜんたいに広がって、${r('病原菌', 'びょうげんきん')}などが${r('病気', 'びょうき')}を${r('起', 'お')}こす${r('働', 'はたら')}きをおさえるよ。しばらく待ってみよう！`, true);
    renderControls();
    updateInstruction();
  }

  // Spread the chlorine evenly — the amount never grows. It only helps
  // the chlorine reach the whole tank sooner.
  function spreadChlorine(): void {
    if (phase !== 'contact' || spreadUsesLeft <= 0) return;
    spreadUsesLeft--;
    chlorineSpread = Math.min(1, chlorineSpread + 0.4);
    sound.playChlorineFizz();
    sound.playSparkle();
    callbacks.showToast(`${r('塩素', 'えんそ')}を まんべんなく いきわたらせたよ！ ${r('量', 'りょう')}は ${r('浄水場', 'じょうすいじょう')}の きまりで ${r('決', 'き')}まっているよ。`, true);
    renderControls();
    updateInstruction();
  }

  // A germ whose power is held back stays in the water, pale and still.
  // It never pops or disappears.
  function weakenGerm(g: Germ): void {
    if (g.resting) return;
    g.resting = true;
    g.health = 0;
    const lens = getLensCircle();
    spawnSparkles(lens.cx + g.x * lens.r * 0.78, lens.cy + g.y * lens.r * 0.78);
    sound.playBubble(1.32, 0.13);
    sound.playSparkle();
    updateInstruction();
    if (restingCount() === germs.length) {
      phase = 'done';
      celebrating = true;
      doneTimer = 0;
      const rightX = Math.min(width - 115, lens.cx + lens.r + 125);
      celebration.trigger(rightX, height * 0.48, [{ x: lens.cx, y: lens.cy }], { label: 'ピカピカ！' });
      sound.playWaterFlow(0.65, 1.0);
      sound.updateAmbienceParams(0.65, 3.8);
      renderControls();
      updateInstruction();
    }
  }

  function handlePointerDown(ev: PointerEvent): void {
    if (!canvas || completed) return;
    const { x, y } = getCanvasPointerPos(canvas, ev);

    if (phase === 'inspect') {
      openMicroscope();
      return;
    }

    // Tapping never disinfects — it only ripples the water.
    // Chlorine works by spreading and staying in contact with the water.
    if (phase === 'contact') {
      sound.playPokoPoko(2, 0.85);
      spawnSparkles(x, y);
    }
  }

  function render(): void {
    if (!ctx) return;
    const c = ctx;
    c.clearRect(0, 0, width, height);

    // Bright lab-clean water tank backdrop
    const bgGrad = c.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#e1f5fe');
    bgGrad.addColorStop(1, '#b3e5fc');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, width, height);

    // Clear water tank behind microscope
    drawRoundedRect(c, 24, 24, width - 48, height - 48, 22);
    c.fillStyle = 'rgba(79, 195, 247, 0.34)';
    c.fill();
    c.strokeStyle = '#0288d1';
    c.lineWidth = 4;
    c.stroke();

    // Gentle rising chlorine bubbles during contact/done
    if (phase === 'contact' || phase === 'done') {
      for (let i = 0; i < 16; i++) {
        const bx = 50 + ((i * 97) % Math.max(100, width - 100));
        const by = height - 40 - ((time * 55 + i * 37) % Math.max(80, height - 80));
        c.beginPath();
        c.arc(bx, by, 5 + (i % 4) * 2, 0, Math.PI * 2);
        c.fillStyle = 'rgba(255, 255, 255, 0.7)';
        c.fill();
        c.strokeStyle = '#00bcd4';
        c.lineWidth = 1.5;
        c.stroke();
      }
    }

    const lens = getLensCircle();

    // Microscope circular lens
    c.save();
    c.beginPath();
    c.arc(lens.cx, lens.cy, lens.r, 0, Math.PI * 2);
    c.fillStyle = phase === 'inspect' ? 'rgba(179, 229, 252, 0.75)' : 'rgba(225, 245, 254, 0.94)';
    c.fill();
    c.clip();

    if (phase === 'inspect') {
      c.fillStyle = '#01579b';
      c.font = 'bold 17px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('みためは きれい…', lens.cx, lens.cy - 14);
      c.fillStyle = '#0288d1';
      c.font = 'bold 15px sans-serif';
      c.fillText('タップして のぞいてみよう！', lens.cx, lens.cy + 16);
    } else {
      // Subtle microscope grid lines
      c.strokeStyle = 'rgba(2, 136, 209, 0.14)';
      c.lineWidth = 1;
      for (let g = -3; g <= 3; g++) {
        c.beginPath();
        c.moveTo(lens.cx + g * 36, lens.cy - lens.r);
        c.lineTo(lens.cx + g * 36, lens.cy + lens.r);
        c.moveTo(lens.cx - lens.r, lens.cy + g * 36);
        c.lineTo(lens.cx + lens.r, lens.cy + g * 36);
        c.stroke();
      }

      // Chlorine spreading across the lens (cyan wash grows with spread)
      if (phase === 'contact' || phase === 'done') {
        const spreadR = lens.r * Math.min(1, chlorineSpread);
        const wash = c.createRadialGradient(lens.cx, lens.cy, 0, lens.cx, lens.cy, Math.max(1, spreadR));
        wash.addColorStop(0, `rgba(0, 188, 212, ${phase === 'done' ? 0.22 : 0.3})`);
        wash.addColorStop(1, 'rgba(0, 188, 212, 0)');
        c.beginPath();
        c.arc(lens.cx, lens.cy, Math.max(1, spreadR), 0, Math.PI * 2);
        c.fillStyle = wash;
        c.fill();
      }

      // Draw swimming germs — they slow down and fade as chlorine works.
      // A resting germ stays visible: pale (alpha never below 0.45),
      // a little smaller, still, with "Z Z" above it.
      for (const g of germs) {
        const gx = lens.cx + g.x * lens.r * 0.78;
        const gy = lens.cy + g.y * lens.r * 0.78;
        const size = g.size * (0.85 + 0.15 * g.health);
        const alpha = 0.45 + 0.55 * g.health;
        if (phase === 'contact' && !g.resting) {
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
          c.fillStyle = '#78909c';
          c.font = 'bold 13px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('Z Z', gx, gy - size * 0.62);
        }
      }

      if (phase === 'done') {
        // Label the resting germs without covering them: a small pill
        // at the bottom of the lens.
        const pillW = 150;
        const pillH = 26;
        const pillX = lens.cx - pillW / 2;
        const pillY = lens.cy + lens.r * 0.72 - pillH / 2;
        drawRoundedRect(c, pillX, pillY, pillW, pillH, 13);
        c.fillStyle = 'rgba(232, 245, 233, 0.95)';
        c.fill();
        c.strokeStyle = '#43a047';
        c.lineWidth = 2;
        c.stroke();
        c.fillStyle = '#2e7d32';
        c.font = 'bold 13px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('はたらき おやすみ中', lens.cx, pillY + pillH / 2);
      }
    }
    c.restore();

    // Microscope outer rim
    c.beginPath();
    c.arc(lens.cx, lens.cy, lens.r, 0, Math.PI * 2);
    c.lineWidth = 8;
    c.strokeStyle = phase === 'done' ? '#43a047' : '#0288d1';
    c.stroke();

    // Lens badge
    drawRoundedRect(c, lens.cx - 88, lens.cy - lens.r - 18, 176, 30, 12);
    c.fillStyle = phase === 'done' ? '#43a047' : '#01579b';
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 14px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(phase === 'done' ? 'しょうどく かんりょう！' : 'けんびきょう ビュー', lens.cx, lens.cy - lens.r - 3);

    // Sparkles
    for (const sp of sparkles) {
      c.save();
      c.globalAlpha = Math.max(0, sp.life / 0.7);
      c.fillStyle = '#ffeb3b';
      c.beginPath();
      c.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Right side Shizuku-chan + Safety note
    const rightX = Math.min(width - 115, lens.cx + lens.r + 125);
    const shizukuImg = phase === 'done' ? shizukuSafe : shizukuBefore;
    if (celebrating) {
      celebration.drawShizukuCelebrating(c, shizukuSafe, rightX, height * 0.48, 118, 118);
    } else {
      drawSpriteFitted(c, shizukuImg, rightX, height * 0.48 + Math.sin(time * 3) * 6, 118, 118);
    }

    drawRoundedRect(c, rightX - 92, height * 0.76, 184, 44, 12);
    c.fillStyle = 'rgba(255,255,255,0.94)';
    c.fill();
    c.strokeStyle = phase === 'done' ? '#43a047' : '#0288d1';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#01579b';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(
      phase === 'done' ? 'ピカピカ あんぜん！' : 'みためではなく あんぜんに！',
      rightX,
      height * 0.76 + 22
    );

    celebration.drawFront(c);
  }

  return {
    mount(container: HTMLElement) {
      const meta = STAGES[8];
      container.innerHTML = `
        <div class="stage-shell">
          <div class="stage-header">
            <div class="stage-title-group">
              <span class="stage-pill">こうてい 8 / 9</span>
              <span class="pattern-pill">${germPattern.label}</span>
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
          <div class="stage-note">${r('塩素', 'えんそ')}の${r('量', 'りょう')}は ${r('浄水場', 'じょうすいじょう')}の きまりで ${r('決', 'き')}まっているよ。${r('多', 'おお')}く${r('入', 'い')}れればいいわけじゃないよ。</div>
        </div>
      `;

      instructionEl = container.querySelector('[data-inst]');
      wrapEl = container.querySelector('[data-canvas-wrap]');
      canvas = container.querySelector('canvas');
      ctx = canvas ? canvas.getContext('2d') : null;
      controlsBar = container.querySelector('[data-controls]');

      container.querySelector('[data-restart-stage]')?.addEventListener('click', () => {
        sound.playPlop();
        callbacks.onRestart?.(8);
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
      for (const g of germs) {
        // Chlorine slows germs down as it weakens them; a resting germ
        // stops moving entirely but stays visible in the water.
        const slowFactor = g.health <= 0 ? 0 : phase === 'contact' || phase === 'done' ? 0.25 + 0.75 * g.health : 1;
        if (germPattern.id === 'orbit' && g.orbitAngle !== undefined && g.orbitRadius && g.orbitSpeed) {
          g.orbitAngle += g.orbitSpeed * slowFactor * dt;
          const wobble = Math.sin(time * 2.5 + g.phase) * 0.06;
          g.x = Math.cos(g.orbitAngle) * (g.orbitRadius + wobble);
          g.y = Math.sin(g.orbitAngle) * (g.orbitRadius + wobble);
        } else {
          const zigzagBoost = germPattern.id === 'zigzag' ? Math.sin(time * 5 + g.phase) * 0.14 : 0;
          g.x += (g.vx * slowFactor + zigzagBoost * 0.5 * slowFactor) * dt;
          g.y += (g.vy * slowFactor + Math.cos(time * 4.2 + g.phase) * (germPattern.id === 'zigzag' ? 0.12 : 0) * slowFactor) * dt;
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

      // Chlorine spreads, then contact time weakens the germs' power.
      if (phase === 'contact') {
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

      if (phase === 'done' && !completed) {
        doneTimer += dt;
        if (doneTimer >= 1.25) {
          completed = true;
          callbacks.onComplete(8);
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
