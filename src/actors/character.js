// Fábrica de futbolistas: clona el GLB (SkeletonUtils), aplica complexión, cara, pelo, equipación y LOD.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createKitMaterial, createHairMaterial, kitUniforms, PATTERNS } from './kit-material.js';
import RIG from './rig-meta.js';

export const SKIN_TONES = ['#f1c9a5', '#e0ac85', '#c68a62', '#a86d47', '#7d4a2c', '#5a3420'];
export const HAIR_COLORS = ['#1a120c', '#3b2414', '#6b4423', '#a3743d', '#d8b46a', '#8a8a8a'];
export const HAIR_STYLES = [
  'rapado',
  'corto',
  'tupe',
  'afro',
  'melena',
  'coleta',
  'mono',
  'cresta',
  'rizos',
  'calvo',
];
export const BUILDS = [
  { name: 'alto y delgado', morph: { thin: 1 }, scale: 1.045 },
  { name: 'medio', morph: {}, scale: 1.0 },
  { name: 'robusto', morph: { robust: 1 }, scale: 1.015 },
  { name: 'bajo y explosivo', morph: { explosive: 1 }, scale: 0.95 },
];
export const FACES = [{}, { faceA: 0.8 }, { faceB: 0.8 }, { faceC: 0.8 }, { faceA: 0.4, faceC: 0.5 }];
// 22 colores de botas (principal, detalle)
export const BOOT_COLORS = [
  ['#111111', '#f5d000'],
  ['#ffffff', '#e11d48'],
  ['#f43f5e', '#111111'],
  ['#22d3ee', '#111827'],
  ['#a3e635', '#111111'],
  ['#f97316', '#ffffff'],
  ['#1d4ed8', '#f5f5f5'],
  ['#d4d4d8', '#0ea5e9'],
  ['#facc15', '#1f2937'],
  ['#7c3aed', '#fde68a'],
  ['#ec4899', '#ffffff'],
  ['#0f172a', '#22c55e'],
  ['#b91c1c', '#fbbf24'],
  ['#10b981', '#ffffff'],
  ['#eab308', '#7c2d12'],
  ['#0ea5e9', '#f97316'],
  ['#f5f5f4', '#111111'],
  ['#292524', '#f43f5e'],
  ['#65a30d', '#fef08a'],
  ['#fb7185', '#1e293b'],
  ['#14b8a6', '#111111'],
  ['#9ca3af', '#ef4444'],
];

let template = null;
export async function loadCharacterAsset(url = '/assets/footballer.glb', onProgress) {
  if (template) return template;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((res, rej) => loader.load(url, res, onProgress, rej));
  gltf.scene.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = false; // el recorte lo hace el actor con su esfera
      o.castShadow = true;
    }
  });
  template = gltf.scene;
  return template;
}
export function hasCharacterAsset() {
  return !!template;
}

const accessoryGeo = {};
function ring(r, h, seg = 18) {
  const k = r + '_' + h;
  if (!accessoryGeo[k]) accessoryGeo[k] = new THREE.CylinderGeometry(r, r, h, seg, 1, true);
  return accessoryGeo[k];
}

