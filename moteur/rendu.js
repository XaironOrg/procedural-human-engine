// Rendu : corps mat à muscles rouges, lumières douces, occlusion ambiante, cadrage automatique.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import { Corps, V } from './corps.js'; import { Mouvement, phase, cote } from './mouvement.js'; import { Materiel, materiaux } from './materiel.js'; import { activation } from './muscles.js';

export const FOND = '#e9e9e7';
// Ombres plus douces : 16 échantillons au lieu de 5
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/,
  'shadow = 0.0; for ( int i = 0; i < 16; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 16, phi ) * radius, shadowCoord.z ) ); shadow /= 16.0;');

function peau(uni) {
  const m = new THREE.MeshStandardMaterial({ color: '#b3b7bb', roughness: 0.56 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aM; uniform float uEffort; varying vec4 vM;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vM = aM; transformed += objectNormal * aM.x * uEffort * smoothstep(0.0, .022, aM.y) * .0045;`); // le muscle gonfle à l'effort
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vM; uniform float uEffort;
      // vM : x activation, y distance au bord du muscle (m), z coordonnée en travers des fibres, w muscle ou non
      float fibres(){ float f=vM.z*850.0, n=fwidth(f); return sin(f+1.3*sin(vM.z*310.0))*(1.0-smoothstep(.9,2.4,n))*smoothstep(.001,.008,vM.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fib=fibres(), creux=vM.y>0.0?1.0-smoothstep(0.0,.0052,vM.y):1.0-smoothstep(0.0,.0024,-vM.y), act=clamp(vM.x,0.0,1.0), bord=smoothstep(0.0,.0022,vM.y);
        float m0=smoothstep(.04,.2,act)*bord, fort=smoothstep(.45,.9,act);
        // rouge vif : muscle principal ; rose clair : muscle secondaire
        vec3 rouge=mix(vec3(.62,.21,.175),mix(vec3(.60,.07,.055),vec3(.60,.008,.010),smoothstep(.55,1.0,.62+.38*uEffort)),fort);
        rouge*=1.0+.17*fib;
        diffuseColor.rgb*=1.0-.30*creux;
        diffuseColor.rgb*=1.0+.018*fib;
        diffuseColor.rgb=mix(diffuseColor.rgb,rouge*(1.0-.35*creux),m0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float h=fib*mix(.00010,.00022,m0*fort); vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1);
          normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(h)*r1+dFdy(h)*r2)); }`);
  };
  return m;
}

