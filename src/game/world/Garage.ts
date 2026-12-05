// Dad's own cozy motorcycle workshop: a stylised low-poly garage with warm
// light, a workshop wall, a lounge with cake and presents, little Japanese
// decorations, balloons, posters and an animated roll-up door that opens onto
// an evening driveway.
//
// Performance: 3 real-time lights (hemisphere, warm key with shadows, one
// warm point light). Static scenery is baked with `Batcher` into a handful of
// single-draw-call meshes; animated bits are instanced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLOW_MAT, VC_MAT, mergePainted, mtx, painted } from '../style/lowpoly';
import { FlatGround } from './Track';
import { Kit, bake, newBatcher, seeded } from './garage/kit';
import * as P from './garage/props';
import { GC } from './garage/props';
import { Balloons, Confetti, PresentLids, type BalloonDef, type PresentDef } from './garage/fx';
import { BACK_SHELF, BALLOON_CORNER, BAY_POS, CAKE_TABLE, FLOOR, PRESENTS, RADIO, SOFA } from './garage/layout';
import { CATCHPHRASE, SIGN_TEXT, bannerArt, chalkArt, keyBoardArt, neon49Art, norenArt, posterArt, redrawWhenFontsLoad, scrollArt, signArt, type Art } from './garage/art';

export const GARAGE = {
  w: 44,
  d: 30,
  h: 9,
  doorW: 10,
  doorH: 6,
};

export interface BaySlot {
  pos: THREE.Vector3;
  heading: number;
  camPos: THREE.Vector3;
}

export interface GaragePick {
  id: string;
  label: string;
}

interface Pickable {
  id: string;
  label: string;
  box: THREE.Box3;
  fire: () => void;
  enabled?: () => boolean;
}

const PRESENT_LABELS = [
  'Pop! Happy birthday, Dad!',
  'Pop! 49 years of great roads',
  'Pop! Thanks for everything, Dad',
  'Pop! Ride safe, ride far',
  'Pop! More adventures ahead',
  `Pop! ${CATCHPHRASE}`,
  'Pop! Best dad on two wheels',
];

const PRESENT_COLORS: [string, string, string][] = [
  ['#ff8fb1', '#ffb3c6', '#fff3dc'],
  ['#7ec8ff', '#a9dbff', '#ffd866'],
  ['#8ee6c4', '#b5f0da', '#ff8fb1'],
  ['#ffd866', '#ffe594', '#e05a4f'],
  ['#c7b3e6', '#ddd0f2', '#8ee6c4'],
  ['#f6efe3', '#fff9ef', '#e05a4f'],
  ['#ffb07a', '#ffc79e', '#7ec8ff'],
];

/** Textured flat panel (posters, sign, boards). Lambert + emissive map keeps it readable. */
function panel(tex: THREE.Texture, w: number, h: number, unlit = false, glow = 1) {
  const mat = unlit
    ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(glow, glow, glow) })
    : new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#6a6258') });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = !unlit;
  return m;
}

export class Garage {
  group = new THREE.Group();
  bays: BaySlot[] = [];
  door: THREE.Mesh;
  doorOpen = 0;
  doorTarget = 0;
  ground: FlatGround;
  radioPos = new THREE.Vector3(RADIO.x, 0.82, RADIO.z);
  rideSpawn = { pos: new THREE.Vector3(0, 0, -6), heading: Math.PI };
  exitZ: number;
  decorations: Record<string, THREE.Object3D> = {};

  private t = 0;
  private staticObstacles: { x: number; z: number; r: number }[];
  private pickables: Pickable[] = [];
  private occluders: THREE.Object3D[] = [];
  private confetti = new Confetti(110);
  private balloons: Balloons;
  private lids: PresentLids;
  private flames: THREE.InstancedMesh;
  private flamePos: THREE.Vector3[] = [];
  private cakeT = -1;
  private radioGroup = new THREE.Group();
  private radioOn = false;
  private radioKick = -1;
  private signPivot = new THREE.Group();
  private signSwing = 0;
  private signVel = 0;
  private signFlash = 0;
  private marquee: THREE.MeshBasicMaterial[] = [];
  private paw = new THREE.Group();
  private noren = new THREE.Group();
  private arts: Art[] = [];

