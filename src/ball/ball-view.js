// Balón visual: una sola malla y un solo draw call con el diseño generado en el shader (32 paneles clásico o
// termosellado moderno), material físico con barniz, desenfoque por rotación, estela, squash & stretch,
// sombra de contacto, indicador de caída, contorno opcional y tamaño mínimo en pantalla (solo dibujo).
import * as THREE from 'three';

export const BALL_DESIGNS = {
  moderno: { name: 'Moderno', style: 1, base: '#f4f4f0', a: '#1d3c8f', b: '#e0322c' },
  clasico: { name: 'Clásico 32 paneles', style: 0, base: '#f6f6f2', a: '#141414', b: '#141414' },
  invierno: { name: 'Invierno', style: 1, base: '#f2d21a', a: '#1a1a1a', b: '#d23a12' },
  noche: { name: 'Noche', style: 1, base: '#f4f4f0', a: '#7a2bd6', b: '#16b7c9' },
  sala: { name: 'Sala', style: 1, base: '#f4f4f0', a: '#f06a12', b: '#202020' },
};

// Centros de paneles del icosaedro truncado: 12 pentágonos (vértices) + 20 hexágonos (caras).
function truncIcoCenters() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map((a) => new THREE.Vector3(...a).normalize());
  const f = [];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++) {
        const d = 1.1;
        if (v[i].distanceTo(v[j]) < d && v[i].distanceTo(v[k]) < d && v[j].distanceTo(v[k]) < d)
          f.push(v[i].clone().add(v[j]).add(v[k]).normalize());
      }
  return { pent: v, hex: f };
}

