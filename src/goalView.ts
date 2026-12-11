import { sound } from './audio';
import { getShizukuSprite, r, STAGE_ORDER, STAGES } from './ruby';
import { resizeCanvasToContainer } from './stages/canvasUtils';

interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
}

export class GoalView {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private container: HTMLElement | null = null;
  private width = 800;
  private height = 450;
  private time = 0;
  private confetti: Confetti[] = [];
  private resizeHandler: (() => void) | null = null;

  public mount(
    parent: HTMLElement,
    callbacks: { onReplayAll: () => void; onBackToMap: () => void; onOpenQuiz: () => void }
  ): void {
    const stampsHtml = STAGE_ORDER.map((id) => {
      const m = STAGES[id];
      return `<span class="stamp-slot earned goal-stamp-chip"><span class="stamp-dot">★</span><span>${m.shortLabelHtml}</span></span>`;
    }).join('');

    const recapRowsHtml = STAGE_ORDER.map((id) => {
      const m = STAGES[id];
      return `<div class="recap-row"><span class="recap-num">${m.circleNum}</span><span class="recap-name">${m.nameHtml}</span><span class="recap-role">${m.mapSubtitleHtml}</span></div>`;
    }).join('');

    parent.innerHTML = `
      <div class="goal-screen" data-goal-wrap>
        <img class="goal-bg" src="assets/backgrounds/goal_town.webp" alt="きれいな水が届いた町">
        <canvas class="goal-fx-canvas"></canvas>

        <div class="goal-banner">
          <div class="clear-stamp-banner">🏆 9つのスタンプ かんせい！ ${r('称号', 'しょうごう')}ゲット！</div>
          <h1 class="goal-master-title">${r('浄水場', 'じょうすいじょう')}マスター！</h1>
          <div class="goal-stamps-row">${stampsHtml}</div>
        </div>

        <div class="goal-group-row">
          <img class="goal-group" src="assets/navi/group-celebration.webp" alt="6人のナビたちのお祝い集合絵">
        </div>

        <div class="goal-celebration-stage">
          <img class="goal-shizuku" src="${getShizukuSprite(4)}" alt="大喜びのしずくちゃん">
          <img class="goal-townspeople" src="assets/sprites/townspeople.png" alt="喜ぶ町のみんな">
        </div>

        <div class="goal-recap">
          <button class="btn btn-soft goal-recap-toggle" data-recap-toggle>📖 9つの${r('流', 'なが')}れをふりかえる</button>
          <div class="goal-recap-card" data-recap-card hidden>
            <div class="recap-water-bar"><span>にごった${r('水', 'みず')}</span><span>きれいな${r('水', 'みず')}（${r('水道水', 'すいどうすい')}）</span></div>
            <div class="recap-flow">${recapRowsHtml}</div>
            <div class="recap-note">※この9つの${r('工程', 'こうてい')}は、${r('浄水場', 'じょうすいじょう')}のしくみの一例です。${r('浄水場', 'じょうすいじょう')}によって${r('設備', 'せつび')}や${r('順番', 'じゅんばん')}がちがうことがあります。</div>
          </div>
        </div>

        <div class="goal-footer">
          <div class="goal-quote">
            しずくちゃん「やったね！ 9つの${r('工程', 'こうてい')}をクリアして、みんなに${r('安全', 'あんぜん')}な${r('水道水', 'すいどうすい')}を${r('届', 'とど')}けられたよ！」
          </div>
          <div class="goal-buttons">
            <button class="btn btn-green" data-quiz-btn><span class="quiz-q-badge">?</span> クイズコーナーにちょうせん！</button>
            <button class="btn btn-gold" data-replay-btn>もういちど ${r('最初', 'さいしょ')}からあそぶ</button>
            <button class="btn btn-primary" data-map-btn>${r('浄水場', 'じょうすいじょう')}マップにもどる</button>
          </div>
        </div>
      </div>
    `;

    this.container = parent.querySelector('[data-goal-wrap]');
    this.canvas = parent.querySelector('.goal-fx-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    if (this.canvas && this.container) {
      const res = resizeCanvasToContainer(this.canvas, this.container);
      this.width = res.width;
      this.height = res.height;
    }

    const palette = ['#29b6f6', '#ffb300', '#ff7043', '#66bb6a', '#ab47bc', '#ffffff'];
    this.confetti = [];
    for (let i = 0; i < 48; i++) {
      this.confetti.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 40,
        vy: 35 + Math.random() * 55,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length],
        rot: Math.random() * Math.PI * 2,
      });
    }

    this.resizeHandler = () => {
      if (this.canvas && this.container) {
        const res = resizeCanvasToContainer(this.canvas, this.container);
        this.width = res.width;
        this.height = res.height;
      }
    };
    window.addEventListener('resize', this.resizeHandler);

    parent.querySelector('[data-quiz-btn]')?.addEventListener('click', () => {
      sound.playPlop();
      callbacks.onOpenQuiz();
    });

    parent.querySelector('[data-recap-toggle]')?.addEventListener('click', () => {
      sound.playPlop();
      const card = parent.querySelector<HTMLElement>('[data-recap-card]');
      const wrap = parent.querySelector<HTMLElement>('[data-goal-wrap]');
      const toggle = parent.querySelector<HTMLButtonElement>('[data-recap-toggle]');
      if (!card || !wrap || !toggle) return;
      const opening = card.hidden;
      card.hidden = !opening;
      wrap.classList.toggle('recap-open', opening);
      toggle.innerHTML = opening
        ? `📖 9つの${r('流', 'なが')}れをとじる`
        : `📖 9つの${r('流', 'なが')}れをふりかえる`;
    });

    parent.querySelector('[data-replay-btn]')?.addEventListener('click', () => {
      sound.playPlop();
      callbacks.onReplayAll();
    });

    parent.querySelector('[data-map-btn]')?.addEventListener('click', () => {
      sound.playPlop();
      callbacks.onBackToMap();
    });

    this.render();
  }

  public update(dt: number): void {
    this.time += dt;
    for (const p of this.confetti) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 3;
      if (p.y > this.height + 12) {
        p.y = -12;
        p.x = Math.random() * this.width;
      }
    }
    this.render();
  }

  private render(): void {
    if (!this.ctx) return;
    const c = this.ctx;
    c.clearRect(0, 0, this.width, this.height);

    // Sparkling water fountain droplets dancing in the center park!
    const fx = this.width * 0.62;
    const fy = this.height * 0.58;
    for (let i = 0; i < 14; i++) {
      const phase = (this.time * 1.6 + i * 0.22) % 1;
      const spread = (i % 5 - 2) * 28;
      const px = fx + spread * phase;
      const py = fy - Math.sin(phase * Math.PI) * 95;
      c.beginPath();
      c.arc(px, py, 4 + (1 - phase) * 3, 0, Math.PI * 2);
      c.fillStyle = `rgba(255, 255, 255, ${1 - phase * 0.7})`;
      c.fill();
    }

    // Celebration confetti & water sparkles
    for (const p of this.confetti) {
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      c.restore();
    }
  }

  public destroy(): void {
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
  }
}
