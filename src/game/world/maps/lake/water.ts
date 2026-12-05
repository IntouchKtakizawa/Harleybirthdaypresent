// Calm lake surface: one static faceted plane with very gentle travelling
// ripples (vertex shader only, no foam crests) and a soft shading lift near
// the shore. Based on lowpoly/ocean.ts, tuned for still water.
import * as THREE from 'three';

const uTime = { value: 0 };
let mat: THREE.MeshLambertMaterial | null = null;

function lakeMaterial(color: string) {
  if (mat) {
    mat.color.set(color);
    return mat;
  }
  mat = new THREE.MeshLambertMaterial({ color, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader =
      'uniform float uTime;\nvarying float vRip;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
        float w = sin(wp0.x * 0.07 + uTime * 0.6) * 0.5
                + sin(wp0.z * 0.09 - uTime * 0.45) * 0.35
                + sin((wp0.x - wp0.z) * 0.15 + uTime * 0.9) * 0.15;
        transformed.y += w * 0.12;
        vRip = w;`,
      );
    sh.fragmentShader =
      'varying float vRip;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= 0.94 + vRip * 0.06;`,
      );
  };
  mat.customProgramCacheKey = () => 'lowpoly-lake';
  return mat;
}

/** A square lake plane of `size` metres centred at (cx, cz), surface at y. */
export function lakeWater(o: { size: number; cell: number; color: string; cx?: number; cz?: number; y?: number }) {
  const cells = Math.round(o.size / o.cell);
  const geo = new THREE.PlaneGeometry(o.size, o.size, cells, cells).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, lakeMaterial(o.color));
  mesh.position.set(o.cx ?? 0, o.y ?? 0, o.cz ?? 0);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'lake-water';
  return {
    mesh,
    update(t: number) {
      uTime.value = t;
    },
  };
}
