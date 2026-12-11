import { sound } from './audio';
import { drawRoundedRect, drawSpriteFitted, resizeCanvasToContainer } from './stages/canvasUtils';

interface WaterDropParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  highlight: string;
}

interface StarParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  color: string;
  twinkleOffset: number;
}

interface SplashRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

interface FloatingBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  swayPhase: number;
}

export interface BurstPoint {
  x: number;
  y: number;
}

export interface TriggerOptions {
  playSound?: boolean;
  label?: string;
  intensity?: number;
}

const DROP_COLORS: Array<[string, string]> = [
  ['#29b6f6', '#e1f5fe'],
  ['#4fc3f7', '#ffffff'],
  ['#00b0ff', '#e0f7fa'],
  ['#80d8ff', '#ffffff'],
  ['#0288d1', '#b3e5fc'],
];

const STAR_COLORS = ['#fff176', '#ffd54f', '#ffffff', '#80deea', '#ffca28', '#e1f5fe'];

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  rot: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i * Math.PI) / 4;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTeardrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  color: string,
  highlight: string
): void {
  const angle = Math.atan2(vy, vx) - Math.PI / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Teardrop silhouette pointing along motion direction
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.45);
  ctx.bezierCurveTo(size * 0.95, -size * 0.25, size * 0.95, size * 0.85, 0, size);
  ctx.bezierCurveTo(-size * 0.95, size * 0.85, -size * 0.95, -size * 0.25, 0, -size * 1.45);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  // Crisp specular highlight
  ctx.beginPath();
  ctx.ellipse(-size * 0.26, size * 0.12, size * 0.24, size * 0.42, -0.25, 0, Math.PI * 2);
  ctx.fillStyle = highlight;
  ctx.fill();

  ctx.restore();
}

/**
 * Reusable celebration animation + water splash & sparkle particle system
 * for Shizuku-chan across all 5 purification stages.
 */
export class StageCelebrationFx {
  private active = false;
  private elapsed = 0;
  private emitAcc = 0;
  private label = 'やったー！';

  private drops: WaterDropParticle[] = [];
  private stars: StarParticle[] = [];
  private rings: SplashRing[] = [];
  private bubbles: FloatingBubble[] = [];

  public isActive(): boolean {
    return this.active;
  }

  public getElapsed(): number {
    return this.elapsed;
  }

  public reset(): void {
    this.active = false;
    this.elapsed = 0;
    this.emitAcc = 0;
    this.drops.length = 0;
    this.stars.length = 0;
    this.rings.length = 0;
    this.bubbles.length = 0;
  }

  public trigger(
    cx: number,
    cy: number,
    extraPoints: BurstPoint[] = [],
    options: TriggerOptions = {}
  ): void {
    this.active = true;
    this.elapsed = 0;
    this.emitAcc = 0;
    this.label = options.label ?? 'やったー！';

    const scale = options.intensity ?? 1;
    this.spawnSplashBurst(cx, cy, Math.round(28 * scale), Math.round(24 * scale), scale);

    for (const pt of extraPoints) {
      this.spawnSplashBurst(pt.x, pt.y, Math.round(14 * scale), Math.round(12 * scale), 0.78 * scale);
    }

    if (options.playSound !== false) {
      sound.playClearSplash();
    }
  }

