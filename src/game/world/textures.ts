// Canvas-generated textures (no external image files needed).
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function finish(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}

function noiseFill(ctx: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], spread: number, seed: number, grain = 1) {
  const img = ctx.createImageData(w, h);
  const r = rng(seed);
  for (let i = 0; i < w * h; i++) {
    const n = (r() - 0.5) * spread;
    img.data[i * 4] = base[0] + n;
    img.data[i * 4 + 1] = base[1] + n;
    img.data[i * 4 + 2] = base[2] + n * grain;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Soft stylised asphalt with rounded lane paint. u: 0..1 across, v: along (repeat).
 *  Tint lives in the texture because the game resets `roadMat.color`. */
export function roadTexture(kind: 'country' | 'city' | 'highway' | 'coast') {
  const key = `road-${kind}`;
  if (cache.has(key)) return cache.get(key)!;
  const W = 256;
  const Hh = 512;
  const [c, ctx] = canvas(W, Hh);
  const base: Record<string, string> = { country: '#7d8088', city: '#6e717e', highway: '#7a7d88', coast: '#80818a' };
  ctx.fillStyle = base[kind];
  ctx.fillRect(0, 0, W, Hh);
  // very soft wear bands (no noise: stylised and calm)
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (const x of [0.25, 0.75]) ctx.fillRect(x * W - 22, 0, 44, Hh);
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (const x of [0.12, 0.38, 0.62, 0.88]) ctx.fillRect(x * W - 6, 0, 12, Hh);
  const white = '#f6f3ea';
  const yellow = '#f2c14e';
  const pill = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    const r = Math.min(w, h) / 2;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.fill();
  };
  ctx.fillStyle = white;
  ctx.fillRect(7, 0, 6, Hh);
  ctx.fillRect(W - 13, 0, 6, Hh);
  if (kind === 'highway') {
    for (const x of [0.333, 0.666]) for (let y = 0; y < Hh; y += 256) pill(x * W - 3, y + 40, 6, 140, white);
  } else if (kind === 'city') {
    for (let y = 0; y < Hh; y += 128) pill(W / 2 - 3, y + 20, 6, 70, white);
  } else {
    // soft double centre line, cute and bright
    ctx.fillStyle = yellow;
    ctx.fillRect(W / 2 - 9, 0, 5, Hh);
    ctx.fillRect(W / 2 + 4, 0, 5, Hh);
  }
  const t = finish(c);
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

export function concreteTexture(polished = true) {
  const key = `concrete-${polished}`;
  if (cache.has(key)) return cache.get(key)!;
  const [c, ctx] = canvas(1024, 1024);
  noiseFill(ctx, 1024, 1024, polished ? [86, 86, 88] : [120, 118, 112], 18, 3);
  const r = rng(5);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(${60 + r() * 50},${60 + r() * 50},${62 + r() * 50},${0.08 + r() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(r() * 1024, r() * 1024, 30 + r() * 140, 20 + r() * 90, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // saw-cut joints
  ctx.strokeStyle = 'rgba(25,25,28,0.7)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 1024; x += 512) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, x);
    ctx.lineTo(1024, x);
    ctx.stroke();
  }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** Neon / signboard text texture. */
export function signTexture(text: string, color: string, bg = 'rgba(0,0,0,0)', vertical = false, font = '"Noto Sans JP", sans-serif') {
  const key = `sign-${text}-${color}-${bg}-${vertical}`;
  if (cache.has(key)) return cache.get(key)!;
  const w = vertical ? 128 : 512;
  const h = vertical ? 512 : 128;
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    const chars = [...text];
    const size = Math.min(96, (h - 20) / chars.length);
    ctx.font = `700 ${size}px ${font}`;
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 14 + size / 2 + i * size));
  } else {
    let size = 84;
    ctx.font = `700 ${size}px ${font}`;
    while (ctx.measureText(text).width > w - 30 && size > 20) {
      size -= 4;
      ctx.font = `700 ${size}px ${font}`;
    }
    ctx.fillText(text, w / 2, h / 2 + 4);
  }
  const t = finish(c, false);
  cache.set(key, t);
  return t;
}

export function woodTexture() {
  const key = 'wood';
  if (cache.has(key)) return cache.get(key)!;
  const [c, ctx] = canvas(256, 256);
  noiseFill(ctx, 256, 256, [92, 58, 34], 18, 21);
  const r = rng(9);
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = `rgba(${50 + r() * 30},${30 + r() * 20},${16},0.4)`;
    ctx.lineWidth = 1 + r() * 2;
    const y = r() * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + (r() - 0.5) * 10, 170, y + (r() - 0.5) * 10, 256, y);
    ctx.stroke();
  }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

export function gradientTexture(stops: [number, string][]) {
  const [c, ctx] = canvas(4, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  return finish(c, false);
}

export { rng };

/** Square glowing numeral (used for the big "49" at the Birthday Point). */
export function numeralTexture(text: string, color: string) {
  const key = `num-${text}-${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const [c, ctx] = canvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 380px "Barlow Condensed", "Arial Black", Impact, sans-serif';
  ctx.shadowColor = color;
  ctx.shadowBlur = 40;
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 280);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff6e0';
  ctx.font = '800 372px "Barlow Condensed", "Arial Black", Impact, sans-serif';
  ctx.fillText(text, 256, 280);
  const t = finish(c, false);
  cache.set(key, t);
  return t;
}
