// Minimap: north-up, player-centred canvas polled from game.mapData() at ~12 Hz.
// Roads are pre-rendered once per map into an offscreen canvas.
import { useEffect, useRef } from 'react';
import type { Game } from '../../game/Game';
import { ICON_PATHS, KIND_COLOR } from '../icons';

const S = 180; // CSS px
const VIEW = 380; // map units across the minimap

function renderRoads(paths: [number, number][][], size: number) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const trace = () => {
    ctx.beginPath();
    for (const p of paths) {
      if (!p.length) continue;
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
      const a = p[0];
      const b = p[p.length - 1];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 60) ctx.closePath();
    }
  };
  trace();
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.55)';
  ctx.lineWidth = 17;
  ctx.stroke();
  ctx.strokeStyle = '#efe3cc';
  ctx.lineWidth = 10;
  ctx.stroke();
  return c;
}

export function Minimap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(S * dpr);
    c.height = Math.round(S * dpr);
    const ctx = c.getContext('2d')!;
    const icons = new Map<string, Path2D>();
    const icon = (k: string) => {
      let p = icons.get(k);
      if (!p) {
        p = new Path2D(ICON_PATHS[k] ?? ICON_PATHS.landmark);
        icons.set(k, p);
      }
      return p;
    };
    let roads: HTMLCanvasElement | null = null;
    let roadsFor: unknown = null;
    let t = 0;
    const k = S / VIEW;
    const R = S / 2 - 12;

    const badge = (x: number, y: number, kind: string, r = 8) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = KIND_COLOR[kind] ?? '#888';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(251, 246, 238, 0.9)';
      ctx.stroke();
      ctx.save();
      const sc = (r * 1.3) / 24;
      ctx.translate(x - 12 * sc, y - 12 * sc);
      ctx.scale(sc, sc);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#fbf6ee';
      ctx.stroke(icon(kind));
      ctx.restore();
    };

    /** Screen position; clamped onto the rim when outside (returns clamped flag). */
    const place = (mx: number, my: number, px: number, py: number): [number, number, boolean] => {
      let dx = (mx - px) * k;
      let dy = (my - py) * k;
      const len = Math.hypot(dx, dy);
      const out = len > R;
      if (out) {
        dx *= R / len;
        dy *= R / len;
      }
      return [S / 2 + dx, S / 2 + dy, out];
    };

    const draw = () => {
      t += 1;
      const d = game.mapData();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, S, S);
      if (!d) return;
      if (d.paths !== roadsFor) {
        roads = renderRoads(d.paths, d.size);
        roadsFor = d.paths;
      }
      const [px, py] = d.player;
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.scale(k, k);
      ctx.translate(-px, -py);
      if (roads) ctx.drawImage(roads, 0, 0);
      ctx.restore();

      for (const l of d.locations) {
        if (!l.found) continue;
        const [x, y, out] = place(l.pos[0], l.pos[1], px, py);
        if (!out) badge(x, y, l.kind, 7.5);
      }
      if (d.bike) {
        const [x, y] = place(d.bike[0], d.bike[1], px, py);
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#fbf6ee';
        ctx.fill();
        ctx.save();
        const sc = 13 / 24;
        ctx.translate(x - 12 * sc, y - 12 * sc);
        ctx.scale(sc, sc);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#2a2521';
        ctx.stroke(icon('bike'));
        ctx.restore();
      }
      if (d.target) {
        const [x, y, out] = place(d.target[0], d.target[1], px, py);
        const pulse = 0.5 + 0.5 * Math.sin(t * 0.5);
        if (out) {
          const a = Math.atan2(y - S / 2, x - S / 2);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(8, 0);
          ctx.lineTo(-5, 6);
          ctx.lineTo(-5, -6);
          ctx.closePath();
          ctx.fillStyle = '#e2553e';
          ctx.fill();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, 7 + pulse * 3, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(226, 85, 62, 0.9)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = '#e2553e';
          ctx.fill();
        }
      }
      // player arrow (forward = (sin h, cos h) in map x/y)
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.rotate(Math.atan2(Math.cos(d.heading), Math.sin(d.heading)));
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, 7);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, -7);
      ctx.closePath();
      ctx.fillStyle = '#e2553e';
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fbf6ee';
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    };
    draw();
    const id = window.setInterval(draw, 80);
    return () => clearInterval(id);
  }, [game]);
  return <canvas ref={ref} className="minimap-canvas" style={{ width: S, height: S }} aria-label="Minimap" />;
}
