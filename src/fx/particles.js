// Partículas en CPU (pocos cientos): polvo/hierba al botar, chispas en el poste, confeti en el gol,
// salpicaduras con lluvia. Un único Points con color y tamaño por partícula.
import * as THREE from 'three';

export class Particles {
  constructor(scene, max = 1500) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 4), 4);
    this.size = new THREE.BufferAttribute(new Float32Array(max), 1);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('aCol', this.col);
    geo.setAttribute('aSize', this.size);
    this.baseCol = new Float32Array(max * 3);
    this.mesh = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uScale: { value: 800 } },
        vertexShader: `attribute vec4 aCol; attribute float aSize; varying vec4 vC; uniform float uScale;
          void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - .5; if (dot(d,d) > .25) discard; gl_FragColor = vC; }`,
      }),
    );
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  emit(
    x,
    y,
    z,
    {
      count = 10,
      speed = 2,
      up = 1.5,
      color = [1, 1, 1],
      life = 0.8,
      size = 0.05,
      drag = 1.5,
      gravity = 9.8,
      spread = 1,
    } = {},
  ) {
    for (let k = 0; k < count; k++) {
      const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.p.set([x, y, z], i * 3);
      this.v.set([Math.cos(a) * s * spread, up * (0.5 + Math.random()), Math.sin(a) * s * spread], i * 3);
      this.life[i] = life * (0.6 + Math.random() * 0.6);
      this.age[i] = 0;
      this.drag[i] = drag;
      this.grav[i] = gravity;
      const c = Array.isArray(color[0]) ? color[Math.floor(Math.random() * color.length)] : color;
      this.baseCol.set(c, i * 3);
      this.size.array[i] = size * (0.6 + Math.random() * 0.8);
    }
  }
  update(dt) {
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.col.array[i * 4 + 3] = 0;
        continue;
      }
      alive++;
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k;
      this.v[i * 3 + 2] *= k;
      this.v[i * 3 + 1] = this.v[i * 3 + 1] * k - this.grav[i] * dt;
      for (let j = 0; j < 3; j++) this.p[i * 3 + j] += this.v[i * 3 + j] * dt;
      if (this.p[i * 3 + 1] < 0.01) {
        this.p[i * 3 + 1] = 0.01;
        this.v[i * 3 + 1] *= -0.2;
      }
      this.pos.array.set(this.p.subarray(i * 3, i * 3 + 3), i * 3);
      this.col.array[i * 4] = this.baseCol[i * 3];
      this.col.array[i * 4 + 1] = this.baseCol[i * 3 + 1];
      this.col.array[i * 4 + 2] = this.baseCol[i * 3 + 2];
      this.col.array[i * 4 + 3] = 1 - t * t;
    }
    if (!alive) this.n = 0;
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
  }
}
