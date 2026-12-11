import { sound } from './audio';
import { getMapDialogueHtml, getNaviForStage, getShizukuSprite, r, STAGE_ORDER, STAGES } from './ruby';
import { drawRoundedRect, resizeCanvasToContainer } from './stages/canvasUtils';
import type { GameProgress, StageId } from './types';

export interface MapViewCallbacks {
  onSelectStage: (stageId: StageId) => void;
  onStartFromTitle: () => void;
  onOpenGoal: () => void;
  onOpenQuiz: () => void;
  showToast: (html: string, isGood?: boolean) => void;
}

const NODE_SPACING = 260;
const START_PAD = 180;
const END_PAD = 220;
const TRACK_WIDTH = START_PAD + (STAGE_ORDER.length - 1) * NODE_SPACING + END_PAD;

export class MapView {
  private rootEl: HTMLElement | null = null;
  private viewportEl: HTMLElement | null = null;
  private trackInnerEl: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private leftBtn: HTMLButtonElement | null = null;
  private rightBtn: HTMLButtonElement | null = null;
  private stepDots: HTMLButtonElement[] = [];
  private pinEls: HTMLButtonElement[] = [];

  private viewW = 800;
  private viewH = 420;
  private time = 0;
  private progress: GameProgress;

  private scrollX = 0;
  private targetScrollX = 0;
  private maxScrollX = 1200;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartScroll = 0;
  private dragMoved = false;

  private resizeHandler: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private wheelHandler: ((e: WheelEvent) => void) | null = null;
  private downHandler: ((e: PointerEvent) => void) | null = null;
  private moveHandler: ((e: PointerEvent) => void) | null = null;
  private upHandler: (() => void) | null = null;

  constructor(progress: GameProgress) {
    this.progress = progress;
  }

  private getNodeX(stageId: StageId): number {
    return START_PAD + (stageId - 1) * NODE_SPACING;
  }

  private getNodeYRatio(stageId: StageId): number {
    // Keep pins in a clean upper-middle band so they never overlap the bottom dialogue dock
    const isShort = this.viewH < 460;
    const base = isShort ? 0.37 : 0.41;
    const amp = isShort ? 0.03 : 0.055;
    return base + (stageId % 2 === 0 ? amp : -amp);
  }

  private clampScroll(x: number): number {
    return Math.max(0, Math.min(this.maxScrollX, x));
  }

  private centerOnStage(stageId: StageId, immediate = false): void {
    const nodeX = this.getNodeX(stageId);
    const desired = this.clampScroll(nodeX - this.viewW * 0.48);
    this.targetScrollX = desired;
    if (immediate) {
      this.scrollX = desired;
      this.applyScrollTransform();
    }
  }

  private slideBy(delta: number): void {
    this.targetScrollX = this.clampScroll(this.targetScrollX + delta);
  }

  private updateMetrics(): void {
    if (!this.viewportEl || !this.canvas) return;
    const res = resizeCanvasToContainer(this.canvas, this.viewportEl);
    this.viewW = res.width;
    this.viewH = res.height;
    this.ctx = this.canvas.getContext('2d');
    this.maxScrollX = Math.max(0, TRACK_WIDTH - this.viewW);

    // Update pin Y positions for current viewport height
    this.pinEls.forEach((pin) => {
      const id = Number(pin.dataset.stagePin) as StageId;
      pin.style.top = `${Math.round(this.getNodeYRatio(id) * 100)}%`;
    });

    this.scrollX = this.clampScroll(this.scrollX);
    this.targetScrollX = this.clampScroll(this.targetScrollX);
    this.applyScrollTransform();
  }

