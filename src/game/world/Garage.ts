// The dream garage: polished concrete, bays of bikes, workshop, lounge,
// neon signage, a radio, birthday decorations and an animated roll-up door
// that opens onto an evening driveway.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { concreteTexture, signTexture, woodTexture, roadTexture } from './textures';
import { FlatGround } from './Track';
import { forest } from './props';
import { seeded } from './worlds/common';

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

export class Garage {
  group = new THREE.Group();
  bays: BaySlot[] = [];
  door: THREE.Mesh;
  doorOpen = 0;
  doorTarget = 0;
  ground: FlatGround;
  radioPos = new THREE.Vector3(14, 1.2, 11);
  rideSpawn = { pos: new THREE.Vector3(0, 0, -6), heading: Math.PI };
  exitZ: number;
  decorations: Record<string, THREE.Object3D> = {};
  private neon: THREE.MeshBasicMaterial[] = [];
  private t = 0;

  constructor() {
    RectAreaLightUniformsLib.init();
    const { w, d, h, doorW, doorH } = GARAGE;
    const g = this.group;
    const floorTex = concreteTexture(true).clone();
    floorTex.needsUpdate = true;
    floorTex.repeat.set(w / 8, d / 8);
    const floorMat = new THREE.MeshPhysicalMaterial({ map: floorTex, roughness: 0.32, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.3, color: '#7a7a7c' });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    // walls: dark brick-ish panels, door opening on -Z wall
    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e1d1c', roughness: 0.85 });
    const panelMat = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.6, metalness: 0.2 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), wallMat);
    back.position.set(0, h / 2, d / 2);
    g.add(back);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, d), wallMat);
      side.position.set((s * w) / 2, h / 2, 0);
      g.add(side);
      const front = new THREE.Mesh(new THREE.BoxGeometry((w - doorW) / 2, h, 0.4), wallMat);
      front.position.set(s * (doorW / 2 + (w - doorW) / 4), h / 2, -d / 2);
      g.add(front);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, h - doorH, 0.4), wallMat);
    lintel.position.set(0, doorH + (h - doorH) / 2, -d / 2);
    g.add(lintel);
    // wood slat feature wall behind the lounge
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.6, color: '#b08060' });
    for (let i = 0; i < 26; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, h - 1, 0.12), wood);
      slat.position.set(6 + i * 0.5, (h - 1) / 2 + 0.5, d / 2 - 0.3);
      g.add(slat);
    }
    // ceiling with beams
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9, side: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = h;
    g.add(ceil);
    const beamMat = new THREE.MeshStandardMaterial({ color: '#2b2b2d', metalness: 0.7, roughness: 0.4 });
    for (let i = -2; i <= 2; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.3), beamMat);
      beam.position.set(0, h - 0.4, i * 6);
      g.add(beam);
    }

    // industrial pendant lights (emissive) + real lights
    const lampMat = new THREE.MeshBasicMaterial({ color: '#d9c7a8', toneMapped: false });
    const shadeMat = new THREE.MeshStandardMaterial({ color: '#1a1a1a', metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide });
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        const x = ix * 8;
        const z = iz * 8;
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2), shadeMat);
        cord.position.set(x, h - 1, z);
        g.add(cord);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 20, 1, true), shadeMat);
        shade.position.set(x, h - 2.1, z);
        g.add(shade);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), lampMat);
        bulb.position.set(x, h - 2.3, z);
        g.add(bulb);
      }
    }
    const amb = new THREE.HemisphereLight('#e8ecf2', '#2a2420', 0.45);
    g.add(amb);
    const key = new THREE.SpotLight('#fff0dc', 180, 40, 0.75, 0.6, 1.6);
    key.position.set(0, h - 0.6, 2);
    key.target.position.set(0, 0, 2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    g.add(key, key.target);
    // long soft strip lights over the bays
    for (const z of [-7, 9]) {
      const rect = new THREE.RectAreaLight('#ffe8cc', 3, 30, 1.2);
      rect.position.set(0, h - 0.7, z);
      rect.lookAt(0, 0, z);
      g.add(rect);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(30, 0.08, 1.2), lampMat);
      strip.position.set(0, h - 0.66, z);
      g.add(strip);
    }
    // warm accent from the lounge
    const lounge = new THREE.PointLight('#ff9e4a', 30, 18, 1.8);
    lounge.position.set(14, 3, 10);
    g.add(lounge);

    // ── Bays: bikes face the centre aisle ──
    const bayX = [-15, -9, -3, 3, 9, 15];
    bayX.forEach((x, i) => {
      // back row facing -Z (toward door) but slightly angled
      const pos = new THREE.Vector3(x, 0, 8);
      this.bays.push({ pos, heading: Math.PI + (i - 2.5) * 0.06, camPos: new THREE.Vector3(x + 2.8, 1.6, 3.2) });
    });
    [-15, -9, 9].forEach((x) => {
      this.bays.push({ pos: new THREE.Vector3(x, 0, -7), heading: 0.0, camPos: new THREE.Vector3(x - 2.8, 1.6, -2.2) });
    });
    // bay platforms with glowing edges
    const platMat = new THREE.MeshPhysicalMaterial({ color: '#0f0f10', roughness: 0.25, metalness: 0.4, clearcoat: 1 });
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#e8a33d', toneMapped: false });
    this.bays.forEach((b, i) => {
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.3, 0.12, 48), platMat);
      plat.position.copy(b.pos).setY(0.06);
      plat.receiveShadow = true;
      g.add(plat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.025, 6, 64), edgeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(b.pos).setY(0.12);
      g.add(ring);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: signTexture(`BAY 0${i + 1}`, '#e8a33d'), transparent: true, toneMapped: false }));
      label.rotation.x = -Math.PI / 2;
      label.position.copy(b.pos).add(new THREE.Vector3(0, 0.13, b.pos.z > 0 ? -2.6 : 2.6));
      if (b.pos.z < 0) label.rotation.z = Math.PI;
      g.add(label);
    });

    // ── Neon signage ──
    const neon = (text: string, color: string, w2: number, h2: number, pos: THREE.Vector3, ry = 0) => {
      const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, color, 'rgba(0,0,0,0)', false, '"Barlow Condensed", "Noto Sans JP", sans-serif'), transparent: true, toneMapped: false });
      this.neon.push(mat);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w2, h2), mat);
      m.position.copy(pos);
      m.rotation.y = ry;
      g.add(m);
      return m;
    };
    neon('HARLEY BIRTHDAY', '#ff9b3d', 12, 3, new THREE.Vector3(-8, 6.4, d / 2 - 0.25), Math.PI);
    neon('49 YEARS · ENDLESS ROADS', '#ffd9a0', 9, 1.6, new THREE.Vector3(-8, 4.6, d / 2 - 0.25), Math.PI);
    neon('京都 · OBAKU', '#ff3d5a', 6, 1.5, new THREE.Vector3(-w / 2 + 0.25, 6, 0), Math.PI / 2);
    neon('SABAIII DA NEEEE', '#33e1ff', 8, 1.6, new THREE.Vector3(w / 2 - 0.25, 6.5, -2), -Math.PI / 2);

    // ── Workshop wall (left): tool board, bench, lift, cabinets ──
    {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, 8), new THREE.MeshStandardMaterial({ color: '#3a3a3c', roughness: 0.7 }));
      board.position.set(-w / 2 + 0.3, 3, -6);
      g.add(board);
      const toolMat = new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 1, roughness: 0.25 });
      const redMat = new THREE.MeshStandardMaterial({ color: '#a11c1c', metalness: 0.3, roughness: 0.4 });
      const rnd = seeded(3);
      for (let i = 0; i < 40; i++) {
        const tool = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3 + rnd() * 0.5, 0.06 + rnd() * 0.1), i % 5 === 0 ? redMat : toolMat);
        tool.position.set(-w / 2 + 0.38, 2 + (i % 4) * 0.6, -9.5 + Math.floor(i / 4) * 0.75);
        g.add(tool);
      }
      const cab = new THREE.Mesh(new RoundedBoxGeometry(1, 1.1, 5, 2, 0.04), redMat);
      cab.position.set(-w / 2 + 0.8, 0.55, -6);
      cab.castShadow = true;
      g.add(cab);
      for (let i = 0; i < 6; i++) {
        const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 4.6), toolMat);
        drawer.position.set(-w / 2 + 1.31, 0.2 + i * 0.16, -6);
        g.add(drawer);
      }
      // motorcycle lift in the maintenance area
      const lift = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 3.4, 2, 0.05), new THREE.MeshStandardMaterial({ color: '#2a2a2c', metalness: 0.6, roughness: 0.4 }));
      lift.position.set(-w / 2 + 4.5, 0.25, -12);
      lift.castShadow = true;
      g.add(lift);
      // tyre stack
      for (let i = 0; i < 4; i++) {
        const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.1, 10, 24), new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 }));
        tyre.rotation.x = Math.PI / 2;
        tyre.position.set(-w / 2 + 1.2, 0.12 + i * 0.2, -12.5);
        g.add(tyre);
      }
      // helmets on a shelf
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 4), wood);
      shelf.position.set(-w / 2 + 0.4, 2.2, 6);
      g.add(shelf);
      ['#111', '#8c1218', '#c9a227', '#e9e6df'].forEach((c, i) => {
        const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshPhysicalMaterial({ color: c, clearcoat: 1, roughness: 0.2 }));
        helm.position.set(-w / 2 + 0.4, 2.25, 4.6 + i * 0.9);
        g.add(helm);
      });
      // leather jacket hanging
      const jacket = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.8, 0.6, 2, 0.06), new THREE.MeshStandardMaterial({ color: '#17120e', roughness: 0.6 }));
      jacket.position.set(-w / 2 + 0.35, 1.5, 9.5);
      g.add(jacket);
    }

    // ── Lounge (back right): leather sofa, rug, coffee table, radio, TV ──
    {
      const leather = new THREE.MeshStandardMaterial({ color: '#5a2e1a', roughness: 0.45 });
      const sofa = new THREE.Group();
      const seat = new THREE.Mesh(new RoundedBoxGeometry(4, 0.5, 1.1, 3, 0.15), leather);
      seat.position.y = 0.45;
      sofa.add(seat);
      const backr = new THREE.Mesh(new RoundedBoxGeometry(4, 0.9, 0.3, 3, 0.12), leather);
      backr.position.set(0, 0.9, 0.45);
      sofa.add(backr);
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.7, 1.1, 3, 0.1), leather);
        arm.position.set(s * 2, 0.6, 0);
        sofa.add(arm);
      }
      sofa.position.set(14, 0, 12.6);
      sofa.rotation.y = Math.PI;
      sofa.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      g.add(sofa);
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshStandardMaterial({ color: '#3a2418', roughness: 1 }));
      rug.rotation.x = -Math.PI / 2;
      rug.position.set(14, 0.01, 10.6);
      g.add(rug);
      const table = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.4, 0.9, 2, 0.05), wood);
      table.position.set(14, 0.2, 10.4);
      g.add(table);
      // retro radio (interactive: garage radio)
      const radio = new THREE.Group();
      const rb = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.4, 0.3, 3, 0.06), new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 0.5 }));
      radio.add(rb);
      const grill = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshStandardMaterial({ color: '#d8c49a', roughness: 0.8 }));
      grill.position.set(-0.15, 0, 0.152);
      radio.add(grill);
      const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.1), new THREE.MeshBasicMaterial({ color: '#ffb35a', toneMapped: false }));
      dial.position.set(0.17, 0.05, 0.152);
      radio.add(dial);
      radio.position.set(14.4, 0.6, 10.4);
      radio.rotation.y = Math.PI;
      g.add(radio);
      this.radioPos.copy(radio.position);
      // TV for movie nights (Dad loves movies)
      const tv = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.08), new THREE.MeshStandardMaterial({ color: '#050505', roughness: 0.2, metalness: 0.5 }));
      tv.position.set(w / 2 - 0.3, 2.4, 10);
      tv.rotation.y = -Math.PI / 2;
      g.add(tv);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.65), new THREE.MeshBasicMaterial({ map: signTexture('今夜の映画 · MOVIE NIGHT', '#ffe2a8', '#101a2a'), toneMapped: false }));
      screen.position.set(w / 2 - 0.36, 2.4, 10);
      screen.rotation.y = -Math.PI / 2;
      g.add(screen);
      // popcorn bucket
      const pop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.3, 16), new THREE.MeshStandardMaterial({ color: '#c0392b' }));
      pop.position.set(13.4, 0.55, 10.4);
      g.add(pop);
    }

    // ── Wall accessories on the right wall ──
    {
      const chrome = new THREE.MeshStandardMaterial({ color: '#e6e8ea', metalness: 1, roughness: 0.06 });
      for (let i = 0; i < 3; i++) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.4, 16), chrome);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(w / 2 - 0.3, 2 + i * 0.5, -10);
        g.add(pipe);
      }
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 10, 40), chrome);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(w / 2 - 0.3, 3, -7);
      g.add(rim);
      // framed Tokyo-trip poster (a road, not a memory)
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.8), new THREE.MeshStandardMaterial({ map: signTexture('TOKYO', '#ff3d7f', '#0c1424', true), roughness: 0.6 }));
      poster.position.set(w / 2 - 0.25, 3.4, -4);
      poster.rotation.y = -Math.PI / 2;
      g.add(poster);
    }

    // ── Tasteful birthday decorations (some unlock with achievements) ──
    {
      const deco = new THREE.Group();
      const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd68a', toneMapped: false });
      for (let k = 0; k < 80; k++) {
        const t2 = k / 79;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), bulbMat);
        b.position.set(-w / 2 + 2 + t2 * (w - 4), h - 1.2 - Math.sin((t2 * 4) % 1 * Math.PI) * 0.6, d / 2 - 0.6);
        deco.add(b);
      }
      g.add(deco);
      this.decorations.lights = deco;
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.2), new THREE.MeshStandardMaterial({ map: signTexture('HAPPY 49th, DAD', '#2a1a08', '#e8c27a'), side: THREE.DoubleSide }));
      banner.position.set(10, 6.6, d / 2 - 0.3);
      banner.rotation.y = Math.PI;
      g.add(banner);
      this.decorations.banner = banner;
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshStandardMaterial({ color: '#f3e3c4', emissive: new THREE.Color('#ff8a2a'), emissiveIntensity: 2 }));
      lantern.scale.y = 1.35;
      lantern.position.set(-18, 5, 12);
      g.add(lantern);
      this.decorations.lantern = lantern;
      const neon49 = neon('49', '#ffd23f', 3, 3, new THREE.Vector3(w / 2 - 0.25, 4, 4), -Math.PI / 2);
      this.decorations.neon49 = neon49;
      const kyoto = neon('京都', '#ff6a3d', 2, 4, new THREE.Vector3(-w / 2 + 0.25, 4, 10), Math.PI / 2);
      this.decorations.kyoto = kyoto;
    }

    // ── Roll-up door ──
    const doorTex = signTexture('', '#000', '#2b2b2d');
    void doorTex;
    const doorCanvas = document.createElement('canvas');
    doorCanvas.width = 64;
    doorCanvas.height = 512;
    const dctx = doorCanvas.getContext('2d')!;
    for (let y = 0; y < 512; y += 16) {
      dctx.fillStyle = y % 32 ? '#3a3b3e' : '#323336';
      dctx.fillRect(0, y, 64, 16);
      dctx.fillStyle = '#26272a';
      dctx.fillRect(0, y + 14, 64, 2);
    }
    const dTex = new THREE.CanvasTexture(doorCanvas);
    dTex.colorSpace = THREE.SRGBColorSpace;
    this.door = new THREE.Mesh(new THREE.PlaneGeometry(doorW, doorH), new THREE.MeshStandardMaterial({ map: dTex, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }));
    this.door.position.set(0, doorH / 2, -d / 2 + 0.05);
    g.add(this.door);

    // ── Outside: driveway, lawn, trees, dusk sky glow ──
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(doorW + 2, 40), new THREE.MeshStandardMaterial({ map: roadTexture('country'), roughness: 0.8 }));
    drive.rotation.x = -Math.PI / 2;
    drive.position.set(0, 0.01, -d / 2 - 20);
    drive.receiveShadow = true;
    g.add(drive);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(300, 200), new THREE.MeshStandardMaterial({ color: '#2f4426', roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, -0.02, -d / 2 - 100);
    g.add(lawn);
    const rnd = seeded(77);
    const tp: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < 70; i++) {
      const x = (rnd() - 0.5) * 220;
      const z = -d / 2 - 12 - rnd() * 140;
      if (Math.abs(x) < 10) continue;
      tp.push({ x, y: 0, z });
    }
    g.add(forest('maple', tp.slice(0, 25), rnd));
    g.add(forest('cedar', tp.slice(25), rnd));
    const outsideLight = new THREE.DirectionalLight('#ff9b5a', 1.6);
    outsideLight.position.set(-40, 30, -120);
    g.add(outsideLight);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {},
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader:
          'varying vec3 vP; void main(){ float h = vP.y; vec3 top = vec3(0.07,0.09,0.18); vec3 mid = vec3(0.85,0.42,0.22); vec3 low = vec3(1.0,0.72,0.42); vec3 c = mix(low, mid, smoothstep(0.0,0.18,h)); c = mix(c, top, smoothstep(0.15,0.6,h)); gl_FragColor = vec4(c*0.32,1.0); }',
      }),
    );
    g.add(skyDome);

    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.castShadow) m.receiveShadow = true;
    });

    // Riding area: inside the garage + driveway
    this.exitZ = -d / 2 - 32;
    this.ground = new FlatGround(
      [
        { minX: -w / 2 + 1.5, maxX: w / 2 - 1.5, minZ: -d / 2 + 1.2, maxZ: d / 2 - 1.5 },
        { minX: -doorW / 2 + 0.8, maxX: doorW / 2 - 0.8, minZ: -d / 2 - 40, maxZ: -d / 2 + 1.5 },
      ],
      [],
    );
  }

  setObstacles(positions: THREE.Vector3[]) {
    this.ground.obstacles = positions.map((p) => ({ x: p.x, z: p.z, r: 1.6 }));
  }

  setDecorations(unlocked: Set<string>) {
    for (const [k, o] of Object.entries(this.decorations)) {
      o.visible = k === 'lights' || k === 'banner' || unlocked.has(k);
    }
  }

  update(dt: number) {
    this.t += dt;
    this.doorOpen += (this.doorTarget - this.doorOpen) * Math.min(1, dt * 1.2);
    const o = this.doorOpen;
    this.door.scale.y = Math.max(0.02, 1 - o);
    this.door.position.y = GARAGE.doorH - (GARAGE.doorH * (1 - o)) / 2;
    this.neon.forEach((m, i) => {
      const flick = Math.sin(this.t * 13 + i * 2) > 0.985 ? 0.55 : 1;
      m.opacity = flick;
    });
  }

  get doorIsOpen() {
    return this.doorOpen > 0.85;
  }
}