  constructor() {
    const { w, d, h, doorW, doorH } = GARAGE;
    const g = this.group;
    g.name = 'garage';

    const shellB = newBatcher();
    const propB = newBatcher();
    const glowB = newBatcher();
    const outB = newBatcher();
    const shell = new Kit(shellB, glowB);
    const props = new Kit(propB, glowB);
    const out = new Kit(outB, glowB);

    // ── Lights (3 total) ────────────────────────────────────────────────────
    const hemi = new THREE.HemisphereLight('#fff1dc', '#a07a60', 0.95);
    const key = new THREE.DirectionalLight('#ffd9a8', 1.5);
    key.position.set(7, 28, -9);
    key.target.position.set(0, 0, 1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -27;
    sc.right = 27;
    sc.top = 26;
    sc.bottom = -26;
    sc.near = 1;
    sc.far = 70;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    const warm = new THREE.PointLight('#ffb36b', 18, 15, 2);
    warm.position.set(CAKE_TABLE.x, 3.4, CAKE_TABLE.z + 0.8);
    g.add(hemi, key, key.target, warm);

    // ── Shell: floor, walls, ceiling, beams (no shadow casting) ─────────────
    {
      const r = seeded(11);
      shell.box(w + 0.4, 0.2, d + 0.4, '#c7b196', 0, -0.103, 0);
      for (let ix = 0; ix < w / 2; ix++)
        for (let iz = 0; iz < d / 2; iz++) {
          const base = (ix + iz) % 2 ? '#b9875c' : '#ad7c52';
          shell.geom(new THREE.PlaneGeometry(1.94, 1.94).rotateX(-Math.PI / 2), base, mtx(-w / 2 + 1 + ix * 2, 0, -d / 2 + 1 + iz * 2), false, 0.97 + r() * 0.06);
        }
      // walls
      shell.box(w + 0.4, h, 0.4, GC.plaster, 0, h / 2, d / 2 + 0.0);
      for (const s of [-1, 1]) {
        shell.box(0.4, h, d, GC.plaster, (s * w) / 2, h / 2, 0);
        shell.box((w - doorW) / 2, h, 0.4, GC.plaster, s * (doorW / 2 + (w - doorW) / 4), h / 2, -d / 2);
      }
      shell.box(doorW, h - doorH, 0.4, GC.plaster, 0, doorH + (h - doorH) / 2, -d / 2);
      // wainscot boards + rail
      const boards = (from: number, to: number, place: (c: number, col: string) => void) => {
        let i = 0;
        for (let c = from + 0.25; c < to; c += 0.5, i++) place(c, i % 2 ? GC.wainscot : GC.wainscot2);
      };
      const WH = 1.25;
      boards(-w / 2 + 0.2, w / 2 - 0.2, (x, col) => shell.box(0.48, WH, 0.05, col, x, WH / 2, d / 2 - 0.22));
      boards(-d / 2 + 0.2, d / 2 - 0.2, (z, col) => {
        shell.box(0.05, WH, 0.48, col, -w / 2 + 0.22, WH / 2, z);
        shell.box(0.05, WH, 0.48, col, w / 2 - 0.22, WH / 2, z);
      });
      boards(-w / 2 + 0.2, -doorW / 2 - 0.3, (x, col) => shell.box(0.48, WH, 0.05, col, x, WH / 2, -d / 2 + 0.22));
      boards(doorW / 2 + 0.3, w / 2 - 0.2, (x, col) => shell.box(0.48, WH, 0.05, col, x, WH / 2, -d / 2 + 0.22));
      shell.box(w - 0.4, 0.08, 0.1, GC.trim, 0, WH + 0.04, d / 2 - 0.24);
      for (const s of [-1, 1]) {
        shell.box(0.1, 0.08, d - 0.4, GC.trim, s * (w / 2 - 0.24), WH + 0.04, 0);
        shell.box((w - doorW) / 2 - 0.6, 0.08, 0.1, GC.trim, s * (doorW / 2 + 0.3 + ((w - doorW) / 2 - 0.6) / 2), WH + 0.04, -d / 2 + 0.24);
      }
      // upper wall picture rail
      shell.box(w - 0.4, 0.06, 0.06, GC.trim, 0, 7.0, d / 2 - 0.22);
      // ceiling + beams
      shell.box(w + 0.4, 0.3, d + 0.4, '#f1e2c8', 0, h + 0.15, 0);
      for (const z of [-10, -3, 4, 11]) shell.box(w - 0.4, 0.42, 0.36, '#b9835a', 0, h - 0.21, z);
      for (const x of [-11, 0, 11]) shell.box(0.28, 0.26, d - 0.4, '#c99468', x, h - 0.13, 0);
      // door frame (inside)
      for (const s of [-1, 1]) shell.box(0.3, doorH + 0.3, 0.16, GC.trim, s * (doorW / 2 + 0.15), (doorH + 0.3) / 2, -d / 2 + 0.26);
      // threshold
      shell.box(doorW, 0.03, 0.5, '#b8b2a7', 0, 0.015, -d / 2);
      // centre rug medallion + aisle dashes (flat: the bike rides over them)
      shell.cyl(3.2, 3.2, 0.004, '#f2c9a8', 0, 0.002, 0.5, 20);
      shell.cyl(2.6, 2.6, 0.004, GC.cream, 0, 0.004, 0.5, 20);
      shell.cyl(1.7, 1.7, 0.004, '#e8a07f', 0, 0.006, 0.5, 20);
      shell.cyl(0.9, 0.9, 0.004, GC.butter, 0, 0.008, 0.5, 20);
      for (let z = -14.2; z < -4.2; z += 1.5) for (const s of [-1, 1]) shell.floorQuad(0.12, 0.8, GC.butter, s * 2.4, 0.003, z);
      // pendant lamps (in the shell so their shades don't cast big shadows)
      for (const [x, z] of [
        [-14, -1],
        [0, -1],
        [14, -1],
        [-9, 11.6],
        [9, 11.6],
      ])
        P.pendant(shell, x, z, 6.6, h, x === 0 ? GC.mint : GC.butter);
      // windows (glowing dusk panes) high on both side walls
      for (const z of [-8, 8]) {
        shell.at(-w / 2 + 0.2, 6, z, Math.PI / 2, () => P.windowPane(shell, 2.4, 1.8));
        shell.at(w / 2 - 0.2, 6, z, -Math.PI / 2, () => P.windowPane(shell, 2.4, 1.8));
      }
      // exterior: gable roof + porch lamps
      const rz = Math.atan2(4, 22.4);
      for (const s of [-1, 1]) shell.box(23.8, 0.35, d + 1.8, '#d9705c', s * 11.2, h + 0.3 + 2.0, 0, 0, 0, -s * rz);
      const tri = new THREE.Shape([new THREE.Vector2(-22.2, 0), new THREE.Vector2(22.2, 0), new THREE.Vector2(0, 3.95)]);
      for (const z of [-d / 2 - 0.2, d / 2 - 0.2]) shell.geom(new THREE.ExtrudeGeometry(tri, { depth: 0.4, bevelEnabled: false }), GC.plaster, mtx(0, h + 0.3, z));
      for (const s of [-1, 1]) {
        shell.box(0.2, 0.5, 0.25, GC.ink, s * 6, 6.8, -d / 2 - 0.32);
        shell.gball(0.2, GC.bulb, s * 6, 6.45, -d / 2 - 0.45, 1, 1.2, 1, 0, 1);
      }
    }

    // ── Bays: chunky wooden turntables (top at y=0.12, where the bikes sit) ──
    const bayHeading = (i: number) => (i < 6 ? Math.PI + (i - 2.5) * 0.06 : 0);
    BAY_POS.forEach(([x, z], i) => {
      const pos = new THREE.Vector3(x, 0, z);
      const camPos = i < 6 ? new THREE.Vector3(x + 2.8, 1.6, 3.2) : new THREE.Vector3(x - 2.8, 1.6, -2.2);
      this.bays.push({ pos, heading: bayHeading(i), camPos });
      props.cyl(2.3, 2.32, 0.07, GC.trim, x, 0.035, z, 18);
      props.cyl(2.16, 2.16, 0.05, i % 2 ? '#8a6a52' : '#7d604b', x, 0.095, z, 18);
      props.cyl(0.5, 0.5, 0.006, i % 2 ? GC.mint : GC.pink, x, 0.123, z + (i < 6 ? -1.7 : 1.7), 12);
    });

    // ── Workshop wall (left) ────────────────────────────────────────────────
    {
      const wx = -w / 2 + 0.2;
      props.at(wx, 1.25, 0, Math.PI / 2, () => P.pegboard(props, 5.6, 2.0));
      props.at(wx, 0, 0, Math.PI / 2, () => P.workbench(props, 5.2));
      props.at(-21.25, 0, -4.4, Math.PI / 2, () => P.toolChest(props));
      props.at(-21.1, 0, -6.6, 0, () => P.tireStack(props, 4));
      P.tallPlant(props, -21.1, -14.0, 0.9, 4);
      // helmet shelves
      props.at(wx, 0, BACK_SHELF.z, Math.PI / 2, () => {
        P.shelf(props, BACK_SHELF.w, 1.5);
        P.shelf(props, BACK_SHELF.w, 2.55);
        P.helmet(props, -0.85, 1.525, 0.22, 0.2, GC.coral, GC.cream);
        P.helmet(props, 0, 1.525, 0.22, -0.1, GC.mint, GC.coral);
        P.helmet(props, 0.85, 1.525, 0.22, 0.15, GC.cream, GC.sky);
        P.pottedPlant(props, -1.0, 2.575, 0.2, 0.7, 21);
        P.daruma(props, -0.25, 2.575, 0.2, 0.9);
        P.pottedPlant(props, 1.0, 2.575, 0.2, 0.6, 22, GC.mint);
        props.rbox(0.5, 0.3, 0.3, 0.03, GC.sky, 0.55, 2.725, 0.2);
      });
      // noren doorway into "the house"
      props.at(wx, 0, -12.2, Math.PI / 2, () => {
        props.box(1.3, 2.3, 0.06, GC.woodDark, 0, 1.15, 0.03);
        for (const s of [-1, 1]) props.box(0.12, 2.45, 0.14, GC.trim, s * 0.71, 1.22, 0.07);
        props.box(1.56, 0.14, 0.16, GC.trim, 0, 2.48, 0.08);
        props.cyl(0.025, 0.025, 1.5, GC.ink, 0, 2.32, 0.16, 6, 0, 0, Math.PI / 2);
        props.cyl(0.04, 0.04, 0.03, '#e8b84a', 0.3, 1.1, 0.07, 8, 0, Math.PI / 2);
      });
      const nArt = norenArt();
      this.arts.push(nArt);
      const panels: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const pg = new THREE.PlaneGeometry(0.4, 0.95);
        const uv = pg.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 3);
        pg.translate(-0.42 + i * 0.42, -0.475, 0);
        panels.push(pg);
      }
      const nm = new THREE.Mesh(mergeGeometries(panels)!, new THREE.MeshLambertMaterial({ map: nArt.tex, emissiveMap: nArt.tex, emissive: new THREE.Color('#5a5a5a'), side: THREE.DoubleSide }));
      this.noren.add(nm);
      this.noren.position.set(wx + 0.17, 2.3, -12.2);
      this.noren.rotation.order = 'YXZ';
      this.noren.rotation.y = Math.PI / 2;
      g.add(this.noren);
    }

