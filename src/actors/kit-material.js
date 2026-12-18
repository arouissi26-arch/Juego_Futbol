// Material de equipación en la GPU: zonas por vértice (_KIT), patrones, calcas y tejido.
// Cambiar de equipo o de modo solo cambia uniforms (y redibuja el atlas del equipo).
import * as THREE from 'three';
import RIG from './rig-meta.js';

export const PATTERNS = ['liso', 'rayas', 'aros', 'banda', 'degradado', 'mangas', 'cuello'];
const col = (c) => new THREE.Color(c);

const VERT_PARS = /* glsl */ `
attribute vec4 _kit;
flat varying float vZone;
varying vec2 vLimb;
varying vec3 vBind;
varying vec3 vBindN;
`;
const VERT_MAIN = /* glsl */ `
vBind = position; vBindN = normal; vZone = _kit.x; vLimb = _kit.yz;
`;
const FRAG_PARS = /* glsl */ `
flat varying float vZone;
varying vec2 vLimb;
varying vec3 vBind;
varying vec3 vBindN;
uniform vec3 uShirt, uShirt2, uShorts, uShorts2, uSocks, uSocks2, uBoots, uBoots2, uSole, uSkin, uGlove, uGlove2;
uniform float uPattern, uSleeve, uShortsLen, uSockTop, uShirtBottom, uNeckY, uGk, uBootGloss, uDirt, uWet;
uniform sampler2D uAtlas;
uniform vec3 uHeadC, uHair;
uniform float uEyeY, uBeard;
uniform vec4 uDigits; // decenas, unidades, fila de nombre, tiene dorsal
float kHash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float kNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(kHash(i),kHash(i+vec3(1,0,0)),f.x),mix(kHash(i+vec3(0,1,0)),kHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(kHash(i+vec3(0,0,1)),kHash(i+vec3(1,0,1)),f.x),mix(kHash(i+vec3(0,1,1)),kHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
// banda [a, b] en el parámetro del miembro, suavizada con derivadas (sin dientes ni puntos entre triángulos)
float kBand(float x, float a, float b){ float w = max(fwidth(x) * 1.2, 0.004); return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
vec4 atlasRect(vec2 uv, vec4 r){ if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return vec4(0.0); return texture2D(uAtlas, r.xy + uv*r.zw); }
// Rectángulos del atlas (x, y, ancho, alto) en coordenadas 0..1; v = 0 arriba en el canvas
const vec4 R_CREST = vec4(0.0, 0.75, 0.25, 0.25);
const vec4 R_SPONSOR = vec4(0.25, 0.875, 0.75, 0.125);
vec4 digitRect(float d){ return vec4(0.25 + d*0.0625, 0.78125, 0.0625, 0.09375); }
vec4 nameRect(float row){ return vec4(0.0, 0.75 - (row+1.0)*0.046875, 1.0, 0.046875); }
`;
const FRAG_COLOR = /* glsl */ `
float zone = floor(vZone + 0.5);
float t = vLimb.x;
vec3 kc = uSkin; float kRough = 0.52; float isCloth = 0.0; float isSkin = 1.0; float isBoot = 0.0; float bumpAmt = 0.0;
float side = vLimb.y;
float ang = atan(vBind.x, vBind.z);
float collarTop = uNeckY - 0.03 - 0.035 * smoothstep(0.07, 0.0, abs(vBind.x)) * step(0.0, vBind.z);
bool neckSkin = (zone < 1.5 || (zone > 6.5 && zone < 7.5)) && vBind.y > collarTop && abs(vBind.x) < 0.12;
bool collarBand = (zone < 1.5 || (zone > 6.5 && zone < 7.5)) && vBind.y > collarTop - 0.016 && vBind.y <= collarTop && abs(vBind.x) < 0.13;
bool trunkLike = zone < 1.5 || (zone > 3.5 && zone < 4.5 && vBind.y > uShirtBottom - 0.01 && t < 0.2);
float armhole = abs(vBind.x) - 0.185 - max(0.0, 1.43 - vBind.y) * 0.35;
if (neckSkin) {
  kc = uSkin;
} else if (collarBand) {
  kc = uShirt2; isCloth = 1.0; isSkin = 0.0;
} else if (zone < 1.5 && armhole > 0.0 && vBind.y > 1.28) {
  // costura de la manga: zona de hombro tratada como manga
  kc = (uPattern > 4.5 && uPattern < 5.5) ? uShirt2 : uShirt; isCloth = 1.0; isSkin = 0.0; bumpAmt = 1.0;
  if (uPattern > 0.5 && uPattern < 1.5 && fract(ang * 2.3) < 0.5) kc = uShirt2;
} else if (trunkLike) {
  if (vBind.y > uShirtBottom) {
    kc = uShirt; isCloth = 1.0; isSkin = 0.0;
    float p = uPattern;
    if (p > 0.5 && p < 1.5) { if (fract(ang * 2.3) < 0.5) kc = uShirt2; }
    else if (p > 1.5 && p < 2.5) { if (fract(vBind.y * 6.5) < 0.42) kc = uShirt2; }
    else if (p > 2.5 && p < 3.5) { float dd = abs(vBind.x * (vBind.z > 0.0 ? 0.85 : -0.85) + (vBind.y - 1.24)); if (dd < 0.075) kc = uShirt2; }
    else if (p > 3.5 && p < 4.5) { kc = mix(uShirt2, uShirt, smoothstep(uShirtBottom, 1.45, vBind.y)); }
    // cuello y bajo en contraste
    if (p > 5.5 && vBind.y > collarTop - 0.05) kc = uShirt2;
    if (vBind.y < uShirtBottom + 0.02) kc = mix(kc, uShirt2, 0.6);
    // calcas: escudo, patrocinador, dorsal y nombre (proyectados en reposo, se deforman con la malla)
    if (uGk < 0.5 || true) {
      if (vBindN.z > 0.15) {
        vec4 crest = atlasRect(vec2((vBind.x - 0.095) / 0.085 + 0.5, (vBind.y - 1.385) / 0.085 + 0.5), R_CREST);
        kc = mix(kc, crest.rgb, crest.a);
        vec4 sp = atlasRect(vec2(vBind.x / 0.27 + 0.5, (vBind.y - 1.235) / 0.0675 + 0.5), R_SPONSOR);
        kc = mix(kc, sp.rgb, sp.a);
      } else if (vBindN.z < -0.15 && uDigits.w > 0.5) {
        float nx = -vBind.x; float ny = (vBind.y - 1.21) / 0.2 + 0.5;
        vec4 dt = uDigits.x > 0.0 ? atlasRect(vec2((nx + 0.0) / 0.09 + 1.0, ny), digitRect(uDigits.x)) : vec4(0.0);
        vec4 du = atlasRect(vec2((nx - (uDigits.x > 0.0 ? 0.0 : -0.045)) / 0.09, ny), digitRect(uDigits.y));
        vec4 d = max(dt, du);
        kc = mix(kc, d.rgb, d.a);
        vec4 nm = atlasRect(vec2(nx / 0.34 + 0.5, (vBind.y - 1.385) / 0.0385 + 0.5), nameRect(uDigits.z));
        kc = mix(kc, nm.rgb, nm.a);
      }
    }
    bumpAmt = 1.0;
  } else { kc = uShorts; isCloth = 1.0; isSkin = 0.0; bumpAmt = 0.8; }
} else if (zone < 2.5) {
  if (t < uSleeve) { kc = (uPattern > 4.5 && uPattern < 5.5) ? uShirt2 : uShirt; isCloth = 1.0; isSkin = 0.0; bumpAmt = 1.0;
    kc = mix(kc, uShirt2, kBand(t, uSleeve - 0.06, uSleeve + 0.01));
    if (uPattern > 0.5 && uPattern < 1.5 && t < 0.3 && fract(ang * 2.3) < 0.5) kc = uShirt2; }
  if (uGk > 0.5 && t > 0.94) { kc = uGlove; isCloth = 0.0; isSkin = 0.0; kRough = 0.7; }
} else if (zone < 4.5) {
  if (t < uShortsLen) { kc = uShorts; isCloth = 1.0; isSkin = 0.0; bumpAmt = 0.8;
    kc = mix(kc, uShorts2, kBand(t, uShortsLen - 0.05, uShortsLen + 0.01));
    if (vBindN.z > 0.2 && side > 0.0) { vec4 d = atlasRect(vec2((vBind.x - 0.13) / 0.05 + 0.5, (vBind.y - 0.8) / 0.07 + 0.5), digitRect(uDigits.y)); kc = mix(kc, d.rgb, d.a * uDigits.w); }
  } else if (t > uSockTop) { kc = uSocks; isCloth = 1.0; isSkin = 0.0; bumpAmt = 0.5;
    kc = mix(kc, uSocks2, kBand(t, uSockTop - 0.01, uSockTop + 0.07)); }
} else if (zone < 6.5) {
  isSkin = 0.0; isBoot = 1.0; kc = uBoots; kRough = mix(0.55, 0.22, uBootGloss);
  if (vBind.y < 0.026) { kc = uSole; kRough = 0.6; }
  float stripe = abs(fract(t * 3.0 + vBind.y * 9.0) - 0.5);
  if (t > 0.35 && t < 0.72 && vBind.y > 0.035 && stripe < 0.12) kc = uBoots2;
} else if (zone < 7.5) {
  kc = uSkin;
  {
    vec3 hd = vBind - uHeadC;
    // cejas
    float brow = smoothstep(0.012, 0.004, abs(hd.y - (uEyeY - uHeadC.y + 0.019 - 0.012 * abs(hd.x) / 0.05))) * smoothstep(0.06, 0.05, abs(hd.x)) * step(0.008, abs(hd.x)) * step(0.1, vBind.z);
    kc = mix(kc, uHair * 0.8, brow * 0.85);
    // barba (de días o cerrada) por debajo de la boca y en la mandíbula, sin labios
    vec3 dn = normalize(hd);
    float jaw = smoothstep(-0.28, -0.5, dn.y) * smoothstep(-0.45, 0.1, dn.z);
    float cheek = smoothstep(0.45, 0.65, abs(dn.x)) * smoothstep(-0.05, -0.3, dn.y) * smoothstep(-0.3, 0.2, dn.z);
    float lips = smoothstep(0.03, 0.022, abs(hd.x)) * smoothstep(0.018, 0.008, abs(hd.y - (uEyeY - uHeadC.y - 0.084)));
    float mous = smoothstep(0.035, 0.02, abs(hd.x)) * smoothstep(0.012, 0.004, abs(hd.y - (uEyeY - uHeadC.y - 0.07))) * uBeard;
    float beard = max(jaw, cheek) * (1.0 - lips) * smoothstep(0.0, 1.0, kNoise(vBind * 900.0) * 0.6 + 0.6);
    kc = mix(kc, uHair, clamp(max(beard * uBeard, mous), 0.0, 0.92));
    kRough = mix(kRough, 0.8, beard * uBeard);
  }
} else if (zone < 8.5) {
  if (uGk > 0.5) { kc = uGlove; isSkin = 0.0; kRough = 0.75;
    if (vBind.y > 0.0 && fract((vBind.y + vBind.z) * 40.0) < 0.15) kc = uGlove2; }
} else { kc = uSole; isSkin = 0.0; kRough = 0.6; }
// suciedad y humedad
float dirt = uDirt * kNoise(vBind * 18.0) * (zone > 3.5 && zone < 6.5 ? 1.0 : 0.35) * smoothstep(0.9, 0.0, vBind.y);
kc = mix(kc, vec3(0.24, 0.2, 0.13), clamp(dirt, 0.0, 0.6));
kRough = mix(kRough, 0.25, uWet * 0.6);
if (isCloth > 0.5) kRough = mix(0.78, 0.5, uWet);
diffuseColor.rgb = kc;
`;
const FRAG_ROUGH = /* glsl */ `
roughnessFactor = kRough;
`;
const FRAG_NORMAL = /* glsl */ `
{
  // relieve de tejido (trama + pliegues) por derivadas, a la manera de perturbNormalArb
  float h = 0.0;
  if (bumpAmt > 0.0) {
    float folds = kNoise(vBind * vec3(9.0, 16.0, 9.0)) * 0.0035 + kNoise(vBind * vec3(22.0, 40.0, 22.0)) * 0.0012;
    float waist = smoothstep(uShirtBottom + 0.25, uShirtBottom, vBind.y) * 0.0025 * kNoise(vec3(ang * 6.0, vBind.y * 30.0, 0.0));
    vec2 w = vBind.xy * 1400.0 + vBind.zz * 1400.0;
    float fw = clamp(1.0 - length(fwidth(w)) * 0.25, 0.0, 1.0);
    float weave = (sin(w.x) * sin(w.y)) * 0.00012 * fw;
    h = (folds + waist + weave) * bumpAmt;
  } else if (isSkin > 0.5) {
    h = kNoise(vBind * 260.0) * 0.00012;
  }
  vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
  float dhdx = dFdx(h), dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  normal = normalize(abs(det) * normal - grad);
}
`;
const FRAG_PHYS = /* glsl */ `
#ifdef USE_SHEEN
  material.sheenColor *= isCloth;
#endif
#ifdef USE_CLEARCOAT
  material.clearcoat *= isBoot * uBootGloss;
#endif
`;
const FRAG_EMIT = /* glsl */ `
// dispersión subsuperficial falsa en piel: luz que "atraviesa" en los bordes
float rim = 1.0 - clamp(dot(normalize(vViewPosition), -normal) * -1.0, 0.0, 1.0);
totalEmissiveRadiance += uSkin * isSkin * (0.05 + 0.08 * pow(rim, 3.0));
`;