  private applyScrollTransform(): void {
    if (this.trackInnerEl) {
      this.trackInnerEl.style.transform = `translate3d(${-this.scrollX}px, 0, 0)`;
    }
    if (this.leftBtn) {
      this.leftBtn.disabled = this.scrollX <= 4;
      this.leftBtn.style.opacity = this.scrollX <= 4 ? '0.42' : '1';
    }
    if (this.rightBtn) {
      this.rightBtn.disabled = this.scrollX >= this.maxScrollX - 4;
      this.rightBtn.style.opacity = this.scrollX >= this.maxScrollX - 4 ? '0.42' : '1';
    }

    // Hide pins that would clip off the left/right viewport edges so visible cards are always crisp and unclipped
    const safeMargin = Math.min(118, this.viewW * 0.16);
    this.pinEls.forEach((pin) => {
      const id = Number(pin.dataset.stagePin) as StageId;
      const screenX = this.getNodeX(id) - this.scrollX;
      const inBounds = screenX >= safeMargin && screenX <= this.viewW - safeMargin;
      pin.style.visibility = inBounds ? 'visible' : 'hidden';
      pin.style.pointerEvents = inBounds ? 'auto' : 'none';
    });

    // Highlight nearest step dot to viewport center
    const centerX = this.scrollX + this.viewW * 0.5;
    let closestId: StageId = 1;
    let bestDist = Infinity;
    for (const id of STAGE_ORDER) {
      const d = Math.abs(this.getNodeX(id) - centerX);
      if (d < bestDist) {
        bestDist = d;
        closestId = id;
      }
    }
    this.stepDots.forEach((dot) => {
      const id = Number(dot.dataset.jumpStage);
      dot.classList.toggle('in-view', id === closestId);
    });
  }