    // ── Japanese corner (front-left) ────────────────────────────────────────
    {
      const fz = -d / 2 + 0.2;
      props.at(-14.6, 0, fz, 0, () => {
        // tansu cabinet
        props.rbox(3.6, 0.92, 0.55, 0.03, GC.woodDark, 0, 0.47, 0.3);
        for (let i = 0; i < 4; i++) {
          props.box(0.82, 0.36, 0.02, '#a06a48', -1.32 + i * 0.88, 0.68, 0.58);
          props.box(0.82, 0.36, 0.02, '#a06a48', -1.32 + i * 0.88, 0.26, 0.58);
          props.box(0.18, 0.04, 0.03, GC.ink, -1.32 + i * 0.88, 0.68, 0.6);
          props.box(0.18, 0.04, 0.03, GC.ink, -1.32 + i * 0.88, 0.26, 0.6);
        }
        props.box(3.7, 0.04, 0.6, GC.woodLight, 0, 0.95, 0.3);
        props.box(1.3, 0.02, 0.32, '#e2553e', 0.2, 0.975, 0.32); // little runner cloth
        // lantern bar
        props.box(5.2, 0.08, 0.08, GC.trim, 0, 4.9, 0.3);
        for (const s of [-1, 1]) props.box(0.08, 0.4, 0.3, GC.trim, s * 2.5, 4.75, 0.15);
      });
      const top = 0.97;
      P.manekiNeko(props, -15.8, top, fz + 0.3, 0.15);
      P.daruma(props, -15.0, top, fz + 0.3, 1.15, -0.1);
      P.daruma(props, -14.55, top, fz + 0.38, 0.6, 0.2);
      P.miniTorii(props, -13.9, top, fz + 0.3, 1.1);
      P.bonsai(props, -13.15, top, fz + 0.3);
      for (const x of [-16.6, -12.6]) P.chochin(props, x, 4.35, fz + 0.5, 0.22, '#ffe2b0', '#ff8a6a', 4.9);
      P.tallPlant(props, -17.7, -14.1, 1.0, 7);
      // helmets on wall pegs + a jacket, next to the door
      props.at(-9.6, 0, fz, 0, () => {
        props.box(2.6, 0.12, 0.06, GC.trim, 0, 1.95, 0.03);
        for (const x of [-0.9, -0.1, 0.8]) props.cyl(0.025, 0.025, 0.18, GC.steelDark, x, 1.9, 0.12, 6, 0, Math.PI / 2);
        P.helmet(props, -0.9, 1.58, 0.24, 0, GC.butter, GC.coral);
        P.helmet(props, -0.1, 1.58, 0.24, 0, GC.sky, GC.cream);
        props.rbox(0.6, 0.85, 0.16, 0.08, '#6b4a3a', 0.8, 1.45, 0.16);
        for (const s of [-1, 1]) props.rbox(0.16, 0.7, 0.14, 0.06, '#6b4a3a', 0.8 + s * 0.36, 1.4, 0.16, 0, 0, s * 0.08);
        props.box(0.04, 0.6, 0.02, GC.steel, 0.8, 1.45, 0.25);
      });
      P.pottedPlant(props, -6.4, 0, -14.2, 1.3, 31);
      P.pottedPlant(props, 6.4, 0, -14.2, 1.3, 32, GC.sky);
      // Miyako Rentacar key board (frame here, art below)
      props.box(1.12, 1.12, 0.06, GC.trim, -7.2, 1.95, fz + 0.03);
      // roll-up door housing
      props.rbox(doorW + 0.8, 0.7, 0.6, 0.1, GC.mint, 0, doorH + 0.4, -d / 2 + 0.5);
      props.box(doorW + 0.6, 0.06, 0.62, GC.mintDeep, 0, doorH + 0.08, -d / 2 + 0.5);
    }