let atlasPlaceholder = null;
function placeholderAtlas() {
  if (!atlasPlaceholder) {
    atlasPlaceholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    atlasPlaceholder.needsUpdate = true;
  }
  return atlasPlaceholder;
}

export function kitUniforms() {
  return {
    uShirt: { value: col(0xc0202a) },
    uShirt2: { value: col(0xffffff) },
    uShorts: { value: col(0xffffff) },
    uShorts2: { value: col(0xc0202a) },
    uSocks: { value: col(0xc0202a) },
    uSocks2: { value: col(0xffffff) },
    uBoots: { value: col(0x111111) },
    uBoots2: { value: col(0xffd000) },
    uSole: { value: col(0xe8e8e8) },
    uSkin: { value: col(0xc8916c) },
    uGlove: { value: col(0x1fd06f) },
    uGlove2: { value: col(0x111111) },
    uPattern: { value: 0 },
    uSleeve: { value: 0.34 },
    uShortsLen: { value: 0.3 },
    uSockTop: { value: RIG.kneeT + 0.1 },
    uShirtBottom: { value: RIG.shirtBottom },
    uNeckY: { value: RIG.neckY },
    uGk: { value: 0 },
    uBootGloss: { value: 1 },
    uDirt: { value: 0 },
    uWet: { value: 0 },
    uAtlas: { value: placeholderAtlas() },
    uHeadC: { value: new THREE.Vector3(...RIG.headCenter) },
    uEyeY: { value: RIG.eyes.L[1] },
    uHair: { value: col(0x24160e) },
    uBeard: { value: 0 },
    uDigits: { value: new THREE.Vector4(1, 0, 0, 1) },
  };
}

// quality: 'low' usa MeshStandardMaterial; el resto MeshPhysicalMaterial con sheen y clearcoat.
export function createKitMaterial(quality = 'high', uniforms = kitUniforms()) {
  const physical = quality !== 'low';
  const mat = physical
    ? new THREE.MeshPhysicalMaterial({
        roughness: 0.75,
        sheen: 1,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(0.55, 0.55, 0.55),
        clearcoat: 1,
        clearcoatRoughness: 0.18,
      })
    : new THREE.MeshStandardMaterial({ roughness: 0.75 });
  mat.userData.kit = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + FRAG_PHYS)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMIT);
  };
  mat.customProgramCacheKey = () => 'kit-' + quality;
  return mat;
}

export function createHairMaterial(color = 0x24160e, quality = 'high') {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHp = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHp;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 q = vHp * vec3(380.0, 120.0, 380.0);
          float h = (fract(sin(dot(floor(q), vec3(12.9898, 78.233, 37.719))) * 43758.5453) - 0.5) * 0.00018;
          vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx); float det = dot(dpdx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= 0.8 + 0.4 * fract(sin(dot(floor(vHp * 260.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);`,
      );
  };
  m.customProgramCacheKey = () => 'hair-' + quality;
  return m;
}