  public spawnSplashBurst(
    cx: number,
    cy: number,
    dropCount = 22,
    starCount = 18,
    scale = 1
  ): void {
    // 1. Expanding refreshing water rings
    for (let i = 0; i < 3; i++) {
      this.rings.push({
        x: cx,
        y: cy,
        radius: 10 + i * 8,
        maxRadius: (76 + i * 28) * scale,
        life: 0.65 + i * 0.14,
        maxLife: 0.65 + i * 0.14,
        color: i === 1 ? '#ffffff' : '#4fc3f7',
        lineWidth: 4.5 - i * 1.0,
      });
    }

    // 2. Crisp arcing water splash droplets
    for (let i = 0; i < dropCount; i++) {
      // Bias slightly upward for a lively fountain-like splash
      const spread = (Math.PI * 2 * i) / dropCount + (Math.random() - 0.5) * 0.28;
      const speed = (105 + Math.random() * 145) * scale;
      const vx = Math.cos(spread) * speed;
      const vy = Math.sin(spread) * speed - (65 + Math.random() * 55) * scale;
      const [color, highlight] = DROP_COLORS[i % DROP_COLORS.length];
      const maxLife = 0.65 + Math.random() * 0.48;
      this.drops.push({
        x: cx + (Math.random() - 0.5) * 18,
        y: cy + (Math.random() - 0.5) * 18,
        vx,
        vy,
        size: (4.2 + Math.random() * 4.4) * Math.min(1.25, scale),
        life: maxLife,
        maxLife,
        color,
        highlight,
      });
    }

    // 3. Bright 4-point twinkling star sparkles
    for (let i = 0; i < starCount; i++) {
      const ang = (Math.PI * 2 * i) / starCount + (Math.random() - 0.5) * 0.35;
      const speed = (55 + Math.random() * 130) * scale;
      const maxLife = 0.75 + Math.random() * 0.6;
      this.stars.push({
        x: cx + (Math.random() - 0.5) * 26,
        y: cy + (Math.random() - 0.5) * 26,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 24 * scale,
        size: (6 + Math.random() * 7.5) * Math.min(1.25, scale),
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 5.2,
        life: maxLife,
        maxLife,
        color: STAR_COLORS[i % STAR_COLORS.length],
        twinkleOffset: Math.random() * Math.PI * 2,
      });
    }

    // 4. Shimmering buoyant bubbles
    const bubbleCount = Math.max(4, Math.round(9 * scale));
    for (let i = 0; i < bubbleCount; i++) {
      const maxLife = 0.9 + Math.random() * 0.7;
      this.bubbles.push({
        x: cx + (Math.random() - 0.5) * 70 * scale,
        y: cy + (Math.random() - 0.5) * 34 * scale,
        vx: (Math.random() - 0.5) * 26,
        vy: -(48 + Math.random() * 64) * scale,
        radius: 4 + Math.random() * 5.5,
        life: maxLife,
        maxLife,
        swayPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public update(dt: number, followX?: number, followY?: number): void {
    if (this.active) {
      this.elapsed += dt;
      // Continuous joyful shimmer around Shizuku-chan while celebrating
      if (followX !== undefined && followY !== undefined) {
        this.emitAcc += dt;
        if (this.emitAcc >= 0.14) {
          this.emitAcc -= 0.14;
          // Emit 2 twinkling stars + 2 mini droplets
          for (let i = 0; i < 2; i++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 16 + Math.random() * 30;
            const maxLife = 0.55 + Math.random() * 0.4;
            this.stars.push({
              x: followX + Math.cos(ang) * dist,
              y: followY + Math.sin(ang) * dist,
              vx: Math.cos(ang) * (24 + Math.random() * 34),
              vy: Math.sin(ang) * (24 + Math.random() * 34) - 22,
              size: 5.5 + Math.random() * 5.5,
              rot: Math.random() * Math.PI,
              vRot: (Math.random() - 0.5) * 4.5,
              life: maxLife,
              maxLife,
              color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
              twinkleOffset: Math.random() * Math.PI * 2,
            });
          }
          const [color, highlight] = DROP_COLORS[Math.floor(Math.random() * DROP_COLORS.length)];
          const side = Math.random() < 0.5 ? -1 : 1;
          this.drops.push({
            x: followX + side * (12 + Math.random() * 14),
            y: followY + 6,
            vx: side * (45 + Math.random() * 65),
            vy: -(95 + Math.random() * 75),
            size: 3.6 + Math.random() * 3.0,
            life: 0.62,
            maxLife: 0.62,
            color,
            highlight,
          });
        }
      }
    }

    // Update water droplets (gravity + subtle drag)
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 380 * dt;
      d.vx *= Math.max(0.85, 1 - dt * 1.1);
      d.life -= dt;
      if (d.life <= 0) this.drops.splice(i, 1);
    }

    // Update stars
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.max(0.82, 1 - dt * 2.2);
      s.vy *= Math.max(0.82, 1 - dt * 2.2);
      s.vy -= 14 * dt;
      s.rot += s.vRot * dt;
      s.life -= dt;
      if (s.life <= 0) this.stars.splice(i, 1);
    }

    // Update splash rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const progress = 1 - Math.max(0, r.life / r.maxLife);
      r.radius = 10 + (r.maxRadius - 10) * (1 - Math.pow(1 - progress, 2.2));
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    // Update floating bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.x += (b.vx + Math.sin(this.elapsed * 5 + b.swayPhase) * 18) * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) this.bubbles.splice(i, 1);
    }
  }

  /**
   * Computes Shizuku-chan's joyful bouncing, squash-and-stretch, and tilt transform.
   */
  public getBounceTransform(): {
    offsetY: number;
    scaleX: number;
    scaleY: number;
    rotation: number;
    glowPulse: number;
  } {
    if (!this.active) {
      return { offsetY: 0, scaleX: 1, scaleY: 1, rotation: 0, glowPulse: 0 };
    }
    const t = this.elapsed;
    const hopFreq = 7.4;
    const rawSin = Math.sin(t * hopFreq);
    const hop = Math.abs(rawSin); // 0 on landing, 1 at peak
    const offsetY = -hop * 22;

    // Squash briefly near ground contact, stretch near apex
    const stretch = (hop - 0.35) * 0.2;
    const scaleY = 1 + stretch;
    const scaleX = 1 - stretch * 0.72;

    // Playful joyful wiggle left-right on alternating jumps
    const rotation = Math.sin(t * hopFreq * 0.5) * 0.13;
    const glowPulse = 0.72 + 0.28 * Math.sin(t * 10);

    return { offsetY, scaleX, scaleY, rotation, glowPulse };
  }

  /**
   * Draws radiant aqua-gold halo, spinning light rays, and splash rings behind Shizuku-chan.
   */
  public drawBehindShizuku(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    baseSize: number
  ): void {
    if (!this.active) return;

    const { offsetY, glowPulse } = this.getBounceTransform();
    const jy = cy + offsetY;
    const haloR = baseSize * (0.95 + 0.12 * glowPulse);

    ctx.save();
    // Soft radial aqua-gold glow
    const grad = ctx.createRadialGradient(cx, jy, baseSize * 0.12, cx, jy, haloR);
    grad.addColorStop(0, `rgba(255, 255, 224, ${0.88 * glowPulse})`);
    grad.addColorStop(0.45, `rgba(128, 222, 234, ${0.52 * glowPulse})`);
    grad.addColorStop(0.8, `rgba(41, 182, 246, ${0.22 * glowPulse})`);
    grad.addColorStop(1, 'rgba(41, 182, 246, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, jy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating sunbeam celebration rays
    ctx.translate(cx, jy);
    ctx.rotate(this.elapsed * 1.15);
    const rayCount = 10;
    for (let i = 0; i < rayCount; i++) {
      ctx.rotate((Math.PI * 2) / rayCount);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-baseSize * 0.1, -haloR * 0.98);
      ctx.lineTo(baseSize * 0.1, -haloR * 0.98);
      ctx.closePath();
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(255, 245, 157, ${0.34 * glowPulse})`
          : `rgba(255, 255, 255, ${0.32 * glowPulse})`;
      ctx.fill();
    }
    ctx.restore();

    // Expanding water rings
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * alpha);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Draws Shizuku-chan with happy bounce, sparkle sheen, and a cheerful popup badge.
   */
  public drawShizukuCelebrating(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    cx: number,
    cy: number,
    maxW: number,
    maxH: number
  ): void {
    const baseSize = Math.min(maxW, maxH);
    this.drawBehindShizuku(ctx, cx, cy, baseSize);

    const { offsetY, scaleX, scaleY, rotation } = this.getBounceTransform();
    const jy = cy + offsetY;

    // Grounded soft shadow that shrinks as Shizuku-chan jumps
    if (this.active) {
      const jumpRatio = Math.min(1, Math.abs(offsetY) / 22);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + baseSize * 0.46,
        baseSize * (0.34 - jumpRatio * 0.1),
        baseSize * (0.09 - jumpRatio * 0.03),
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = `rgba(1, 87, 155, ${0.22 - jumpRatio * 0.08})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, jy);
    ctx.rotate(rotation);
    ctx.scale(scaleX, scaleY);
    if (this.active) {
      ctx.shadowColor = 'rgba(255, 241, 118, 0.9)';
      ctx.shadowBlur = 18;
    }
    drawSpriteFitted(ctx, img, 0, 0, maxW, maxH);
    ctx.restore();

    if (!this.active) return;

    // Orbiting bright glint stars right on Shizuku-chan
    const glints = [
      { dx: -baseSize * 0.36, dy: -baseSize * 0.28, phase: 0 },
      { dx: baseSize * 0.38, dy: -baseSize * 0.2, phase: 2.1 },
      { dx: baseSize * 0.28, dy: baseSize * 0.24, phase: 4.2 },
    ];
    for (const g of glints) {
      const pulse = 0.45 + 0.55 * Math.sin(this.elapsed * 9 + g.phase);
      ctx.save();
      ctx.globalAlpha = 0.65 + 0.35 * pulse;
      ctx.fillStyle = '#ffffff';
      drawFourPointStar(
        ctx,
        cx + g.dx,
        jy + g.dy,
        (6 + 5 * pulse) * (baseSize / 90),
        (2 + 1.5 * pulse) * (baseSize / 90),
        this.elapsed * 2.5 + g.phase
      );
      ctx.restore();
    }

    // Cheerful floating badge above Shizuku-chan ("やったー！" / "ピカピカ！")
    const popScale = Math.min(1, this.elapsed * 5.2);
    const easedPop = popScale < 1 ? 1 - Math.pow(1 - popScale, 3) : 1;
    const badgeY = Math.max(24, jy - baseSize * 0.68 - Math.sin(this.elapsed * 6) * 3);
    ctx.save();
    ctx.translate(cx, badgeY);
    ctx.scale(easedPop, easedPop);
    const pillW = Math.max(92, this.label.length * 14 + 26);
    const pillH = 28;
    drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 14);
    ctx.fillStyle = '#fff8e1';
    ctx.fill();
    ctx.strokeStyle = '#ffb300';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#e65100';
    ctx.font = '900 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✨ ${this.label}`, 0, 1);
    ctx.restore();
  }

