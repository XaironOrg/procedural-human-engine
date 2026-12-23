// Ombrage de contact (occlusion ambiante), identique d'une ouverture de page à l'autre.
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'; import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

/** three.js tire ce bruit avec Math.random : on le refait avec une suite fixe, sinon deux exports de la même fiche diffèrent. */
function fixe(texture) {
  let g = 1; const s = new SimplexNoise({ random: () => (g = (g * 48271) % 2147483647) / 2147483647 }), { data, width: n } = texture.image;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) [[i, j], [i + n, j], [i, j + n], [i + n, j + n]].forEach(([x, y], k) => { data[(i * n + j) * 4 + k] = (s.noise(x, y) * 0.5 + 0.5) * 255; }); texture.needsUpdate = true;
}
export function occlusion(scene, cam) {
  const ao = new GTAOPass(scene, cam, 4, 4); ao.updateGtaoMaterial({ radius: 0.16, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, screenSpaceRadius: false }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, samples: 12 }); ao.blendIntensity = 0.9;
  ao.blendMaterial.fragmentShader = `uniform float intensity; uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec2 p=1.0/vec2(textureSize(tDiffuse,0)); vec3 s=vec3(0.0); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture2D(tDiffuse,vUv+p*vec2(i,j)).rgb; gl_FragColor=vec4(mix(vec3(1.0),s/9.0,intensity),1.0); }`;
  fixe(ao.pdNoiseTexture); return ao;
}