    // ── Lounge (front-right): sofa, rug, cake, presents, radio ──────────────
    {
      P.rug(props, CAKE_TABLE.x, CAKE_TABLE.z + 0.1, 5.6, 3.8, '#e8a07f', GC.cream, '#f6c1a8');
      P.sofa(props, SOFA.x, SOFA.z, 0);
      P.coffeeTable(props, CAKE_TABLE.x, CAKE_TABLE.z);
      this.flamePos = P.cake(props, CAKE_TABLE.x, 0.48, CAKE_TABLE.z);
      props.box(0.22, 0.02, 0.16, GC.cream, CAKE_TABLE.x + 0.6, 0.49, CAKE_TABLE.z + 0.15, 0.3); // napkin
      props.cyl(0.04, 0.03, 0.12, GC.sky, CAKE_TABLE.x - 0.62, 0.54, CAKE_TABLE.z + 0.2, 8); // cup
      P.sideTable(props, RADIO.x, RADIO.z);
      P.floorLamp(props, 13.4, -14.2);
      P.pottedPlant(props, 21.15, 0, -12.6, 1.2, 41);
      props.box(1.86, 2.56, 0.06, GC.trim, SOFA.x, 3.1, -d / 2 + 0.23); // movie poster frame
      PRESENTS.forEach((p, i) => P.presentBody(props, p.x, p.z, p.s, p.h, PRESENT_COLORS[i][0], PRESENT_COLORS[i][2], p.ry));
    }

    // ── Right wall: shelves, plants ─────────────────────────────────────────
    {
      const rx = w / 2 - 0.2;
      props.at(rx, 0, -4.5, -Math.PI / 2, () => {
        P.shelf(props, 3.0, 1.5);
        P.shelf(props, 3.0, 2.55);
        P.helmet(props, -0.9, 1.525, 0.22, -0.2, GC.lilac, GC.cream);
        P.helmet(props, 0.1, 1.525, 0.22, 0.1, '#ff8fb1', GC.cream);
        P.pottedPlant(props, 0.95, 1.525, 0.2, 0.65, 51);
        P.manekiNeko(props, -0.85, 2.575, 0.2, 0);
        props.rbox(0.36, 0.5, 0.26, 0.04, GC.butter, 0, 2.825, 0.2); // trophy-ish block
        props.cyl(0.13, 0.08, 0.2, '#e8b84a', 0, 3.17, 0.2, 8);
        P.pottedPlant(props, 0.9, 2.575, 0.2, 0.6, 52, GC.mint);
      });
      props.at(rx, 0, BACK_SHELF.z, -Math.PI / 2, () => {
        P.shelf(props, BACK_SHELF.w, 1.5);
        P.shelf(props, BACK_SHELF.w, 2.55);
        P.helmet(props, -0.85, 1.525, 0.22, 0.2, GC.butter, GC.ink);
        P.helmet(props, 0.1, 1.525, 0.22, -0.1, GC.mint, GC.cream);
        P.pottedPlant(props, 0.95, 1.525, 0.2, 0.6, 53);
        P.daruma(props, -0.85, 2.575, 0.2, 0.8);
        P.miniTorii(props, 0.1, 2.575, 0.2, 0.9);
        P.pottedPlant(props, 0.95, 2.575, 0.2, 0.6, 54, GC.sky);
      });
      P.tallPlant(props, 21.1, 0.4, 0.95, 9);
      // sign hanging rail on the back wall
      props.box(7.2, 0.14, 0.14, GC.trim, 0, 6.3, d / 2 - 0.27);
      // poster + chalkboard frames on the back wall
      for (const x of [-11.5, -6.5, 6.5]) props.box(1.68, 2.43, 0.06, GC.trim, x, 2.6, d / 2 - 0.23);
      props.box(2.62, 1.42, 0.08, GC.trim, 11.8, 2.4, d / 2 - 0.24);
      props.box(2.5, 0.06, 0.16, GC.trim, 11.8, 1.66, d / 2 - 0.3); // chalk tray
      props.box(0.12, 0.03, 0.03, '#ffffff', 11.2, 1.705, d / 2 - 0.3);
      props.box(0.1, 0.03, 0.03, '#ffb3c6', 11.4, 1.705, d / 2 - 0.3);
    }

    // ── Outside: driveway, lawn, rounded trees, hills ───────────────────────
    {
      const lawn = '#7f9f78';
      out.box(340, 0.08, 216, lawn, 0, -0.05, -15.2 - 108);
      for (const s of [-1, 1]) out.box(148, 0.08, 96, lawn, s * (22.2 + 74), -0.05, -15.2 + 48);
      out.box(44.4, 0.08, 66, lawn, 0, -0.05, 15.2 + 33);
      out.box(12.4, 0.1, 47, '#a99c8b', 0, -0.054, -15.2 - 23.5);
      for (let iz = 0; iz < 23; iz++) for (let ix = 0; ix < 6; ix++) out.floorQuad(1.9, 1.9, (ix + iz) % 2 ? '#cbbfae' : '#c3b6a4', -5 + ix * 2, 0, -16.2 - iz * 2);
      out.box(340, 0.1, 7, '#6e6c7a', 0, -0.045, -66);
      for (let x = -160; x < 160; x += 6) out.floorQuad(2.6, 0.18, '#f2c14e', x, 0.012, -66);
      for (const s of [-1, 1]) out.box(340, 0.14, 0.3, '#d8d2c6', 0, 0.02, -66 + s * 3.6);
      for (let z = -18; z > -60; z -= 2.6) {
        P.bush(out, -7.5, z, 1 + ((z * 7) % 3) * 0.08, Math.round(-z * 3));
        P.bush(out, 7.5, z - 1.3, 1 + ((z * 5) % 3) * 0.08, Math.round(-z * 3) + 1);
      }
      const trees: [number, number, number, 'leaf' | 'sakura' | 'pine'][] = [
        [-12, -24, 1.2, 'leaf'],
        [-18, -34, 1.4, 'leaf'],
        [-11.5, -47, 1.1, 'sakura'],
        [-25, -22, 1.6, 'pine'],
        [-30, -48, 1.5, 'leaf'],
        [-16, -57, 1.3, 'pine'],
        [12, -26, 1.3, 'sakura'],
        [19, -38, 1.5, 'leaf'],
        [11.5, -51, 1.0, 'leaf'],
        [27, -28, 1.7, 'pine'],
        [32, -50, 1.4, 'leaf'],
        [-8, -80, 1.6, 'leaf'],
        [14, -84, 1.8, 'pine'],
        [-30, -90, 2.0, 'leaf'],
        [36, -78, 1.7, 'sakura'],
        [0, -98, 2.2, 'pine'],
        [-29, -6, 1.6, 'leaf'],
        [30, 4, 1.8, 'pine'],
        [-31, 12, 1.5, 'pine'],
        [28, 15, 1.4, 'sakura'],
        [-55, -40, 2.2, 'pine'],
        [58, -36, 2.0, 'leaf'],
      ];
      trees.forEach(([x, z, s, kind], i) => P.roundTree(out, x, z, s, 100 + i * 7, kind));
      P.mailbox(out, 6.9, -56, -0.3);
      P.streetLamp(out, -8.5, -61.5, 0);
      P.streetLamp(out, 8.5, -61.5, Math.PI);
      const hills: [number, number, number, number, string][] = [
        [-90, -170, 60, 30, '#9d8fc2'],
        [-20, -195, 75, 42, '#8f80b8'],
        [60, -175, 65, 34, '#a497c8'],
        [135, -150, 60, 28, '#9d8fc2'],
        [-150, -140, 55, 26, '#a497c8'],
      ];
      hills.forEach(([x, z, r, hh, c], i) => P.hill(out, x, z, r, hh, c, 300 + i));
      out.gball(9, '#fff1d0', -110, 120, -300, 1, 1, 1, 1, 0.75); // moon
    }

