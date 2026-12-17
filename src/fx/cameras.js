// Cámaras: TV lateral, lateral cercana (modos pequeños), dinámica, detrás del jugador, vertical (de
// portería a portería) y cenital; más las de repetición y celebración. Todas suavizadas.
import * as THREE from 'three';

export const CAMERA_VIEWS = [
  { id: 'tv', name: 'TV' },
  { id: 'side', name: 'Lateral cercana' },
  { id: 'dynamic', name: 'Dinámica' },
  { id: 'behind', name: 'Detrás del jugador' },
  { id: 'vertical', name: 'Vertical' },
  { id: 'top', name: 'Cenital' },
];

const v3 = () => new THREE.Vector3();

export class CameraRig {
  constructor(camera, mode) {
    this.cam = camera;
    this.mode = mode;
    this.view = mode.camera === 'tv' ? 'tv' : mode.camera === 'dynamic' ? 'dynamic' : 'side';
    this.pos = v3();
    this.look = v3();
    this.fov = 30;
    this.shake = 0;
    this.override = null; // { kind, t, ... } para repetición/celebración
    this.first = true;
    this.zoom = 1;
    this._t = v3();
    this._l = v3();
  }
  setView(id) {
    this.view = id;
    this.first = true;
  }
  cycle() {
    const i = CAMERA_VIEWS.findIndex((v) => v.id === this.view);
    this.setView(CAMERA_VIEWS[(i + 1) % CAMERA_VIEWS.length].id);
    return CAMERA_VIEWS.find((v) => v.id === this.view).name;
  }
  addShake(x) {
    this.shake = Math.min(1.2, this.shake + x);
  }
  // Base de movimiento para la entrada: «derecha» y «arriba» de la pantalla proyectadas al suelo.
  inputBasis() {
    const f = this.cam.getWorldDirection(v3());
    f.y = 0;
    if (f.lengthSq() < 1e-6) f.set(0, 0, -1);
    f.normalize();
    const r = new THREE.Vector3(-f.z, 0, f.x);
    // en vistas casi verticales, la «arriba» es la dirección de la pantalla
    return { rx: r.x, rz: r.z, ux: f.x, uz: f.z };
  }
  // focus: { x, y, z } (balón), player: jugador humano { x, z, yaw }, attackDir: ±1 del equipo humano
  update(dt, focus, player, attackDir = 1, aspect = 16 / 9) {
    const md = this.mode;
    const L = md.length,
      W = md.width;
    const T = this._t,
      Lk = this._l;
    let fov = 30;
    let lerp = 3.2;
    const view = this.override ? this.override.kind : this.view;
    const narrow = aspect < 1.2; // móvil vertical: más lejos
    if (view === 'tv') {
      const big = L > 60;
      // pórtico de la grada principal (encima de la última fila)
      const dist = big ? W / 2 + 24 : W / 2 + 16;
      const h = big ? 21 : 11;
      const fx = THREE.MathUtils.clamp(focus.x * 0.9, -L / 2 + 8, L / 2 - 8);
      T.set(fx, h, dist + focus.z * 0.15);
      Lk.set(fx + (focus.x - fx) * 0.6, 0, focus.z * 0.55 + 2);
      fov = (big ? 26 : 30) * this.zoom * (narrow ? 1.5 : 1);
    } else if (view === 'side') {
      const dist = W / 2 + (L > 30 ? 12 : 11);
      T.set(focus.x * 0.85, L > 30 ? 9 : 8, dist);
      Lk.set(focus.x, 0, focus.z * 0.6);
      fov = 40 * this.zoom * (narrow ? 1.4 : 1);
    } else if (view === 'dynamic') {
      const p = player || focus;
      T.set(p.x - attackDir * 9, 7.5, p.z + 9);
      Lk.set(focus.x + attackDir * 4, 0.5, focus.z);
      fov = 46 * (narrow ? 1.25 : 1);
      lerp = 2.6;
    } else if (view === 'behind') {
      const p = player || focus;
      T.set(p.x - attackDir * 11, 5.5, p.z * 0.85);
      Lk.set(p.x + attackDir * 10, 0.5, p.z * 0.7 + focus.z * 0.3);
      fov = 50;
      lerp = 3;
    } else if (view === 'vertical') {
      T.set(focus.x - attackDir * (L > 60 ? 30 : 14), L > 60 ? 22 : 12, focus.z * 0.5);
      Lk.set(focus.x + attackDir * 6, 0, focus.z * 0.6);
      fov = 45;
    } else if (view === 'top') {
      T.set(focus.x, L > 60 ? 55 : 28, focus.z + 6);
      Lk.set(focus.x, 0, focus.z);
      fov = 42 * (narrow ? 1.35 : 1);
    } else if (view === 'replayNet') {
      // detrás de la red de la portería del gol
      const gx = this.override.gx;
      T.set(gx + Math.sign(gx) * (md.goalDepth + 3), md.goalH * 0.75 + 0.4, 0);
      Lk.set(focus.x, 0.8, focus.z);
      fov = 55;
      lerp = 6;
    } else if (view === 'replayLow') {
      T.set(focus.x - Math.sign(this.override.gx) * 6, 1.2, focus.z + 7);
      Lk.set(focus.x, 0.9, focus.z);
      fov = 42;
      lerp = 5;
    } else if (view === 'replayHigh') {
      // en el hueco entre la banda y la grada, alta: nunca dentro de la grada
      T.set(focus.x * 0.7, L > 60 ? 26 : 12, W / 2 + (L > 60 ? 4 : 2));
      Lk.set(focus.x, 0, focus.z);
      fov = L > 60 ? 38 : 44;
      lerp = 4;
    } else if (view === 'celebration') {
      const p = this.override.target;
      const a = this.override.t * 0.35;
      T.set(p.x + Math.cos(a) * 4.5, 1.7, p.z + Math.sin(a) * 4.5 + 1.5);
      // nunca dentro de la grada: dentro del recinto del campo
      T.x = THREE.MathUtils.clamp(T.x, -L / 2 - 3, L / 2 + 3);
      T.z = THREE.MathUtils.clamp(T.z, -W / 2 - 2, W / 2 + 3);
      Lk.set(p.x, 1.2, p.z);
      fov = 34;
      lerp = 2.5;
    }
    if (this.override) this.override.t += dt;
    // corte de realización al entrar o salir de un plano especial (como en TV):
    // evita que la cámara atraviese gradas o techos al interpolar
    if (view !== this._lastKind && (this.override || this._lastOverride)) this.first = true;
    this._lastKind = view;
    this._lastOverride = !!this.override;
    if (this.first) {
      this.pos.copy(T);
      this.look.copy(Lk);
      this.fov = fov;
      this.first = false;
    }
    const k = 1 - Math.exp(-dt * lerp);
    this.pos.lerp(T, k);
    this.look.lerp(Lk, 1 - Math.exp(-dt * lerp * 1.6));
    this.fov += (fov - this.fov) * k;
    this.cam.position.copy(this.pos);
    if (this.shake > 0.001) {
      const t = performance.now() * 0.03;
      this.cam.position.x += Math.sin(t * 1.7) * this.shake * 0.12;
      this.cam.position.y += Math.cos(t * 2.3) * this.shake * 0.09;
      this.shake *= Math.exp(-dt * 4);
    }
    this.cam.lookAt(this.look);
    this.cam.fov = this.fov;
    this.cam.updateProjectionMatrix();
  }
}
