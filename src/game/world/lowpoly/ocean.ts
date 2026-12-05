// Cheap faceted low-poly ocean: a small wave grid that follows the camera
// (snapped to its cell size, so it never swims) displaced in a tiny vertex
// shader injected into a flat-shaded Lambert material, plus a flat far disk
// for the horizon. Opaque, no shadows cast, one uniform update per frame.
import * as THREE from 'three';

const uTime = { value: 0 };
const mats = new Map<string, THREE.MeshLambertMaterial>();
const farMats = new Map<string, THREE.MeshLambertMaterial>();

function waveMaterial(color: string, half: number, amp: number) {
  const key = `${color}|${half}|${amp}`;
  let m = mats.get(key);
  if (m) return m;
  m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const H = half.toFixed(1);
  const A = amp.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader =
      'uniform float uTime;\nvarying float vWave;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
        float edge = 1.0 - smoothstep(0.72, 0.98, max(abs(position.x), abs(position.z)) / ${H});
        float w = sin(wp0.x * 0.045 + uTime * 0.8) * 0.55
                + sin(wp0.z * 0.061 - uTime * 0.65) * 0.45
                + sin((wp0.x + wp0.z) * 0.11 + uTime * 1.3) * 0.25;
        transformed.y += w * edge * ${A};
        vWave = w * edge;`,
      );
    sh.fragmentShader =
      'varying float vWave;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.98, 0.97), smoothstep(0.62, 1.1, vWave) * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.86, (1.0 - smoothstep(-1.1, -0.4, vWave)));`,
      );
  };
  m.customProgramCacheKey = () => `lowpoly-ocean-${key}`;
  mats.set(key, m);
  return m;
}

export function lowPolyOcean(opts: { cells?: number; cell?: number; color?: string; far?: string; amp?: number; farY?: number } = {}) {
  const cells = opts.cells ?? 112;
  const cell = opts.cell ?? 8;
  const half = (cells * cell) / 2;
  const amp = opts.amp ?? 1;
  const geo = new THREE.PlaneGeometry(cells * cell, cells * cell, cells, cells).rotateX(-Math.PI / 2);
  const near = new THREE.Mesh(geo, waveMaterial(opts.color ?? '#56c2c6', half, amp));
  near.frustumCulled = false; // follows the camera; never distance-culled
  near.castShadow = false;
  near.receiveShadow = true;
  near.name = 'ocean-near';
  const farKey = opts.far ?? opts.color ?? '#56c2c6';
  let farMat = farMats.get(farKey);
  if (!farMat) {
    farMat = new THREE.MeshLambertMaterial({ color: farKey });
    farMats.set(farKey, farMat);
  }
  const far = new THREE.Mesh(new THREE.CircleGeometry(9000, 40).rotateX(-Math.PI / 2), farMat);
  far.position.y = opts.farY ?? -1.7 * amp;
  far.castShadow = false;
  far.receiveShadow = false;
  far.name = 'ocean-far';
  const group = new THREE.Group();
  group.add(near, far);
  return {
    group,
    update(t: number, cam: THREE.Vector3) {
      uTime.value = t;
      near.position.set(Math.round(cam.x / cell) * cell, 0, Math.round(cam.z / cell) * cell);
    },
  };
}
