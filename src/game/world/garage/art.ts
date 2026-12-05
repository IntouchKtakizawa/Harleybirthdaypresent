// Small canvas textures for the garage: the sign, posters (original designs,
// no real brands), chalkboard, key board, noren, banner, neon and scroll.
// Every texture is ≤512px and redraws once the web fonts have loaded.
import * as THREE from 'three';

export const SIGN_TEXT = "Dad's Garage — Established 1977";
export const CATCHPHRASE = 'sabaiii da neeee';
export const MIYAKO = 'Miyako Rentacar';

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
const BODY = '"Barlow", "Helvetica Neue", Arial, sans-serif';
const JP = '"Noto Sans JP", "Hiragino Sans", sans-serif';

export interface Art {
  tex: THREE.CanvasTexture;
  redraw(): void;
}

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function art(w: number, h: number, draw: Draw): Art {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const redraw = () => {
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h);
    ctx.restore();
    tex.needsUpdate = true;
  };
  redraw();
  return { tex, redraw };
}

/** Wait for the actual font faces (not just fonts.ready) and redraw. */
export function redrawWhenFontsLoad(arts: Art[]) {
  const fs = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fs || typeof fs.load !== 'function') return;
  Promise.all([
    fs.load(`800 64px "Barlow Condensed"`),
    fs.load(`700 64px "Barlow Condensed"`),
    fs.load(`600 40px "Barlow"`),
    fs.load(`700 64px "Noto Sans JP"`, '祝京都黄檗キー'),
  ])
    .then(() => arts.forEach((a) => a.redraw()))
    .catch(() => {
      /* keep fallback fonts */
    });
}