  /**
   * Draws all foreground water splash droplets, sparkling stars, and bubbles.
   */
  public drawFront(ctx: CanvasRenderingContext2D): void {
    // Shimmering bubbles
    for (const b of this.bubbles) {
      const alpha = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(225, 245, 254, 0.65)';
      ctx.fill();
      ctx.strokeStyle = '#29b6f6';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.radius * 0.3, b.y - b.radius * 0.3, b.radius * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    // Crisp water splash droplets
    for (const d of this.drops) {
      const alpha = Math.min(1, (d.life / d.maxLife) * 1.35);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawTeardrop(ctx, d.x, d.y, d.vx, d.vy, d.size, d.color, d.highlight);
      ctx.restore();
    }

    // Bright 4-point twinkling stars
    for (const s of this.stars) {
      const lifeRatio = Math.max(0, s.life / s.maxLife);
      const twinkle = 0.65 + 0.35 * Math.sin(this.elapsed * 14 + s.twinkleOffset);
      const sz = s.size * (0.45 + 0.55 * lifeRatio) * twinkle;
      ctx.save();
      ctx.globalAlpha = Math.min(1, lifeRatio * 1.4);
      ctx.fillStyle = s.color;
      drawFourPointStar(ctx, s.x, s.y, sz, sz * 0.36, s.rot);
      ctx.restore();
    }
  }
}

/**
 * Full-overlay celebration canvas for the Stage Clear Modal so Shizuku-chan
 * continues sparkling and splashing joyfully without blocking modal clicks.
 */
export class ModalCelebrationOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private host: HTMLElement;
  private targetEl: HTMLElement | null;
  private fx = new StageCelebrationFx();
  private width = 800;
  private height = 500;
  private pulseTimer = 0;
  private resizeHandler: () => void;