// opts: { team, player, kit: 'home'|'gk'|'ref', atlas, quality }
export function createCharacter(opts) {
  if (!template) throw new Error('Llama antes a loadCharacterAsset()');
  const { player = {}, quality = 'high' } = opts;
  const root = cloneSkinned(template);
  const bones = {};
  const lods = [];
  const hair = player.hair === undefined ? 1 : player.hair;
  const hairName = 'hair_' + HAIR_STYLES[hair % HAIR_STYLES.length];
  const remove = [];
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      if (o.name.startsWith('body_lod')) lods[+o.name.slice(8)] = o;
      else if (o.name.startsWith('hair_') && o.name !== hairName) remove.push(o);
      else if (o.name === 'beard') remove.push(o); // la barba se pinta en el shader
    }
  });
  for (const o of remove) o.parent.remove(o);
  const uniforms = kitUniforms();
  const material = createKitMaterial(quality, uniforms);
  const build = BUILDS[(player.build ?? 1) % BUILDS.length];
  const face = FACES[(player.face ?? 0) % FACES.length];
  for (const m of lods) {
    m.material = material;
    if (m.morphTargetInfluences) {
      m.morphTargetInfluences.fill(0);
      for (const [k, v] of Object.entries({ ...build.morph, ...face })) {
        const i = m.morphTargetDictionary[k];
        if (i !== undefined) m.morphTargetInfluences[i] = v;
      }
    }
  }
  const hairMat = createHairMaterial(HAIR_COLORS[(player.hairColor ?? 0) % HAIR_COLORS.length], quality);
  const eyeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1 });
  root.traverse((o) => {
    if (o.isMesh && (o.name.startsWith('hair_') || o.name === 'beard')) o.material = hairMat;
    if (o.isMesh && o.name.startsWith('eye_')) o.material = eyeMat;
  });
  root.scale.setScalar(build.scale);
  const ch = {
    root,
    bones,
    lods,
    material,
    uniforms,
    hairMat,
    lod: 0,
    accessories: [],
    player,
    setLOD(i) {
      if (i === this.lod) return;
      this.lod = i;
      lods.forEach((m, k) => (m.visible = k === i));
      // en LOD2 se ocultan ojos y barba
      root.traverse((o) => {
        if (o.isMesh && (o.name.startsWith('eye_') || o.name === 'beard')) o.visible = i < 2;
      });
    },
    dispose() {
      material.dispose();
      hairMat.dispose();
      eyeMat.dispose();
      for (const a of this.accessories) a.material.dispose();
    },
  };
  lods.forEach((m, k) => (m.visible = k === 0));
  applyKit(ch, opts);
  // accesorios
  const addRing = (bone, r, h, color, offset, rot) => {
    const m = new THREE.Mesh(
      ring(r, h),
      new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide }),
    );
    const b = bones[bone];
    const w = RIG.rest[bone];
    m.position.set(offset[0] - w[0], offset[1] - w[1], offset[2] - w[2]);
    if (rot) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rot);
    b.add(m);
    ch.accessories.push(m);
    return m;
  };
  const rest = RIG.rest;
  const along = (a, b, t) => rest[a].map((x, i) => x + (rest[b][i] - x) * t);
  const dirV = (a, b) => new THREE.Vector3(...rest[b]).sub(new THREE.Vector3(...rest[a])).normalize();
  if (player.captain)
    addRing(
      'LeftArm',
      0.052,
      0.045,
      '#f5c400',
      along('LeftArm', 'LeftForeArm', 0.5),
      dirV('LeftArm', 'LeftForeArm'),
    );
  if (player.wristbands) {
    for (const s of ['Left', 'Right'])
      addRing(
        s + 'ForeArm',
        0.036,
        0.05,
        opts.team?.colors?.shirt2 || '#ffffff',
        along(s + 'ForeArm', s + 'Hand', 0.86),
        dirV(s + 'ForeArm', s + 'Hand'),
      );
  }
  if (player.headband) {
    const hc = RIG.headCenter;
    addRing(
      'Head',
      0.095,
      0.024,
      '#ffffff',
      [hc[0], hc[1] + 0.045, hc[2] - 0.006],
      new THREE.Vector3(0, 1, -0.3).normalize(),
    );
  }
  if (opts.kit === 'gk') {
    // guantes: manos algo mayores con material propio en el shader
    bones.LeftHand.scale.setScalar(1.14);
    bones.RightHand.scale.setScalar(1.14);
  }
  return ch;
}

const tmpC = new THREE.Color();
export function applyKit(ch, { team, player = {}, kit = 'home', atlas, mode = 'field' }) {
  const u = ch.uniforms;
  const c = team?.colors || {};
  const set = (k, v) => u[k].value.set(v);
  if (kit === 'ref') {
    set('uShirt', '#f2d400');
    set('uShirt2', '#111111');
    set('uShorts', '#111111');
    set('uShorts2', '#111111');
    set('uSocks', '#111111');
    set('uSocks2', '#f2d400');
    u.uPattern.value = PATTERNS.indexOf('cuello');
    u.uDigits.value.w = 0;
  } else if (kit === 'gk') {
    const g = c.gk || '#22c55e';
    set('uShirt', g);
    set('uShirt2', tmpC.set(g).multiplyScalar(0.45).getStyle());
    set('uShorts', tmpC.set(g).multiplyScalar(0.35).getStyle());
    set('uShorts2', g);
    set('uSocks', g);
    set('uSocks2', '#111111');
    set('uGlove', '#f5f5f5');
    set('uGlove2', g);
    u.uPattern.value = 0;
    u.uGk.value = 1;
  } else {
    set('uShirt', c.shirt || '#c00');
    set('uShirt2', c.shirt2 || '#fff');
    set('uShorts', c.shorts || '#fff');
    set('uShorts2', c.shirt2 || '#fff');
    set('uSocks', c.socks || c.shirt || '#c00');
    set('uSocks2', c.shirt2 || '#fff');
    u.uPattern.value = Math.max(0, PATTERNS.indexOf(team?.pattern || 'liso'));
    u.uGk.value = 0;
  }
  set('uSkin', SKIN_TONES[(player.skin ?? 2) % SKIN_TONES.length]);
  set('uHair', HAIR_COLORS[(player.hairColor ?? 0) % HAIR_COLORS.length]);
  u.uBeard.value = player.beard === true ? 0.9 : player.beard ? +player.beard : 0;
  const [b1, b2] = BOOT_COLORS[(player.boots ?? 0) % BOOT_COLORS.length];
  set('uBoots', b1);
  set('uBoots2', b2);
  // fútbol sala: zapatillas de suela plana y clara
  set('uSole', mode === 'sala' ? '#d9c9a8' : '#e9e9e9');
  u.uBootGloss.value = mode === 'sala' ? 0.25 : (player.boots ?? 0) % 3 === 0 ? 0.2 : 1;
  u.uSleeve.value = player.longSleeves || kit === 'gk' ? 0.97 : 0.34;
  u.uSockTop.value = player.lowSocks ? RIG.kneeT + 0.2 : RIG.kneeT + 0.08;
  if (atlas) u.uAtlas.value = atlas.tex;
  const num = player.number ?? 0;
  u.uDigits.value.set(
    num >= 10 ? Math.floor(num / 10) % 10 : 0,
    num % 10,
    player.row ?? 0,
    kit === 'ref' ? 0 : 1,
  );
}
