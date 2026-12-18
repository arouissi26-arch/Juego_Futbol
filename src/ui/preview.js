// Fondo 3D de los menús y vestuario: futbolistas reales del juego bajo focos, con giro por arrastre.
import * as THREE from 'three';
import { loadCharacterAsset, createCharacter } from '../actors/character.js';
import { getClipLibrary } from '../actors/clips.js';
import { createTeamAtlas, paintTeamAtlas } from '../actors/team-atlas.js';
import { rosterFor, DEFAULT_TEAMS } from './teams.js';
import { createBallView } from '../ball/ball-view.js';

export class MenuPreview {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);
    this.scene.fog = new THREE.Fog(0x070b14, 12, 30);
    this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.running = false;
    this.chars = [];
    this.yaw = -0.35;
    this.drag = null;
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x8fa8ff, 0x4a3c30, 0.75));
    // relleno frontal bajo: sin él, las zonas que miran abajo (entrepierna, axilas) quedan negras
    const fill = new THREE.DirectionalLight(0xffe8d0, 0.9);
    fill.position.set(0.5, 0.6, 6);
    s.add(fill);
    const key = new THREE.SpotLight(0xfff1dc, 260, 30, 0.5, 0.5);
    key.position.set(3, 8, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    s.add(key);
    const rim = new THREE.DirectionalLight(0x6fa8ff, 2.2);
    rim.position.set(-5, 3, -4);
    s.add(rim);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(9, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a2a1c, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    this.group = new THREE.Group();
    s.add(this.group);
    this.lib = null;
    this.atlas = null;
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => this.running && (this.drag = { x: e.clientX, yaw: this.yaw }));
    addEventListener('pointerup', () => (this.drag = null));
    addEventListener('pointermove', (e) => {
      if (this.drag) this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.01;
    });
  }
  async load(onProgress) {
    await loadCharacterAsset('/assets/footballer.glb', onProgress);
    this.lib = getClipLibrary();
    this.ball = createBallView(this.scene, { radius: 0.11, design: 'moderno' });
    this.ball.opts.indicator = false;
    this.ball.opts.minPx = 0;
  }
  async show(team, indices, clips, gk = false) {
    for (const c of this.chars) {
      this.group.remove(c.ch.root);
      c.ch.dispose();
    }
    this.chars = [];
    const roster = rosterFor(team);
    this.atlas = this.atlas || createTeamAtlas();
    await paintTeamAtlas(
      this.atlas,
      team,
      roster.map((p) => p.short),
    );
    indices.forEach((pi, k) => {
      const player = { ...roster[pi % roster.length], row: pi % roster.length };
      const ch = createCharacter({
        team,
        player,
        atlas: this.atlas,
        kit: gk ? 'gk' : 'home',
        quality: 'high',
      });
      ch.root.traverse((o) => o.isMesh && (o.castShadow = true));
      ch.root.position.x = (k - (indices.length - 1) / 2) * 1.1;
      ch.root.position.z = -Math.abs(k - (indices.length - 1) / 2) * 0.6;
      const mixer = new THREE.AnimationMixer(ch.root);
      const a = mixer.clipAction(this.lib[clips[k % clips.length]] || this.lib.idle);
      a.play();
      this.group.add(ch.root);
      this.chars.push({ ch, mixer, player });
    });
    return roster[indices[0] % roster.length].name + ' · ' + roster[indices[0] % roster.length].number;
  }
  mode() {
    if (!this.chars.length) this.show(DEFAULT_TEAMS[0], [1, 9, 6], ['idle', 'cel_puno_R', 'idle']);
    this.start();
  }
  team(t) {
    this.show(t, [1, 9, 0], ['idle', 'idle', 'gkReady']);
    this.start();
  }
  async player(team, idx, clip, gk) {
    this.start();
    return this.show(team, [idx], [clip], gk);
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = () => {
      if (!this.running) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      for (const c of this.chars) c.mixer.update(dt);
      this.group.rotation.y += (this.yaw - this.group.rotation.y) * 0.1;
      if (!this.drag) this.yaw += dt * 0.08;
      const w = this.r.domElement.clientWidth,
        h = this.r.domElement.clientHeight;
      const narrow = w < h;
      this.cam.aspect = w / h;
      this.cam.position.set(narrow ? 0 : -1.6, 1.25, narrow ? 9 : 7);
      this.cam.lookAt(narrow ? 0 : -1.0, 1.0, 0);
      this.cam.updateProjectionMatrix();
      this.ball?.update(dt, new THREE.Vector3(0.45, 0.11, 0.6), new THREE.Vector3(), null, this.cam, null, h);
      this.r.toneMapping = THREE.ACESFilmicToneMapping;
      this.r.shadowMap.enabled = true;
      this.r.render(this.scene, this.cam);
      requestAnimationFrame(loop);
    };
    loop();
  }
  stop() {
    this.running = false;
  }
}