  public mount(
    parent: HTMLElement,
    progress: GameProgress,
    showTitleOverlay: boolean,
    callbacks: MapViewCallbacks
  ): void {
    this.progress = progress;
    const clearedCount = STAGE_ORDER.filter((id) => progress.cleared[id]).length;
    const nextStageId: StageId | null = STAGE_ORDER.find((id) => !progress.cleared[id]) ?? null;
    const allCleared = clearedCount === STAGE_ORDER.length;

    const pinsHtml = showTitleOverlay
      ? ''
      : STAGE_ORDER.map((id) => {
          const meta = STAGES[id];
          const isCleared = progress.cleared[id];
          const isNext = nextStageId === id;
          const isLocked = !isCleared && !isNext;
          const cls = isCleared ? 'is-cleared' : isNext ? 'is-next' : 'is-locked';
          const rec = progress.records[id];
          const replayLabel =
            isCleared && rec && rec.clearCount > 0
              ? `↻ あそぶ (${rec.clearCount}${r('回', 'かい')})`
              : isCleared
                ? `↻ もういちど`
                : '';
          const xPx = this.getNodeX(id);
          const yPct = Math.round(this.getNodeYRatio(id) * 100);
          return `
            <button
              class="facility-pin slide-pin ${cls}"
              style="left:${xPx}px; top:${yPct}%;"
              data-stage-pin="${id}"
              aria-label="${meta.plainName}"
            >
              ${isNext ? `<span class="next-pointer">▼ ここをタップ！</span>` : ''}
              <span class="facility-badge">
                <span class="facility-num">${isCleared ? '★' : id}</span>
                <span class="facility-icon">${meta.mapIcon}</span>
                <span class="facility-name-col">
                  <span class="facility-name-main">${meta.nameHtml}</span>
                  <span class="facility-name-sub">${meta.mapSubtitleHtml}</span>
                </span>
              </span>
              ${replayLabel ? `<span class="facility-replay-tag">${replayLabel}</span>` : ''}
            </button>
          `;
        }).join('');

    const stepRailHtml = STAGE_ORDER.map((id) => {
      const meta = STAGES[id];
      const isCleared = progress.cleared[id];
      const isNext = nextStageId === id;
      const cls = isCleared ? 'is-cleared' : isNext ? 'is-next' : '';
      return `
        <button class="slide-rail-dot ${cls}" data-jump-stage="${id}" title="${id}. ${meta.plainName}">
          ${isCleared ? '★' : id}
        </button>
      `;
    }).join('');

    const titleHtml = showTitleOverlay
      ? `
      <div class="title-overlay" data-title-overlay>
        <div class="title-card">
          <div class="title-badge">${r('小学', 'しょうがく')}4${r('年生', 'ねんせい')} ${r('社会科', 'しゃかいか')}・9つの${r('工程', 'こうてい')}</div>
          <h1 class="title-main">${r('浄水場', 'じょうすいじょう')}たんけん</h1>
          <p class="title-sub">～しずくちゃんをすくえ！～</p>
          <p class="title-lead">${r('浄水場', 'じょうすいじょう')}のしくみを、9つの${r('工程', 'こうてい')}で${r('探検', 'たんけん')}しよう！</p>
          <img class="title-group" src="assets/navi/group-start-dash.webp" alt="6人のナビたちが前へ駆け出す集合絵">
          <div class="title-hero-row">
            <img class="title-shizuku" src="${getShizukuSprite(0)}" alt="しずくちゃん">
            <div class="title-quote">
              「${r('川', 'かわ')}の${r('水', 'みず')}（${r('原水', 'げんすい')}）から 9つの${r('工程', 'こうてい')}をとおって、きれいな${r('水道水', 'すいどうすい')}になるよ！」
            </div>
          </div>
          <div class="title-group-line">6人のナビといっしょに、たんけんしよう！</div>
          <button class="btn btn-primary" data-start-btn>たんけんを はじめる！</button>
          <div class="title-note">※これは${r('浄水場', 'じょうすいじょう')}の一例です。${r('浄水場', 'じょうすいじょう')}によって${r('設備', 'せつび')}や${r('順番', 'じゅんばん')}がちがうことがあります。</div>
        </div>
      </div>
      `
      : '';

    const quizBestBadge =
      progress.quizRecord.plays > 0
        ? `<span class="map-quiz-best">ベスト ${progress.quizRecord.bestFirstTry}/${progress.quizRecord.totalQuestions}</span>`
        : '';

    const navRailHtml = showTitleOverlay
      ? ''
      : `
        <div class="map-slide-rail" aria-label="こうていジャンプ">
          <button class="rail-arrow-btn" data-slide-left aria-label="ひだりへスライド">◀</button>
          <span class="map-rail-caption">${r('横', 'よこ')}にスライド</span>
          ${stepRailHtml}
          <button class="rail-arrow-btn" data-slide-right aria-label="みぎへスライド">▶</button>
        </div>
      `;

    // マップの案内は「次の工程の担当ナビ」。全部クリア済みなら⑨の担当（そら）。
    const dockNavi = getNaviForStage(nextStageId ?? 9);
    const dockHtml = showTitleOverlay
      ? ''
      : `
        <div class="map-dialogue-dock">
          <img class="shizuku-avatar" src="${getShizukuSprite(progress.shizukuLevel)}" alt="しずくちゃん">
          <div class="speech-bubble">
            <div class="speech-name">しずくちゃん（${clearedCount} / 9 ${r('工程', 'こうてい')}）</div>
            <div class="speech-text">${getMapDialogueHtml(clearedCount)}</div>
            <div class="map-dock-buttons">
              ${allCleared ? `<button class="btn btn-gold" data-open-goal>🏆 ${r('浄水場', 'じょうすいじょう')}マスター${r('画面', 'がめん')}</button>` : ''}
              <button class="btn btn-green" data-open-quiz><span class="quiz-q-badge">?</span> クイズコーナー ${quizBestBadge}</button>
            </div>
          </div>
          <div class="navi-chip">
            <img src="${dockNavi.file}" alt="${dockNavi.name}">
            <span>${dockNavi.name}：つぎは なにする？</span>
          </div>
        </div>
      `;

    parent.innerHTML = `
      <div class="map-container map-slide-root" data-map-wrap>
        <img class="map-bg map-bg-pano" src="assets/backgrounds/plant_map.webp" alt="浄水場マップ">
        <div class="map-slide-viewport" data-slide-viewport>
          <canvas class="map-fx-canvas"></canvas>
          <div class="map-slide-inner" data-track-inner style="width:${TRACK_WIDTH}px;">
            ${pinsHtml}
          </div>
        </div>
        ${navRailHtml}
        ${dockHtml}
        ${titleHtml}
      </div>
    `;

    this.rootEl = parent.querySelector('[data-map-wrap]');
    this.viewportEl = parent.querySelector('[data-slide-viewport]');
    this.trackInnerEl = parent.querySelector('[data-track-inner]');
    this.canvas = parent.querySelector('.map-fx-canvas');
    this.leftBtn = parent.querySelector('[data-slide-left]');
    this.rightBtn = parent.querySelector('[data-slide-right]');
    this.stepDots = Array.from(parent.querySelectorAll<HTMLButtonElement>('[data-jump-stage]'));
    this.pinEls = Array.from(parent.querySelectorAll<HTMLButtonElement>('[data-stage-pin]'));

    this.updateMetrics();

    const focusStage: StageId = nextStageId ?? 9;
    if (!showTitleOverlay && focusStage > 1) {
      this.centerOnStage((focusStage - 1) as StageId, true);
      this.centerOnStage(focusStage, false);
    } else {
      this.centerOnStage(focusStage, true);
    }

    this.resizeHandler = () => {
      this.updateMetrics();
    };
    window.addEventListener('resize', this.resizeHandler);

    this.leftBtn?.addEventListener('click', () => {
      sound.unlock();
      sound.playBubble(0.95, 0.11);
      this.slideBy(-NODE_SPACING);
    });
    this.rightBtn?.addEventListener('click', () => {
      sound.unlock();
      sound.playBubble(1.1, 0.11);
      this.slideBy(NODE_SPACING);
    });

    this.stepDots.forEach((dot) => {
      dot.addEventListener('click', () => {
        sound.unlock();
        sound.playPlop();
        const id = Number(dot.dataset.jumpStage) as StageId;
        this.centerOnStage(id, false);
      });
    });

    this.keyHandler = (e: KeyboardEvent) => {
      if (showTitleOverlay) return;
      if (e.key === 'ArrowRight') {
        this.slideBy(NODE_SPACING);
      } else if (e.key === 'ArrowLeft') {
        this.slideBy(-NODE_SPACING);
      }
    };
    window.addEventListener('keydown', this.keyHandler);

    if (this.viewportEl && !showTitleOverlay) {
      this.wheelHandler = (e: WheelEvent) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(delta) > 0) {
          e.preventDefault();
          this.slideBy(delta * 1.15);
        }
      };
      this.viewportEl.addEventListener('wheel', this.wheelHandler, { passive: false });

