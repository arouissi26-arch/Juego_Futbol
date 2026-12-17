// Superficie de juego con líneas analíticas en el shader (nítidas a cualquier distancia):
// césped natural con franjas de corte, césped artificial, parqué de pabellón o pista de azotea.
import * as THREE from 'three';

const SURF = { grass: 0, turf: 1, parquet: 2, court: 3 };

export function createPitch(mode, { surface = 'grass', quality = 'high', wet = 0 } = {}) {
  const L = mode.length,
    W = mode.width;
  const margin = mode.walls ? 1.2 : surface === 'grass' ? 9 : 3;
  const geo = new THREE.PlaneGeometry(L + margin * 2, W + margin * 2, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  const U = {
    uHalf: { value: new THREE.Vector2(L / 2, W / 2) },
    uArea: { value: new THREE.Vector2(mode.area.depth, mode.area.width / 2) },
    uSmall: { value: new THREE.Vector2(mode.smallArea?.depth || 0, (mode.smallArea?.width || 0) / 2) },
    uCircle: { value: mode.circle },
    uSpot: { value: mode.keepers || mode.fouls ? mode.penaltySpot : 0 },
    uSpot2: { value: mode.doublePenalty || 0 },
    uGoalW: { value: mode.goalW / 2 },
    uArc: { value: mode.area.arc ? 1 : 0 },
    uLineW: { value: L > 60 ? 0.12 : 0.08 },
    uSurf: { value: SURF[surface] ?? 0 },
    uWet: { value: wet },
    uDetail: { value: quality === 'low' ? 0 : 1 },
    uPenArc: { value: L > 60 ? 9.15 : 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed,1.0)).xyz;',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWp;
uniform vec2 uHalf, uArea, uSmall; uniform float uCircle, uSpot, uSpot2, uGoalW, uArc, uLineW, uSurf, uWet, uDetail, uPenArc;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float boxL(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p-c)-h; return abs(length(max(d,0.)) + min(max(d.x,d.y),0.)); }
float capL(vec2 p, vec2 a, vec2 b, float r){ vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return abs(length(pa-ba*t)-r); }
float lines(vec2 p){
  float d = boxL(p, vec2(0), uHalf);
  if (abs(p.y) < uHalf.y) d = min(d, abs(p.x));
  d = min(d, abs(length(p) - uCircle));
  d = min(d, max(0., length(p) - 0.13));
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1. : 1.;
    vec2 q = vec2(p.x * s, p.y); // q.x > 0 hacia esta portería
    if (q.x > 0.) {
      if (uArc > 0.5) {
        float da = capL(q, vec2(uHalf.x, -uGoalW*0.53), vec2(uHalf.x, uGoalW*0.53), uArea.x);
        if (q.x < uHalf.x) d = min(d, da);
      } else {
        d = min(d, boxL(q, vec2(uHalf.x - uArea.x*0.5, 0.), vec2(uArea.x*0.5, uArea.y)));
        if (uSmall.x > 0.) d = min(d, boxL(q, vec2(uHalf.x - uSmall.x*0.5, 0.), vec2(uSmall.x*0.5, uSmall.y)));
      }
      if (uSpot > 0.) d = min(d, max(0., length(q - vec2(uHalf.x - uSpot, 0.)) - 0.11));
      if (uSpot2 > 0.) d = min(d, max(0., length(q - vec2(uHalf.x - uSpot2, 0.)) - 0.11));
      if (uPenArc > 0. && q.x < uHalf.x - uArea.x) d = min(d, abs(length(q - vec2(uHalf.x - uSpot, 0.)) - uPenArc));
      // arcos de esquina
      for (int j = 0; j < 2; j++) {
        vec2 c = vec2(uHalf.x, j == 0 ? -uHalf.y : uHalf.y);
        vec2 r = q - c;
        if (r.x < 0. && r.y * sign(c.y) < 0.) d = min(d, abs(length(r) - (uHalf.x > 30. ? 1. : 0.25)));
      }
    }
  }
  return d;
}
`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 p = vWp.xz;
  float inField = step(abs(p.x), uHalf.x + 0.05) * step(abs(p.y), uHalf.y + 0.05);
  vec3 col;
  float n1 = vnoise(p * 0.35), n2 = vnoise(p * 3.1), n3 = h21(floor(p * 40.));
  if (uSurf < 0.5) {
    // césped natural: franjas de corte alternas, manchas y grano
    float stripe = mod(floor((p.x + uHalf.x) / (uHalf.x * 2. / 18.)), 2.);
    float stripe2 = mod(floor((p.y + uHalf.y) / (uHalf.y * 2. / 10.)), 2.);
    col = vec3(0.16, 0.38, 0.12);
    col *= 0.9 + 0.1 * stripe + 0.035 * stripe2;
    col *= 0.86 + 0.2 * n1 * uDetail + 0.08 * (n2 - 0.5) * uDetail + 0.06 * (n3 - 0.5) * uDetail;
    // desgaste en las áreas
    float wear = smoothstep(uHalf.x - 6., uHalf.x - 1., abs(p.x)) * smoothstep(5., 1., abs(p.y)) * 0.5;
    col = mix(col, vec3(0.32, 0.3, 0.17), wear * n2);
    col *= mix(0.72, 1., inField);
  } else if (uSurf < 1.5) {
    col = vec3(0.12, 0.42, 0.18) * (0.9 + 0.12 * n2 * uDetail + 0.06 * (n3 - .5) * uDetail);
    col *= mix(0.6, 1., inField);
  } else if (uSurf < 2.5) {
    // parqué: tablas con vetas y pista pintada
    vec2 b = p * vec2(1.0, 6.0);
    float row = floor(b.y);
    float plank = floor(b.x * 0.5 + h21(vec2(row, 1.)) * 7.);
    float g = h21(vec2(plank, row));
    vec3 wood = mix(vec3(0.62, 0.42, 0.24), vec3(0.75, 0.53, 0.32), g);
    wood *= 0.92 + 0.08 * sin(p.x * 22. + g * 9. + vnoise(p * vec2(1., 14.)) * 4.);
    wood *= 1. - 0.25 * step(0.94, fract(b.y)) * uDetail;
    vec3 court = vec3(0.13, 0.33, 0.62);
    col = mix(wood * 0.75, mix(court, wood, 0.18), inField);
  } else {
    col = vec3(0.16, 0.36, 0.55) * (0.92 + 0.1 * n2 * uDetail);
    col = mix(vec3(0.58, 0.24, 0.16) * (0.9 + 0.1 * n1), col, inField);
  }
  float lw = uLineW * 0.5;
  float dl = lines(p);
  float aa = fwidth(dl) * 1.2 + 1e-4;
  float lm = 1. - smoothstep(lw - aa, lw + aa, dl);
  col = mix(col, vec3(0.93, 0.94, 0.9), lm * 0.94);
  diffuseColor.rgb = col;
}
`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = uSurf > 1.5 && uSurf < 2.5 ? 0.42 : mix(0.95, 0.55, uWet);`,
      );
  };
  mat.customProgramCacheKey = () => 'pitch-' + quality;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = quality !== 'low';
  mesh.userData.uniforms = U;
  return mesh;
}