export class Rendu {
  constructor(donnees, canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1;
    const sc = (this.scene = new THREE.Scene()); sc.background = new THREE.Color(FOND); sc.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.06).texture; sc.environmentIntensity = 0.42;
    this.cam = new THREE.PerspectiveCamera(26, 1, 0.3, 30); this.centre = V(0, 0.9, 0); this.rayon = 1.2; this.qualite = 2;
    const lampe = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.decalage = V(x, y, z); sc.add(l, l.target); return l; };
    this.lampes = [lampe('#fffaf3', 1.9, 2.2, 3.9, 2.15), lampe('#dfe9ff', 1.5, -2.6, 1.7, -2.95), lampe('#ffffff', 0.45, -3.2, 1.1, 3.05)];
    const cle = this.lampes[0]; cle.castShadow = true; cle.shadow.mapSize.set(2048, 2048); cle.shadow.radius = 11; cle.shadow.bias = -0.0005; cle.shadow.normalBias = 0.014; cle.shadow.intensity = 0.85;
    this.sol = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.ShadowMaterial({ opacity: 0.1 })); this.sol.rotation.x = -Math.PI / 2; this.sol.receiveShadow = true; sc.add(this.sol);
    this.prepareContact();
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); this.composer.addPass(new RenderPass(sc, this.cam));
    const ao = new GTAOPass(sc, this.cam, 4, 4); ao.updateGtaoMaterial({ radius: 0.16, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, screenSpaceRadius: false }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, samples: 12 }); ao.blendIntensity = 0.9;
    ao.blendMaterial.fragmentShader = `uniform float intensity; uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){ vec2 p=1.0/vec2(textureSize(tDiffuse,0)); vec3 s=vec3(0.0); for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture2D(tDiffuse,vUv+p*vec2(i,j)).rgb; gl_FragColor=vec4(mix(vec3(1.0),s/9.0,intensity),1.0); }`;
    this.composer.addPass(ao); this.composer.addPass(new OutputPass());
    this.uni = { uEffort: { value: 0.5 } }; this.corps = new Corps(donnees, peau(this.uni)); const m = this.corps.mesh; m.geometry.computeVertexNormals(); m.castShadow = m.receiveShadow = true; sc.add(m);
    this.mouvement = new Mouvement(this.corps); this.mats = materiaux();
  }

  /** Ombre de contact : la scène vue du sol, floutée. */
  prepareContact() {
    const r = this.renderer, scene = this.scene, T = (this.T = 4.4), cible = [0, 1].map(() => new THREE.WebGLRenderTarget(512, 512)), c = (this.camSol = new THREE.OrthographicCamera(-T / 2, T / 2, T / 2, -T / 2, 0, 0.75)); c.rotation.x = Math.PI / 2;
    const plan = (this.planSol = new THREE.Mesh(new THREE.PlaneGeometry(T, T), new THREE.MeshBasicMaterial({ map: cible[0].texture, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }))); plan.rotation.x = -Math.PI / 2; plan.position.y = 0.002; plan.scale.y = -1; plan.renderOrder = -1; scene.add(plan);
    const prof = new THREE.MeshDepthMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true }); prof.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.6 ) );'); };
    prof.blending = THREE.CustomBlending; prof.blendEquation = THREE.MaxEquation; prof.blendSrc = prof.blendDst = THREE.OneFactor;
    const flou = [HorizontalBlurShader, VerticalBlurShader].map((s) => new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(s.uniforms), vertexShader: s.vertexShader, fragmentShader: s.fragmentShader, depthTest: false })), sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flou[0]), co = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); sc.add(q);
    const passe = (m, de, vers, k) => { q.material = m; m.uniforms.tDiffuse.value = de.texture; (m.uniforms.h || m.uniforms.v).value = k / 256; r.setRenderTarget(vers); r.clear(); r.render(sc, co); };
    this.contact = () => {
      const f = scene.background, a = r.getClearAlpha(), am = r.shadowMap.autoUpdate; scene.background = null; plan.visible = this.sol.visible = false; scene.overrideMaterial = prof; r.setClearAlpha(0); r.shadowMap.autoUpdate = false;
      r.setRenderTarget(cible[0]); r.clear(); r.render(scene, c); scene.overrideMaterial = null; for (const k of [2.2, 1]) { passe(flou[0], cible[0], cible[1], k); passe(flou[1], cible[1], cible[0], k); }
      r.setRenderTarget(null); r.setClearAlpha(a); r.shadowMap.autoUpdate = am; scene.background = f; plan.visible = this.sol.visible = true;
    };
  }

  /** Affiche une fiche. Le matériel est refait seulement quand il change. */
  charge(f) {
    this.f = f; const sig = JSON.stringify([f.materiel, f.charge?.kg, f.charge?.sur === 'dos', f.materiel?.some((m) => m.type === 'leg-extension') && f.mains]);
    if (sig !== this.sig) { this.sig = sig; if (this.materiel) { this.scene.remove(this.materiel.groupe); this.materiel.groupe.traverse((o) => o.geometry?.dispose()); } this.materiel = new Materiel(f, this.mats); this.scene.add(this.materiel.groupe); }
    this.corps.colore(activation(f.muscles), activation(cote(f, '.R').muscles)); this.mouvement.charge(f); this.mesure(); return this;
  }
  /** Volume occupé pendant tout le geste : sert au cadrage et aux ombres. */
  mesure() {
    const b = new THREE.Box3(), coins = (this.points = []); this.materiel.prepare(this.mouvement);
    for (const p of [0, 0.5, 1]) {
      const e = this.mouvement.pose(p); this.materiel.maj(e); const t = this.corps.pos('head'), haut = t.clone().sub(this.corps.pos('neck01')).normalize(), l = [t.clone().addScaledVector(haut, 0.21).add(V(0, 0.06, 0.06)), t.clone().addScaledVector(haut, 0.21).add(V(0, -0.06, -0.06)), t.clone().addScaledVector(haut, 0.1).add(V(0, 0, 0.13)), t.clone().addScaledVector(haut, 0.1).add(V(0, 0, -0.1)), e.charge || V(0, 1, 0)];
      for (const k of Object.values(e.cotes)) l.push(k.hanche, k.genou, k.cheville, k.avantPied, k.epaule, k.coude, k.poignet, k.prise); for (const q of l) { b.expandByPoint(q); coins.push(q.clone()); }
      this.materiel.groupe.traverse((o) => { if (!o.isMesh) return; o.geometry.boundingBox || o.geometry.computeBoundingBox(); const g = o.geometry.boundingBox; for (let i = 0; i < 8; i++) { const q = V(i & 1 ? g.max.x : g.min.x, i & 2 ? g.max.y : g.min.y, i & 4 ? g.max.z : g.min.z).applyMatrix4(o.matrixWorld); b.expandByPoint(q); coins.push(q); } });
    }
    b.expandByPoint(V(0, 0, b.getCenter(V(0, 0, 0)).z)); b.getCenter(this.centre); this.rayon = b.getSize(V(0, 0, 0)).length() / 2; this.boite = b;
    const cle = this.lampes[0], R = Math.min(2.2, this.rayon + 0.1); Object.assign(cle.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 10 }); cle.shadow.camera.updateProjectionMatrix();
    for (const l of this.lampes) { l.target.position.copy(this.centre); l.position.copy(this.centre).addScaledVector(l.decalage, l === cle ? 1.1 : 1); }
    for (const o of [this.planSol, this.camSol]) { o.position.x = 0; o.position.z = this.centre.z; }
  }
  /** Place la caméra : azimut 0 = de face, 90 = de côté. Tout le geste tient dans l'image. */
  cadre({ azimut = 40, hauteur = 10 } = this.f.camera || {}, marge = 1.08) {
    const a = THREE.MathUtils.degToRad(azimut), h = THREE.MathUtils.degToRad(hauteur), d = V(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)), dr = V(Math.cos(a), 0, -Math.sin(a)), ht = new THREE.Vector3().crossVectors(d, dr);
    const ty = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) / marge, tx = ty * this.cam.aspect; let c = this.centre.clone(), D = 1;
    for (let k = 0; k < 6; k++) { // on recentre l'image puis on recule juste ce qu'il faut
      D = 1; for (const p of this.points) { const q = p.clone().sub(c); D = Math.max(D, Math.abs(q.dot(dr)) / tx + q.dot(d), Math.abs(q.dot(ht)) / ty + q.dot(d)); }
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of this.points) { const q = p.clone().sub(c), z = D - q.dot(d), x = q.dot(dr) / z, y = q.dot(ht) / z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      c.addScaledVector(dr, ((x0 + x1) / 2) * D).addScaledVector(ht, ((y0 + y1) / 2) * D);
    }
    this.cible = c; this.cam.position.copy(c).addScaledVector(d, D); this.cam.lookAt(c); this.cam.updateMatrixWorld(); return c;
  }
  pose(p, intensite = 0.6) { const e = this.mouvement.pose(p); this.corps.mesh.updateMatrixWorld(true); this.materiel.maj(e); this.uni.uEffort.value = intensite; this.p = p; return e; }
  instant(x) { const k = phase(this.f, x); this.pose(k.p, k.intensite); return k; }
  taille(w, h, ratio = 1) { const r = this.renderer; r.setPixelRatio(ratio); r.setSize(w, h, false); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  ombres(n) { const s = this.lampes[0].shadow; if (s.mapSize.x === n) return; s.mapSize.setScalar(n); s.map?.dispose(); s.map = null; }
  dessine(q = this.qualite) { this.contact(); if (q > 0) this.composer.render(); else { this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam); } }
}
