const imageCache = new Map<string, HTMLImageElement>();

export function loadSprite(src: string): HTMLImageElement {
  const existing = imageCache.get(src);
  if (existing) return existing;
  const img = new Image();
  img.src = src;
  imageCache.set(src, img);
  return img;
}

export function preloadAllSprites(): void {
  const urls = [
    'assets/sprites/shizuku_stage0.png',
    'assets/sprites/shizuku_stage1.png',
    'assets/sprites/shizuku_stage2.png',
    'assets/sprites/shizuku_stage3.png',
    'assets/sprites/shizuku_stage4.png',
    'assets/sprites/germ.png',
    'assets/sprites/townspeople.png',
    'assets/backgrounds/plant_map.webp',
    // goal_town.webp is loaded only when the goal screen opens (not preloaded).
  ];
  for (const u of urls) {
    loadSprite(u);
  }
}

export function resizeCanvasToContainer(
  canvas: HTMLCanvasElement,
  container: HTMLElement
): { width: number; height: number; dpr: number } {
  const rect = container.getBoundingClientRect();
  const width = Math.max(320, Math.floor(rect.width));
  const height = Math.max(220, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return { width, height, dpr };
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawSpriteFitted(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number
): void {
  if (!img.complete || img.naturalWidth === 0) return;
  const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

export function getCanvasPointerPos(
  canvas: HTMLCanvasElement,
  ev: PointerEvent | MouseEvent
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ev.clientX - rect.left,
    y: ev.clientY - rect.top,
  };
}