export function createBallView(scene, { radius = 0.11, design = 'moderno', quality = 'high' } = {}) {
  const d = BALL_DESIGNS[design] || BALL_DESIGNS.moderno;
  const seg = quality === 'low' ? 20 : 40;
  const geo = new THREE.SphereGeometry(radius, seg, Math.round(seg * 0.75));
  const mat =
    quality === 'low'
      ? new THREE.MeshStandardMaterial({ roughness: 0.4 })
      : new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const { pent, hex } = truncIcoCenters();
  const U = {
    uPent: { value: pent },
    uHex: { value: hex },
    uStyle: { value: d.style },
    uBase: { value: new THREE.Color(d.base) },
    uA: { value: new THREE.Color(d.a) },
    uB: { value: new THREE.Color(d.b) },
    uBlur: { value: 0 },
    uDirt: { value: 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvON = normalize(position);');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vON; uniform vec3 uPent[12]; uniform vec3 uHex[20]; uniform float uStyle, uBlur, uDirt; uniform vec3 uBase, uA, uB;
float seamFn; float panelId;
vec3 ballColor(vec3 n){
  vec3 c = uBase; seamFn = 1.;
  if (uStyle < 0.5) {
    // 32 paneles: voronoi ponderado (pentágonos algo menores)
    float b1 = -2., b2 = -2.; int bi = 0;
    for (int i = 0; i < 12; i++) { float s = dot(n, uPent[i]) - 0.045; if (s > b1) { b2 = b1; b1 = s; bi = i; } else if (s > b2) b2 = s; }
    float isP = 1.;
    for (int i = 0; i < 20; i++) { float s = dot(n, uHex[i]); if (s > b1) { b2 = b1; b1 = s; isP = 0.; } else if (s > b2) b2 = s; }
    if (isP > 0.5) c = uA;
    seamFn = smoothstep(0.0, 0.012, b1 - b2);
  } else {
    // termosellado: 6 paneles curvos + grafismo geométrico
    vec3 a = abs(n); float m = max(a.x, max(a.y, a.z));
    float e = m - (a.x + a.y + a.z - m) * 0.5;
    seamFn = smoothstep(0.0, 0.035, abs(sin((n.x * 2.1 + n.y * 1.3) * 3.14159) * sin((n.z * 1.7 - n.x) * 3.14159)) + 0.02);
    float band = sin(atan(n.z, n.x) * 3. + n.y * 6.);
    float tri = step(0.72, fract((n.x + n.y * 1.7 + n.z * 0.6) * 2.2)) * step(0.15, abs(n.y));
    if (band > 0.82) c = uA;
    else if (band < -0.9) c = uB;
    if (tri > 0.5) c = mix(c, uB, 0.85);
    c = mix(c, c * 0.97, e);
  }
  return c;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{ vec3 bc = ballColor(normalize(vON));
  // desenfoque por rotación: el diseño se funde hacia su color medio
  vec3 avg = mix(uBase, uA, uStyle < 0.5 ? 0.3 : 0.18);
  bc = mix(bc, avg, uBlur);
  bc *= mix(0.62, 1., mix(seamFn, 1., uBlur * 0.8));
  bc = mix(bc, vec3(0.32, 0.27, 0.18), uDirt);
  diffuseColor.rgb = bc; }`,
      );
  };
  mat.customProgramCacheKey = () => 'ball-' + quality;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = quality !== 'low';
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);
  // contorno opcional (casco invertido)
  const outline = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.18, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0xffe24a,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.85,
      depthTest: true,
    }),
  );
  outline.visible = false;
  group.add(outline);
  // sombra de contacto
  const sc = document.createElement('canvas');
  sc.width = sc.height = 64;
  const g = sc.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0.35)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(sc);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 2;
  scene.add(shadow);
  // indicador de caída
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.55, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfff27a,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 3;
  scene.add(ring);
  // estela
  const TRAIL = 18;
  const trailPos = new Float32Array(TRAIL * 2 * 3);
  const trailA = new Float32Array(TRAIL * 2);
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  tg.setAttribute('aA', new THREE.BufferAttribute(trailA, 1));
  const idx = [];
  for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  tg.setIndex(idx);
  const trail = new THREE.Mesh(
    tg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(0xffffff) }, uI: { value: 0 } },
      vertexShader:
        'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader:
        'uniform vec3 uC; uniform float uI; varying float vA; void main(){ gl_FragColor = vec4(uC * vA * uI, vA * uI); }',
    }),
  );
  trail.frustumCulled = false;
  scene.add(trail);
  const hist = [];
  const spinQ = new THREE.Quaternion();
  const tmpQ = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const prev = new THREE.Vector3();
  let squash = 0;
  let squashV = 0;
  const opts = { outline: false, minPx: 5, trail: true, indicator: true };
  const view = {
    group,
    mesh,
    opts,
    radius,
    setDesign(name) {
      const dd = BALL_DESIGNS[name] || BALL_DESIGNS.moderno;
      U.uStyle.value = dd.style;
      U.uBase.value.set(dd.base);
      U.uA.value.set(dd.a);
      U.uB.value.set(dd.b);
    },
    bounce(v) {
      squashV -= Math.min(v, 14) * 0.9;
    },
    // pos: posición de render, vel: velocidad, spin: efecto (rad/s), land: punto de caída previsto o null
    update(dt, pos, vel, spin, camera, land, viewportH = 1080) {
      // rotación: rodando ω = v/r alrededor de up×v; en el aire, el efecto de la simulación
      const onGround = pos.y < radius + 0.02;
      if (onGround) {
        axis.set(vel.z, 0, -vel.x);
        const w = axis.length() / radius;
        if (w > 1e-4) {
          axis.normalize();
          tmpQ.setFromAxisAngle(axis, w * dt);
          spinQ.premultiply(tmpQ);
        }
        U.uBlur.value = THREE.MathUtils.clamp((w - 25) / 60, 0, 0.85);
      } else if (spin) {
        axis.set(spin.x, spin.y, spin.z);
        const w = axis.length();
        if (w > 1e-4) {
          axis.normalize();
          tmpQ.setFromAxisAngle(axis, w * dt);
          spinQ.premultiply(tmpQ);
        }
        U.uBlur.value = THREE.MathUtils.clamp((w - 20) / 50, 0, 0.8);
      }
      mesh.quaternion.copy(spinQ);
      // squash & stretch: muelle tras cada bote; estiramiento leve a gran velocidad
      squashV += (-squash * 600 - squashV * 28) * dt;
      squash += squashV * dt;
      const sp = vel.length();
      const st = THREE.MathUtils.clamp((sp - 15) * 0.004, 0, 0.07);
      const sq = THREE.MathUtils.clamp(squash * 0.02, -0.18, 0.12);
      group.scale.set(1 - sq * 0.5 + 0, 1 + sq, 1 - sq * 0.5);
      if (st > 0 && !onGround) {
        // estirar en la dirección del movimiento (sin girar el diseño)
        group.scale.multiplyScalar(1);
        mesh.scale.set(1, 1, 1);
      }
      group.position.copy(pos);
      if (squash < 0) group.position.y = Math.max(radius * (1 + sq), pos.y);
      // tamaño mínimo en pantalla (solo dibujo, la física no cambia)
      let k = 1;
      if (camera && opts.minPx > 0) {
        const dist = camera.position.distanceTo(pos);
        const px = ((radius / dist) * viewportH) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
        if (px < opts.minPx) k = opts.minPx / px;
      }
      mesh.scale.setScalar(k);
      outline.scale.setScalar(k);
      outline.visible = opts.outline;
      // sombra de contacto: más grande y tenue cuanto más alto
      const h = Math.max(0, pos.y - radius);
      shadow.position.set(pos.x, 0.012, pos.z);
      const s = radius * 2.6 * k + h * 0.12;
      shadow.scale.set(s, s, 1);
      shadow.material.opacity = THREE.MathUtils.clamp(0.75 - h * 0.08, 0.08, 0.75);
      // indicador de caída
      const showRing = opts.indicator && land && h > 1.6;
      ring.material.opacity += ((showRing ? 0.55 : 0) - ring.material.opacity) * Math.min(1, dt * 8);
      if (land) ring.position.set(land.x, 0.015, land.z);
      ring.scale.setScalar(0.8 + Math.min(1.5, h * 0.08));
      // estela a gran velocidad
      hist.unshift(pos.clone());
      if (hist.length > TRAIL) hist.pop();
      const intensity = opts.trail ? THREE.MathUtils.clamp((sp - 16) / 14, 0, 1) : 0;
      trail.material.uniforms.uI.value = intensity * 0.5;
      if (intensity > 0 && camera) {
        const side = new THREE.Vector3();
        for (let i = 0; i < TRAIL; i++) {
          const p = hist[Math.min(i, hist.length - 1)];
          const q = hist[Math.min(i + 1, hist.length - 1)];
          side
            .subVectors(p, q)
            .cross(camera.getWorldDirection(axis))
            .normalize()
            .multiplyScalar(radius * 0.8 * (1 - i / TRAIL));
          trailPos.set(
            [p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z],
            i * 6,
          );
          trailA[i * 2] = trailA[i * 2 + 1] = 1 - i / TRAIL;
        }
        tg.attributes.position.needsUpdate = true;
        tg.attributes.aA.needsUpdate = true;
      }
      prev.copy(pos);
    },
    setVisible(v) {
      group.visible = shadow.visible = v;
      if (!v) ring.material.opacity = 0;
    },
    dispose() {
      for (const o of [group, shadow, ring, trail]) {
        scene.remove(o);
        o.traverse((c) => {
          c.geometry?.dispose();
          c.material?.dispose();
        });
      }
    },
  };
  return view;
}