    // ── Bake static batches ─────────────────────────────────────────────────
    const shellG = bake(shellB, { castShadow: false, receiveShadow: true, name: 'garage-shell' });
    const propG = bake(propB, { castShadow: true, receiveShadow: true, name: 'garage-props' });
    const outG = bake(outB, { castShadow: false, receiveShadow: true, name: 'garage-outside' });
    const glowG = bake(glowB, { castShadow: false, receiveShadow: false, material: GLOW_MAT, name: 'garage-glow' });
    g.add(shellG, propG, outG, glowG);
    for (const grp of [shellG, propG]) grp.traverse((o) => (o as THREE.Mesh).isMesh && this.occluders.push(o));

    // ── Textured panels ─────────────────────────────────────────────────────
    const addArt = (a: Art) => (this.arts.push(a), a.tex);
    {
      const back = d / 2 - 0.27;
      [
        [-11.5, 0],
        [-6.5, 2],
        [6.5, 1],
      ].forEach(([x, kind]) => {
        const p = panel(addArt(posterArt(kind)), 1.5, 2.25);
        p.position.set(x, 2.6, back);
        p.rotation.y = Math.PI;
        g.add(p);
      });
      const movie = panel(addArt(posterArt(3)), 1.6, 2.4);
      movie.position.set(SOFA.x, 3.1, -d / 2 + 0.27);
      g.add(movie);
      const chalk = panel(addArt(chalkArt()), 2.4, 1.2, true, 0.92);
      chalk.position.set(11.8, 2.4, back - 0.02);
      chalk.rotation.y = Math.PI;
      g.add(chalk);
      const keys = panel(addArt(keyBoardArt()), 1.0, 1.0);
      keys.position.set(-7.2, 1.95, -d / 2 + 0.27);
      g.add(keys);
    }

    // ── The sign: "Dad's Garage — Established 1977" ─────────────────────────
    {
      const sb = newBatcher();
      const sgA = newBatcher();
      const sgB = newBatcher();
      const sk = new Kit(sb, sgA);
      const SW = 6;
      const SH = 3;
      const top = -0.3;
      const cy = top - SH / 2;
      sk.rbox(SW + 0.36, SH + 0.36, 0.12, 0.08, GC.coral, 0, cy, 0.06);
      for (const s of [-1, 1]) {
        sk.rod(new THREE.Vector3(s * 2.4, 0, 0.08), new THREE.Vector3(s * 2.4, top + 0.12, 0.08), 0.02, GC.steelDark);
        sk.torus(0.06, 0.015, GC.steelDark, s * 2.4, 0.02, 0.08, 0, Math.PI / 2, 0, 6);
      }
      // marquee bulbs around the border, alternating between two chase groups
      const pts: [number, number][] = [];
      const step = 0.42;
      for (let x = -SW / 2; x <= SW / 2 + 1e-3; x += step) pts.push([x, cy + SH / 2 + 0.1], [x, cy - SH / 2 - 0.1]);
      for (let y = cy - SH / 2 + step; y < cy + SH / 2 - 1e-3; y += step) pts.push([-SW / 2 - 0.1, y], [SW / 2 + 0.1, y]);
      pts.forEach(([x, y], i) => {
        sk.glowB = i % 2 ? sgB : sgA;
        sk.gball(0.06, '#ffe2a0', x, y, 0.14, 1, 1, 1, 0, 1);
      });
      const matA = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      const matB = matA.clone();
      this.marquee = [matA, matB];
      this.signPivot.add(bake(sb, { castShadow: true, name: 'sign-frame' }), bake(sgA, { castShadow: false, receiveShadow: false, material: matA }), bake(sgB, { castShadow: false, receiveShadow: false, material: matB }));
      const face = panel(addArt(signArt()), SW, SH, true, 0.95);
      face.position.set(0, cy, 0.125);
      this.signPivot.add(face);
      this.signPivot.position.set(0, 6.3, d / 2 - 0.36);
      this.signPivot.rotation.y = Math.PI;
      g.add(this.signPivot);
      const sbox = new THREE.Box3(new THREE.Vector3(-SW / 2 - 0.2, 6.3 + cy - SH / 2 - 0.2, d / 2 - 0.7), new THREE.Vector3(SW / 2 + 0.2, 6.3 + cy + SH / 2 + 0.2, d / 2 - 0.2));
      this.pickables.push({ id: 'sign', label: SIGN_TEXT, box: sbox, fire: () => this.pokeSign() });
    }