// ── helpers ──────────────────────────────────────────────────────────────────
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: string, family: string) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 10) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function text(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, color: string, weight = '700', family = DISPLAY, maxW = 1e4) {
  fit(ctx, t, maxW, size, weight, family);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y);
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr2 = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Tiny cartoon motorcycle silhouette facing right. */
function moto(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, light?: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-22, 0, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24, 0, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-26, -8);
  ctx.lineTo(-6, -16);
  ctx.lineTo(10, -18);
  ctx.lineTo(18, -10);
  ctx.lineTo(24, 0);
  ctx.lineTo(4, -4);
  ctx.lineTo(-14, -2);
  ctx.closePath();
  ctx.fill();
  // rider
  ctx.beginPath();
  ctx.arc(-2, -34, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, -28);
  ctx.lineTo(6, -28);
  ctx.lineTo(10, -16);
  ctx.lineTo(-10, -14);
  ctx.closePath();
  ctx.fill();
  if (light) {
    const g = ctx.createRadialGradient(30, -12, 1, 30, -12, 40);
    g.addColorStop(0, light);
    g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(26, -12);
    ctx.lineTo(90, -30);
    ctx.lineTo(90, 10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ── the sign ─────────────────────────────────────────────────────────────────
export function signArt(): Art {
  return art(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#fff3dc';
    ctx.fillRect(0, 0, w, h);
    rr(ctx, 10, 10, w - 20, h - 20, 22);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#e8735f';
    ctx.stroke();
    rr(ctx, 24, 24, w - 48, h - 48, 14);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f2b06a';
    ctx.stroke();
    // rivets
    for (const [x, y] of [
      [36, 36],
      [w - 36, 36],
      [36, h - 36],
      [w - 36, h - 36],
    ]) {
      ctx.fillStyle = '#d9a35e';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // title
    const title = "Dad's Garage";
    ctx.save();
    const s = fit(ctx, title, w - 90, 116, '800', DISPLAY);
    ctx.font = `800 ${s}px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f29a7c';
    ctx.fillText(title, w / 2 + 4, 104 + 4);
    ctx.fillStyle = '#3a2f2c';
    ctx.fillText(title, w / 2, 104);
    ctx.restore();
    // underline ribbon
    ctx.fillStyle = '#7cc8b4';
    rr(ctx, 70, 160, w - 140, 54, 27);
    ctx.fill();
    text(ctx, '— Established 1977', w / 2, 188, 40, '#ffffff', '700', DISPLAY, w - 170);
    star(ctx, 92, 187, 11, '#fff3dc');
    star(ctx, w - 92, 187, 11, '#fff3dc');
  });
}

// ── posters ──────────────────────────────────────────────────────────────────
export function posterArt(kind: number): Art {
  return art(256, 384, (ctx, w, h) => {
    if (kind === 0) {
      // MIDNIGHT TOURER: dusk road
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#4b4a8c');
      g.addColorStop(0.45, '#e58fa3');
      g.addColorStop(0.62, '#ffc48a');
      g.addColorStop(1, '#ffc48a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff1c9';
      ctx.beginPath();
      ctx.arc(w / 2, 170, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8f6fb3';
      ctx.beginPath();
      ctx.moveTo(0, 210);
      ctx.lineTo(60, 160);
      ctx.lineTo(120, 200);
      ctx.lineTo(190, 150);
      ctx.lineTo(w, 196);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();
      ctx.fillStyle = '#5c4f8a';
      ctx.fillRect(0, 214, w, h);
      // road
      ctx.fillStyle = '#3b3557';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 6, 214);
      ctx.lineTo(w / 2 + 6, 214);
      ctx.lineTo(w / 2 + 90, 300);
      ctx.lineTo(w / 2 - 90, 300);
      ctx.fill();
      ctx.fillStyle = '#ffd866';
      for (let i = 0; i < 5; i++) ctx.fillRect(w / 2 - 1.5 - i * 0.4, 220 + i * 16, 3 + i, 8);
      moto(ctx, w / 2 - 34, 270, 0.7, '#2b2440', 'rgba(255,240,190,0.9)');
      ctx.fillStyle = '#2b2440';
      ctx.fillRect(0, 300, w, h - 300);
      text(ctx, 'MIDNIGHT', w / 2, 326, 40, '#ffd866', '800');
      text(ctx, 'TOURER', w / 2, 358, 30, '#ffb3c4', '700');
      for (let i = 0; i < 14; i++) star(ctx, (i * 53) % w, 20 + ((i * 37) % 90), 2.5, '#fff6e3');
    } else if (kind === 1) {
      // OBAKU home roads
      ctx.fillStyle = '#bfe6d6';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f7b8c9';
      ctx.beginPath();
      ctx.arc(196, 70, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7fb069';
      ctx.beginPath();
      ctx.moveTo(0, 240);
      ctx.quadraticCurveTo(80, 170, 150, 220);
      ctx.quadraticCurveTo(210, 180, w, 230);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.fill();
      // temple gate
      ctx.fillStyle = '#e2553e';
      ctx.fillRect(70, 150, 12, 92);
      ctx.fillRect(174, 150, 12, 92);
      ctx.fillRect(60, 168, 136, 9);
      ctx.fillStyle = '#3a2f2c';
      ctx.beginPath();
      ctx.moveTo(46, 146);
      ctx.lineTo(210, 146);
      ctx.lineTo(202, 136);
      ctx.lineTo(54, 136);
      ctx.fill();
      moto(ctx, 128, 250, 0.75, '#3a2f2c');
      ctx.fillStyle = '#f6efe3';
      ctx.fillRect(0, 262, w, h - 262);
      text(ctx, '黄檗', w / 2, 302, 54, '#3a2f2c', '700', JP);
      text(ctx, 'OBAKU · HOME ROADS', w / 2, 350, 24, '#e2553e', '800');
      text(ctx, 'KYOTO', w / 2, 40, 26, '#3a2f2c', '800');
    } else if (kind === 2) {
      // TWISTIES AHEAD: mountain pass
      ctx.fillStyle = '#ffe9b8';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#9cc9ec';
      ctx.fillRect(0, 0, w, 200);
      ctx.fillStyle = '#ffffff';
      for (const [x, y, r] of [
        [60, 60, 18],
        [80, 52, 22],
        [104, 62, 16],
        [190, 96, 14],
        [206, 90, 18],
      ])
        ctx.beginPath(), ctx.arc(x, y, r, 0, Math.PI * 2), ctx.fill();
      ctx.fillStyle = '#6f9e8f';
      ctx.beginPath();
      ctx.moveTo(-10, 220);
      ctx.lineTo(80, 110);
      ctx.lineTo(140, 180);
      ctx.lineTo(190, 120);
      ctx.lineTo(w + 10, 220);
      ctx.fill();
      ctx.fillStyle = '#f4f1ec';
      ctx.beginPath();
      ctx.moveTo(80, 110);
      ctx.lineTo(98, 132);
      ctx.lineTo(62, 132);
      ctx.fill();
      ctx.fillStyle = '#9cc77a';
      ctx.fillRect(0, 200, w, 100);
      ctx.strokeStyle = '#55555e';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(30, 296);
      ctx.bezierCurveTo(240, 280, 10, 250, 200, 232);
      ctx.bezierCurveTo(250, 226, 120, 214, 150, 206);
      ctx.stroke();
      ctx.strokeStyle = '#ffd866';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      // diamond road sign
      ctx.save();
      ctx.translate(206, 150);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(-20, -20, 40, 40);
      ctx.strokeStyle = '#2b2a2e';
      ctx.lineWidth = 3;
      ctx.strokeRect(-17, -17, 34, 34);
      ctx.restore();
      ctx.strokeStyle = '#2b2a2e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(200, 162);
      ctx.bezierCurveTo(214, 156, 198, 146, 212, 138);
      ctx.stroke();
      moto(ctx, 112, 266, 0.6, '#2b2a2e');
      ctx.fillStyle = '#e05a4f';
      ctx.fillRect(0, 300, w, h - 300);
      text(ctx, 'TWISTIES', w / 2, 328, 40, '#fff6e3', '800');
      text(ctx, 'AHEAD', w / 2, 360, 26, '#ffd866', '800');
    } else {
      // THE LONG RIDE HOME: a pretend movie (Dad loves movies)
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1f2a4a');
      g.addColorStop(1, '#3d2f5c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (const [x, a] of [
        [40, 0.35],
        [216, -0.35],
      ]) {
        ctx.save();
        ctx.translate(x, h);
        ctx.rotate(a);
        const lg = ctx.createLinearGradient(0, 0, 0, -h);
        lg.addColorStop(0, 'rgba(255,230,170,0.45)');
        lg.addColorStop(1, 'rgba(255,230,170,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.lineTo(60, -h);
        ctx.lineTo(-60, -h);
        ctx.fill();
        ctx.restore();
      }
      text(ctx, 'STARRING DAD', w / 2, 34, 20, '#ffd866', '700', DISPLAY);
      text(ctx, 'THE LONG', w / 2, 82, 46, '#fff6e3', '800');
      text(ctx, 'RIDE HOME', w / 2, 126, 46, '#ff8fb1', '800');
      moto(ctx, w / 2 - 20, 240, 1.25, '#0f1426', 'rgba(255,236,180,0.95)');
      ctx.fillStyle = '#0f1426';
      ctx.fillRect(0, 252, w, 3);
      text(ctx, 'A KENTA PRODUCTION', w / 2, 300, 18, '#c7b8e0', '700');
      text(ctx, 'NOW SHOWING · DAD’S GARAGE', w / 2, 330, 16, '#ffd866', '600', BODY);
      ctx.strokeStyle = '#c7b8e0';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(84, 346, 88, 22);
      text(ctx, 'RATED R FOR REVVING', w / 2, 357, 10, '#c7b8e0', '700', BODY);
    }
    // poster border
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
  });
}

// ── chalkboard with the catchphrase ──────────────────────────────────────────
export function chalkArt(): Art {
  return art(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3e4d47';
    ctx.fillRect(0, 0, w, h);
    // chalk dust smudges
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.025 + (i % 3) * 0.01})`;
      ctx.beginPath();
      ctx.ellipse((i * 97) % w, (i * 53) % h, 60, 18, (i % 5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(w / 2, 104);
    ctx.rotate(-0.04);
    const s = fit(ctx, CATCHPHRASE, w - 60, 86, 'italic 600', BODY);
    ctx.font = `italic 600 ${s}px ${BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `rgba(255,252,240,${i === 0 ? 0.9 : 0.25})`;
      ctx.fillText(CATCHPHRASE, (i % 2) * 1.5 - 0.7, Math.floor(i / 2) * 1.5 - 0.7);
    }
    ctx.restore();
    // underline swoosh
    ctx.strokeStyle = 'rgba(255,216,102,0.85)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(70, 156);
    ctx.quadraticCurveTo(w / 2, 140, w - 70, 150);
    ctx.stroke();
    text(ctx, "today's ride: wherever the road goes", w / 2, 196, 26, 'rgba(255,252,240,0.8)', 'italic 500', BODY, w - 80);
    // doodles: sun + heart
    ctx.strokeStyle = 'rgba(255,216,102,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(46, 40, 14, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(46 + Math.cos(a) * 19, 40 + Math.sin(a) * 19);
      ctx.lineTo(46 + Math.cos(a) * 25, 40 + Math.sin(a) * 25);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,143,177,0.85)';
    ctx.beginPath();
    const hx = w - 46;
    const hy = 44;
    ctx.moveTo(hx, hy + 12);
    ctx.bezierCurveTo(hx - 22, hy - 4, hx - 10, hy - 18, hx, hy - 6);
    ctx.bezierCurveTo(hx + 10, hy - 18, hx + 22, hy - 4, hx, hy + 12);
    ctx.fill();
    // chalk tray stubs drawn at bottom edge
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(w - 120, h - 14, 26, 6);
    ctx.fillStyle = 'rgba(255,190,210,0.7)';
    ctx.fillRect(w - 86, h - 14, 20, 6);
  });
}

// ── Miyako Rentacar key board ────────────────────────────────────────────────
export function keyBoardArt(): Art {
  return art(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d9a776';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(140,90,55,0.35)';
    ctx.lineWidth = 2;
    for (let y = 8; y < h; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + 4, w * 0.6, y - 4, w, y + 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#7cc8b4';
    rr(ctx, 14, 14, w - 28, 58, 12);
    ctx.fill();
    text(ctx, MIYAKO, w / 2, 38, 34, '#ffffff', '800', DISPLAY, w - 44);
    text(ctx, 'KEYS · キー', w / 2, 62, 14, '#2f5b52', '700', JP);
    const tags = ['#ff8fb1', '#7ec8ff', '#ffd866', '#8ee6c4', '#c7b3e6', '#f08a5d', '#9cc77a', '#fff6e3'];
    for (let i = 0; i < 8; i++) {
      const cx = 38 + (i % 4) * 60;
      const cy = 104 + Math.floor(i / 4) * 78;
      // hook
      ctx.fillStyle = '#8f8a82';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      // ring + key
      ctx.strokeStyle = '#b8b2a7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy + 12, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#c9c3b8';
      ctx.fillRect(cx - 3, cy + 18, 6, 22);
      ctx.fillRect(cx + 3, cy + 30, 5, 3);
      ctx.fillRect(cx + 3, cy + 36, 4, 3);
      // tag
      ctx.fillStyle = tags[i];
      rr(ctx, cx + 8, cy + 14, 20, 26, 6);
      ctx.fill();
      text(ctx, String(i + 1), cx + 18, cy + 28, 15, '#3a2f2c', '800');
    }
  });
}

// ── noren curtain ────────────────────────────────────────────────────────────
export function norenArt(): Art {
  return art(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#34497e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 3, h);
    ctx.fillStyle = '#f6efe3';
    ctx.beginPath();
    ctx.arc(w / 2, 108, 62, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, '祝', w / 2, 112, 92, '#34497e', '700', JP);
    text(ctx, '49', w / 2, 210, 40, '#f6efe3', '800');
  });
}

// ── birthday banner ──────────────────────────────────────────────────────────
export function bannerArt(): Art {
  return art(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffe4a1';
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(w, 10);
    ctx.lineTo(w - 30, h / 2);
    ctx.lineTo(w, h - 10);
    ctx.lineTo(0, h - 10);
    ctx.lineTo(30, h / 2);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = ['#ff8fb1', '#7ec8ff', '#8ee6c4', '#c7b3e6'][i % 4];
      ctx.beginPath();
      ctx.arc(50 + ((i * 41) % (w - 100)), 22 + ((i * 29) % (h - 44)), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    text(ctx, 'HAPPY 49th, DAD!', w / 2, h / 2 + 2, 70, '#e05a4f', '800', DISPLAY, w - 110);
  });
}

// ── neon "49" (unlockable) ───────────────────────────────────────────────────
export function neon49Art(): Art {
  return art(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2a2233';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 150px ${DISPLAY}`;
    ctx.shadowColor = '#ff5fa2';
    ctx.shadowBlur = 26;
    ctx.fillStyle = '#ff5fa2';
    ctx.fillText('49', w / 2, 112);
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffd1e4';
    ctx.font = `800 138px ${DISPLAY}`;
    ctx.fillText('49', w / 2, 112);
    ctx.shadowColor = '#45e3ff';
    ctx.shadowBlur = 14;
    ctx.font = `700 30px ${DISPLAY}`;
    ctx.fillStyle = '#b9f4ff';
    ctx.fillText('YEARS YOUNG', w / 2, 214);
  });
}

// ── 京都 hanging scroll (unlockable) ─────────────────────────────────────────
export function scrollArt(): Art {
  return art(128, 384, (ctx, w, h) => {
    ctx.fillStyle = '#6b8f7d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6efe3';
    ctx.fillRect(14, 40, w - 28, h - 92);
    ctx.fillStyle = '#3a2f2c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 70px ${JP}`;
    ctx.fillText('京', w / 2, 120);
    ctx.fillText('都', w / 2, 200);
    ctx.fillStyle = '#e2553e';
    ctx.fillRect(w / 2 + 6, 254, 22, 22);
    ctx.fillStyle = '#f6efe3';
    ctx.font = `700 14px ${JP}`;
    ctx.fillText('祝', w / 2 + 17, 266);
  });
}