  constructor(host: HTMLElement, targetEl: HTMLElement | null) {
    this.host = host;
    this.targetEl = targetEl;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'clear-fx-canvas';
    this.host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.resize();
    this.resizeHandler = () => this.resize();
    window.addEventListener('resize', this.resizeHandler);

    const origin = this.getOrigin();
    this.fx.trigger(
      origin.x,
      origin.y,
      [
        { x: origin.x - 110, y: origin.y + 10 },
        { x: origin.x + 110, y: origin.y + 10 },
      ],
      { playSound: false, intensity: 1.1 }
    );
  }

  private resize(): void {
    const res = resizeCanvasToContainer(this.canvas, this.host);
    this.width = res.width;
    this.height = res.height;
  }

  private getOrigin(): { x: number; y: number } {
    if (this.targetEl) {
      const hostRect = this.host.getBoundingClientRect();
      const targetRect = this.targetEl.getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        return {
          x: targetRect.left - hostRect.left + targetRect.width / 2,
          y: targetRect.top - hostRect.top + targetRect.height / 2,
        };
      }
    }
    return { x: this.width * 0.5, y: this.height * 0.36 };
  }

  public update(dt: number): void {
    const origin = this.getOrigin();
    this.pulseTimer += dt;
    if (this.pulseTimer >= 1.35) {
      this.pulseTimer = 0;
      this.fx.spawnSplashBurst(origin.x, origin.y, 12, 12, 0.82);
    }
    this.fx.update(dt, origin.x, origin.y);

    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.fx.drawFront(this.ctx);
  }

  public destroy(): void {
    window.removeEventListener('resize', this.resizeHandler);
    this.canvas.remove();
  }
}
