// Portería: postes y larguero, soportes, red con textura de malla y deformación al recibir el balón.
// Además vibración de poste/larguero cuando el balón los golpea.
import * as THREE from 'three';

let netTex = null;
function netTexture() {
  if (netTex) return netTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 3;
  // malla hexagonal aproximada (rombos)
  g.beginPath();
  g.moveTo(0, 32);
  g.lineTo(32, 0);
  g.lineTo(64, 32);
  g.lineTo(32, 64);
  g.closePath();
  g.stroke();
  netTex = new THREE.CanvasTexture(c);
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  netTex.anisotropy = 4;
  return netTex;
}

export function createGoal(mode, side, { quality = 'high' } = {}) {
  const g = new THREE.Group();
  const hx = mode.length / 2;
  const gw = mode.goalW,
    gh = mode.goalH,
    depth = mode.goalDepth;
  const r = 0.06;
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.35, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, metalness: 0.4 });
  const posts = new THREE.Group();
  const seg = quality === 'low' ? 8 : 16;
  const postGeo = new THREE.CylinderGeometry(r, r, gh + r, seg);
  for (const z of [-gw / 2 - r, gw / 2 + r]) {
    const p = new THREE.Mesh(postGeo, white);
    p.position.set(0, (gh + r) / 2, z);
    p.castShadow = true;
    posts.add(p);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, gw + 4 * r, seg), white);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0, gh + r, 0);
  bar.castShadow = true;
  posts.add(bar);
  posts.position.x = side * r;
  g.add(posts);
  // soportes traseros
  const thin = 0.022;
  const back = new THREE.Group();
  const addBar = (len, pos, rot) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(thin, thin, len, 6), dark);
    m.position.copy(pos);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    back.add(m);
  };
  addBar(gw, new THREE.Vector3(side * depth, 0.02, 0), [Math.PI / 2, 0, 0]);
  for (const z of [-gw / 2, gw / 2]) {
    addBar(depth, new THREE.Vector3((side * depth) / 2, 0.02, z), [0, 0, Math.PI / 2]);
    const diag = Math.hypot(depth, gh);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(thin, thin, diag, 6), dark);
    m.position.set((side * depth) / 2, gh / 2, z);
    m.rotation.z = side * Math.atan2(depth, gh);
    back.add(m);
  }
  g.add(back);
  // red: panel trasero deformable + techo + laterales
  const netMat = new THREE.MeshStandardMaterial({
    map: netTexture(),
    alphaMap: null,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.9,
    color: 0xf2f2f2,
    depthWrite: true,
  });
  const cell = 0.12;
  const mkPanel = (w, h, sx, sy) => {
    const geo = new THREE.PlaneGeometry(w, h, sx, sy);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / cell, (uv.getY(i) * h) / cell);
    const m = new THREE.Mesh(geo, netMat);
    return m;
  };
  const nx = quality === 'low' ? 10 : 26,
    ny = quality === 'low' ? 5 : 10;
  // panel trasero: inclinado desde el larguero (un poco atrás) hasta el fondo en el suelo
  const backNet = mkPanel(gw, Math.hypot(gh, depth * 0.55), nx, ny);
  backNet.rotation.y = Math.PI / 2;
  const tilt = Math.atan2(depth * 0.55, gh);
  backNet.rotation.order = 'YXZ';
  backNet.rotation.x = side * tilt * 0;
  // colocamos sus vértices a mano para la geometría inclinada
  const pos = backNet.geometry.attributes.position;
  const rest = new Float32Array(pos.count * 3);
  backNet.rotation.set(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + gw / 2) / gw; // 0..1 a lo ancho (z)
    const v = (pos.getY(i) + backNet.geometry.parameters.height / 2) / backNet.geometry.parameters.height; // 0 abajo, 1 arriba
    const y = v * gh;
    const x = side * (depth - v * depth * 0.55 + 0.0);
    const z = (u - 0.5) * gw;
    // un poco de holgura: la red cuelga
    const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.06;
    pos.setXYZ(i, x + side * sag, y, z);
    rest[i * 3] = x + side * sag;
    rest[i * 3 + 1] = y;
    rest[i * 3 + 2] = z;
  }
  pos.needsUpdate = true;
  backNet.geometry.computeVertexNormals();
  g.add(backNet);
  const topD = depth * 0.45;
  const top = mkPanel(topD, gw, 3, 6);
  top.rotation.x = -Math.PI / 2;
  top.rotation.z = Math.PI / 2;
  top.position.set((side * topD) / 2, gh, 0);
  g.add(top);
  for (const z of [-gw / 2, gw / 2]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(side * depth, 0);
    sh.lineTo(side * topD, gh);
    sh.lineTo(0, gh);
    sh.closePath();
    const geo = new THREE.ShapeGeometry(sh);
    const uv = geo.attributes.uv;
    const p2 = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p2.getX(i) / cell, p2.getY(i) / cell);
    const m = new THREE.Mesh(geo, netMat);
    m.position.z = z;
    g.add(m);
  }
  g.position.x = side * hx;
  // estado dinámico
  const vel = new Float32Array(pos.count);
  const off = new Float32Array(pos.count);
  let shake = 0;
  return {
    group: g,
    side,
    // impacto del balón en la red (coordenadas del mundo)
    hit(y, z, v) {
      for (let i = 0; i < pos.count; i++) {
        const dy = rest[i * 3 + 1] - y,
          dz = rest[i * 3 + 2] - z;
        const w = Math.exp(-(dy * dy + dz * dz) / 0.35);
        vel[i] += w * Math.min(v, 30) * 0.32;
      }
    },
    hitPost(v) {
      shake = Math.min(1, shake + v * 0.05);
    },
    update(dt) {
      let moving = false;
      for (let i = 0; i < pos.count; i++) {
        // muelle amortiguado hacia fuera de la portería
        const a = -off[i] * 90 - vel[i] * 7;
        vel[i] += a * dt;
        off[i] += vel[i] * dt;
        if (Math.abs(off[i]) > 1e-4 || Math.abs(vel[i]) > 1e-3) moving = true;
        pos.setX(i, rest[i * 3] + side * off[i]);
      }
      if (moving) pos.needsUpdate = true;
      if (shake > 0.001) {
        shake *= Math.exp(-dt * 7);
        const t = performance.now() * 0.06;
        posts.position.z = Math.sin(t) * 0.012 * shake;
        posts.position.y = Math.cos(t * 1.3) * 0.006 * shake;
      }
    },
  };
}
