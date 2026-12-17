// Escenarios: estadio (noche, día, atardecer, lluvia), pabellón de sala, jaula urbana nocturna y azotea al
// atardecer. Todo es geometría procedimental y texturas de canvas generadas aquí (sin assets externos).
import * as THREE from 'three';
import { createPitch } from './pitch.js';
import { createGoal } from './goal.js';
import { DEFAULT_TEAMS } from '../ui/teams.js';

const SPONSORS = DEFAULT_TEAMS.map((t) => t.sponsor).filter(Boolean);

function skyDome(top, mid, bottom, { sun = null, stars = 0 } = {}) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uMid: { value: new THREE.Color(mid) },
      uBot: { value: new THREE.Color(bottom) },
      uSun: { value: sun ? new THREE.Vector3(...sun.dir).normalize() : new THREE.Vector3(0, -1, 0) },
      uSunC: { value: new THREE.Color(sun ? sun.color : 0) },
      uStars: { value: stars },
    },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 uTop,uMid,uBot,uSun,uSunC; uniform float uStars; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float y = vD.y; vec3 c = y > 0. ? mix(uMid, uTop, pow(clamp(y,0.,1.),0.6)) : mix(uMid, uBot, clamp(-y*4.,0.,1.));
        float s = max(dot(vD, uSun), 0.); c += uSunC * (pow(s, 600.) * 6. + pow(s, 12.) * 0.35);
        if (uStars > 0.) { vec3 q = floor(vD * 420.); float st = step(0.9975, h(q)) * smoothstep(0.05, 0.4, y); c += st * uStars; }
        gl_FragColor = vec4(c, 1.); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

