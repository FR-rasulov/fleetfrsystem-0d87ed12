/**
 * Favicon image normalization.
 *
 * The owner-uploaded logo is an arbitrary image: any aspect ratio, often with
 * a lot of transparent padding baked in, and served from a *signed* (expiring)
 * storage URL. Neither is usable as a durable browser favicon:
 *
 *  - transparent padding makes the icon look tiny at 16x16 tab size;
 *  - a signed URL eventually expires, so a persisted one would 404 on a cold
 *    load and the browser would fall back to the default icon.
 *
 * So we render the logo once into a square canvas — trimming transparent
 * padding, preserving proportions, filling the canvas — and persist the result
 * as a self-contained data URL. Data URLs need no network, never expire and
 * are applied synchronously by the inline <head> boot script.
 */

/** Rendered sizes: browser tab / bookmarks icon, and the PWA / apple-touch icon. */
export const FAVICON_SIZE = 64;
export const APPLE_TOUCH_SIZE = 180;
/** Fraction of the canvas left as breathing room around the logo. */
const PADDING_RATIO = 0.04;
/** Alpha below this counts as "empty" when trimming transparent padding. */
const ALPHA_THRESHOLD = 8;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Required so the canvas stays untainted and toDataURL() works for
    // cross-origin (storage CDN) logos.
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("favicon: logo failed to load"));
    img.src = src;
  });
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Bounding box of the non-transparent pixels (falls back to the full image). */
function opaqueBounds(img: HTMLImageElement): Box {
  const full: Box = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
  if (!full.w || !full.h) throw new Error("favicon: empty logo");

  // Sample at a bounded resolution — trimming does not need full fidelity.
  const scale = Math.min(1, 256 / Math.max(full.w, full.h));
  const sw = Math.max(1, Math.round(full.w * scale));
  const sh = Math.max(1, Math.round(full.h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return full;
  ctx.drawImage(img, 0, 0, sw, sh);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, sw, sh).data;
  } catch {
    // Tainted canvas (logo served without CORS headers) — keep the full frame.
    return full;
  }

  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return full; // fully transparent — nothing to trim

  return {
    x: minX / scale,
    y: minY / scale,
    w: (maxX - minX + 1) / scale,
    h: (maxY - minY + 1) / scale,
  };
}

/** Draw the trimmed logo centered and proportionally scaled into a square. */
function renderSquare(img: HTMLImageElement, box: Box, size: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("favicon: canvas unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const inner = size * (1 - PADDING_RATIO * 2);
  const scale = Math.min(inner / box.w, inner / box.h);
  const w = box.w * scale;
  const h = box.h * scale;
  ctx.drawImage(img, box.x, box.y, box.w, box.h, (size - w) / 2, (size - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}

export interface FaviconAssets {
  /** 64x64 PNG data URL used for the browser tab icon (scales to 16/32). */
  icon: string;
  /** 180x180 PNG data URL used for apple-touch-icon / PWA. */
  appleTouch: string;
}

/**
 * Build self-contained favicon assets from a logo URL.
 * Resolves to null when the environment cannot rasterize (SSR, jsdom, tainted
 * canvas) so callers can fall back to using the logo URL directly.
 */
export async function buildFaviconAssets(logoUrl: string): Promise<FaviconAssets | null> {
  if (typeof document === "undefined" || typeof HTMLCanvasElement === "undefined") return null;
  try {
    const img = await loadImage(logoUrl);
    const box = opaqueBounds(img);
    const icon = renderSquare(img, box, FAVICON_SIZE);
    const appleTouch = renderSquare(img, box, APPLE_TOUCH_SIZE);
    if (!icon.startsWith("data:image/png")) return null;
    return { icon, appleTouch };
  } catch {
    return null;
  }
}