    // ── Radio (own group so it can bounce) ──────────────────────────────────
    {
      const rb = newBatcher();
      const rg = newBatcher();
      const rk = new Kit(rb, rg);
      P.radio(rk);
      this.radioGroup.add(bake(rb, { castShadow: true, name: 'radio' }), bake(rg, { castShadow: false, receiveShadow: false, material: GLOW_MAT }));
      this.radioGroup.position.set(RADIO.x, 0.62, RADIO.z);
      this.radioGroup.rotation.y = -0.5;
      g.add(this.radioGroup);
      this.radioPos.set(RADIO.x, 0.82, RADIO.z);
      this.pickables.push({
        id: 'radio',
        label: 'The garage radio',
        box: new THREE.Box3(new THREE.Vector3(RADIO.x - 0.45, 0.6, RADIO.z - 0.45), new THREE.Vector3(RADIO.x + 0.45, 1.25, RADIO.z + 0.45)),
        fire: () => {
          this.radioOn = true;
          this.radioKick = 0;
          this.confetti.burst(new THREE.Vector3(RADIO.x, 1.2, RADIO.z + 0.1), 8, 0.55);
        },
      });
    }

    // ── Cake candles (flicker; blown out when clicked) ──────────────────────
    {
      const fg = new THREE.ConeGeometry(0.03, 0.1, 6);
      fg.translate(0, 0.05, 0);
      this.flames = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.6), toneMapped: false }), this.flamePos.length);
      this.flames.frustumCulled = false;
      g.add(this.flames);
      this.pickables.push({
        id: 'cake',
        label: 'Happy 49th birthday, Dad — make a wish!',
        box: new THREE.Box3(new THREE.Vector3(CAKE_TABLE.x - 0.46, 0.45, CAKE_TABLE.z - 0.46), new THREE.Vector3(CAKE_TABLE.x + 0.46, 1.15, CAKE_TABLE.z + 0.46)),
        fire: () => {
          this.cakeT = 0;
          this.confetti.burst(new THREE.Vector3(CAKE_TABLE.x, 1.1, CAKE_TABLE.z), 40, 1.1);
        },
      });
    }

    // ── Presents (lids pop + confetti) ──────────────────────────────────────
    {
      const defs: PresentDef[] = PRESENTS.map((p, i) => ({ ...p, body: PRESENT_COLORS[i][0], lid: PRESENT_COLORS[i][1], ribbon: PRESENT_COLORS[i][2] }));
      this.lids = new PresentLids(defs);
      g.add(this.lids.group);
      defs.forEach((_, i) =>
        this.pickables.push({
          id: `present:${i}`,
          label: PRESENT_LABELS[i % PRESENT_LABELS.length],
          box: this.lids.box(i),
          fire: () => {
            this.lids.pop(i);
            this.confetti.burst(this.lids.top(i), 30, 1);
          },
        }),
      );
    }

    // ── Balloons: two clusters in the lounge, one in each back corner ───────
    {
      const cols = ['#ff8fb1', '#7ec8ff', '#ffd866', '#8ee6c4', '#c7b3e6', '#ffb07a'];
      const defs: BalloonDef[] = [];
      const cluster = (ax: number, ay: number, az: number, n: number, seed: number) => {
        const r = seeded(seed);
        const anchor = new THREE.Vector3(ax, ay, az);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + r();
          const spread = 0.35 + r() * 0.2;
          defs.push({ anchor, top: new THREE.Vector3(ax + Math.cos(a) * spread, ay + 1.8 + r() * 0.9, az + Math.sin(a) * spread * 0.7 + 0.15), color: cols[(i + seed) % cols.length] });
        }
      };
      cluster(SOFA.x - 1.72, 0.83, SOFA.z + 0.05, 4, 1);
      cluster(SOFA.x + 1.72, 0.83, SOFA.z + 0.05, 3, 2);
      cluster(-BALLOON_CORNER.x, 0.18, BALLOON_CORNER.z, 5, 3);
      cluster(BALLOON_CORNER.x, 0.18, BALLOON_CORNER.z, 5, 4);
      this.balloons = new Balloons(defs);
      g.add(this.balloons.group);
      // weights for the floor clusters
      const wg = mergePainted([painted(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 8), GC.butter, mtx(0, 0.09, 0)), painted(new THREE.IcosahedronGeometry(0.06, 0), GC.coral, mtx(0, 0.2, 0))]);
      for (const s of [-1, 1]) {
        const wm = new THREE.Mesh(wg, VC_MAT);
        wm.position.set(s * BALLOON_CORNER.x, 0, BALLOON_CORNER.z);
        wm.castShadow = true;
        g.add(wm);
      }
    }

    // ── Maneki-neko waving paw (on the Japanese corner cabinet) ─────────────
    {
      const pg = mergePainted([painted(new THREE.CylinderGeometry(0.035, 0.04, 0.15, 6), GC.cream, mtx(0, 0.075, 0)), painted(new THREE.IcosahedronGeometry(0.055, 0), GC.cream, mtx(0, 0.17, 0)), painted(new THREE.IcosahedronGeometry(0.022, 0), '#ff9fb2', mtx(0, 0.17, 0.045))]);
      const pm = new THREE.Mesh(pg, VC_MAT);
      pm.castShadow = true;
      this.paw.add(pm);
      // neko at (-15.8, 0.97, fz+0.3) rotated 0.15: left shoulder in its frame
      const nx = -15.8;
      const nz = -d / 2 + 0.2 + 0.3;
      const ry = 0.15;
      const lx = -0.13;
      const lz = 0.05;
      this.paw.position.set(nx + lx * Math.cos(ry) + lz * Math.sin(ry), 0.97 + 0.33, nz - lx * Math.sin(ry) + lz * Math.cos(ry));
      this.paw.rotation.y = ry;
      g.add(this.paw);
    }

    // ── Unlockable decorations (each its own small group) ───────────────────
    this.buildDecorations(props);

    // ── Roll-up door ────────────────────────────────────────────────────────
    {
      const parts: THREE.BufferGeometry[] = [];
      const n = 12;
      const sh = doorH / n;
      for (let i = 0; i < n; i++) {
        const y = -doorH / 2 + sh * (i + 0.5);
        parts.push(painted(new THREE.BoxGeometry(doorW, sh * 0.92, 0.08), i % 2 ? '#f3dfb6' : '#ecd3a5', mtx(0, y, 0)));
        parts.push(painted(new THREE.BoxGeometry(doorW, sh * 0.08, 0.06), '#d4b98c', mtx(0, y + sh * 0.5, 0)));
        if (i === 8) for (let k = 0; k < 6; k++) parts.push(painted(new THREE.BoxGeometry(1.1, sh * 0.55, 0.1), '#ffcf9e', mtx(-3.75 + k * 1.5, y, 0)));
      }
      parts.push(painted(new THREE.BoxGeometry(doorW, 0.1, 0.12), GC.rubber, mtx(0, -doorH / 2 + 0.05, 0)));
      parts.push(painted(new THREE.BoxGeometry(0.6, 0.08, 0.16), GC.steelDark, mtx(0, -doorH / 2 + 0.55, 0)));
      this.door = new THREE.Mesh(mergePainted(parts), VC_MAT);
      this.door.position.set(0, doorH / 2, -d / 2);
      this.door.receiveShadow = true;
      g.add(this.door);
    }

    // ── Sky: low-poly gradient dome (vertex colours, unlit) ─────────────────
    {
      const sky = new THREE.SphereGeometry(380, 20, 12);
      const pos = sky.attributes.position as THREE.BufferAttribute;
      const cols = new Float32Array(pos.count * 3);
      const stops: [number, THREE.Color][] = [
        [-0.2, new THREE.Color('#f0b49a')],
        [0.0, new THREE.Color('#ffcd9c')],
        [0.12, new THREE.Color('#f7a8b4')],
        [0.35, new THREE.Color('#a796d6')],
        [1.0, new THREE.Color('#56609f')],
      ];
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 380;
        let k = 0;
        while (k < stops.length - 2 && y > stops[k + 1][0]) k++;
        const [y0, c0] = stops[k];
        const [y1, c1] = stops[k + 1];
        c.copy(c0).lerp(c1, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
        cols.set([c.r, c.g, c.b], i * 3);
      }
      sky.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const dome = new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
      dome.position.set(0, 0, -40);
      dome.renderOrder = -1;
      dome.frustumCulled = false;
      g.add(dome);
    }

    redrawWhenFontsLoad(this.arts);

    // ── Riding area: inside the garage + driveway (unchanged) ───────────────
    this.exitZ = -d / 2 - 32;
    this.staticObstacles = FLOOR.filter((f) => f.solid).map((f) => ({ x: f.x, z: f.z, r: f.r }));
    this.ground = new FlatGround(
      [
        { minX: -w / 2 + 1.5, maxX: w / 2 - 1.5, minZ: -d / 2 + 1.2, maxZ: d / 2 - 1.5 },
        { minX: -doorW / 2 + 0.8, maxX: doorW / 2 - 0.8, minZ: -d / 2 - 40, maxZ: -d / 2 + 1.5 },
      ],
      [...this.staticObstacles],
    );
    this.update(0);
  }

  private buildDecorations(base: Kit) {
    const { w, d } = GARAGE;
    const g = this.group;
    const make = (name: string, fn: (k: Kit) => void, extra?: (grp: THREE.Group) => void) => {
      const sb = newBatcher();
      const gb = newBatcher();
      base.into(sb, gb, () => fn(base));
      const grp = new THREE.Group();
      grp.name = `deco-${name}`;
      if (sb.size) grp.add(bake(sb, { castShadow: false, receiveShadow: true }));
      if (gb.size) grp.add(bake(gb, { castShadow: false, receiveShadow: false, material: GLOW_MAT }));
      extra?.(grp);
      g.add(grp);
      this.decorations[name] = grp;
    };

    // string lights: scalloped along the back wall and high on the side walls
    make('lights', (k) => {
      const warm = ['#ffe2a0', '#ffc9a8', '#ffd0dc', '#d8f5e6'];
      let n = 0;
      const run = (a: THREE.Vector3, b: THREE.Vector3, sag: number) => {
        const len = a.distanceTo(b);
        const steps = Math.max(2, Math.round(len / 0.42));
        let prev = a.clone();
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const p = a.clone().lerp(b, u);
          p.y -= Math.sin(Math.PI * u) * sag;
          if (i > 0) k.rod(prev, p, 0.008, GC.ink);
          k.gball(0.055, warm[n++ % warm.length], p.x, p.y - 0.06, p.z, 1, 1.3, 1, 0, 1);
          prev = p;
        }
      };
      const y = 7.9;
      for (let i = 0; i < 4; i++) run(new THREE.Vector3(-21 + i * 10.5, y, d / 2 - 0.35), new THREE.Vector3(-21 + (i + 1) * 10.5, y, d / 2 - 0.35), 0.55);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) run(new THREE.Vector3(s * (w / 2 - 0.35), y, -14 + i * 9.33), new THREE.Vector3(s * (w / 2 - 0.35), y, -14 + (i + 1) * 9.33), 0.5);
    });

    // banner over the door (inside) + bunting along the front wall
    make(
      'banner',
      (k) => {
        const cols = ['#ff8fb1', '#7ec8ff', '#ffd866', '#8ee6c4', '#c7b3e6'];
        let n = 0;
        for (let i = 0; i < 4; i++) {
          const x0 = -20.5 + i * 10.25;
          const steps = 16;
          let prev: THREE.Vector3 | null = null;
          for (let j = 0; j <= steps; j++) {
            const u = j / steps;
            const p = new THREE.Vector3(x0 + u * 10.25, 8.4 - Math.sin(Math.PI * u) * 0.7, -d / 2 + 0.32);
            if (prev) k.rod(prev, p, 0.008, GC.ink);
            if (j > 0 && j < steps) k.geom(new THREE.CircleGeometry(0.2, 3), cols[n++ % cols.length], mtx(p.x, p.y - 0.17, p.z, 0, 1.35, 1, 1, 0, -Math.PI / 2));
            prev = p;
          }
        }
        k.box(6.0, 0.08, 0.08, GC.trim, 0, 7.95, -d / 2 + 0.26);
      },
      (grp) => {
        const a = bannerArt();
        this.arts.push(a);
        const b = panel(a.tex, 5.6, 1.4);
        b.position.set(0, 7.3, -d / 2 + 0.24);
        grp.add(b);
      },
    );

    // big red celebration lanterns flanking the door
    make('lantern', (k) => {
      for (const s of [-1, 1]) {
        const x = s * 6.7;
        k.box(0.08, 0.08, 0.7, GC.ink, x, 5.4, -d / 2 + 0.55);
        P.chochin(k, x, 4.55, -d / 2 + 0.85, 0.4, '#ff7a63', '#ffd7a0', 5.4);
      }
    });

    // neon "49" on the right wall
    make(
      'neon49',
      (k) => {
        k.rbox(2.7, 2.7, 0.1, 0.06, GC.ink, w / 2 - 0.25, 4.4, 2.3, Math.PI / 2);
      },
      (grp) => {
        const a = neon49Art();
        this.arts.push(a);
        const p = panel(a.tex, 2.5, 2.5, true, 1.35);
        p.position.set(w / 2 - 0.31, 4.4, 2.3);
        p.rotation.y = -Math.PI / 2;
        grp.add(p);
      },
    );

    // 京都 scroll + mini pagoda in the Japanese corner
    make(
      'kyoto',
      (k) => {
        P.pagoda(k, -11.4, -14.1, 1.0);
        for (const y of [4.12, 1.78]) k.cyl(0.035, 0.035, 0.95, GC.woodDark, -14.6, y, -d / 2 + 0.27, 6, 0, 0, Math.PI / 2);
        k.rod(new THREE.Vector3(-14.9, 4.14, -d / 2 + 0.25), new THREE.Vector3(-14.6, 4.5, -d / 2 + 0.22), 0.006, GC.ink);
        k.rod(new THREE.Vector3(-14.3, 4.14, -d / 2 + 0.25), new THREE.Vector3(-14.6, 4.5, -d / 2 + 0.22), 0.006, GC.ink);
      },
      (grp) => {
        const a = scrollArt();
        this.arts.push(a);
        const p = panel(a.tex, 0.78, 2.3);
        p.position.set(-14.6, 2.95, -d / 2 + 0.25);
        grp.add(p);
      },
    );
  }

  // ── Public API ────────────────────────────────────────────────────────────
  setObstacles(positions: THREE.Vector3[]) {
    this.ground.obstacles = [...this.staticObstacles, ...positions.map((p) => ({ x: p.x, z: p.z, r: 1.6 }))];
  }

  setDecorations(unlocked: Set<string>) {
    for (const [k, o] of Object.entries(this.decorations)) {
      o.visible = k === 'lights' || k === 'banner' || unlocked.has(k);
    }
  }

  /**
   * What did the click hit? Call `raycaster.setFromCamera(...)` first.
   * Plays the item's little animation and returns its id + a toast label.
   * Returns null when nothing interactive was hit or it is hidden behind
   * furniture/walls.
   */
  pick(raycaster: THREE.Raycaster): GaragePick | null {
    if (!this.group.parent) return null;
    this.group.updateMatrixWorld();
    const ray = raycaster.ray.clone().applyMatrix4(new THREE.Matrix4().copy(this.group.matrixWorld).invert());
    const hitPt = new THREE.Vector3();
    let bestD = Infinity;
    let best: { id: string; label: string; fire: () => void } | null = null;
    for (const p of this.pickables) {
      if (p.enabled && !p.enabled()) continue;
      if (!ray.intersectBox(p.box, hitPt)) continue;
      const dd = hitPt.distanceTo(ray.origin);
      if (dd < bestD) {
        bestD = dd;
        best = p;
      }
    }
    const bh = this.balloons.hit(ray);
    if (bh.i >= 0 && bh.d < bestD) {
      bestD = bh.d;
      const i = bh.i;
      best = { id: 'balloon', label: 'Boing! A birthday balloon', fire: () => this.balloons.poke(i) };
    }
    if (!best) return null;
    // occlusion by walls / furniture
    const hits = raycaster.intersectObjects(this.occluders, false);
    if (hits.length && hits[0].distance + 0.3 < bestD) return null;
    best.fire();
    return { id: best.id, label: best.label };
  }

  private pokeSign() {
    this.signVel += 0.9;
    this.signFlash = 2.2;
    this.confetti.burst(new THREE.Vector3(0, 6.2, GARAGE.d / 2 - 1.0), 26, 0.8);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    // worlds may have dimmed the shared glow material; the garage wants it full
    GLOW_MAT.color.setScalar(1);

    // roll-up door
    this.doorOpen += (this.doorTarget - this.doorOpen) * Math.min(1, dt * 1.2);
    const o = this.doorOpen;
    this.door.scale.y = Math.max(0.02, 1 - o);
    this.door.position.y = GARAGE.doorH - (GARAGE.doorH * (1 - o)) / 2;

    this.balloons.update(dt, t);
    this.confetti.update(dt, t);
    this.lids.update(dt);

    // candle flames
    if (this.cakeT >= 0) {
      this.cakeT += dt;
      if (this.cakeT > 3.4) this.cakeT = -1;
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let lit = 1;
    if (this.cakeT >= 0) lit = this.cakeT < 0.18 ? 1 - this.cakeT / 0.18 : this.cakeT < 2.6 ? 0 : Math.min(1, (this.cakeT - 2.6) / 0.6);
    this.flamePos.forEach((p, i) => {
      const f = 1 + 0.18 * Math.sin(t * 17 + i * 2.1) + 0.08 * Math.sin(t * 31 + i);
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.08 * Math.sin(t * 5 + i));
      m.compose(p, q, s.set(lit * (1 - 0.1 * (f - 1)), lit * f, lit * (1 - 0.1 * (f - 1))));
      this.flames.setMatrixAt(i, m);
    });
    this.flames.instanceMatrix.needsUpdate = true;

    // radio: bounce when clicked, gentle thump once it's playing
    let rs = 1;
    if (this.radioKick >= 0) {
      this.radioKick += dt;
      rs += 0.16 * Math.exp(-this.radioKick * 5) * Math.sin(this.radioKick * 22);
      if (this.radioKick > 1.5) this.radioKick = -1;
    }
    if (this.radioOn) rs += 0.022 * Math.max(0, Math.sin(t * 9.4));
    this.radioGroup.scale.set(1 / Math.sqrt(rs), rs, 1 / Math.sqrt(rs));

    // sign: damped swing on its chains + marquee chase
    this.signVel += (-this.signSwing * 9 - this.signVel * 1.6) * dt;
    this.signSwing += this.signVel * dt * 0.12;
    this.signPivot.rotation.z = this.signSwing;
    this.signFlash = Math.max(0, this.signFlash - dt);
    const speed = this.signFlash > 0 ? 14 : 3;
    const a = 0.55 + 0.45 * Math.sin(t * speed);
    this.marquee[0].color.setScalar(a);
    this.marquee[1].color.setScalar(1.1 - a);

    // maneki-neko waves, noren breathes
    this.paw.rotation.z = -0.35 + 0.4 * Math.sin(t * 3.2);
    this.noren.rotation.x = 0.05 * Math.sin(t * 0.8);
  }

  get doorIsOpen() {
    return this.doorOpen > 0.85;
  }
}