// Público: quads instanciados con siluetas, colores de camiseta por zona y animación en el shader.
function crowdTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    const x = i * 64;
    g.fillStyle = '#fff';
    // torso (variaciones)
    g.beginPath();
    g.ellipse(x + 32, 52, 17 + i * 1.5, 18, 0, Math.PI, 0);
    g.fill();
    g.fillRect(x + 15 - i, 50, 34 + i * 2, 14);
    // cabeza: canal rojo = piel
    g.fillStyle = '#f00';
    g.beginPath();
    g.arc(x + 32, 22, 10, 0, Math.PI * 2);
    g.fill();
    if (i === 2) {
      // bufanda/brazos levantados
      g.fillStyle = '#fff';
      g.fillRect(x + 8, 8, 6, 34);
      g.fillRect(x + 50, 8, 6, 34);
    }
    if (i === 3) {
      g.fillStyle = '#0f0'; // gorro (canal verde)
      g.fillRect(x + 22, 10, 20, 7);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function createCrowd(seats, colors, { quality }) {
  const n = seats.length;
  const geo = new THREE.PlaneGeometry(0.62, 0.62);
  geo.translate(0, 0.31, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: false,
    alphaTest: 0.5,
    uniforms: {
      uMap: { value: crowdTexture() },
      uTime: { value: 0 },
      uExcite: { value: 0.2 },
      uLight: { value: 1 },
    },
    vertexShader: `attribute vec4 aInfo; attribute vec3 aColor; varying vec2 vUv; varying vec3 vCol; varying float vSkin;
      uniform float uTime, uExcite;
      void main(){ vUv = vec2((uv.x + aInfo.y) * 0.25, uv.y); vCol = aColor; vSkin = aInfo.w;
        vec3 p = position; float ph = aInfo.x;
        float jump = max(0., sin(uTime * (5.5 + aInfo.z * 2.) + ph)) * uExcite * 0.32;
        float sway = sin(uTime * 1.3 + ph) * 0.03;
        p.y += jump; p.x += sway;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uLight; varying vec2 vUv; varying vec3 vCol; varying float vSkin;
      void main(){ vec4 t = texture2D(uMap, vUv); float a = max(max(t.r, t.g), t.b); if (a < 0.5) discard;
        vec3 skin = mix(vec3(0.95,0.75,0.6), vec3(0.35,0.22,0.14), vSkin);
        vec3 c = t.g > 0.5 && t.r < 0.5 ? vCol * 0.6 : (t.r > 0.5 && t.g < 0.5 ? skin : vCol);
        gl_FragColor = vec4(c * uLight, 1.); }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const info = new Float32Array(n * 4);
  const col = new Float32Array(n * 3);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const c = new THREE.Color();
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const st = seats[i];
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);
    const k = 0.85 + rnd() * 0.3;
    s.set(k, k, k);
    m4.compose(new THREE.Vector3(st.x, st.y, st.z), q, s);
    mesh.setMatrixAt(i, m4);
    info.set([rnd() * 6.28, Math.floor(rnd() * 4), rnd(), rnd()], i * 4);
    const pal = colors[st.zone % colors.length];
    c.set(rnd() < 0.72 ? pal : ['#e8e8e8', '#2a2a2a', '#5a6f8a', '#8a3a3a'][Math.floor(rnd() * 4)]);
    c.multiplyScalar(0.75 + rnd() * 0.35);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
  mesh.frustumCulled = false;
  mesh.userData.quality = quality;
  return mesh;
}

// Vallas LED con patrocinadores ficticios (textura animada por desplazamiento).
function adBoards(L, W, gap, h = 0.9) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 64;
  const g = c.getContext('2d');
  const cols = ['#0b1f3a', '#3a0b1f', '#0b3a26', '#26260b'];
  const n = 8;
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect((i * 2048) / n, 0, 2048 / n, 64);
    g.fillStyle = '#ffffff';
    g.font = 'bold 40px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(SPONSORS[i % SPONSORS.length].toUpperCase(), ((i + 0.5) * 2048) / n, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  mat.color.setScalar(1.4);
  const grp = new THREE.Group();
  const mk = (len, x, z, ry) => {
    const geo = new THREE.BoxGeometry(len, h, 0.12);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 30));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, h / 2, z);
    m.rotation.y = ry;
    grp.add(m);
  };
  mk(L + 4, 0, -W / 2 - gap, 0);
  mk(L + 4, 0, W / 2 + gap, Math.PI);
  mk(W * 0.42, -L / 2 - gap, -W * 0.3, Math.PI / 2);
  mk(W * 0.42, -L / 2 - gap, W * 0.3, Math.PI / 2);
  mk(W * 0.42, L / 2 + gap, -W * 0.3, -Math.PI / 2);
  mk(W * 0.42, L / 2 + gap, W * 0.3, -Math.PI / 2);
  grp.userData.tex = tex;
  return grp;
}

// Graderío escalonado a lo largo de un lado; devuelve asientos para el público.
function stand(len, rows, rowD, rowH, base, mat, seats, place, zone) {
  const grp = new THREE.Group();
  const geo = new THREE.BoxGeometry(len, rowH, rowD);
  for (let r = 0; r < rows; r++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, base + r * rowH + rowH / 2, r * rowD + rowD / 2);
    m.receiveShadow = false;
    grp.add(m);
  }
  // muro trasero
  const back = new THREE.Mesh(new THREE.BoxGeometry(len, rows * rowH + 6, 0.5), mat);
  back.position.set(0, (rows * rowH + 6) / 2, rows * rowD + 0.25);
  grp.add(back);
  const step = 0.62;
  for (let r = 0; r < rows; r++)
    for (let x = -len / 2 + 0.5; x < len / 2 - 0.5; x += step) {
      if ((((x * 7.13 + r * 3.7) % 1) + 1) % 1 < 0.08) continue; // huecos
      seats.push(place(x, base + (r + 1) * rowH, r * rowD + rowD * 0.45, zone));
    }
  return grp;
}

function rainSystem(area) {
  const n = 9000;
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const x = (Math.random() - 0.5) * area,
      y = Math.random() * 40,
      z = (Math.random() - 0.5) * area * 0.7;
    pos.set([x, y, z, x + 0.05, y - 0.55, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `uniform float uTime; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y - uTime * 22., 40.); vA = 0.25;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.75, 0.82, 0.95, vA); }`,
  });
  const ls = new THREE.LineSegments(geo, mat);
  ls.frustumCulled = false;
  return ls;
}

// Haz de luz falso (volumétrico barato): cono aditivo con degradado.
function beam(from, to, radius, color) {
  const len = from.distanceTo(to);
  const geo = new THREE.ConeGeometry(radius, len, 24, 1, true);
  geo.translate(0, -len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Color(color) }, uLen: { value: len }, uI: { value: 0.07 } },
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; uniform float uLen; void main(){ vT = -position.y / uLen;
      vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uI; varying float vT; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = (1. - vT) * edge * uI; gl_FragColor = vec4(uC * a, a); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(from);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
  m.renderOrder = 5;
  return m;
}

function shadowLight(light, half, size) {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  const c = light.shadow.camera;
  c.left = -half;
  c.right = half;
  c.top = half;
  c.bottom = -half;
  c.near = 10;
  c.far = 260;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.03;
}

// opts: { time: 'noche'|'dia'|'atardecer'|'lluvia', quality: 'low'|'balanced'|'high'|'ultra', colors: [home, away] }
export function createVenue(scene, mode, opts = {}) {
  const quality = opts.quality || 'balanced';
  const venue = mode.venue;
  const time = opts.time || (venue === 'rooftop' ? 'atardecer' : venue === 'stadium' ? 'noche' : 'noche');
  const L = mode.length,
    W = mode.width;
  const root = new THREE.Group();
  scene.add(root);
  const upd = [];
  const shadowSize = quality === 'low' ? 0 : quality === 'balanced' ? 2048 : 4096;
  const colors = opts.colors || ['#c0392b', '#1f5fa8'];
  const surface =
    venue === 'pavilion' ? 'parquet' : venue === 'rooftop' ? 'court' : venue === 'cage' ? 'turf' : 'grass';
  const wet = time === 'lluvia' ? 1 : 0;
  const pitch = createPitch(mode, { surface, quality, wet });
  root.add(pitch);
  const goals = [createGoal(mode, -1, { quality }), createGoal(mode, 1, { quality })];
  for (const g of goals) root.add(g.group);
  let crowd = null;
  let rain = null;
  const lights = [];
  const sunDir = {
    noche: [0.3, 0.25, -0.6],
    dia: [0.4, 0.8, 0.3],
    atardecer: [-0.8, 0.13, 0.35],
    lluvia: [0.3, 0.25, -0.6],
  }[time];
  if (venue === 'stadium') {
    const sky =
      time === 'dia'
        ? skyDome(0x3d7fd1, 0xb9d4ee, 0x4a5a40, { sun: { dir: sunDir, color: 0xfff1d0 } })
        : time === 'atardecer'
          ? skyDome(0x2a3d78, 0xf09a5a, 0x3a2a2a, { sun: { dir: sunDir, color: 0xffb070 } })
          : skyDome(0x02040c, 0x0e1630, 0x05070c, { stars: time === 'noche' ? 0.9 : 0 });
    root.add(sky);
    if (time === 'lluvia') scene.fog = new THREE.FogExp2(0x1a2230, 0.006);
    // gradas a los cuatro lados
    const seats = [];
    const standMat = new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.85 });
    const sideLen = L + 30,
      endLen = W + 18;
    const rows = quality === 'low' ? 18 : 26;
    const gapS = 7,
      gapE = 9;
    const mkSide = (len, x, z, ry, zone) => {
      const st = stand(
        len,
        rows,
        0.85,
        0.42,
        1.2,
        standMat,
        seats,
        (lx, ly, lz, zz) => {
          const v = new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
          return { x: v.x + x, y: ly, z: v.z + z, yaw: ry + Math.PI, zone: zz };
        },
        zone,
      );
      st.position.set(x, 0, z);
      st.rotation.y = ry;
      root.add(st);
    };
    mkSide(sideLen, 0, -W / 2 - gapS, Math.PI, 2);
    mkSide(sideLen, 0, W / 2 + gapS, 0, 3);
    mkSide(endLen, -L / 2 - gapE, 0, -Math.PI / 2, 0);
    mkSide(endLen, L / 2 + gapE, 0, Math.PI / 2, 1);
    const maxSeats = { low: 6000, balanced: 14000, high: 24000, ultra: 32000 }[quality] || 14000;
    const use =
      seats.length > maxSeats ? seats.filter((_, i) => i % Math.ceil(seats.length / maxSeats) === 0) : seats;
    crowd = createCrowd(use, [colors[0], colors[1], colors[0], colors[1]], { quality });
    root.add(crowd);
    // techo con bancos de focos en el borde
    const roofH = 1.2 + rows * 0.42 + 6;
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1b2028,
      roughness: 0.7,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    lampMat.color.setScalar(time === 'dia' ? 1.2 : 6);
    for (const sz of [-1, 1]) {
      // el techo de la tribuna principal (lado de la cámara) va más alto para dejar sitio al pórtico de TV
      const rh = sz > 0 ? roofH + 6 : roofH;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(sideLen + 10, 0.6, 26), roofMat);
      roof.position.set(0, rh, sz * (W / 2 + gapS + 10));
      root.add(roof);
      for (let i = -5; i <= 5; i++) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.5, 0.8), lampMat);
        lamp.position.set(i * (L / 10.5), rh - 0.5, sz * (W / 2 + gapS - 2.5));
        lamp.rotation.x = sz * 0.5;
        root.add(lamp);
        if (time !== 'dia' && quality !== 'low' && i % 2 === 0)
          root.add(
            beam(
              lamp.position.clone(),
              new THREE.Vector3(i * (L / 10.5) * 0.7, 0, -sz * W * 0.15),
              9,
              0xdfe8ff,
            ),
          );
      }
    }
    // vallas publicitarias
    const boards = adBoards(L, W, 3.2);
    root.add(boards);
    upd.push((dt) => (boards.userData.tex.offset.x -= dt * 0.03));
    // luces
    if (time === 'dia' || time === 'atardecer') {
      const sun = new THREE.DirectionalLight(
        time === 'dia' ? 0xfff4e2 : 0xffb47a,
        time === 'dia' ? 3.2 : 2.4,
      );
      sun.position.set(sunDir[0] * 150, sunDir[1] * 150, sunDir[2] * 150);
      if (shadowSize) shadowLight(sun, L * 0.62, shadowSize);
      root.add(sun, sun.target);
      lights.push(sun);
      root.add(
        new THREE.HemisphereLight(time === 'dia' ? 0xbcd6ff : 0x8a7aa8, 0x3b4a2a, time === 'dia' ? 1.1 : 0.7),
      );
    } else {
      root.add(new THREE.HemisphereLight(0x5068a0, 0x1a2418, 0.55));
      // dos focos principales con sombra (sombras cruzadas típicas de partido nocturno)
      const fl = [
        [-0.45, 1, -1],
        [0.45, 1, 1],
      ];
      fl.forEach(([fx, fy, fz], k) => {
        const d = new THREE.DirectionalLight(0xeef2ff, k === 0 ? 2.4 : 1.6);
        d.position.set(fx * L, fy * 60, fz * (W / 2 + 30));
        if (shadowSize && (k === 0 || quality === 'high' || quality === 'ultra'))
          shadowLight(d, L * 0.62, shadowSize);
        root.add(d, d.target);
        lights.push(d);
      });
      const fill = new THREE.DirectionalLight(0xc8d4ff, 0.8);
      fill.position.set(0, 50, 0);
      root.add(fill);
    }
  } else if (venue === 'pavilion') {
    root.add(skyDome(0x0a0d12, 0x0a0d12, 0x0a0d12));
    const hallL = L + 16,
      hallW = W + 34,
      hallH = 12;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.9, side: THREE.BackSide });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(hallL, hallH, hallW), wallMat);
    hall.position.y = hallH / 2 - 0.01;
    root.add(hall);
    const floorOut = new THREE.Mesh(
      new THREE.PlaneGeometry(hallL, hallW),
      new THREE.MeshStandardMaterial({ color: 0x5a3e28, roughness: 0.5 }),
    );
    floorOut.rotation.x = -Math.PI / 2;
    floorOut.position.y = -0.005;
    root.add(floorOut);
    // gradas laterales pequeñas con público
    const seats = [];
    const standMat = new THREE.MeshStandardMaterial({ color: 0x3a4a5a, roughness: 0.8 });
    // grada en el lado opuesto a la cámara
    const st = stand(
      L,
      8,
      0.8,
      0.45,
      0.6,
      standMat,
      seats,
      (x, y, z, zone) => ({ x: -x, y, z: -(W / 2 + 4 + z), yaw: 0, zone }),
      0,
    );
    st.position.set(0, 0, -(W / 2 + 4));
    st.rotation.y = Math.PI;
    root.add(st);
    crowd = createCrowd(seats, colors, { quality });
    root.add(crowd);
    // cerchas y luminarias del techo
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    lampMat.color.setScalar(5);
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x40464e, metalness: 0.6, roughness: 0.4 });
    for (let i = -3; i <= 3; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.8, hallW), trussMat);
      t.position.set((i * hallL) / 7.5, hallH - 0.6, 0);
      root.add(t);
      for (const z of [-W / 4, W / 4]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 0.6), lampMat);
        l.position.set((i * hallL) / 7.5, hallH - 1.1, z);
        root.add(l);
      }
    }
    root.add(new THREE.HemisphereLight(0xf0f2ff, 0x4a3a2a, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-10, 40, 14);
    if (shadowSize) shadowLight(key, Math.max(L, W) * 0.65, Math.min(2048, shadowSize));
    root.add(key, key.target);
    lights.push(key);
    const boards = adBoards(L, W, 1.6, 0.7);
    root.add(boards);
  } else {
    // jaula urbana (noche) o azotea (atardecer)
    const rooftop = venue === 'rooftop';
    root.add(
      rooftop
        ? skyDome(0x24336b, 0xf28a4e, 0x1d1a24, { sun: { dir: sunDir, color: 0xffa060 } })
        : skyDome(0x03050c, 0x101a30, 0x06080c, { stars: 0.6 }),
    );
    // ciudad: bloques con ventanas iluminadas
    const winTex = (() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#0c0f16';
      g.fillRect(0, 0, 64, 128);
      for (let y = 4; y < 128; y += 8)
        for (let x = 4; x < 64; x += 8) {
          if (Math.random() < 0.45) {
            g.fillStyle = Math.random() < 0.7 ? '#ffd890' : '#a8c8ff';
            g.fillRect(x, y, 4, 4);
          }
        }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    })();
    const bMat = new THREE.MeshBasicMaterial({ map: winTex, color: rooftop ? 0x9a8a9a : 0xffffff });
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + r() * 0.05;
      const d = 90 + r() * 120;
      const h = 15 + r() * 70;
      const w = 10 + r() * 18;
      const geo = new THREE.BoxGeometry(w, h, w);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (w / 8), uv.getY(k) * (h / 16));
      const b = new THREE.Mesh(geo, bMat);
      b.position.set(Math.cos(a) * d, h / 2 - (rooftop ? 40 : 0), Math.sin(a) * d);
      root.add(b);
    }
    // valla: postes y malla
    const fenceH = rooftop ? 1.4 : 4;
    const fenceTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d');
      g.strokeStyle = 'rgba(200,210,220,1)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(32, 32);
      g.moveTo(32, 0);
      g.lineTo(0, 32);
      g.stroke();
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    })();
    const fenceMat = rooftop
      ? new THREE.MeshPhysicalMaterial({
          color: 0xbfd8e8,
          transparent: true,
          opacity: 0.18,
          roughness: 0.05,
          transmission: 0,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshStandardMaterial({
          map: fenceTex,
          transparent: true,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
          metalness: 0.5,
          roughness: 0.5,
        });
    const off = mode.walls ? 0.6 : 2.2;
    const fx = L / 2 + off,
      fz = W / 2 + off;
    const addFence = (len, x, z, ry) => {
      const geo = new THREE.PlaneGeometry(len, fenceH);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len * 5, uv.getY(k) * fenceH * 5);
      const m = new THREE.Mesh(geo, fenceMat);
      m.position.set(x, fenceH / 2, z);
      m.rotation.y = ry;
      root.add(m);
    };
    addFence(L + off * 2, 0, -fz, 0);
    // el lado de la cámara queda abierto (la valla taparía el juego)
    if (rooftop) addFence(L + off * 2, 0, fz, 0);
    addFence(W + off * 2, -fx, 0, Math.PI / 2);
    addFence(W + off * 2, fx, 0, Math.PI / 2);
    // paredes de rebote (modo paredes)
    if (mode.walls) {
      const wm = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.6 });
      const wh = 1.1;
      const wall = (len, x, z, ry) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, wh, 0.15), wm);
        m.position.set(x, wh / 2, z);
        m.rotation.y = ry;
        root.add(m);
      };
      wall(L + 1.2, 0, -W / 2 - 0.68, 0);
      wall(L + 1.2, 0, W / 2 + 0.68, 0);
      const seg = (W - mode.goalW) / 2;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          wall(seg, sx * (L / 2 + 0.68), sz * (mode.goalW / 2 + seg / 2), Math.PI / 2);
    }
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5a6270, metalness: 0.7, roughness: 0.4 });
    for (let x = -fx; x <= fx + 0.01; x += (2 * fx) / Math.max(2, Math.round(L / 6)))
      for (const z of rooftop ? [-fz, fz] : [-fz]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, fenceH, 8), postMat);
        p.position.set(x, fenceH / 2, z);
        root.add(p);
      }
    const ground = new THREE.Mesh(
      rooftop ? new THREE.PlaneGeometry(L + 18, W + 18) : new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: rooftop ? 0x3a3530 : 0x24262a, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    root.add(ground);
    if (rooftop) {
      const sun = new THREE.DirectionalLight(0xffb070, 2.6);
      sun.position.set(sunDir[0] * 80, sunDir[1] * 80 + 10, sunDir[2] * 80);
      if (shadowSize) shadowLight(sun, Math.max(L, W) * 0.7, Math.min(2048, shadowSize));
      root.add(sun, sun.target);
      lights.push(sun);
      root.add(new THREE.HemisphereLight(0x8090c8, 0x5a3a2a, 0.9));
    } else {
      // cuatro torres de luz
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      lampMat.color.setScalar(7);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 10, 8), postMat);
          pole.position.set(sx * (fx + 1), 5, sz * (fz + 1));
          root.add(pole);
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.3), lampMat);
          lamp.position.set(sx * (fx + 0.7), 10, sz * (fz + 0.7));
          lamp.lookAt(0, 0, 0);
          root.add(lamp);
          if (quality !== 'low')
            root.add(
              beam(lamp.position.clone(), new THREE.Vector3(-sx * L * 0.15, 0, -sz * W * 0.15), 7, 0xfff0d8),
            );
        }
      root.add(new THREE.HemisphereLight(0x4a5a80, 0x1a1a1a, 0.6));
      const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
      key.position.set(-fx - 1, 18, -fz - 1);
      if (shadowSize) shadowLight(key, Math.max(L, W) * 0.7, Math.min(2048, shadowSize));
      root.add(key, key.target);
      lights.push(key);
      const key2 = new THREE.DirectionalLight(0xfff2e0, 1.3);
      key2.position.set(fx + 1, 18, fz + 1);
      root.add(key2, key2.target);
    }
  }
  if (time === 'lluvia') {
    rain = rainSystem(Math.max(L, 60) + 40);
    root.add(rain);
  }
  let t = 0;
  return {
    root,
    pitch,
    goals,
    lights,
    crowd,
    time,
    // emoción del público 0..1 (goles, ocasiones)
    setExcitement(x) {
      if (crowd) crowd.material.uniforms.uExcite.value = x;
    },
    update(dt) {
      t += dt;
      if (crowd) crowd.material.uniforms.uTime.value = t;
      if (rain) rain.material.uniforms.uTime.value = t;
      for (const g of goals) g.update(dt);
      for (const f of upd) f(dt);
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      });
      scene.fog = null;
    },
  };
}