      this.downHandler = (e: PointerEvent) => {
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStartX = e.clientX;
        this.dragStartScroll = this.scrollX;
      };
      this.moveHandler = (e: PointerEvent) => {
        if (!this.isDragging) return;
        const dx = e.clientX - this.dragStartX;
        if (Math.abs(dx) > 8) this.dragMoved = true;
        if (this.dragMoved) {
          this.targetScrollX = this.clampScroll(this.dragStartScroll - dx);
          this.scrollX = this.targetScrollX;
          this.applyScrollTransform();
        }
      };
      this.upHandler = () => {
        this.isDragging = false;
      };
      this.viewportEl.addEventListener('pointerdown', this.downHandler);
      window.addEventListener('pointermove', this.moveHandler);
      window.addEventListener('pointerup', this.upHandler);
    }

    const triggerStart = () => {
      sound.unlock();
      sound.playStageClear();
      callbacks.onStartFromTitle();
    };
    parent.querySelector('[data-start-btn]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerStart();
    });
    // タイトル画面の開始はボタンだけにする（オーバーレイ全体のクリックでは
    // 開始しない。子どもの誤タップ防止）。

    parent.querySelector('[data-open-goal]')?.addEventListener('click', () => {
      sound.playGoalFanfare();
      callbacks.onOpenGoal();
    });

    parent.querySelector('[data-open-quiz]')?.addEventListener('click', () => {
      sound.unlock();
      sound.playPlop();
      callbacks.onOpenQuiz();
    });

    this.pinEls.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.dragMoved) return;
        sound.unlock();
        const id = Number(btn.dataset.stagePin) as StageId;
        const isUnlocked = progress.cleared[id] || nextStageId === id;
        if (isUnlocked) {
          sound.playPlop();
          callbacks.onSelectStage(id);
        } else {
          sound.playWrong();
          const nextName = nextStageId ? STAGES[nextStageId].nameHtml : '';
          callbacks.showToast(
            `まずは ${nextStageId ? `<strong>${nextStageId}. ${nextName}</strong>` : ''} から${r('探検', 'たんけん')}してみよう！`
          );
          if (nextStageId) {
            this.centerOnStage(nextStageId, false);
          }
        }
      });
    });

    this.render();
  }

  public update(dt: number): void {
    this.time += dt;
    if (!this.isDragging) {
      const diff = this.targetScrollX - this.scrollX;
      if (Math.abs(diff) > 0.5) {
        this.scrollX += diff * Math.min(1, dt * 8.5);
        this.applyScrollTransform();
      } else if (diff !== 0) {
        this.scrollX = this.targetScrollX;
        this.applyScrollTransform();
      }
    }
    this.render();
  }

  private render(): void {
    if (!this.ctx) return;
    const c = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    c.clearRect(0, 0, w, h);

    c.save();
    c.translate(-this.scrollX, 0);

    const pts = STAGE_ORDER.map((id) => ({
      id,
      x: this.getNodeX(id),
      y: this.getNodeYRatio(id) * h,
      tint: STAGES[id].waterTint,
    }));

    // Inlet pipe from River on the far left to Stage 1
    c.save();
    c.beginPath();
    c.moveTo(22, h * 0.42);
    c.lineTo(pts[0].x, pts[0].y);
    c.strokeStyle = 'rgba(141, 123, 104, 0.85)';
    c.lineWidth = 14;
    c.lineCap = 'round';
    c.stroke();
    c.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    c.lineWidth = 4;
    c.setLineDash([10, 14]);
    c.lineDashOffset = -this.time * 48;
    c.stroke();
    c.restore();

    // River landmark pill on canvas
    drawRoundedRect(c, 16, Math.max(54, h * 0.14), 108, 42, 12);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.fill();
    c.strokeStyle = '#8d6e63';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#4e342e';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('かわ・ダム', 70, Math.max(54, h * 0.14) + 15);
    c.font = 'bold 10px sans-serif';
    c.fillStyle = '#6d4c41';
    c.fillText('げんすいのスタート', 70, Math.max(54, h * 0.14) + 31);

    // Connecting curved water pipes between consecutive stages 1..9
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const cleared = this.progress.cleared[a.id];

      c.save();
      c.beginPath();
      c.moveTo(a.x, a.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 + (i % 2 === 0 ? 22 : -22);
      c.quadraticCurveTo(midX, midY, b.x, b.y);

      c.strokeStyle = 'rgba(1, 87, 155, 0.25)';
      c.lineWidth = 16;
      c.lineCap = 'round';
      c.stroke();

      if (cleared) {
        const grad = c.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, a.tint);
        grad.addColorStop(1, b.tint);
        c.strokeStyle = grad;
        c.lineWidth = 11;
        c.stroke();

        c.strokeStyle = '#ffffff';
        c.lineWidth = 3.5;
        c.setLineDash([10, 14]);
        c.lineDashOffset = -this.time * 58;
        c.stroke();
      } else {
        c.strokeStyle = 'rgba(255, 255, 255, 0.68)';
        c.lineWidth = 7;
        c.setLineDash([10, 10]);
        c.stroke();
      }
      c.restore();
    }

    // Outlet pipe from Stage 9 to Town on the far right
    const last = pts[pts.length - 1];
    const townX = TRACK_WIDTH - 40;
    const townTargets = [h * 0.26, h * 0.40, h * 0.54];
    for (const ty of townTargets) {
      c.save();
      c.beginPath();
      c.moveTo(last.x, last.y);
      c.quadraticCurveTo((last.x + townX) / 2, ty, townX, ty);
      c.strokeStyle = this.progress.cleared[9] ? 'rgba(41, 182, 246, 0.92)' : 'rgba(255, 255, 255, 0.55)';
      c.lineWidth = this.progress.cleared[9] ? 9 : 6;
      c.lineCap = 'round';
      c.stroke();
      if (this.progress.cleared[9]) {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 3;
        c.setLineDash([8, 12]);
        c.lineDashOffset = -this.time * 60;
        c.stroke();
      }
      c.restore();
    }

    // Town landmark pill on canvas
    const townPillX = TRACK_WIDTH - 134;
    const townPillY = Math.max(54, h * 0.14);
    drawRoundedRect(c, townPillX, townPillY, 122, 42, 12);
    c.fillStyle = 'rgba(255,255,255,0.94)';
    c.fill();
    c.strokeStyle = '#43a047';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#1b5e20';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('みんなのまち', townPillX + 61, townPillY + 15);
    c.font = 'bold 10px sans-serif';
    c.fillStyle = '#2e7d32';
    c.fillText('かてい・がっこう・こうじょう', townPillX + 61, townPillY + 31);

    c.restore();
  }

  public destroy(): void {
    if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    if (this.viewportEl && this.wheelHandler) {
      this.viewportEl.removeEventListener('wheel', this.wheelHandler);
    }
    if (this.viewportEl && this.downHandler) {
      this.viewportEl.removeEventListener('pointerdown', this.downHandler);
    }
    if (this.moveHandler) window.removeEventListener('pointermove', this.moveHandler);
    if (this.upHandler) window.removeEventListener('pointerup', this.upHandler);
  }
}
