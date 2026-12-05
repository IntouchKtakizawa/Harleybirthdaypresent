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

/** Asphalt road with lane markings. u: 0..1 across, v: along (repeat). */
export function roadTexture(kind: 'country' | 'city' | 'highway' | 'coast') {
  const key = `road-${kind}`;
  if (cache.has(key)) return cache.get(key)!;
  const [c, ctx] = canvas(512, 1024);
  noiseFill(ctx, 512, 1024, kind === 'city' ? [48, 49, 52] : [58, 58, 60], 26, 7);
  const r = rng(11);
  // patches & tar seams
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${20 + r() * 30},${20 + r() * 30},${22 + r() * 30},${0.12 + r() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(r() * 512, r() * 1024, 20 + r() * 60, 10 + r() * 50, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // tyre wear lanes
  ctx.fillStyle = 'rgba(20,20,22,0.18)';
  for (const x of [0.16, 0.34, 0.66, 0.84]) ctx.fillRect(x * 512 - 18, 0, 36, 1024);
  const white = '#e9e6dc';
  const yellow = '#e2b13c';
  // edge lines
  ctx.fillStyle = white;
  ctx.fillRect(12, 0, 10, 1024);
  ctx.fillRect(490, 0, 10, 1024);
  if (kind === 'highway') {
    ctx.fillStyle = white;
    for (const x of [0.333, 0.666]) for (let y = 0; y < 1024; y += 256) ctx.fillRect(x * 512 - 5, y, 10, 140);
  } else if (kind === 'city') {
    ctx.fillStyle = white;
    for (let y = 0; y < 1024; y += 200) ctx.fillRect(251, y, 10, 110);
  } else {
    ctx.fillStyle = yellow;
    ctx.fillRect(244, 0, 9, 1024);
    ctx.fillRect(259, 0, 9, 1024);
  }
  // wear on paint
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = `rgba(55,55,58,${r() * 0.5})`;
    ctx.fillRect(r() * 512, r() * 1024, 2, 2);
  }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

export function groundTexture(kind: 'grass' | 'forest' | 'sand' | 'rock' | 'dirt' | 'field' | 'desert') {
  const key = `ground-${kind}`;
  if (cache.has(key)) return cache.get(key)!;
  const [c, ctx] = canvas(512, 512);
  const base: Record<string, [number, number, number]> = {
    grass: [72, 96, 46],
    forest: [46, 66, 36],
    sand: [196, 178, 140],
    rock: [104, 100, 94],
    dirt: [96, 78, 58],
    field: [128, 132, 66],
    desert: [176, 140, 96],
  };
  noiseFill(ctx, 512, 512, base[kind], kind === 'sand' ? 24 : 40, kind.length * 13, 0.7);
  const r = rng(kind.length * 31);
  for (let i = 0; i < 900; i++) {
    const [b0, b1, b2] = base[kind];
    const k = 0.75 + r() * 0.5;
    ctx.fillStyle = `rgba(${b0 * k},${b1 * k},${b2 * k},0.35)`;
    ctx.beginPath();
    ctx.arc(r() * 512, r() * 512, 2 + r() * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  if (kind === 'grass' || kind === 'forest' || kind === 'field') {
    for (let i = 0; i < 4000; i++) {
      ctx.strokeStyle = `rgba(${30 + r() * 60},${70 + r() * 70},${20 + r() * 30},0.5)`;
      const x = r() * 512;
      const y = r() * 512;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 6);
      ctx.stroke();
    }
  }
  const t = finish(c);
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

/** Facade with lit windows; emissive map uses the same layout. */
export function facadeTextures(seed: number, style: 'office' | 'apartment' | 'shop') {
  const key = `facade-${seed}-${style}`;
  if (cache.has(key)) return cache.get(key) as unknown as { map: THREE.Texture; emissive: THREE.Texture };
  const [c, ctx] = canvas(256, 512);
  const [e, ectx] = canvas(256, 512);
  const r = rng(seed);
  const wall = style === 'office' ? [34, 40, 50] : style === 'apartment' ? [120, 112, 100] : [60, 50, 48];
  noiseFill(ctx, 256, 512, wall as [number, number, number], 14, seed);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, 256, 512);
  const cols = style === 'office' ? 8 : 5;
  const rows = style === 'office' ? 16 : 10;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const lit = r() < (style === 'office' ? 0.55 : 0.45);
      const wx = x * cw + cw * 0.15;
      const wy = y * rh + rh * 0.18;
      const ww = cw * 0.7;
      const wh = rh * 0.6;
      ctx.fillStyle = style === 'office' ? '#1b2838' : '#2a2f38';
      ctx.fillRect(wx, wy, ww, wh);
      if (lit) {
        const warm = r() < 0.7;
        const col = warm ? `hsl(${35 + r() * 15},${60 + r() * 30}%,${60 + r() * 20}%)` : `hsl(${190 + r() * 30},60%,${70 + r() * 15}%)`;
        ectx.fillStyle = col;
        ectx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(wx, wy, ww, wh);
        ctx.globalAlpha = 1;
      }
    }
  }
  const res = { map: finish(c), emissive: finish(e) };
  cache.set(key, res as unknown as THREE.Texture);
  return res;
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
