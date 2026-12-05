// One canvas atlas per world for every text sign (shop signs, banners,
// neon, gantry boards). All sign quads are merged into a few chunked meshes
// that share two materials: `lit` (shaded like scenery, faint emissive glow at
// night) and `glow` (unlit neon, scaled by the game at night).
import * as THREE from 'three';
import { markChunk } from '../../style/lowpoly';

export interface SignRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  aspect: number; // width / height in pixels
}

interface SignOpts {
  vertical?: boolean;
  font?: string;
  /** Pixel size of the cell; default 512×112 (or 112×448 vertical). */
  w?: number;
  h?: number;
  border?: string;
  radius?: number;
  glow?: boolean;
}

const JP = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';

class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
}

const live = new Map<string, SignAtlas>();

export class SignAtlas {
  /** Cells that did not fit (they wrap to the top-left and overwrite). Should stay 0. */
  static overflowed = 0;
  /**
   * One atlas per world id. Building a world frees every live atlas that does
   * not belong to it (ids sharing the prefix before '-' are kept together, so
   * `coast` and `coast-birthday` live side by side).
   */
  static forWorld(id: string, size = 2048, chunk = 400) {
    const world = id.split('-')[0];
    for (const [k, a] of live) {
      if (k === id || k.split('-')[0] !== world) {
        a.dispose();
        live.delete(k);
      }
    }
    const a = new SignAtlas(size, chunk);
    live.set(id, a);
    return a;
  }
  dispose() {
    this.texture.dispose();
    this.litMat.dispose();
    this.glowMat.dispose();
  }
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private rowH = 0;
  readonly size: number;
  private cache = new Map<string, SignRect>();
  readonly texture: THREE.CanvasTexture;
  readonly litMat: THREE.MeshLambertMaterial;
  readonly glowMat: THREE.MeshBasicMaterial;
  private lit = new Map<string, Bucket>();
  private glow = new Map<string, Bucket>();
  constructor(size = 2048, public chunk = 400) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.litMat = new THREE.MeshLambertMaterial({ map: this.texture, emissive: new THREE.Color('#ffffff'), emissiveMap: this.texture, emissiveIntensity: 0.15, side: THREE.DoubleSide });
    this.glowMat = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, side: THREE.DoubleSide });
  }

  /** Draw a text cell into the atlas (cached by content). */
  text(text: string, fg: string, bg: string, o: SignOpts = {}): SignRect {
    const key = `${text}|${fg}|${bg}|${o.vertical ? 1 : 0}|${o.w ?? ''}|${o.h ?? ''}|${o.border ?? ''}|${o.glow ? 1 : 0}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const w = o.w ?? (o.vertical ? 112 : 512);
    const h = o.h ?? (o.vertical ? 448 : 112);
    const pad = 6;
    if (this.x + w + pad > this.size) {
      this.x = 0;
      this.y += this.rowH + pad;
      this.rowH = 0;
    }
    if (this.y + h > this.size) {
      // atlas full: wrap to the top-left (should never happen; counted for tests)
      SignAtlas.overflowed++;
      console.warn('SignAtlas overflow', text);
      this.x = this.y = this.rowH = 0;
    }
    const x0 = this.x;
    const y0 = this.y;
    const c = this.ctx;
    c.save();
    c.fillStyle = bg;
    const r = o.radius ?? Math.min(w, h) * 0.18;
    c.beginPath();
    if ((c as CanvasRenderingContext2D & { roundRect?: unknown }).roundRect) c.roundRect(x0, y0, w, h, r);
    else c.rect(x0, y0, w, h);
    c.fill();
    if (o.border) {
      c.strokeStyle = o.border;
      c.lineWidth = Math.max(4, Math.min(w, h) * 0.06);
      c.beginPath();
      const i = c.lineWidth;
      if ((c as CanvasRenderingContext2D & { roundRect?: unknown }).roundRect) c.roundRect(x0 + i, y0 + i, w - 2 * i, h - 2 * i, r * 0.7);
      else c.rect(x0 + i, y0 + i, w - 2 * i, h - 2 * i);
      c.stroke();
    }
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (o.glow) {
      c.shadowColor = fg;
      c.shadowBlur = 10;
    }
    const font = o.font ?? JP;
    if (o.vertical) {
      const chars = [...text];
      const size = Math.min(w * 0.72, (h - 24) / Math.max(1, chars.length));
      c.font = `800 ${size}px ${font}`;
      chars.forEach((ch, i) => c.fillText(ch, x0 + w / 2, y0 + 12 + size / 2 + i * size));
    } else {
      let size = h * 0.62;
      c.font = `800 ${size}px ${font}`;
      while (c.measureText(text).width > w - 28 && size > 10) {
        size -= 2;
        c.font = `800 ${size}px ${font}`;
      }
      c.fillText(text, x0 + w / 2, y0 + h / 2 + size * 0.05);
    }
    c.restore();
    this.x += w + pad;
    this.rowH = Math.max(this.rowH, h);
    const S = this.size;
    // inset half a pixel to avoid bleeding
    const rect: SignRect = { u0: (x0 + 1) / S, u1: (x0 + w - 1) / S, v0: 1 - (y0 + h - 1) / S, v1: 1 - (y0 + 1) / S, aspect: w / h };
    this.cache.set(key, rect);
    return rect;
  }

  /** Add a sign quad of `width` metres (height from the cell aspect unless given), facing local +Z. */
  quad(rect: SignRect, m: THREE.Matrix4, width: number, height = width / rect.aspect, glow = false, doubleFace = false) {
    const map = glow ? this.glow : this.lit;
    const e = m.elements;
    const k = `${Math.floor(e[12] / this.chunk)},${Math.floor(e[14] / this.chunk)}`;
    let b = map.get(k);
    if (!b) {
      b = new Bucket();
      map.set(k, b);
    }
    const faces = doubleFace ? [1, -1] : [1];
    for (const f of faces) {
      const base = b.pos.length / 3;
      const hw = width / 2;
      const hh = height / 2;
      const corners: [number, number, number, number][] = [
        [-hw, -hh, rect.u0, rect.v0],
        [hw, -hh, rect.u1, rect.v0],
        [hw, hh, rect.u1, rect.v1],
        [-hw, hh, rect.u0, rect.v1],
      ];
      const v = new THREE.Vector3();
      const n = new THREE.Vector3(0, 0, f).transformDirection(m);
      for (const [x, y, u, vv] of corners) {
        // back face is mirrored so text reads correctly from behind
        v.set(f > 0 ? x : -x, y, f * 0.01).applyMatrix4(m);
        b.pos.push(v.x, v.y, v.z);
        b.nor.push(n.x, n.y, n.z);
        b.uv.push(u, vv);
      }
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  build(glowOnly = false) {
    this.texture.needsUpdate = true;
    const g = new THREE.Group();
    g.name = 'signs';
    const make = (map: Map<string, Bucket>, mat: THREE.Material) => {
      for (const b of map.values()) {
        if (!b.idx.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setIndex(b.idx);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.matrixAutoUpdate = false;
        markChunk(mesh);
        g.add(mesh);
      }
      map.clear();
    };
    if (!glowOnly) make(this.lit, this.litMat);
    make(this.glow, this.glowMat);
    return g;
  }
}
