import {
  createDirector,
  beginScene,
  endScene,
  advanceScene,
  SCENE_DURATION,
  makeReplayBuffer,
  pushReplay,
  replayAt,
} from './broadcast-presentation.js';
import { matchClockRuns, clockStopReason } from './match-clock.js';
import { createSubState, canQueueSub, commitSub, SUB_LIMIT, WINDOW_LIMIT } from './substitutions.js';
import {
  createOfficiating,
  recordDecision,
  beginAdvantage,
  assessAdvantage,
  assistantTarget,
  isPenaltyOffence,
  cardForSlide,
  goalLineCrossing,
  stoppageAllowance,
  reviewPenaltyLocation,
} from './officiating.js';
import { sweptNearXZ } from './collision-broadphase.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import './style.css';
import { offsideCandidates, goalLineOutcome, directRestartGoal, cornerPlacement } from './rules.js';
import { assistedPassDirection } from './passing.js';
import {
  groundPassSpeed,
  shortPassPlan,
  interceptionTarget,
  manualGroundPassSpeed,
  manualPassRange,
} from './pass-mechanics.js';
import { BALL_PHYSICS, ballForces, groundBounce, sweptContact } from './ball-physics.js';
import {
  chargeFraction,
  chargedSpeed,
  overholdError,
  shotParameters,
  passAngularError,
} from './shot-power.js';
import { chargedKickTrajectory, heightIndicator } from './kick-height.js';
import { cornerSlots } from './corner-tactics.js';
import { PITCH, makeFieldMarkings, nearMarking } from './field-geometry.js';
import { createCameraState, stepCamera } from './camera.js';
import { TacticalFSM, defaultTacticalConfig, passTarget, passLaneClearance } from './tactical-ai.js';
import {
  MOTION,
  advanceStamina,
  speedFactor,
  advanceVelocity,
  advanceAgileVelocity,
  advanceReceptionVelocity,
  advanceHeading,
  paceFactor,
  sprintExposure,
  stealChance,
} from './movement-model.js';
import {
  predictGoalkeeperThreat,
  predictReachableCross,
  selectKeeperOutlet,
  sweptSphere,
  keeperCatchChance,
  keeperHandling,
  fieldControlChance,
} from './goalkeeper-ai.js';
import { openDribbleTarget } from './team-shape.js';
import { planTeamShape, createTeamState, updateTeamState, softSeparation, opponentSpacing } from './ai.js';
import { startOneTwo, wallReturnEligible, finishAssessment, firstTouchOutlet } from './combination-play.js';
import { tackleOpportunity, tackleSuccessChance } from './defensive-ai.js';
import {
  selectCross,
  crossInterceptPoint,
  scaledCross,
  calibrateCross,
  highCrossTrajectory,
} from './crossing.js';
import { makeDribble, dribbleFrame } from './dribbling.js';
import {
  SLIDE_DURATION,
  slidePhase,
  slideSpeed,
  slideExtension,
  resolveSlide,
  shieldStealFactor,
  feintStealFactor,
} from './duel-mechanics.js';
import { advanceStride, locomotionPose, jumpHeight } from './animation-model.js';
import { personalityProfile, MatchObserver } from './match-intelligence.js';
import { sweepCapsule, surfaceBounce } from './ball-contact.js';
import { selectGoalTarget } from './finishing-ai.js';
import { kickoffLayout, kickoffReady } from './kickoff-rules.js';
const app = document.querySelector('#app');
app.innerHTML = `<canvas id="scene"></canvas><div class="shade" id="shade"></div><header class="top" id="top"><div class="brand"><div class="brand-icon"><span>R</span></div> REAL FOOTBALL <span style="color:#c8fa55">/</span></div><div class="top-right"><span>THE BEAUTIFUL GAME, REIMAGINED</span><span class="live"><i class="dot"></i> MATCHDAY 01</span></div></header><main class="layout" id="menu"><div class="eyebrow">BIENVENIDO AL TERRENO DE JUEGO</div><h1>EL FÚTBOL<br>ES <em>TUYO.</em></h1><p class="intro">El estadio está listo. La afición espera. Es hora de escribir tu propia historia sobre el césped.</p><nav class="nav"><button class="primary" data-open="play"><span class="num">01</span> JUGAR PARTIDO <span class="arrow">↗</span></button><button data-open="teams"><span class="num">02</span> SELECCIONAR EQUIPOS <span class="arrow">→</span></button><button data-open="settings"><span class="num">03</span> AJUSTES <span class="arrow">→</span></button><button data-open="controls"><span class="num">04</span> CONTROLES <span class="arrow">→</span></button><button data-open="exit"><span class="num">05</span> SALIR <span class="arrow">→</span></button></nav></main><div class="side-tag" id="sidetag"><small>EL ESCENARIO ESTÁ PREPARADO</small><b>UNA NOCHE DE FÚTBOL.</b></div><footer class="bottom" id="bottom"><div><span class="line"></span> HECHO PARA LOS QUE <strong>VIVEN EL FÚTBOL</strong></div><div class="venue">ESTADIO · NOCHE DE PARTIDO<b>THE GRAND ARENA / 01</b></div></footer><div id="panel" class="panel hidden"><div class="card" id="card"></div></div><div class="hud hidden" id="hud"><div class="broadcast-brand">RF <span>LIVE</span></div><div class="score"><div class="time" id="clock">00:00</div><small id="clockStatus" class="clock-status">RELOJ PARADO · COLOCACIÓN</small><div class="teams"><div class="team-unit"><span class="team-badge" id="homeBadge" aria-label="Escudo local">RIV</span><b id="homeAb">RIV</b><span class="card-counts" id="homeCards" aria-label="Tarjetas local"></span></div><span id="score">0 - 0</span><div class="team-unit away-unit"><span class="card-counts" id="awayCards" aria-label="Tarjetas visitante"></span><b id="awayAb">ATL</b><span class="team-badge" id="awayBadge" aria-label="Escudo visitante">ATL</span></div></div></div><div class="game-info">PARTIDO RÁPIDO<small>ESC · PAUSA</small><small id="perfInfo"></small></div><div id="penaltyHelp" class="corner-help hidden"></div><div id="freeKickHelp" class="corner-help hidden">← / → O A / D · APUNTAR &nbsp; | &nbsp; C / B · TIRAR &nbsp; | &nbsp; X · PASE RASO &nbsp; | &nbsp; V · PASE ALTO<br><small>MANTÉN EL BOTÓN PARA POTENCIA · E / R EFECTO</small></div><div id="cornerHelp" class="corner-help hidden">FLECHAS / WASD · APUNTAR &nbsp; | &nbsp; X · RASO &nbsp; | &nbsp; V · ALTO<br><small>TRAS EL CENTRO: C/B · REMATE &nbsp; | &nbsp; P · CHILENA</small></div><button id="viewButton" style="position:absolute;right:20px;top:145px;z-index:20;pointer-events:auto;background:#102820e8;color:white;border:1px solid #b8ed79;padding:8px 12px;cursor:pointer" title="Alternar vista de compatibilidad (F3)">VISTA 2D · F3</button><button class="pause-button" id="pauseButton" aria-label="Pausar partido">Ⅱ &nbsp; PAUSA</button><div class="match-card match-card-left" id="controlledPanel"><div class="player-heading"><span class="controlled-mark" aria-label="Jugador controlado"></span><span id="selectedRole">JUGADOR</span><small>CONTROLADO</small></div><div class="card-player" id="playerLabel">—</div><div class="stamina-meter" id="staminaMeter"><small>RESISTENCIA</small><div class="stamina-track"><span id="staminaFill"></span></div></div><div class="power-meter hidden" id="powerMeter"><small><span id="chargeLabel">POTENCIA</span> · <span id="chargeReadout">0,0 s</span></small><div class="power-track"><span id="powerFill"></span></div></div></div><div class="minimap-wrap"><canvas id="minimap" width="208" height="132" aria-label="Minimapa: local rojo, visitante azul, balón blanco y jugador controlado resaltado"></canvas></div><div class="toast hidden" id="toast"></div></div>`;
const $ = (s) => document.querySelector(s),
  panel = $('#panel'),
  card = $('#card'),
  menu = $('#menu'),
  hud = $('#hud');
const liveHUD = Object.fromEntries(
  [
    'penaltyHelp',
    'cornerHelp',
    'freeKickHelp',
    'chargeLabel',
    'chargeReadout',
    'powerFill',
    'clockStatus',
    'homeBadge',
    'awayBadge',
    'homeCards',
    'awayCards',
    'controlledPanel',
    'staminaMeter',
    'staminaFill',
    'powerMeter',
  ].map((id) => [id, document.getElementById(id)]),
);
const cameraDebug = document.createElement('div');
cameraDebug.id = 'cameraDebug';
cameraDebug.hidden = true;
cameraDebug.style.cssText =
  'position:fixed;top:105px;left:12px;z-index:2000;background:rgba(0,0,0,.84);color:#fff;padding:10px 13px;font:13px/1.5 monospace;white-space:pre;pointer-events:none;border:1px solid #b8ed79';
document.body.appendChild(cameraDebug);
let cameraDebugLast = 0;
const officialPanel = document.createElement('div');
officialPanel.id = 'officialPanel';
officialPanel.hidden = true;
officialPanel.setAttribute('aria-live', 'polite');
officialPanel.innerHTML =
  '<span id="officialIcon">⚑</span><div><small>DECISIÓN ARBITRAL</small><strong id="officialText"></strong><em id="officialTeam"></em></div>';
hud.appendChild(officialPanel);
const teams = [
  { name: 'Riviera FC', short: 'RIV', color: 0xd52a3e },
  { name: 'Atlético Norte', short: 'ATL', color: 0xeeeae3 },
  { name: 'Capital City', short: 'CAP', color: 0x71b9d7 },
  { name: 'Unión Dorada', short: 'UNI', color: 0xe5b331 },
];
let stats = {
  possession: [0, 0],
  shots: [0, 0],
  tackles: [0, 0],
  fouls: [0, 0],
  yellow: [0, 0],
  red: [0, 0],
  corners: [0, 0],
  throwins: [0, 0],
  steals: [0, 0],
  firstTouch: [0, 0],
};
let audioCtx = null;
let autoplay = { active: false, complete: false };
const director = createDirector();
let presentationEnabled = !new URLSearchParams(location.search).has('test'),
  replayBuffer = makeReplayBuffer(),
  goalHistory = [],
  crowdSound = null;
let switchLock = 0,
  pendingSpace = null,
  suppressSpaceRelease = false,
  headerRequest = null;
const developerMode =
  new URLSearchParams(location.search).has('test') || new URLSearchParams(location.search).has('dev');
document.documentElement.classList.toggle('developer-mode', developerMode);
let config = {
    cameraView: 'tv',
    home: 0,
    away: 1,
    difficulty: 'Extremo',
    duration: 3,
    quality: 'Rendimiento',
    formation: '4-4-2',
    volume: 0.5,
    varEnabled: true,
  },
  state = 'menu',
  game = null,
  keys = {},
  just = {},
  pressStarts = {},
  releaseQueue = [];
// Start in the safest preset even if an older version saved a heavier one.
config.quality = 'Rendimiento';
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: $('#scene'),
    antialias: true,
    powerPreference: 'high-performance',
  });
} catch (error) {
  app.innerHTML =
    '<div style="position:fixed;inset:0;background:#14231f;color:white;display:grid;place-items:center;font:16px Arial;padding:24px"><div style="max-width:540px"><h1 style="font-size:32px">No se pudo iniciar el juego 3D</h1><p>El navegador no ha podido activar WebGL. Prueba la vista previa en Chrome o Edge y activa la aceleración gráfica en los ajustes del navegador.</p></div></div>';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// If a graphics driver loses WebGL, do not leave a blank or green canvas.
$('#scene').addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  paused = true;
  try {
    localStorage.setItem('rf-quality', 'Rendimiento');
  } catch (e) {}
  let notice = document.createElement('div');
  notice.id = 'graphicsRecovery';
  notice.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:#102019;color:#f5f7ed;display:grid;place-items:center;padding:24px;font:16px Arial,sans-serif';
  notice.innerHTML =
    '<div style="max-width:520px"><h2 style="font-size:32px">Se ha interrumpido el vídeo 3D</h2><p>Prueba a volver a iniciar el juego en modo rendimiento. También puedes abrir el archivo en Chrome o Edge.</p><button id="graphicsReload" style="background:#c9f76a;color:#102019;padding:14px 20px;border:0;font-weight:bold;cursor:pointer">REINICIAR JUEGO</button> <button id="graphicsFallback" style="padding:14px">CONTINUAR EN VISTA 2D</button></div>';
  document.body.appendChild(notice);
  document.getElementById('graphicsReload').onclick = () => location.reload();
  document.getElementById('graphicsFallback').onclick = () => {
    toggleFallback(true);
    paused = false;
    notice.remove();
  };
});
const scene = new THREE.Scene();
let grassBlades = null,
  pitchMaterial = null,
  fieldNormal = null,
  sunLight = null,
  crowdMeshes = [],
  audienceData = [],
  stadiumLights = [],
  flagMeshes = [],
  composer = null,
  bokehPass = null,
  aoPass = null;
let renderScale = 1,
  perfFrames = 0,
  perfWindow = performance.now(),
  fpsShown = 0,
  lastClockText = '',
  lastPlayerText = '';
function applyQuality(value) {
  config.quality = value;
  let info = $('#perfInfo');
  if (info) info.textContent = value === 'Rendimiento' ? 'MODO RENDIMIENTO' : '';
  let ratio = Math.min(
    window.devicePixelRatio || 1,
    value === 'Nativo' ? 3 : value === 'Alto' ? 1.6 : value === 'Equilibrado' ? 1.15 : 1,
  );
  renderScale = value === 'Rendimiento' ? Math.min(1, ratio) : ratio;
  renderer.setPixelRatio(renderScale);
  const shadows = value !== 'Rendimiento';
  if (renderer.shadowMap.enabled !== shadows) {
    renderer.shadowMap.enabled = shadows;
    scene.traverse((o) => {
      if (o.material) {
        let a = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of a) m.needsUpdate = true;
      }
    });
  }
  if (grassBlades) grassBlades.visible = value === 'Alto' || value === 'Nativo';
  if (crowdMeshes.length) {
    let full = audienceData.length,
      shown = value === 'Rendimiento' ? Math.floor(full * 0.6) : full;
    for (let mesh of crowdMeshes) {
      mesh.count = mesh.userData.arms ? shown * 2 : shown;
      mesh.castShadow = value === 'Nativo' && mesh.userData.people === true;
    }
  }
  for (const mesh of flagMeshes)
    mesh.count = value === 'Rendimiento' ? Math.floor(mesh.userData.total * 0.6) : mesh.userData.total;
  if (aoPass) aoPass.enabled = value === 'Nativo';
  if (composer) {
    let samples =
      value === 'Alto' || value === 'Nativo' ? Math.min(2, renderer.capabilities.maxSamples || 0) : 0;
    for (const target of [composer.renderTarget1, composer.renderTarget2])
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
    composer.setPixelRatio(renderScale);
    composer.setSize(innerWidth, innerHeight);
  }
  for (const light of stadiumLights) light.visible = value === 'Alto' || value === 'Nativo';
  if (pitchMaterial) {
    pitchMaterial.normalMap = value === 'Rendimiento' ? null : fieldNormal;
    pitchMaterial.needsUpdate = true;
  }
  if (sunLight) {
    let size = value === 'Nativo' ? 2048 : 1024;
    if (sunLight.shadow.mapSize.x !== size) {
      sunLight.shadow.mapSize.set(size, size);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
  }
  renderer.shadowMap.needsUpdate = true;
  try {
    localStorage.setItem('rf-quality', value);
  } catch (e) {}
  perfFrames = 0;
  perfWindow = performance.now();
}
applyQuality(config.quality);
scene.background = new THREE.Color(0x739bb4);
scene.fog = new THREE.Fog(0x829da9, 165, 280);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.5, 350);
camera.position.set(0, 48, 75);
camera.lookAt(0, 0, 0);
const cameraLook = new THREE.Vector3(0, 0, 0);
let broadcastCamera = createCameraState();
// Bokeh is only active in high presets; game UI stays sharp as normal HTML.
composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
aoPass = new SSAOPass(scene, camera, innerWidth, innerHeight);
aoPass.kernelRadius = 6;
aoPass.minDistance = 0.005;
aoPass.maxDistance = 0.12;
aoPass.enabled = false;
composer.addPass(aoPass);
bokehPass = new BokehPass(scene, camera, { focus: 60, aperture: 0.00012, maxblur: 0.0035 });
composer.addPass(bokehPass);
composer.addPass(new OutputPass());
composer.setPixelRatio(renderScale);
composer.setSize(innerWidth, innerHeight);
scene.add(new THREE.HemisphereLight(0xe6f5ff, 0x6c8a69, 2.15));
const sun = new THREE.DirectionalLight(0xfff8e8, 2.7);
sun.position.set(-30, 65, 15);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 45, bottom: -45, near: 1, far: 150 });
scene.add(sun);
sunLight = sun;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
const mat = (c, roughness = 1) => new THREE.MeshStandardMaterial({ color: c, roughness });
const grass1 = mat(0x28613a),
  grass2 = mat(0x306c40),
  white = mat(0xe7eee0),
  dark = mat(0x152328);
function box(w, h, d, m, x, y, z, parent = scene) {
  let o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.receiveShadow = true;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
box(120, 0.5, 80, mat(0x1c422e), 0, -0.35, 0);
// Single textured pitch: alternating mowing bands, grass grain and restrained wear.
const pitchCanvas = document.createElement('canvas');
pitchCanvas.width = 2048;
pitchCanvas.height = 1024;
const pc = pitchCanvas.getContext('2d');
// Stripe gradients soften the transition while retaining mowing direction.
for (let i = 0; i < 12; i++) {
  let x = (i * 2048) / 12,
    w = 2048 / 12;
  let grad = pc.createLinearGradient(x, 0, x + w, 0);
  let edge = '#3b7d4c',
    mid = i % 2 ? '#347547' : '#448752';
  grad.addColorStop(0, edge);
  grad.addColorStop(0.14, mid);
  grad.addColorStop(0.86, mid);
  grad.addColorStop(1, edge);
  pc.fillStyle = grad;
  pc.fillRect(x, 0, w + 1, 1024);
}
let seed = 3021;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let i = 0; i < 95000; i++) {
  let x = rnd() * 2048,
    y = rnd() * 1024;
  pc.fillStyle = rnd() > 0.5 ? 'rgba(197,220,139,.10)' : 'rgba(10,43,20,.11)';
  pc.fillRect(x, y, 0.6 + rnd() * 1.5, 1 + rnd() * 4);
}
for (const x of [65, 1983]) {
  let grad = pc.createRadialGradient(x, 512, 15, x, 512, 170);
  grad.addColorStop(0, 'rgba(120,93,51,.20)');
  grad.addColorStop(1, 'rgba(120,93,51,0)');
  pc.fillStyle = grad;
  pc.fillRect(x - 170, 342, 340, 340);
}
const pitchTexture = new THREE.CanvasTexture(pitchCanvas);
pitchTexture.colorSpace = THREE.SRGBColorSpace;
pitchTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
// Small repeating, tangent-space normal texture, generated locally.
const normalCanvas = document.createElement('canvas');
normalCanvas.width = 256;
normalCanvas.height = 256;
let nc = normalCanvas.getContext('2d'),
  normalData = nc.createImageData(256, 256);
for (let i = 0; i < normalData.data.length; i += 4) {
  normalData.data[i] = 122 + Math.floor(rnd() * 13);
  normalData.data[i + 1] = 122 + Math.floor(rnd() * 13);
  normalData.data[i + 2] = 254;
  normalData.data[i + 3] = 255;
}
nc.putImageData(normalData, 0, 0);
fieldNormal = new THREE.CanvasTexture(normalCanvas);
fieldNormal.wrapS = fieldNormal.wrapT = THREE.RepeatWrapping;
fieldNormal.repeat.set(22, 14);
fieldNormal.anisotropy = renderer.capabilities.getMaxAnisotropy();
pitchMaterial = new THREE.MeshStandardMaterial({
  map: pitchTexture,
  normalMap: config.quality === 'Rendimiento' ? null : fieldNormal,
  normalScale: new THREE.Vector2(0.24, 0.24),
  roughness: 0.96,
});
let pitch = new THREE.Mesh(new THREE.PlaneGeometry(105, 68), pitchMaterial);
pitch.rotation.x = -Math.PI / 2;
pitch.position.y = 0.04;
pitch.receiveShadow = true;
scene.add(pitch);
// Sparse instanced near-field blades, enabled only in the higher quality modes.
const fieldMarkings = makeFieldMarkings();
let bladeGeo = new THREE.PlaneGeometry(0.025, 0.05);
bladeGeo.translate(0, 0.025, 0);
grassBlades = new THREE.InstancedMesh(
  bladeGeo,
  new THREE.MeshStandardMaterial({ color: 0x76aa67, roughness: 1, side: THREE.DoubleSide }),
  2400,
);
grassBlades.visible = config.quality === 'Alto' || config.quality === 'Nativo';
grassBlades.frustumCulled = false;
scene.add(grassBlades);
let bladeOffsets = [];
for (let i = 0; i < 2400; i++) {
  bladeOffsets.push({
    x: (rnd() - 0.5) * 25,
    z: (rnd() - 0.5) * 19,
    angle: rnd() * Math.PI,
    scale: 0.65 + rnd() * 0.55,
  });
  grassBlades.setColorAt(
    i,
    new THREE.Color().setHSL(0.31 + rnd() * 0.025, 0.23 + rnd() * 0.12, 0.4 + rnd() * 0.13),
  );
}
if (grassBlades.instanceColor) grassBlades.instanceColor.needsUpdate = true;
let lastBladeAnchorX = Infinity,
  lastBladeAnchorZ = Infinity,
  bladeDummy = new THREE.Object3D();
function updateBlades(x, z) {
  if (!grassBlades.visible || Math.hypot(x - lastBladeAnchorX, z - lastBladeAnchorZ) < 2) return;
  lastBladeAnchorX = x;
  lastBladeAnchorZ = z;
  for (let i = 0; i < bladeOffsets.length; i++) {
    let o = bladeOffsets[i],
      px = x + o.x,
      pz = z + o.z,
      inside = Math.abs(px) < 52.25 && Math.abs(pz) < 33.75 && !nearMarking(px, pz, fieldMarkings, 0.2);
    bladeDummy.position.set(px, 0.07, pz);
    bladeDummy.rotation.y = o.angle;
    bladeDummy.scale.setScalar(inside ? o.scale : 0);
    bladeDummy.updateMatrix();
    grassBlades.setMatrixAt(i, bladeDummy.matrix);
  }
  grassBlades.instanceMatrix.needsUpdate = true;
}
if (grassBlades.visible) updateBlades(0, 0);
function line(x1, z1, x2, z2) {
  let dx = x2 - x1,
    dz = z2 - z1,
    l = Math.hypot(dx, dz);
  let o = box(l, 0.035, PITCH.lineWidth, white, (x1 + x2) / 2, 0.06, (z1 + z2) / 2);
  o.rotation.y = -Math.atan2(dz, dx);
}
function circle(x, z, r, start = 0, end = Math.PI * 2) {
  let g = new THREE.RingGeometry(
    Math.max(0, r - PITCH.lineWidth / 2),
    r + PITCH.lineWidth / 2,
    128,
    1,
    start,
    end - start,
  );
  g.rotateX(Math.PI / 2);
  let m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xf3f5ea, side: THREE.DoubleSide }));
  m.position.set(x, 0.09, z);
  scene.add(m);
}
for (const segment of fieldMarkings.lines) line(...segment);
for (const a of fieldMarkings.arcs) circle(a.x, a.z, a.r, a.start, a.end);
for (const [x, z] of fieldMarkings.spots) {
  let spot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), white);
  spot.rotation.x = -Math.PI / 2;
  spot.position.set(x, 0.08, z);
  scene.add(spot);
}
for (const side of [-1, 1])
  for (const z of [-PITCH.halfWidth, PITCH.halfWidth]) {
    box(0.08, 1.6, 0.08, white, side * PITCH.halfLength, 0.8, z);
    box(0.65, 0.4, 0.035, mat(0xf3c343), side * PITCH.halfLength - side * 0.32, 1.43, z);
  }
for (let s of [-1, 1]) {
  let gx = s * 52.5;
  for (let z of [-3.66, 3.66]) {
    box(0.18, 2.44, 0.18, white, gx, 1.22, z);
    box(2, 0.12, 0.12, white, gx + s, 2.44, z);
  }
  box(0.18, 0.18, 7.5, white, gx, 2.44, 0);
  let seg = [];
  function netLine(a, b) {
    seg.push(...a, ...b);
  }
  for (let k = 0; k <= 14; k++) {
    let z = -3.66 + (k * 7.32) / 14;
    netLine([gx, 2.44, z], [gx + s * 2, 2.44, z]);
    netLine([gx + s * 2, 2.44, z], [gx + s * 2, 0, z]);
  }
  for (let k = 0; k <= 6; k++) {
    let y = (k * 2.44) / 6;
    netLine([gx + s * 2, y, -3.66], [gx + s * 2, y, 3.66]);
    for (let z of [-3.66, 3.66]) netLine([gx, y, z], [gx + s * 2, y, z]);
  }
  let netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  scene.add(
    new THREE.LineSegments(
      netGeo,
      new THREE.LineBasicMaterial({ color: 0xf2f5ea, transparent: true, opacity: 0.55 }),
    ),
  );
}
// Three-dimensional concrete terraces and individually modelled, instanced spectators.
// All stands are geometry: there are no crowd images or noise sprites.
const concrete = mat(0x75817f),
  concreteDark = mat(0x4f5e5b),
  aisleMat = mat(0x9da8a1),
  railMat = new THREE.MeshStandardMaterial({ color: 0xb9c4c0, metalness: 0.65, roughness: 0.42 });
// Identical materials throughout the roof and around the curved corners.
const stadiumRoof = new THREE.MeshStandardMaterial({
    color: 0x344442,
    metalness: 0.22,
    roughness: 0.75,
    side: THREE.DoubleSide,
  }),
  cornerConcrete = concrete.clone(),
  cornerConcreteDark = concreteDark.clone();
cornerConcrete.side = THREE.DoubleSide;
cornerConcreteDark.side = THREE.DoubleSide;
const crowdColors = [0xe8e9df, 0x317090, 0xa3323b, 0xd4c6a7, 0x344b5e, 0x698872, 0x293238, 0xb1a99c],
  skinColors = [0xd6a581, 0x9d694b, 0xebc3a1, 0x704936];
let audiencePositions = [];
const rows = 8;
for (const side of [-1, 1]) {
  for (let row = 0; row < rows; row++) {
    let y = 1 + row * 1.75,
      z = side * (42 + row * 2.35),
      xSide = side * (60 + row * 2.35);
    box(124, 1.8, 2.35, row % 2 ? concrete : concreteDark, 0, y, z);
    box(2.35, 1.8, 78, row % 2 ? concrete : concreteDark, xSide, y, 0);
    for (let col = 0; col < 130; col++) {
      if (col % 26 === 12 || col % 26 === 13) continue;
      let x = -61 + col * 0.94;
      audiencePositions.push({ x, y: y + 0.95, z, rotation: side > 0 ? Math.PI : 0 });
    }
    for (let col = 0; col < 84; col++) {
      if (col % 28 === 13 || col % 28 === 14) continue;
      let zz = -37.5 + col * 0.9;
      audiencePositions.push({
        x: xSide,
        y: y + 0.95,
        z: zz,
        rotation: side > 0 ? -Math.PI / 2 : Math.PI / 2,
      });
    }
    // Distinct stair treads break the terraces into accessible aisles.
    for (let a = -2; a <= 2; a++) box(1.9, 0.07, 2.25, aisleMat, a * 24, y + 0.94, z);
    for (let a = -1; a <= 1; a++) box(2.25, 0.07, 1.9, aisleMat, xSide, y + 0.94, a * 23);
  }
  // Metallic barriers along the perimeter and at aisle entrances.
  for (let x = -60; x <= 60; x += 12) {
    box(0.08, 1.0, 0.08, railMat, x, 2.55, side * 40.7);
  }
  box(124, 0.09, 0.09, railMat, 0, 3.05, side * 40.7);
  for (let z = -36; z <= 36; z += 12) box(0.08, 1, 0.08, railMat, side * 58.8, 2.55, z);
  box(0.09, 0.09, 78, railMat, side * 58.8, 3.05, 0);
  for (let a = -2; a <= 2; a++)
    for (let row = 0; row < rows; row++) {
      let y = 2 + row * 1.75,
        z = side * (42 + row * 2.35);
      box(0.07, 0.85, 0.07, railMat, a * 24 - 1, y + 0.42, z);
      box(0.07, 0.85, 0.07, railMat, a * 24 + 1, y + 0.42, z);
    }
}
// Continuous curved corner blocks join side and end stands at each level.
function cornerPoint(sx, sz, rx, rz, a, y) {
  return [sx * (60 + rx * Math.sin(a)), y, sz * (39 + rz * Math.cos(a))];
}
function cornerTier(sx, sz, row) {
  let geometry = new THREE.BufferGeometry(),
    pos = [],
    ix = [],
    segments = 12,
    y = 1.95 + row * 1.75,
    innerX = row * 2.35,
    outerX = (row + 1) * 2.35,
    innerZ = 3 + row * 2.35,
    outerZ = 3 + (row + 1) * 2.35;
  for (let i = 0; i <= segments; i++) {
    let a = (i * Math.PI) / (2 * segments);
    pos.push(...cornerPoint(sx, sz, innerX, innerZ, a, y), ...cornerPoint(sx, sz, outerX, outerZ, a, y));
  }
  for (let i = 0; i < segments; i++) {
    let n = i * 2;
    ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setIndex(ix);
  geometry.computeVertexNormals();
  let mesh = new THREE.Mesh(geometry, row % 2 ? cornerConcrete : cornerConcreteDark);
  mesh.receiveShadow = true;
  scene.add(mesh);
  let radius = row * 2.35 + 1.2,
    count = Math.max(3, Math.round((radius + 1.5) * 1.15));
  for (let i = 0; i < count; i++) {
    let a = ((i + 0.5) * Math.PI) / (2 * count),
      xyz = cornerPoint(sx, sz, radius, radius + 3, a, y);
    audiencePositions.push({ x: xyz[0], y: y + 0.03, z: xyz[2], rotation: Math.atan2(-xyz[0], -xyz[2]) });
  }
}
for (const sx of [-1, 1])
  for (const sz of [-1, 1]) for (let row = 0; row < rows; row++) cornerTier(sx, sz, row);
// Shuffle so reduced detail keeps people distributed throughout every side and row.
for (let i = audiencePositions.length - 1; i > 0; i--) {
  let j = Math.floor(rnd() * (i + 1));
  [audiencePositions[i], audiencePositions[j]] = [audiencePositions[j], audiencePositions[i]];
}
audienceData = audiencePositions.map((p, i) => ({
  ...p,
  phase: rnd() * 6.283,
  standing: rnd() < 0.26,
  cheer: rnd() < 0.3,
  bodyColor: crowdColors[Math.floor(rnd() * crowdColors.length)],
  skinColor: skinColors[Math.floor(rnd() * skinColors.length)],
}));
const totalAudience = audienceData.length,
  instanceMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
  seatMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
function crowdInstances(geometry, material, count, people = false, arms = false) {
  let mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.userData.people = people;
  mesh.userData.arms = arms;
  mesh.frustumCulled = false;
  if (people) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = true;
  scene.add(mesh);
  crowdMeshes.push(mesh);
  return mesh;
}
const seatBase = crowdInstances(new THREE.BoxGeometry(0.48, 0.09, 0.43), seatMaterial, totalAudience);
const seatBack = crowdInstances(new THREE.BoxGeometry(0.48, 0.49, 0.08), seatMaterial, totalAudience);
const crowdBodies = crowdInstances(
  new THREE.BoxGeometry(0.3, 0.52, 0.22),
  instanceMaterial,
  totalAudience,
  true,
);
const crowdHeads = crowdInstances(
  new THREE.IcosahedronGeometry(0.12, 0),
  instanceMaterial,
  totalAudience,
  true,
);
const crowdArms = crowdInstances(
  new THREE.BoxGeometry(0.11, 0.3, 0.11),
  instanceMaterial,
  totalAudience * 2,
  true,
  true,
);
const crowdLegs = crowdInstances(
  new THREE.BoxGeometry(0.25, 0.32, 0.16),
  instanceMaterial,
  totalAudience,
  true,
);
let cd = new THREE.Object3D(),
  tmpCrowdColor = new THREE.Color();
function setCrowdTransform(mesh, index, x, y, z, rotation, scaleX = 1, scaleY = 1, scaleZ = 1, tilt = 0) {
  cd.position.set(x, y, z);
  cd.rotation.set(tilt, rotation, 0);
  cd.scale.set(scaleX, scaleY, scaleZ);
  cd.updateMatrix();
  mesh.setMatrixAt(index, cd.matrix);
}
function animatePerson(i, now) {
  let a = audienceData[i],
    breath = Math.sin(now * 0.002 + a.phase) * 0.025,
    cheer = a.cheer ? Math.sin(now * 0.003 + a.phase) * 0.28 : 0,
    bodyY = a.y + (a.standing ? 0.59 : 0.38) + breath;
  setCrowdTransform(crowdBodies, i, a.x, bodyY, a.z, a.rotation, 1, 1, 1, cheer * 0.1);
  setCrowdTransform(crowdHeads, i, a.x, bodyY + 0.4, a.z, a.rotation);
  for (let k = 0; k < 2; k++) {
    let lateral = k ? 1 : -1,
      wx = Math.cos(a.rotation) * lateral * 0.21,
      wz = -Math.sin(a.rotation) * lateral * 0.21;
    let tilt = a.cheer ? (k ? -0.8 : 0.8) + cheer : 0;
    setCrowdTransform(crowdArms, i * 2 + k, a.x + wx, bodyY - 0.02, a.z + wz, a.rotation, 1, 1, 1, tilt);
  }
}
for (let i = 0; i < totalAudience; i++) {
  let a = audienceData[i];
  let seatColor = new THREE.Color(
    (Math.floor((a.x + 63) / 6) + Math.floor((Math.abs(a.z) + Math.abs(a.x)) / 5)) % 3 === 0
      ? a.x < 0
        ? 0x9e3440
        : 0x276b9c
      : 0x3d5256,
  );
  seatBase.setColorAt(i, seatColor);
  seatBack.setColorAt(i, seatColor);
  setCrowdTransform(seatBase, i, a.x, a.y + 0.05, a.z, a.rotation);
  setCrowdTransform(
    seatBack,
    i,
    a.x - Math.sin(a.rotation) * 0.18,
    a.y + 0.3,
    a.z - Math.cos(a.rotation) * 0.18,
    a.rotation,
  );
  setCrowdTransform(
    crowdLegs,
    i,
    a.x,
    a.y + (a.standing ? 0.22 : 0.18),
    a.z,
    a.rotation,
    1,
    a.standing ? 1 : 0.65,
    1,
  );
  animatePerson(i, 0);
  tmpCrowdColor.setHex(a.bodyColor);
  crowdBodies.setColorAt(i, tmpCrowdColor);
  crowdArms.setColorAt(i * 2, tmpCrowdColor);
  crowdArms.setColorAt(i * 2 + 1, tmpCrowdColor);
  crowdLegs.setColorAt(i, tmpCrowdColor.multiplyScalar(0.55));
  tmpCrowdColor.setHex(a.skinColor);
  crowdHeads.setColorAt(i, tmpCrowdColor);
}
// Small 3D supporter flags on poles, with local wave motion.
const supporters = audienceData.map((a, i) => ({ a, i })).filter((_, i) => i % 38 === 0),
  flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xc9d2cb, metalness: 0.45, roughness: 0.5 }),
  flagClothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 });
const flagPoles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.012, 0.012, 1.1, 5),
    flagPoleMat,
    supporters.length,
  ),
  flagCloths = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.46, 0.29, 2, 1),
    flagClothMat,
    supporters.length,
  );
flagPoles.frustumCulled = false;
flagCloths.frustumCulled = false;
flagPoles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
flagCloths.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
flagPoles.userData.total = supporters.length;
flagCloths.userData.total = supporters.length;
flagMeshes.push(flagPoles, flagCloths);
scene.add(flagPoles, flagCloths);
function updateFlag(j, now) {
  let a = supporters[j].a,
    y = a.y + (a.standing ? 0.59 : 0.38) + 0.45,
    wave = Math.sin(now * 0.003 + a.phase) * 0.2;
  setCrowdTransform(flagPoles, j, a.x + 0.22, y + 0.42, a.z, a.rotation, 1, 1, 1, wave * 0.25);
  setCrowdTransform(flagCloths, j, a.x + 0.42, y + 0.8, a.z, a.rotation + wave);
}
for (let j = 0; j < supporters.length; j++) {
  updateFlag(j, 0);
  tmpCrowdColor.setHex(supporters[j].a.x < 0 ? 0xc43543 : 0x3484b5);
  flagCloths.setColorAt(j, tmpCrowdColor);
}
flagPoles.instanceMatrix.needsUpdate = true;
flagCloths.instanceMatrix.needsUpdate = true;
if (flagCloths.instanceColor) flagCloths.instanceColor.needsUpdate = true;
for (const m of crowdMeshes) {
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
applyQuality(config.quality);
// Update contiguous chunks: only changed instance matrices are uploaded to the GPU.
let crowdFrame = 0;
function updateCrowd(now) {
  let count = crowdBodies.count;
  if (!count) return;
  const slices = config.quality === 'Rendimiento' ? 24 : 12,
    offset = crowdFrame++ % slices,
    start = Math.floor((offset * count) / slices),
    end = Math.floor(((offset + 1) * count) / slices);
  for (let i = start; i < end; i++) animatePerson(i, now);
  for (const [m, mult] of [
    [crowdBodies, 1],
    [crowdHeads, 1],
    [crowdArms, 2],
  ]) {
    m.instanceMatrix.addUpdateRange(start * mult * 16, (end - start) * mult * 16);
    m.instanceMatrix.needsUpdate = true;
  }
  let fs = Math.floor((offset * flagPoles.count) / slices),
    fe = Math.floor(((offset + 1) * flagPoles.count) / slices);
  for (let i = fs; i < fe; i++) updateFlag(i, now);
  if (fe > fs)
    for (const m of [flagPoles, flagCloths]) {
      m.instanceMatrix.addUpdateRange(fs * 16, (fe - fs) * 16);
      m.instanceMatrix.needsUpdate = true;
    }
}
// Procedurally authored LED advertising; no external branded artwork.
function boardMaterial(text, accent) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#102522';
  ctx.fillRect(0, 0, 1024, 96);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1024, 6);
  ctx.font = 'bold 42px Arial';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eff9e6';
  ctx.fillText(text, 512, 62);
  let t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t });
}
let ads = [
  boardMaterial('REAL FOOTBALL  /  THE WORLD GAME', '#c9f76a'),
  boardMaterial('MATCHDAY  •  PLAY BEAUTIFUL', '#8dc9e8'),
  boardMaterial('THE GRAND ARENA  /  LIVE', '#c9f76a'),
];
for (let s of [-1, 1]) {
  box(130, 1.3, 0.35, mat(0x102420), 0, 1, s * 38);
  for (let x = -55, k = 0; x < 56; x += 22, k++) {
    let board = box(21, 1.05, 0.16, ads[k % ads.length], x, 1, s * 37.75);
    if (s === 1) board.rotation.y = Math.PI;
  }
}
// LEDs continue behind the goals and around the corner boundary.
for (const side of [-1, 1])
  for (let z = -30, k = 0; z <= 30; z += 20, k++) {
    let board = box(18, 1.05, 0.16, ads[k % ads.length], side * 56, 1, z);
    board.rotation.y = (side * Math.PI) / 2;
  }
const dugoutFrame = mat(0x6d8586),
  glassMat = new THREE.MeshStandardMaterial({
    color: 0x9ab7bb,
    transparent: true,
    opacity: 0.35,
    roughness: 0.18,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
for (let x of [-13, 13]) {
  let z = 36.4;
  box(11, 0.18, 2.8, dugoutFrame, x, 2.35, z);
  box(11, 0.12, 0.5, mat(0x233e36), x, 0.5, z + 0.75);
  for (const e of [-1, 1]) {
    box(0.14, 2.3, 0.14, dugoutFrame, x + e * 5.4, 1.2, z - 1.3);
    box(0.14, 2.3, 0.14, dugoutFrame, x + e * 5.4, 1.2, z + 1.3);
    box(0.07, 2, 2.5, glassMat, x + e * 5.4, 1.2, z);
  }
  for (let i = 0; i < 7; i++)
    box(0.65, 0.38, 0.55, mat(x < 0 ? 0x903243 : 0x2c7199), x - 4.3 + i * 1.4, 0.75, z + 0.7);
}
// Pitch-side crew are separate 3D models; photographers include a camera on a tripod.
for (const side of [-1, 1])
  for (const z of [-24, -12, 12, 24]) {
    let x = side * 56.5,
      crew = new THREE.Group(),
      body = mat(Math.abs(z) > 20 ? 0xe6bc43 : 0x384957);
    shapedCrew(crew, body, x, z, Math.abs(z) <= 20);
  }
function shapedCrew(g, material, x, z, photographer) {
  g.position.set(x, 0, z);
  scene.add(g);
  box(0.45, 0.8, 0.3, material, 0, 1.05, 0, g);
  let head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(0xc99675));
  head.position.set(0, 1.6, 0);
  g.add(head);
  for (const side of [-1, 1]) {
    box(0.13, 0.65, 0.15, dark, side * 0.12, 0.35, 0, g);
    box(0.12, 0.55, 0.13, material, side * 0.31, 1.05, 0, g);
  }
  if (photographer) {
    box(0.45, 0.23, 0.22, dark, -Math.sign(x) * 0.42, 1.2, 0, g);
    box(0.06, 0.85, 0.06, railMat, -Math.sign(x) * 0.42, 0.58, 0, g);
  }
}
// Team-colour strips and stadium fascia give depth without thousands of draw calls.
for (let s of [-1, 1]) {
  box(124, 0.7, 0.3, mat(0x1c352e), 0, 9, s * 50.7);
  box(124, 0.15, 0.32, new THREE.MeshBasicMaterial({ color: 0xc0e967 }), 0, 9.5, s * 50.6);
  for (let x = -50; x <= 50; x += 25) {
    box(10, 3, 0.2, mat(s === 1 ? 0xa32b35 : 0x275f91), x, 11, s * 53);
  }
}
// Hide decorative floodlight supports from the in-game camera; lighting remains active.
const gameHiddenDecor = [];
// Roof bands and floodlights.
for (let s of [-1, 1]) {
  let roof = box(140, 1, 14, stadiumRoof, 0, 19, s * 59);
  roof.castShadow = true;
  let flood = new THREE.PointLight(0xdceaff, 110, 95, 2);
  flood.position.set(0, 18, s * 53);
  flood.visible = config.quality === 'Alto' || config.quality === 'Nativo';
  stadiumLights.push(flood);
  scene.add(flood);
  for (let x = -60; x <= 60; x += 20) {
    let post = box(1, 16, 1, dark, x, 11, s * 62);
    let light = box(10, 0.25, 1.3, new THREE.MeshBasicMaterial({ color: 0xf5ffe7 }), x, 18.4, s * 53);
    post.userData.gameHidden = true;
    light.userData.gameHidden = true;
    gameHiddenDecor.push(post, light);
  }
}
// Roof over the goal ends and curved roof segments that close the four corners.
for (const sx of [-1, 1]) {
  let roof = box(14, 1, 96, stadiumRoof, sx * 77, 19, 0);
  roof.castShadow = true;
}
function cornerCanopy(sx, sz) {
  let verts = [],
    indices = [],
    segments = 20;
  for (let i = 0; i <= segments; i++) {
    let a = (i * Math.PI) / (segments * 2);
    verts.push(...cornerPoint(sx, sz, 12, 15, a, 19.1), ...cornerPoint(sx, sz, 27, 30, a, 20.3));
  }
  for (let i = 0; i < segments; i++) {
    let k = i * 2;
    indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  let roof = new THREE.Mesh(g, stadiumRoof);
  roof.castShadow = true;
  roof.receiveShadow = true;
  scene.add(roof);
}
for (const sx of [-1, 1]) for (const sz of [-1, 1]) cornerCanopy(sx, sz);
// Local canvas scoreboard texture is shared by all four screens and updates on goals.
const screenCanvas = document.createElement('canvas');
screenCanvas.width = 512;
screenCanvas.height = 256;
const screenCtx = screenCanvas.getContext('2d'),
  screenTex = new THREE.CanvasTexture(screenCanvas);
screenTex.colorSpace = THREE.SRGBColorSpace;
function drawArenaScreen(home = 0, away = 0) {
  screenCtx.fillStyle = '#101e22';
  screenCtx.fillRect(0, 0, 512, 256);
  screenCtx.fillStyle = '#b7e55c';
  screenCtx.fillRect(0, 0, 512, 10);
  screenCtx.textAlign = 'center';
  screenCtx.fillStyle = '#bdd1c5';
  screenCtx.font = 'bold 24px Arial';
  screenCtx.fillText('REAL FOOTBALL  /  LIVE', 256, 55);
  screenCtx.font = 'bold 108px Arial';
  screenCtx.fillStyle = 'white';
  screenCtx.fillText(home + ' : ' + away, 256, 170);
  screenCtx.font = 'bold 20px Arial';
  screenCtx.fillStyle = '#b7e55c';
  screenCtx.fillText('THE GRAND ARENA', 256, 220);
  screenTex.needsUpdate = true;
}
drawArenaScreen();
for (const sx of [-1, 1])
  for (const sz of [-1, 1]) {
    let screen = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 5),
      new THREE.MeshBasicMaterial({ map: screenTex, side: THREE.DoubleSide }),
    );
    screen.position.set(sx * 63, 16, sz * 43);
    screen.lookAt(0, 12, 0);
    scene.add(screen);
  }
// Consolidate rigid, static stadium pieces that share material and shadow behaviour.
// Dynamic instanced spectators, flags, lights and pitch-side groups are left untouched.
function mergeStaticStadium() {
  let bins = new Map();
  for (const o of [...scene.children]) {
    if (
      o.userData.gameHidden ||
      !o.isMesh ||
      o.isInstancedMesh ||
      Array.isArray(o.material) ||
      !o.geometry ||
      !o.geometry.index
    )
      continue;
    let attrs = Object.keys(o.geometry.attributes)
      .sort()
      .map((k) => k + ':' + o.geometry.attributes[k].itemSize)
      .join(',');
    let key = [o.material.uuid, o.castShadow, o.receiveShadow, attrs].join('|');
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(o);
  }
  for (const entries of bins.values()) {
    if (entries.length < 2) continue;
    let parts = entries.map((o) => {
        o.updateMatrix();
        return o.geometry.clone().applyMatrix4(o.matrix);
      }),
      merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!merged) continue;
    let first = entries[0],
      out = new THREE.Mesh(merged, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    scene.add(out);
    for (const o of entries) {
      scene.remove(o);
      o.geometry.dispose();
    }
  }
}
mergeStaticStadium();
// Football: a single smooth spherical body plus twelve spherical pentagonal panels.
// Geometry is shared in one mesh, so the extra detail has a low draw-call cost.
const BALL_RADIUS = 0.2;
const ballCanvas = document.createElement('canvas');
ballCanvas.width = 512;
ballCanvas.height = 256;
const bc = ballCanvas.getContext('2d');
bc.fillStyle = '#f4f4ee';
bc.fillRect(0, 0, 512, 256);
let ballSeed = 921;
function ballRandom() {
  ballSeed = (ballSeed * 1664525 + 1013904223) >>> 0;
  return ballSeed / 4294967296;
}
for (let i = 0; i < 26000; i++) {
  let x = ballRandom() * 512,
    y = ballRandom() * 256;
  bc.fillStyle = ballRandom() > 0.5 ? 'rgba(125,132,128,.07)' : 'rgba(255,255,255,.12)';
  bc.fillRect(x, y, 1, 1);
}
const ballTexture = new THREE.CanvasTexture(ballCanvas);
ballTexture.colorSpace = THREE.SRGBColorSpace;
ballTexture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
const ball = new THREE.Group();
const shell = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_RADIUS, 32, 24),
  new THREE.MeshStandardMaterial({ map: ballTexture, roughness: 0.62, metalness: 0 }),
);
shell.castShadow = true;
ball.add(shell);
const centres = [],
  ico = new THREE.IcosahedronGeometry(1, 0),
  coord = ico.getAttribute('position');
for (let i = 0; i < coord.count; i++) {
  let v = new THREE.Vector3().fromBufferAttribute(coord, i).normalize();
  if (!centres.some((c) => c.distanceToSquared(v) < 1e-6)) centres.push(v);
}
ico.dispose();
const verts = [],
  normals = [];
const ringCount = 4,
  edges = 5,
  angularRadius = 0.3;
for (const centre of centres) {
  let reference = Math.abs(centre.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0),
    u = new THREE.Vector3().crossVectors(reference, centre).normalize(),
    v = new THREE.Vector3().crossVectors(centre, u).normalize();
  function point(a, t) {
    let tangent = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    return centre.clone().multiplyScalar(Math.cos(t)).addScaledVector(tangent, Math.sin(t)).normalize();
  }
  function vertex(q) {
    verts.push(q.x * (BALL_RADIUS + 0.002), q.y * (BALL_RADIUS + 0.002), q.z * (BALL_RADIUS + 0.002));
    normals.push(q.x, q.y, q.z);
  }
  // interpolate each sector of the pentagonal outline, not a circular disk.
  const corners = [];
  for (let k = 0; k < edges; k++) corners.push(point((k * Math.PI * 2) / edges, angularRadius));
  for (let k = 0; k < edges; k++) {
    const a = corners[k],
      b = corners[(k + 1) % edges];
    for (let row = 0; row < ringCount; row++) {
      let t0 = row / ringCount,
        t1 = (row + 1) / ringCount;
      let p0 = centre.clone().lerp(a, t0).normalize(),
        p1 = centre.clone().lerp(b, t0).normalize(),
        p2 = centre.clone().lerp(a, t1).normalize(),
        p3 = centre.clone().lerp(b, t1).normalize();
      vertex(p0);
      vertex(p2);
      vertex(p3);
      if (row > 0) {
        vertex(p0);
        vertex(p3);
        vertex(p1);
      }
    }
  }
}
const panelGeometry = new THREE.BufferGeometry();
panelGeometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
panelGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
ball.add(
  new THREE.Mesh(
    panelGeometry,
    new THREE.MeshStandardMaterial({ color: 0x20272c, roughness: 0.72, side: THREE.DoubleSide }),
  ),
);
scene.add(ball);
// Soft contact cue remains visible even when performance mode disables shadows.
const ballShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.24, 24),
  new THREE.MeshBasicMaterial({ color: 0x08180e, transparent: true, opacity: 0.27, depthWrite: false }),
);
ballShadow.rotation.x = -Math.PI / 2;
ballShadow.position.y = 0.075;
scene.add(ballShadow);
let ballVel = new THREE.Vector3(),
  ballSpin = new THREE.Vector3(),
  spinAxis = new THREE.Vector3(),
  owner = null,
  players = [],
  selected = 0,
  elapsed = 0,
  matchElapsed = 0,
  score = [0, 0],
  lastTouch = 0,
  kickCooldown = 0,
  toastTime = 0,
  paused = false,
  tackleCooldown = 0,
  restart = null,
  halfSign = 1,
  halfDone = false,
  halfBreak = 0,
  offside = null,
  nextKickExempt = false,
  pendingRestart = null,
  restartOrigin = null,
  lastKicker = null,
  cornerAttack = null,
  passIntent = null,
  penaltyContext = null;
const playerGroup = new THREE.Group();
scene.add(playerGroup);
const contactCanvas = document.createElement('canvas');
contactCanvas.width = 64;
contactCanvas.height = 64;
const cx = contactCanvas.getContext('2d'),
  shadeGrad = cx.createRadialGradient(32, 32, 2, 32, 32, 32);
shadeGrad.addColorStop(0, 'rgba(0,0,0,.42)');
shadeGrad.addColorStop(1, 'rgba(0,0,0,0)');
cx.fillStyle = shadeGrad;
cx.fillRect(0, 0, 64, 64);
const contactMap = new THREE.CanvasTexture(contactCanvas);
contactMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
const contactGeo = new THREE.PlaneGeometry(1.2, 1);
contactGeo.rotateX(-Math.PI / 2);
const contactShadows = new THREE.InstancedMesh(
  contactGeo,
  new THREE.MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false, opacity: 0.65 }),
  22,
);
contactShadows.visible = false;
contactShadows.frustumCulled = false;
scene.add(contactShadows);
let contactDummy = new THREE.Object3D();
const bootShadowGeo = new THREE.PlaneGeometry(0.3, 0.42);
bootShadowGeo.rotateX(-Math.PI / 2);
const bootShadows = new THREE.InstancedMesh(
  bootShadowGeo,
  new THREE.MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false, opacity: 0.52 }),
  44,
);
bootShadows.frustumCulled = false;
bootShadows.visible = false;
scene.add(bootShadows);
const bootWorld = new THREE.Vector3();
// The CC0 character is stored locally; rendering does not depend on a remote CDN.
let characterAssets = [null, null],
  goalieTextures = [null, null],
  refereeTexture = null,
  referee = null,
  assistants = [],
  fourthOfficial = null,
  clockState = null,
  dismissedPlayers = [],
  abandonedReason = null,
  officials = createOfficiating(),
  assetFailed = false;
function goalkeeperTexture(source, team) {
  try {
    const image = source.image,
      c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    let ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    let pixels = ctx.getImageData(0, 0, c.width, c.height),
      d = pixels.data;
    for (let k = 0; k < d.length; k += 4) {
      let r = d[k],
        g = d[k + 1],
        b = d[k + 2],
        isKit = team !== 1 ? r > 65 && r > g * 1.58 && r > b * 1.45 : b > 60 && b > r * 1.2 && b > g * 1.05;
      if (isKit) {
        let v = Math.max(r, g, b) / 255;
        let color = team === 0 ? [18, 240, 80] : team === 1 ? [255, 228, 8] : [193, 62, 235];
        d[k] = color[0] * v;
        d[k + 1] = color[1] * v;
        d[k + 2] = color[2] * v;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    let tex = new THREE.CanvasTexture(c);
    tex.flipY = source.flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch (e) {
    console.warn('No se pudo recolorear la equipación del portero', e);
    return null;
  }
}
for (let t = 0; t < 2; t++)
  new GLTFLoader().load(
    '/assets/football-' + (t ? 'blue' : 'red') + '.glb',
    (gltf) => {
      gltf.scene.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.roughness = 0.9;
          if (o.material.map) {
            o.material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            if (!goalieTextures[t]) goalieTextures[t] = goalkeeperTexture(o.material.map, t);
            if (t === 0 && !refereeTexture) refereeTexture = goalkeeperTexture(o.material.map, 2);
          }
        }
      });
      characterAssets[t] = gltf;
    },
    undefined,
    (e) => {
      assetFailed = true;
      console.warn('No se pudo cargar el modelo de fútbol:', e);
    },
  );

// Original game-ready footballer: shared geometry/materials, one articulated rig per player.
// Units are metres: the head reaches approximately 1.82 m, the goal is 2.44 m.
const playerMaterials = {
  red: mat(0xbb1f31),
  blue: mat(0x15639a),
  green: mat(0x1a8c54),
  yellow: mat(0xe6b521),
  white: mat(0xf0f1e9),
  black: mat(0x192121),
  boot: mat(0x10181d),
  glove: mat(0xe5ece7),
  skins: [mat(0xdca482), mat(0xb57756), mat(0x82503c), mat(0xe1b896)],
  hair: [mat(0x24201c), mat(0x513728), mat(0x28221d), mat(0x865f3e)],
};
const fabricCanvas = document.createElement('canvas');
fabricCanvas.width = 128;
fabricCanvas.height = 128;
let fabricCtx = fabricCanvas.getContext('2d');
fabricCtx.fillStyle = '#ecece8';
fabricCtx.fillRect(0, 0, 128, 128);
for (let i = 0; i < 128; i += 3) {
  fabricCtx.fillStyle = 'rgba(55,55,55,.06)';
  fabricCtx.fillRect(0, i, 128, 1);
  fabricCtx.fillStyle = 'rgba(255,255,255,.18)';
  fabricCtx.fillRect(i, 0, 1, 128);
}
const fabricMap = new THREE.CanvasTexture(fabricCanvas);
fabricMap.colorSpace = THREE.SRGBColorSpace;
fabricMap.wrapS = fabricMap.wrapT = THREE.RepeatWrapping;
fabricMap.repeat.set(2, 2);
for (const m of [playerMaterials.red, playerMaterials.blue, playerMaterials.green, playerMaterials.yellow]) {
  m.map = fabricMap;
  m.roughness = 0.82;
  m.needsUpdate = true;
}
// Fine, shared procedural textile normal texture; folds here are static surface detail, not cloth simulation.
const textileNormalCanvas = document.createElement('canvas');
textileNormalCanvas.width = 256;
textileNormalCanvas.height = 256;
const textileCtx = textileNormalCanvas.getContext('2d'),
  textilePixels = textileCtx.createImageData(256, 256);
for (let y = 0; y < 256; y++)
  for (let x = 0; x < 256; x++) {
    let k = (y * 256 + x) * 4,
      fold = Math.sin(x * 0.09 + y * 0.03) * 2;
    textilePixels.data[k] = 128 + Math.round(Math.sin((x * Math.PI) / 2) * 3 + fold);
    textilePixels.data[k + 1] = 128 + Math.round(Math.sin((y * Math.PI) / 2) * 3);
    textilePixels.data[k + 2] = 255;
    textilePixels.data[k + 3] = 255;
  }
textileCtx.putImageData(textilePixels, 0, 0);
const textileNormal = new THREE.CanvasTexture(textileNormalCanvas);
textileNormal.wrapS = textileNormal.wrapT = THREE.RepeatWrapping;
textileNormal.repeat.set(2, 2);
textileNormal.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
for (const m of [
  playerMaterials.red,
  playerMaterials.blue,
  playerMaterials.green,
  playerMaterials.yellow,
  playerMaterials.white,
]) {
  m.normalMap = textileNormal;
  m.normalScale.set(0.28, 0.28);
  m.roughness = 0.88;
  m.metalness = 0;
  m.needsUpdate = true;
}
for (const m of playerMaterials.skins) {
  m.roughness = 0.72;
  m.metalness = 0;
}
const geo = {
  sphere: new THREE.SphereGeometry(1, 12, 10),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 12),
  shirt: new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.18, -0.24),
      new THREE.Vector2(0.195, -0.18),
      new THREE.Vector2(0.194, -0.08),
      new THREE.Vector2(0.215, 0.07),
      new THREE.Vector2(0.235, 0.17),
      new THREE.Vector2(0.205, 0.23),
    ],
    16,
  ),
  shorts: new THREE.CylinderGeometry(0.192, 0.21, 0.21, 16),
  boot: new THREE.SphereGeometry(1, 12, 8),
  number: new THREE.PlaneGeometry(0.15, 0.16),
};
function shaped(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}
function tube(parent, material, x, y, z, r, h) {
  return shaped(parent, geo.cylinder, material, x, y, z, r, h, r);
}
// Merge static pieces that share a material within each articulated bone group.
// Identical uniforms/limbs reuse the same merged geometry across all footballers.
const playerGeometryCache = new Map();
function batchRigidParts(group) {
  const groups = new Map();
  for (const child of [...group.children]) {
    if (child.isGroup) {
      batchRigidParts(child);
      continue;
    }
    if (!child.isMesh || Array.isArray(child.material)) continue;
    const key = child.material.uuid + ':' + child.castShadow;
    let entry = groups.get(key);
    if (!entry) {
      entry = { material: child.material, shadow: child.castShadow, items: [] };
      groups.set(key, entry);
    }
    entry.items.push(child);
  }
  for (const { material, shadow, items } of groups.values()) {
    if (items.length < 2) continue;
    let parts = [];
    let signature = material.uuid + '|' + shadow;
    for (const mesh of items) {
      mesh.updateMatrix();
      signature += '|' + mesh.geometry.uuid + ':' + mesh.matrix.elements.map((v) => v.toFixed(4)).join(',');
    }
    let combined = playerGeometryCache.get(signature);
    if (!combined) {
      for (const mesh of items) parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
      combined = mergeGeometries(parts, false);
      for (const part of parts) part.dispose();
      if (!combined) continue;
      playerGeometryCache.set(signature, combined);
    }
    for (const mesh of items) group.remove(mesh);
    let batched = new THREE.Mesh(combined, material);
    batched.castShadow = shadow;
    group.add(batched);
  }
}
const playerNames = [
  [
    'A. VEGA',
    'D. ORTEGA',
    'M. LEÓN',
    'P. MORA',
    'L. SILVA',
    'R. CRUZ',
    'F. RÍOS',
    'N. SOLER',
    'I. LAGO',
    'S. REYES',
    'H. VIDAL',
  ],
  [
    'B. ROMÁN',
    'C. VERA',
    'J. CAMPOS',
    'T. GIL',
    'E. MARÍN',
    'A. PRADO',
    'G. LUNA',
    'V. SOTO',
    'M. REY',
    'D. ARIAS',
    'C. DUARTE',
  ],
];
const substituteRoster = [
  [
    { number: 12, name: 'G. SERRA', role: 'keeper' },
    { number: 13, name: 'A. LÓPEZ', role: 'field' },
    { number: 14, name: 'M. PRIETO', role: 'field' },
    { number: 15, name: 'J. LARA', role: 'field' },
    { number: 16, name: 'P. GÁLVEZ', role: 'field' },
    { number: 17, name: 'D. NAVARRO', role: 'field' },
    { number: 18, name: 'E. RUIZ', role: 'field' },
  ],
  [
    { number: 12, name: 'R. PÉREZ', role: 'keeper' },
    { number: 13, name: 'S. FUENTES', role: 'field' },
    { number: 14, name: 'I. VEGA', role: 'field' },
    { number: 15, name: 'C. GARCÍA', role: 'field' },
    { number: 16, name: 'M. LORENZO', role: 'field' },
    { number: 17, name: 'L. MUÑOZ', role: 'field' },
    { number: 18, name: 'F. CASTRO', role: 'field' },
  ],
];
let subs = null,
  bench = [[], []],
  subStage = null,
  subMessage = '',
  aiSubAt = 0;
let individualKitCreated = 0,
  individualKitDisposed = 0;
function substituteBackMaterial(profile) {
  let c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  let q = c.getContext('2d');
  q.textAlign = 'center';
  q.textBaseline = 'middle';
  q.fillStyle = '#fff';
  q.strokeStyle = 'rgba(0,0,0,.55)';
  q.lineWidth = 4;
  q.font = 'bold 36px Arial';
  q.strokeText(profile.name, 128, 60, 225);
  q.fillText(profile.name, 128, 60, 225);
  q.font = 'bold 148px Arial';
  q.strokeText(String(profile.number), 128, 160);
  q.fillText(String(profile.number), 128, 160);
  let tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  material.userData.individualKit = true;
  individualKitCreated++;
  return material;
}
// Original fictional kit artwork, built locally and cached: shared front crests and
// one compact atlas for all 22 name-and-number back prints.
const bootPalette = [
  0x202a32, 0xf1c53d, 0xe94350, 0x40a8dc, 0xe8e8dc, 0x8c49ba, 0x2cbf79, 0xf17b31, 0x1c5ee2, 0x94472d,
  0xe639a2, 0x71ceee, 0x62ac35, 0xe8ab89, 0x313ba9, 0xd7de45, 0xa43929, 0x21685e, 0x6e5eaa, 0xd4d3c6,
  0x1b1d1f, 0xf36e80,
];
const bootMaterials = bootPalette.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.66, metalness: 0.04 }),
  ),
  bootStripe = mat(0xf1f2e9),
  bootSole = mat(0x26332e);
const shirtFrontGeometry = new THREE.PlaneGeometry(0.35, 0.34),
  backBaseGeometry = new THREE.PlaneGeometry(0.36, 0.37),
  frontMaterials = new Map(),
  backGeometries = new Map();
let backAtlasMaterial = null;
function kitFrontMaterial(team) {
  const club = team === 0 ? config.home : config.away,
    key = club + '-' + team;
  if (frontMaterials.has(key)) return frontMaterials.get(key);
  let c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  let q = c.getContext('2d');
  q.clearRect(0, 0, 512, 512);
  // Original club badge with a unique emblem and the selected team's abbreviation.
  q.beginPath();
  q.moveTo(65, 35);
  q.lineTo(172, 35);
  q.lineTo(172, 111);
  q.quadraticCurveTo(170, 145, 119, 170);
  q.quadraticCurveTo(67, 145, 65, 111);
  q.closePath();
  q.fillStyle = ['#e7c34e', '#e5e6de', '#82d5ed', '#e6c24f'][club];
  q.fill();
  q.lineWidth = 8;
  q.strokeStyle = '#f8f9ee';
  q.stroke();
  q.fillStyle = '#132c32';
  q.font = 'bold 33px Arial';
  q.textAlign = 'center';
  q.fillText(teams[club].short, 119, 103);
  // Fictional manufacturer icon and sponsor; no real branding or remote assets.
  q.strokeStyle = '#f4f5eb';
  q.lineWidth = 11;
  q.beginPath();
  q.moveTo(342, 82);
  q.lineTo(380, 47);
  q.lineTo(418, 82);
  q.moveTo(355, 94);
  q.lineTo(380, 71);
  q.lineTo(405, 94);
  q.stroke();
  q.textAlign = 'center';
  q.fillStyle = '#fff';
  q.font = 'bold 76px Arial';
  q.fillText(['NOVA', 'AURIA', 'PULSO', 'VÉRTICE'][club], 256, 280, 410);
  q.font = 'bold 22px Arial';
  q.fillText('SPORTS  /  FOOTBALL', 256, 316);
  let tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  frontMaterials.set(key, material);
  return material;
}
function initBackAtlas() {
  if (backAtlasMaterial) return;
  const c = document.createElement('canvas'),
    cols = 8,
    rows = 3,
    size = 256;
  c.width = cols * size;
  c.height = rows * size;
  let q = c.getContext('2d'),
    numbers = [1, 2, 4, 5, 3, 6, 8, 10, 7, 11, 9];
  q.textAlign = 'center';
  q.textBaseline = 'middle';
  for (let t = 0; t < 2; t++)
    for (let i = 0; i < 11; i++) {
      let index = t * 11 + i,
        x = (index % cols) * size,
        y = Math.floor(index / cols) * size,
        name = playerNames[t][i];
      q.fillStyle = '#f9f9f1';
      q.strokeStyle = 'rgba(0,0,0,.55)';
      q.lineWidth = 4;
      q.font = 'bold 40px Arial';
      q.strokeText(name, x + 128, y + 66, 220);
      q.fillText(name, x + 128, y + 66, 220);
      q.font = 'bold 150px Arial';
      q.strokeText(String(numbers[i]), x + 128, y + 161);
      q.fillText(String(numbers[i]), x + 128, y + 161);
    }
  let tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  backAtlasMaterial = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}
function backLabelGeometry(index) {
  if (backGeometries.has(index)) return backGeometries.get(index);
  let g = backBaseGeometry.clone(),
    uv = g.attributes.uv,
    col = index % 8,
    row = Math.floor(index / 8);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / 8, (2 - row + uv.getY(i)) / 3);
  uv.needsUpdate = true;
  backGeometries.set(index, g);
  return g;
}
function makePlayer(team, i, x, z, profile = null) {
  const g = new THREE.Group(),
    visual = new THREE.Group(),
    arms = [],
    forearms = [],
    legs = [],
    knees = [],
    boots = [];
  g.add(visual);
  const number = profile?.number ?? [1, 2, 4, 5, 3, 6, 8, 10, 7, 11, 9][i];
  const kit =
      i === 0
        ? team === 0
          ? playerMaterials.green
          : playerMaterials.yellow
        : team === 0
          ? playerMaterials.red
          : playerMaterials.blue,
    skin = playerMaterials.skins[(i + team) % 4],
    hair = playerMaterials.hair[(i + team) % 4],
    sock = kit;
  // Anatomical torso, short sleeves, skin-toned neck and face.
  shaped(visual, geo.shirt, kit, 0, 1.2, 0, 1, 1, 0.73);
  shaped(visual, geo.shorts, playerMaterials.white, 0, 0.855, 0, 1, 1, 0.74);
  tube(visual, skin, 0, 1.49, 0, 0.065, 0.12);
  shaped(visual, geo.sphere, skin, 0, 1.665, 0, 0.135, 0.175, 0.12);
  // Hair cap, ears, nose and eyes are small details rather than oversized cartoon features.
  shaped(visual, geo.sphere, hair, 0, 1.785, -0.014, 0.135, 0.064, 0.119);
  for (let side of [-1, 1]) {
    shaped(visual, geo.sphere, skin, side * 0.135, 1.66, 0, 0.027, 0.042, 0.025);
    shaped(visual, geo.sphere, playerMaterials.black, side * 0.045, 1.687, 0.112, 0.012, 0.009, 0.006);
  }
  shaped(visual, geo.sphere, skin, 0, 1.648, 0.124, 0.024, 0.025, 0.017);
  shaped(visual, geo.sphere, skin, 0, 1.585, 0.095, 0.095, 0.055, 0.045);
  for (let side of [-1, 1]) shaped(visual, geo.sphere, hair, side * 0.046, 1.704, 0.109, 0.027, 0.006, 0.006);
  shaped(visual, geo.sphere, playerMaterials.black, 0, 1.607, 0.119, 0.027, 0.004, 0.004);
  // Front crest/sponsor and individual surname + number on the back.
  initBackAtlas();
  let front = new THREE.Mesh(shirtFrontGeometry, kitFrontMaterial(team));
  front.position.set(0, 1.22, 0.178);
  visual.add(front);
  let back = new THREE.Mesh(
    profile ? backBaseGeometry : backLabelGeometry(team * 11 + i),
    profile ? substituteBackMaterial(profile) : backAtlasMaterial,
  );
  back.position.set(0, 1.22, -0.178);
  back.rotation.y = Math.PI;
  visual.add(back);
  for (let side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.245, 1.38, 0);
    visual.add(arm);
    shaped(arm, geo.sphere, kit, 0, -0.055, 0, 0.082, 0.13, 0.08);
    shaped(arm, geo.sphere, skin, 0, -0.2, 0, 0.055, 0.13, 0.053);
    let elbow = new THREE.Group();
    elbow.position.set(0, -0.31, 0);
    arm.add(elbow);
    shaped(elbow, geo.sphere, skin, 0, -0.055, 0, 0.048, 0.095, 0.048);
    shaped(elbow, geo.sphere, skin, 0, -0.15, 0.005, 0.05, 0.061, 0.043);
    if (i === 0) shaped(elbow, geo.sphere, playerMaterials.glove, 0, -0.15, 0.015, 0.06, 0.065, 0.058);
    forearms.push(elbow);
    arms.push(arm);
    const leg = new THREE.Group();
    leg.position.set(side * 0.102, 0.82, 0);
    visual.add(leg);
    shaped(leg, geo.sphere, playerMaterials.white, 0, -0.085, 0, 0.084, 0.135, 0.078);
    shaped(leg, geo.sphere, skin, 0, -0.255, 0, 0.063, 0.145, 0.06);
    const knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    leg.add(knee);
    shaped(knee, geo.sphere, skin, 0, 0, 0, 0.057, 0.052, 0.056);
    shaped(knee, geo.sphere, sock, 0, -0.145, -0.008, 0.058, 0.16, 0.058);
    const boot = shaped(knee, geo.boot, bootMaterials[team * 11 + i], 0, -0.33, 0.055, 0.065, 0.045, 0.135);
    shaped(knee, geo.boot, bootSole, 0, -0.364, 0.06, 0.064, 0.014, 0.125);
    shaped(knee, geo.boot, bootStripe, 0, -0.29, 0.075, 0.052, 0.008, 0.025);
    boots.push(boot);
    legs.push(leg);
    knees.push(knee);
  }
  batchRigidParts(g);
  g.scale.setScalar(1.2);
  g.position.set(x, 0, z);
  playerGroup.add(g);
  return {
    g,
    visual,
    arms,
    forearms,
    legs,
    knees,
    boots,
    team,
    i,
    name: profile?.name || playerNames[team][i],
    personality: personalityProfile(i, team),
    quality: profile?.quality ?? 0.68 + ((i * 7 + team * 3) % 17) * 0.015,
    keeper: { dive: 0, recover: 0, side: 0, height: 1, seen: 0, mode: 'guard' },
    keeperHolding: false,
    holdTime: 0,
    home: new THREE.Vector3(x, 0, z),
    vel: new THREE.Vector3(),
    stamina: 1,
    phase: Math.random() * 6,
    number,
    mixer: null,
    actions: {},
    anim: '',
    decision: 0,
    actionTime: 0,
    slide: 0,
    slideCooldown: 0,
    slideVector: new THREE.Vector3(),
    slideResolved: false,
    feint: 0,
    feintCooldown: 0,
    controlTime: 0,
    jumpTime: 0,
    jumpCooldown: 0,
    yellows: 0,
    throwFollow: 0,
  };
}
// Share identical player mesh/material pairs across all 22 articulated rigs.
// The invisible source meshes still supply the animated bone transforms.
let playerBatches = [],
  playerBatchParts = [];
const playerFrustum = new THREE.Frustum(),
  playerViewMatrix = new THREE.Matrix4(),
  playerBound = new THREE.Sphere(new THREE.Vector3(), 5);
function clearPlayerBatches() {
  for (const part of playerBatchParts) part.source.visible = true;
  for (const mesh of playerBatches) {
    scene.remove(mesh);
    mesh.dispose();
  }
  playerBatches = [];
  playerBatchParts = [];
}
function buildPlayerBatches() {
  clearPlayerBatches();
  const groups = new Map();
  for (const player of players)
    player.g.traverse((part) => {
      if (!part.isMesh || Array.isArray(part.material)) return;
      part.updateMatrix();
      part.matrixAutoUpdate = false;
      let key =
        part.geometry.uuid + '|' + part.material.uuid + '|' + part.castShadow + '|' + part.receiveShadow;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ source: part, player });
    });
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    let first = parts[0].source,
      batch = new THREE.InstancedMesh(first.geometry, first.material, parts.length);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(batch);
    playerBatches.push(batch);
    for (const part of parts) {
      part.source.visible = false;
      playerBatchParts.push({ ...part, batch });
    }
  }
}
function updatePlayerVisibility() {
  camera.updateMatrixWorld();
  playerViewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  playerFrustum.setFromProjectionMatrix(playerViewMatrix);
  for (const p of players) {
    playerBound.center.set(p.g.position.x, 1, p.g.position.z);
    p.inView = playerFrustum.intersectsSphere(playerBound);
  }
}
function updatePlayerBatches(refreshVisibility = true) {
  if (refreshVisibility) {
    updatePlayerVisibility();
    for (const p of players) if (p.inView) p.g.updateMatrixWorld(true);
  }
  for (const batch of playerBatches) batch.count = 0;
  for (const part of playerBatchParts) {
    if (!part.player.inView) continue;
    let i = part.batch.count++;
    part.batch.setMatrixAt(i, part.source.matrixWorld);
  }
  for (const batch of playerBatches) if (batch.count) batch.instanceMatrix.needsUpdate = true;
}
// A small articulated official, independent of external assets, so a late or failed
// model load never makes the referee disappear or blocks the match.
const officialMats = {
  yellow: mat(0xe3ce1c),
  black: mat(0x171d21),
  skin: mat(0xc18b6b),
  hair: mat(0x30271f),
  white: mat(0xf4f0e5),
  badge: mat(0x28303b),
  card: new THREE.MeshBasicMaterial({ color: 0xffda13, side: THREE.DoubleSide }),
};
officialMats.yellow.map = fabricMap;
officialMats.yellow.normalMap = textileNormal;
officialMats.yellow.roughness = 0.87;
const officialRedCard = new THREE.MeshBasicMaterial({ color: 0xee2424, side: THREE.DoubleSide });
const flagCanvas = document.createElement('canvas');
flagCanvas.width = 256;
flagCanvas.height = 192;
let flagCtx = flagCanvas.getContext('2d');
for (let y = 0; y < 6; y++)
  for (let x = 0; x < 8; x++) {
    flagCtx.fillStyle = (x + y) % 2 ? '#ffcd08' : '#f64c14';
    flagCtx.fillRect(x * 32, y * 32, 32, 32);
  }
let flagTex = new THREE.CanvasTexture(flagCanvas);
flagTex.colorSpace = THREE.SRGBColorSpace;
let flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }),
  flagGeo = new THREE.PlaneGeometry(0.48, 0.36),
  cardGeo = new THREE.PlaneGeometry(0.18, 0.25);
function officialModel(withFlag = false) {
  const g = new THREE.Group(),
    visual = new THREE.Group(),
    arms = [],
    forearms = [],
    legs = [],
    knees = [];
  g.add(visual);
  g.scale.setScalar(1.2);
  let m = officialMats;
  // Yellow shirt, black collar and shorts, skin and distinct face; no real-world badges.
  shaped(visual, geo.shirt, m.yellow, 0, 1.2, 0, 1, 1, 0.73);
  shaped(visual, geo.shorts, m.black, 0, 0.855, 0, 1, 1, 0.74);
  tube(visual, m.skin, 0, 1.49, 0, 0.065, 0.12);
  shaped(visual, geo.sphere, m.skin, 0, 1.665, 0, 0.135, 0.175, 0.12);
  shaped(visual, geo.sphere, m.hair, 0, 1.785, -0.014, 0.135, 0.057, 0.119);
  for (let side of [-1, 1]) {
    shaped(visual, geo.sphere, m.skin, side * 0.135, 1.66, 0, 0.027, 0.042, 0.025);
    shaped(visual, geo.sphere, m.black, side * 0.045, 1.687, 0.112, 0.011, 0.009, 0.006);
    shaped(visual, geo.sphere, m.black, side * 0.046, 1.704, 0.109, 0.026, 0.006, 0.006);
  }
  shaped(visual, geo.sphere, m.skin, 0, 1.648, 0.124, 0.023, 0.025, 0.017);
  shaped(visual, geo.sphere, m.black, 0, 1.607, 0.119, 0.027, 0.004, 0.004);
  // Collar, breast pockets, neutral badge, watch and headset microphone.
  shaped(visual, geo.sphere, m.black, 0, 1.435, 0.055, 0.13, 0.025, 0.12);
  shaped(visual, geo.sphere, m.black, -0.105, 1.3, 0.153, 0.061, 0.008, 0.006);
  shaped(visual, geo.sphere, m.black, 0.105, 1.3, 0.153, 0.061, 0.008, 0.006);
  shaped(visual, geo.sphere, m.badge, -0.11, 1.34, 0.158, 0.045, 0.052, 0.009);
  shaped(visual, geo.sphere, m.white, -0.11, 1.34, 0.168, 0.019, 0.022, 0.003);
  shaped(visual, geo.sphere, m.black, 0.137, 1.67, 0.005, 0.015, 0.07, 0.025);
  shaped(visual, geo.sphere, m.black, 0.112, 1.6, 0.098, 0.035, 0.009, 0.009);
  for (let side of [-1, 1]) {
    let arm = new THREE.Group();
    arm.position.set(side * 0.245, 1.38, 0);
    visual.add(arm);
    shaped(arm, geo.sphere, m.yellow, 0, -0.075, 0, 0.083, 0.14, 0.082);
    shaped(arm, geo.sphere, m.yellow, 0, -0.21, 0, 0.055, 0.14, 0.054);
    let elbow = new THREE.Group();
    elbow.position.set(0, -0.31, 0);
    arm.add(elbow);
    shaped(elbow, geo.sphere, m.yellow, 0, -0.055, 0, 0.05, 0.1, 0.05);
    shaped(elbow, geo.sphere, m.skin, 0, -0.15, 0.005, 0.05, 0.061, 0.043);
    shaped(elbow, geo.sphere, m.black, 0, -0.115, 0.004, 0.052, 0.014, 0.049);
    forearms.push(elbow);
    arms.push(arm);
    let leg = new THREE.Group();
    leg.position.set(side * 0.102, 0.82, 0);
    visual.add(leg);
    shaped(leg, geo.sphere, m.black, 0, -0.085, 0, 0.084, 0.135, 0.078);
    shaped(leg, geo.sphere, m.skin, 0, -0.255, 0, 0.063, 0.145, 0.06);
    let knee = new THREE.Group();
    knee.position.set(0, -0.39, 0);
    leg.add(knee);
    shaped(knee, geo.sphere, m.skin, 0, 0, 0, 0.057, 0.052, 0.056);
    shaped(knee, geo.sphere, m.black, 0, -0.145, -0.008, 0.058, 0.16, 0.058);
    shaped(knee, geo.boot, m.black, 0, -0.33, 0.055, 0.065, 0.045, 0.135);
    legs.push(leg);
    knees.push(knee);
  }
  // Rigid parts share merged geometries between all officials.
  batchRigidParts(visual);
  let card = new THREE.Mesh(cardGeo, m.card);
  card.position.set(0, -0.27, 0.045);
  card.visible = false;
  card.userData.officialDynamic = true;
  forearms[1].add(card);
  let flag = null;
  if (withFlag) {
    flag = new THREE.Group();
    flag.position.set(0, -0.2, 0.02);
    forearms[1].add(flag);
    tube(flag, m.black, 0, -0.34, 0, 0.015, 0.68);
    let cloth = new THREE.Mesh(flagGeo, flagMat);
    cloth.position.set(0.24, -0.48, 0);
    flag.add(cloth);
    flag.traverse((part) => {
      part.userData.officialDynamic = true;
    });
  }
  return { g, arms, forearms, legs, knees, card, flag, phase: 0 };
}
// Share repeated rigid official meshes across the three animated rigs; card and flags remain independent.
let officialBatches = [],
  officialBatchParts = [];
function clearOfficialBatches() {
  for (const mesh of officialBatches) {
    scene.remove(mesh);
    mesh.dispose();
  }
  officialBatches = [];
  officialBatchParts = [];
}
function buildOfficialBatches() {
  clearOfficialBatches();
  let groups = new Map();
  for (const rig of [referee, ...assistants, fourthOfficial].filter(Boolean))
    rig.g.traverse((part) => {
      if (!part.isMesh || part.userData.officialDynamic) return;
      part.updateMatrix();
      part.matrixAutoUpdate = false;
      let key = part.geometry.uuid + '|' + part.material.uuid,
        group = groups.get(key) || [];
      group.push(part);
      groups.set(key, group);
    });
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    let first = parts[0],
      batch = new THREE.InstancedMesh(first.geometry, first.material, parts.length);
    batch.castShadow = true;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(batch);
    officialBatches.push(batch);
    for (const source of parts) {
      source.visible = false;
      officialBatchParts.push({ source, batch });
    }
  }
}
function updateOfficialBatches() {
  if (!referee) return;
  for (const rig of [referee, ...assistants, fourthOfficial].filter(Boolean)) rig.g.updateMatrixWorld(true);
  for (const batch of officialBatches) batch.count = 0;
  for (const part of officialBatchParts) part.batch.setMatrixAt(part.batch.count++, part.source.matrixWorld);
  for (const batch of officialBatches) batch.instanceMatrix.needsUpdate = true;
}
function createReferee() {
  let rig = officialModel();
  rig.g.position.set(-3, 0, 5);
  playerGroup.add(rig.g);
  referee = { ...rig, signalUntil: 0, signal: '', team: null };
}
function createAssistants() {
  assistants = [];
  for (const side of [-1, 1]) {
    let rig = officialModel(true);
    rig.g.position.set(side * 15, 0, side * 34.7);
    playerGroup.add(rig.g);
    assistants.push({ ...rig, side, signalUntil: 0, signal: '' });
  }
}
function createFourthOfficial() {
  let rig = officialModel();
  rig.g.position.set(0, 0, -35.6);
  rig.g.rotation.y = 0;
  let canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  let texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let board = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.38),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
  );
  board.position.set(0, 2.02, 0.08);
  board.userData.officialDynamic = true;
  board.visible = false;
  rig.g.add(board);
  playerGroup.add(rig.g);
  fourthOfficial = { ...rig, board, canvas, texture, boardUntil: 0 };
}
function showAddedBoard(minutes) {
  if (!fourthOfficial) return;
  let c = fourthOfficial.canvas,
    ctx = c.getContext('2d');
  ctx.fillStyle = '#080c0a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e0e8dc';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 122);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#51ef67';
  ctx.font = 'bold 84px monospace';
  ctx.fillText('+' + minutes, 128, 70);
  fourthOfficial.texture.needsUpdate = true;
  fourthOfficial.board.visible = true;
  fourthOfficial.boardUntil = elapsed + 4;
  recordDecision(officials, 'tiempo_anadido', elapsed, { minutes });
  officialSignal('point', 'TIEMPO AÑADIDO', null, 4, '+' + minutes + ' min');
}
function officialSignal(signal, label, team = null, duration = 3.5, detail = '') {
  if (referee) {
    referee.signal = signal;
    referee.team = team;
    referee.signalUntil = elapsed + duration;
  }
  $('#officialIcon').textContent =
    signal === 'card' || signal === 'red' ? '▮' : signal === 'advantage' ? '➜' : '⚑';
  $('#officialText').textContent = label;
  $('#officialTeam').textContent =
    detail || (team === 0 || team === 1 ? teams[team === 0 ? config.home : config.away].short : '');
  officialPanel.hidden = false;
  officialPanel.dataset.until = String(elapsed + duration);
}
function officialRestart(type, team, x, z) {
  let last = officials.events.at(-1),
    card = last?.kind === 'amarilla',
    red = last?.kind === 'roja',
    offender =
      card || red
        ? red
          ? dismissedPlayers.find((q) => q.team === last.team && q.number === last.number)
          : players.find((q) => q.team === last.team && q.number === last.number)
        : null;
  let label = red ? 'TARJETA ROJA' : card ? 'TARJETA AMARILLA' : type,
    signal = red
      ? 'red'
      : card
        ? 'card'
        : type === 'FUERA DE JUEGO' || type === 'TIRO LIBRE INDIRECTO'
          ? 'indirect'
          : 'point';
  officialSignal(
    signal,
    label,
    team,
    4,
    offender
      ? teams[offender.team === 0 ? config.home : config.away].short +
          ' · ' +
          offender.number +
          ' ' +
          offender.name
      : '',
  );
  if (type === 'FUERA DE JUEGO' || type === 'PENALTI') sound(850, 0.2);
  recordDecision(officials, 'reanudacion', elapsed, { type, team, x, z });
  let a = assistants.find((q) => q.side === Math.sign(z || x || 1));
  if (a && ['CÓRNER', 'SAQUE DE BANDA', 'SAQUE DE PUERTA', 'FUERA DE JUEGO'].includes(type)) {
    a.signalUntil = elapsed + 4;
    a.signal = type;
    a.team = team;
  }
  officials.pending = null;
}
function animateOfficial(r, dt, speed, signal) {
  r.phase += dt * speed * 2.7;
  let swing = Math.sin(r.phase) * Math.min(0.65, speed * 0.1);
  r.legs[0].rotation.x = swing;
  r.legs[1].rotation.x = -swing;
  r.knees[0].rotation.x = Math.max(0, -swing) * 0.65;
  r.knees[1].rotation.x = Math.max(0, swing) * 0.65;
  r.arms[0].rotation.set(-swing * 0.7, 0, 0);
  r.arms[1].rotation.set(swing * 0.7, 0, 0);
  r.forearms[0].rotation.x = -0.12;
  r.forearms[1].rotation.x = -0.12;
  r.card.visible = signal === 'card' || signal === 'red';
  r.card.material = signal === 'red' ? officialRedCard : officialMats.card;
  if (r.flag) r.flag.rotation.z = Math.sin(r.phase * 0.8) * 0.06;
  if (signal === 'board') {
    r.arms[0].rotation.set(0, 0, -Math.PI);
    r.arms[1].rotation.set(0, 0, Math.PI);
  } else if (signal === 'card' || signal === 'red' || signal === 'indirect')
    r.arms[1].rotation.set(0, 0, Math.PI);
  else if (signal === 'point') r.arms[1].rotation.set(0, 0, Math.PI / 2);
  else if (signal === 'advantage') {
    r.arms[0].rotation.set(-1.15, 0, 0);
    r.arms[1].rotation.set(-1.15, 0, 0);
  } else if (signal === 'flag-up') r.arms[1].rotation.set(0, 0, Math.PI);
  else if (signal === 'flag-direction') r.arms[1].rotation.set(0, 0, Math.PI / 2);
}
function updateAssistants(dt) {
  for (const a of assistants) {
    let defending = players
        .filter((p) => attackDirection(p.team) === -a.side)
        .map((p) => ({ x: p.g.position.x })),
      x = assistantTarget(a.side, defending, ball.position.x),
      dx = x - a.g.position.x,
      step = Math.min(Math.abs(dx), dt * 7);
    a.g.position.x += Math.sign(dx) * step;
    a.g.rotation.y = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
    let active = elapsed < a.signalUntil;
    if (active) a.g.rotation.y = attackDirection(a.team) > 0 ? 0 : Math.PI;
    let gesture = active ? (a.signal === 'FUERA DE JUEGO' ? 'flag-up' : 'flag-direction') : '';
    animateOfficial(a, dt, step / Math.max(dt, 0.001), gesture);
  }
}
const formations = {
  '4-4-2': [
    [-49, 0],
    [-32, -25],
    [-34, -8],
    [-34, 8],
    [-32, 25],
    [-15, -23],
    [-16, -7],
    [-16, 7],
    [-15, 23],
    [-5, -9],
    [-5, 9],
  ],
  '4-3-3': [
    [-49, 0],
    [-32, -25],
    [-34, -8],
    [-34, 8],
    [-32, 25],
    [-17, -15],
    [-19, 0],
    [-17, 15],
    [-3, -22],
    [1, 0],
    [-3, 22],
  ],
};
function attackDirection(team) {
  return (team === 0 ? 1 : -1) * halfSign;
}
function resetPositions(kickTeam = 0) {
  penaltyContext = null;
  if (subs) subs.stoppageId++;
  passIntent = null;
  cornerAttack = null;
  wall = null;
  aerial = null;
  players.forEach((p) => {
    p.vel.set(0, 0, 0);
    p.jumpTime = 0;
    p.jumpCooldown = 0;
    p.visual.position.y = 0;
    p.slide = 0;
    p.feint = 0;
    p.controlTime = 0;
    p.keeperHolding = false;
    p.holdTime = 0;
    p.keeper = { dive: 0, recover: 0, side: 0, height: 1, seen: 0, mode: 'guard' };
  });
  ball.position.set(0, BALL_RADIUS, 0);
  ballVel.set(0, 0, 0);
  ballSpin.set(0, 0, 0);
  let p =
    players.find((q) => q.team === kickTeam && q.i === 10) ||
    players.find((q) => q.team === kickTeam && q.i !== 0);
  owner = p;
  lastTouch = kickTeam;
  offside = null;
  nextKickExempt = false;
  pendingRestart = 'SAQUE INICIAL';
  restartOrigin = null;
  kickCooldown = 0.5;
  tackleCooldown = 1.5;
  restart = {
    team: kickTeam,
    type: 'SAQUE INICIAL',
    x: 0,
    z: 0,
    player: p,
    time: 1,
    setupElapsed: 0,
    announced: false,
    positions: kickoffLayout(players, kickTeam, p, attackDirection),
  };
  if (kickTeam === 0) selected = players.indexOf(p);
}
function disposePlayerKit(p) {
  p.g.traverse((o) => {
    if (!o.isMesh) return;
    for (const mat of Array.isArray(o.material) ? o.material : [o.material])
      if (mat?.userData.individualKit && !mat.userData.kitDisposed) {
        mat.userData.kitDisposed = true;
        mat.map?.dispose();
        mat.dispose();
        individualKitDisposed++;
      }
  });
}
function clearPlayers() {
  subStage = null;
  clearPlayerBatches();
  clearOfficialBatches();
  assistants = [];
  fourthOfficial = null;
  if (referee) referee = null;
  officialPanel.hidden = true;
  for (const p of players) {
    disposePlayerKit(p);
    if (p.mixer) {
      p.mixer.stopAllAction();
      p.mixer.uncacheRoot(p.mixer.getRoot());
      p.g.traverse((o) => {
        if (o.isMesh) o.material.dispose();
      });
    }
  }
  while (playerGroup.children.length) playerGroup.remove(playerGroup.children[0]);
  players = [];
}
function initGame() {
  endScene(director);
  replayBuffer = makeReplayBuffer();
  goalHistory = [];
  penaltyContext = null;
  clearPlayers();
  subs = createSubState();
  bench = substituteRoster.map((list, team) =>
    list.map((p, i) => ({ ...p, team, status: 'bench', quality: 0.7 + ((i * 3 + team) % 7) * 0.015 })),
  );
  subStage = null;
  subMessage = '';
  aiSubAt = 0;
  dismissedPlayers = [];
  abandonedReason = null;
  clockState = { periodStart: 0, lost: 0, announced: false, allowance: 0 };
  officials = createOfficiating();
  tacticalAI.reset();
  homeTacticalAI.reset();
  teamPlans = [null, null];
  teamPlanTimer = 0;
  teamPlanOwner = null;
  teamStates = [createTeamState(), createTeamState()];
  wall = null;
  wallReturnCount = 0;
  aerial = null;
  observer.reset();
  scouting = [null, null];
  scoutTimer = 0;
  lastKickoff = null;
  lastGoalKick = null;
  matchSeeds = [Math.floor(Math.random() * 100000), Math.floor(Math.random() * 100000)];
  players = [];
  for (let t = 0; t < 2; t++)
    formations[t === 0 ? config.formation : '4-3-3'].forEach(([x, z], i) =>
      players.push(makePlayer(t, i, t === 0 ? x : -x, t === 0 ? z : -z)),
    );
  buildPlayerBatches();
  createReferee();
  createAssistants();
  createFourthOfficial();
  buildOfficialBatches();
  elapsed = 0;
  matchElapsed = 0;
  lastClockText = '';
  lastPlayerText = '';
  score = [0, 0];
  stats = {
    possession: [0, 0],
    shots: [0, 0],
    tackles: [0, 0],
    fouls: [0, 0],
    yellow: [0, 0],
    red: [0, 0],
    corners: [0, 0],
    throwins: [0, 0],
    steals: [0, 0],
    firstTouch: [0, 0],
  };
  selected = 10;
  paused = false;
  lastPossessionText = '';
  lastMiniDraw = 0;
  lastTouch = 0;
  restart = null;
  tackleCooldown = 0;
  halfSign = 1;
  halfDone = false;
  halfBreak = 0;
  offside = null;
  nextKickExempt = false;
  resetPositions();
  for (const [player, target] of restart.positions) {
    player.g.position.set(target.x, 0, target.z);
    player.vel.set(0, 0, 0);
  }
  restart.player.g.position.set(-attackDirection(restart.team) * 0.7, 0, 0);
  restart.player.vel.set(0, 0, 0);
  restart.player.g.rotation.y = Math.atan2(attackDirection(restart.team), 0);
  restart.setupElapsed = 0.7;
  restart.readyLocked = kickoffReady(players, restart.team, restart.player, attackDirection);
  restart.time = restart.readyLocked ? 0 : 0.01;
  $('#homeAb').textContent = teams[config.home].short;
  $('#awayAb').textContent = teams[config.away].short;
  setScoreboardTeams();
  hudLastCards = '';
  hudLastPlayer = null;
  hudVisibleUntil = elapsed + 4;
  updateCardIndicators();
  $('#score').textContent = '0 - 0';
  $('#clock').textContent = '00:00';
  drawArenaScreen(0, 0);
}
function options(list, current) {
  return list
    .map(([v, l]) => `<option value="${v}" ${String(v) === String(current) ? 'selected' : ''}>${l}</option>`)
    .join('');
}
function showPanel(type) {
  panel.classList.remove('hidden');
  let body = '';
  if (type === 'play')
    body = `<div class="eyebrow">PARTIDO RÁPIDO</div><h2>Todo listo para jugar.</h2><p>Un encuentro 11 contra 11 frente a la inteligencia artificial. Elige tu configuración y sal al campo.</p><div class="row"><div><strong>Enfrentamiento</strong><small>Equipos ficticios</small></div><b>${teams[config.home].short} &nbsp; VS &nbsp; ${teams[config.away].short}</b></div><div class="row"><div><strong>Dificultad</strong><small>Intensidad del rival</small></div><select id="difficulty">${options(
      [
        ['Fácil', 'Fácil'],
        ['Normal', 'Normal'],
        ['Difícil', 'Difícil'],
        ['Extremo', 'Extremo'],
      ],
      config.difficulty,
    )}</select></div><div class="row"><div><strong>Formación local</strong><small>El rival juega 4-3-3</small></div><select id="formation">${options(
      [
        ['4-4-2', '4-4-2'],
        ['4-3-3', '4-3-3'],
      ],
      config.formation,
    )}</select></div><div class="row"><div><strong>VAR de línea</strong><small>Comprobación geométrica de gol y zona del penalti (aproximada)</small></div><select id="varEnabled">${options(
      [
        [1, 'Activado'],
        [0, 'Desactivado'],
      ],
      Number(config.varEnabled),
    )}</select></div><div class="row"><div><strong>Duración real</strong><small>Tiempo total del encuentro</small></div><select id="duration">${options(
      [
        [1, '1 minuto'],
        [3, '3 minutos'],
        [5, '5 minutos'],
        [10, '10 minutos'],
      ],
      config.duration,
    )}</select></div><div class="actions"><button class="action" id="start">INICIAR PARTIDO ↗</button><button class="action secondary" data-close>VOLVER</button></div>`;
  if (type === 'teams')
    body = `<div class="eyebrow">TU ENFRENTAMIENTO</div><h2>Elige tus equipos.</h2><p>Selecciona los clubes ficticios que saltarán al terreno de juego.</p><div class="row"><div><strong>Local · tu equipo</strong><small>Equipación roja · control automático al recibir</small></div><select id="home">${options(
      teams.map((t, i) => [i, t.name]),
      config.home,
    )}</select></div><div class="row"><div><strong>Visitante · IA</strong><small>Equipación azul · controlado por IA</small></div><select id="away">${options(
      teams.map((t, i) => [i, t.name]),
      config.away,
    )}</select></div><div class="actions"><button class="action" data-close>GUARDAR Y VOLVER</button></div>`;
  if (type === 'settings')
    body = `<div class="eyebrow">PERSONALIZA TU EXPERIENCIA</div><h2>Ajustes.</h2><p>Adapta la presentación al rendimiento de tu dispositivo.</p><div class="row"><div><strong>Calidad gráfica</strong><small>Rendimiento reduce resolución y desactiva sombras</small></div><select id="quality">${options(
      [
        ['Nativo', 'Nativo / 4K'],
        ['Alto', 'Alto'],
        ['Equilibrado', 'Equilibrado'],
        ['Rendimiento', 'Rendimiento'],
      ],
      config.quality,
    )}</select></div><div class="row"><div><strong>IA · Velocidad de pase</strong><small>Metros por segundo · <b id="aiPassValue">${tacticalAI.config.passSpeed}</b></small></div><input id="aiPassSpeed" type="range" min="10" max="22" step="1" value="${tacticalAI.config.passSpeed}"></div><div class="row"><div><strong>IA · Radio de apoyo</strong><small>Separación de apoyos, en metros · <b id="aiSupportValue">${tacticalAI.config.supportRadius}</b></small></div><input id="aiSupport" type="range" min="6" max="16" step="1" value="${tacticalAI.config.supportRadius}"></div><div class="row"><div><strong>IA · Tiempo de reacción</strong><small>Segundos entre decisiones · <b id="aiReactionValue">${tacticalAI.config.reactionTime}</b></small></div><input id="aiReaction" type="range" min=".2" max="1.5" step=".1" value="${tacticalAI.config.reactionTime}"></div><div class="row"><div><strong>IA · Probabilidad de error</strong><small>Porcentaje base en pases y tiros · <b id="aiErrorValue">${Math.round(tacticalAI.config.errorProbability * 100)} %</b></small></div><input id="aiError" type="range" min="0" max="30" step="1" value="${Math.round(tacticalAI.config.errorProbability * 100)}"></div><div class="actions"><button class="action" data-close>GUARDAR Y VOLVER</button></div>`;
  if (type === 'controls')
    body = `<div class="eyebrow">APRENDE A JUGAR</div><h2>Controles.</h2><p>Toca X o ESPACIO para pasar en corto; mantenlo para un pase raso largo. Sin dirección se busca un compañero cercano. Los saques de centro siempre son rasos. Con V, C o B, la altura aumenta hasta 3 segundos: a 1,5 s se estima la altura del larguero en la portería o al llegar al compañero; más tiempo la supera. El cálculo depende de la distancia y puede cambiar por la rosca, los choques y el rebote. Mantén E o R al soltar C, B o V para dar rosca al tiro o al pase largo. En un centro, pulsa C o B cerca del balón para intentar rematar de cabeza. Apunta con WASD o las flechas al pasar o disparar. Doble toque rápido de ESPACIO con el balón en los pies: bicicleta, croqueta, recorte o amago según el puesto; no es infalible; un toque corto espera un instante antes de pasar. El cambio de jugador es automático y Q sigue disponible. Los pases tienen ayuda hacia compañeros próximos; sin dirección se usa hacia dónde mira el jugador.</p><div class="control-grid">${[
      ['Movimiento', 'WASD / FLECHAS'],
      ['Sprint', 'SHIFT'],
      ['Pase corto / robo', 'X / ESPACIO'],
      ['Pase largo / centro', 'V'],
      ['Disparo / remate de cabeza / entrada', 'C'],
      ['Disparo potente', 'B'],
      ['Rosca al chutar', 'MANTÉN E / R'],
      ['Segada (defensa)', 'Z'],
      ['Proteger balón', 'MANTÉN F'],
      ['Amago con dirección', 'T + DIRECCIÓN'],
      ['Regate con balón', 'DOBLE TOQUE ESPACIO'],
      ['Cambiar jugador', 'Q'],
      ['Cambiar cámara', 'F4'],
      ['Vista 2D de compatibilidad', 'F3'],
      ['Pausa', 'ESC / BOTÓN'],
    ]
      .map(([a, b]) => `<div class="row"><strong>${a}</strong><span class="key">${b}</span></div>`)
      .join('')}</div><div class="actions"><button class="action" data-close>ENTENDIDO</button></div>`;
  if (type === 'exit')
    body = `<div class="eyebrow">HASTA PRONTO</div><h2>¿Salir del juego?</h2><p>Puedes cerrar esta pestaña cuando quieras o volver al menú principal.</p><div class="actions"><button class="action" data-close>VOLVER AL MENÚ</button></div>`;
  if (type === 'subs') {
    let on = players.filter((q) => q.team === 0),
      available = bench[0].filter((q) => q.status === 'bench'),
      waiting = subs.pending.filter((q) => q.team === 0);
    body = `<div class="eyebrow">CUARTO ÁRBITRO · SUSTITUCIONES</div><h2>Gestionar cambios.</h2><p>Puedes pedirlos durante el juego. Se realizarán en la próxima interrupción; el futbolista saldrá antes de que entre el suplente.</p><div class="row"><strong>CAMBIOS</strong><b>${subs.used[0]}/${SUB_LIMIT}</b><strong>VENTANAS</strong><b>${subs.windows[0]}/${WINDOW_LIMIT}</b></div><div class="row"><label for="subOut">Sale</label><select id="subOut">${on.map((q) => `<option value="${q.number}">${q.number} · ${q.name}${q.i === 0 ? ' · PORTERO' : ''}</option>`).join('')}</select></div><div class="row"><label for="subIn">Entra</label><select id="subIn">${available.map((q) => `<option value="${q.number}">${q.number} · ${q.name}${q.role === 'keeper' ? ' · PORTERO' : ''}</option>`).join('')}</select></div><p id="subFeedback">${subMessage || 'Máximo cinco cambios en tres ventanas; el descanso no consume ventana.'}</p><div class="row"><div><strong>Solicitudes pendientes</strong><small>${waiting.length ? waiting.map((q) => q.out.number + ' ' + q.out.name + ' → ' + q.incoming.number + ' ' + q.incoming.name).join('<br>') : 'Ninguna'}</small></div></div><div class="actions"><button class="action" id="requestSub" ${!on.length || !available.length ? 'disabled' : ''}>SOLICITAR CAMBIO</button><button class="action secondary" id="cancelSubs" ${waiting.length ? '' : 'disabled'}>CANCELAR PENDIENTES</button><button class="action secondary" id="backPause">VOLVER</button></div>`;
  }
  if (type === 'stats')
    body = `<div class="eyebrow">DATOS DEL ENCUENTRO</div><h2>Estadísticas.</h2><div class="row"><b>${teams[config.home].short}</b><strong>ESTADÍSTICA</strong><b>${teams[config.away].short}</b></div>${[
      [
        'Posesión',
        Math.round((100 * stats.possession[0]) / (stats.possession[0] + stats.possession[1] || 1)) + ' %',
        Math.round((100 * stats.possession[1]) / (stats.possession[0] + stats.possession[1] || 1)) + ' %',
      ],
      ['Tiros', ...stats.shots],
      ['Segadas', ...stats.tackles],
      ['Faltas', ...stats.fouls],
      ['Amarillas', ...stats.yellow],
      ['Rojas', ...stats.red],
      ['Jugadores', players.filter((p) => p.team === 0).length, players.filter((p) => p.team === 1).length],
      ['Córneres', ...stats.corners],
      ['Saques de banda', ...stats.throwins],
    ]
      .map(([label, a, b]) => `<div class="row"><b>${a}</b><span>${label}</span><b>${b}</b></div>`)
      .join('')}<div class="actions"><button class="action" id="backPause">VOLVER A PAUSA</button></div>`;
  if (type === 'pause')
    body = `<div class="eyebrow">PARTIDO EN PAUSA</div><h2>Partido en pausa.</h2><p>El partido está pausado. Vuelve al campo cuando estés listo.</p><div class="row"><div><strong>Calidad gráfica</strong><small>Cambiar sin salir del partido</small></div><select id="quality">${options(
      [
        ['Nativo', 'Nativo / 4K'],
        ['Alto', 'Alto'],
        ['Equilibrado', 'Equilibrado'],
        ['Rendimiento', 'Rendimiento'],
      ],
      config.quality,
    )}</select></div><div class="row"><div><strong>Cámara</strong><small>También puedes cambiarla con F4 durante el juego</small></div><select id="cameraView">${options(
      [
        ['tv', 'Televisión'],
        ['tactical', 'Táctica'],
        ['close', 'Cercana'],
      ],
      config.cameraView,
    )}</select></div><div class="row"><div><strong>Sonido</strong><small>Volumen de los efectos</small></div><input id="volume" type="range" min="0" max="100" value="${Math.round(config.volume * 100)}" aria-label="Volumen"></div><div class="actions"><button class="action" id="resume">CONTINUAR</button><button class="action secondary" id="subButton">CAMBIOS</button><button class="action secondary" id="statsButton">ESTADÍSTICAS</button><button class="action secondary" id="compatView">VISTA 2D (F3)</button>${developerMode ? '<button class="action secondary" id="aiDebugButton">DECISIONES IA</button><button class="action secondary" id="scoutButton">INFORME IA</button>' : ''}<button class="action secondary" id="quit">SALIR AL MENÚ</button></div>`;
  if (type === 'aiDebug') {
    let recent = tacticalAI.decisionLog.slice(-8).reverse();
    body = `<div class="eyebrow">ANÁLISIS TÁCTICO</div><h2>Decisiones de la IA.</h2><p>Fase actual: ${tacticalAI.phase} · Jugada: ${tacticalAI.currentPlay?.name || 'Sin jugada'}. Los números comparan opciones mediante una utilidad aproximada, no probabilidades de éxito.</p>${recent.length ? recent.map((log) => `<div class="row"><div><strong>${log.player} · ${{ pass: 'PASE', shot: 'TIRO', dribble: 'CONDUCCIÓN' }[log.choice] || log.choice}</strong><small>${log.phase} · ${log.play} · rival a ${log.pressure} m · resistencia ${log.stamina} %</small></div><small>${log.options.map((o) => (({ pass: 'PASE', shot: 'TIRO', dribble: 'CONDUCCIÓN' })[o.type] || o.type) + ' ' + o.score).join(' / ')}</small></div>`).join('') : '<p>La IA aún no ha tomado decisiones con el balón.</p>'}<div class="actions"><button class="action" id="backPause">VOLVER A PAUSA</button></div>`;
  }
  if (type === 'scouting') {
    let label = (s) => (s < 0 ? 'banda izquierda' : s > 0 ? 'banda derecha' : 'sin preferencia clara'),
      rows = [0, 1]
        .map((t) => {
          let data = scouting[t] || observer.read(t, players, ball.position),
            name = teams[t === 0 ? config.home : config.away].short,
            weak =
              [...data.beaten]
                .filter(([p, n]) => n > 0)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 2)
                .map(([p, n]) => p.name + ' (' + n + ')')
                .join(', ') || 'sin señales suficientes',
            plays =
              Object.entries(data.playBias)
                .map(([k, v]) => k + ' ' + (v >= 0 ? '+' : '') + v.toFixed(1))
                .join(', ') || 'aún sin muestras',
            top =
              data.ranking
                .map(
                  (p) =>
                    `${p.name}: ${p.time.toFixed(1)} s con balón · ${p.completed} pases completos · ${p.shots} tiros · ${p.recoveries} recuperaciones`,
                )
                .join('<br>') || 'Sin datos';
          return `<div class="row"><div><strong>${name} · espacios observados: ${label(data.openSide)}</strong><small>Rival más activo: ${data.dominant?.name || 'aún sin datos'} · banda rival más usada: ${label(data.focus)}<br>Cansados: ${data.tired.join(', ') || 'ninguno por debajo del umbral'}<br>Defensas superados (estimación): ${weak}<br>Balance de jugadas: ${plays}<br>${top}</small></div></div>`;
        })
        .join(''),
      player = players[selected],
      trait = player.personality;
    body = `<div class="eyebrow">OBSERVACIÓN DEL PARTIDO</div><h2>Informe IA.</h2><p>Datos acumulados de acciones observadas; la influencia es aproximada y no revela decisiones futuras.</p><div class="row"><div><strong>Jugador seleccionado: ${player.name}</strong><small>Estilo ${trait.style} · agresividad ${Math.round(trait.aggression * 100)} · creatividad ${Math.round(trait.creativity * 100)} · pase ${Math.round(trait.passing * 100)} · remate ${Math.round(trait.finishing * 100)}</small></div></div>${rows}<div class="actions"><button class="action" id="backPause">VOLVER A PAUSA</button></div>`;
  }
  if (type === 'end')
    body = `<div class="eyebrow">FINAL DEL PARTIDO</div><h2>${teams[config.home].short} ${score[0]} — ${score[1]} ${teams[config.away].short}</h2><p>${abandonedReason || 'Gracias por jugar. Cada partido es una nueva historia.'}</p><div class="actions"><button class="action" id="again">JUGAR DE NUEVO</button><button class="action secondary" id="quit">MENÚ PRINCIPAL</button></div>`;
  card.innerHTML = body;
  card.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => panel.classList.add('hidden')));
  let el;
  if ((el = $('#home'))) el.onchange = (e) => (config.home = +e.target.value);
  if ((el = $('#away'))) el.onchange = (e) => (config.away = +e.target.value);
  if ((el = $('#difficulty'))) el.onchange = (e) => (config.difficulty = e.target.value);
  if ((el = $('#formation'))) el.onchange = (e) => (config.formation = e.target.value);
  if ((el = $('#volume')))
    el.oninput = (e) => {
      config.volume = Number(e.target.value) / 100;
      if (crowdSound && audioCtx)
        crowdSound.gain.gain.setTargetAtTime(config.volume * 0.045, audioCtx.currentTime, 0.1);
    };
  if ((el = $('#aiPassSpeed')))
    el.oninput = (e) => {
      $('#aiPassValue').textContent = e.target.value;
      tacticalAI.config.passSpeed = +e.target.value;
    };
  if ((el = $('#aiSupport')))
    el.oninput = (e) => {
      $('#aiSupportValue').textContent = e.target.value;
      tacticalAI.config.supportRadius = +e.target.value;
    };
  if ((el = $('#aiReaction')))
    el.oninput = (e) => {
      $('#aiReactionValue').textContent = e.target.value;
      tacticalAI.config.reactionTime = +e.target.value;
    };
  if ((el = $('#aiError')))
    el.oninput = (e) => {
      $('#aiErrorValue').textContent = e.target.value + ' %';
      tacticalAI.config.errorProbability = +e.target.value / 100;
    };
  if ((el = $('#statsButton'))) el.onclick = () => showPanel('stats');
  if ((el = $('#subButton')))
    el.onclick = () => {
      subMessage = '';
      showPanel('subs');
    };
  if ((el = $('#requestSub')))
    el.onclick = () => {
      let result = queueSubstitution(0, Number($('#subOut').value), Number($('#subIn').value));
      subMessage = result || 'Cambio solicitado para la próxima interrupción.';
      showPanel('subs');
    };
  if ((el = $('#cancelSubs')))
    el.onclick = () => {
      subs.pending = subs.pending.filter((q) => q.team !== 0);
      subMessage = 'Solicitudes canceladas.';
      showPanel('subs');
    };
  if ((el = $('#aiDebugButton'))) el.onclick = () => showPanel('aiDebug');
  if ((el = $('#scoutButton'))) el.onclick = () => showPanel('scouting');
  if ((el = $('#backPause'))) el.onclick = () => showPanel('pause');
  if ((el = $('#duration'))) el.onchange = (e) => (config.duration = +e.target.value);
  if ((el = $('#varEnabled'))) el.onchange = (e) => (config.varEnabled = !!Number(e.target.value));
  if ((el = $('#quality'))) el.onchange = (e) => applyQuality(e.target.value);
  if ((el = $('#cameraView')))
    el.onchange = (e) => {
      config.cameraView = e.target.value;
    };
  if ((el = $('#compatView')))
    el.onclick = () => {
      toggleFallback();
      showPanel('pause');
    };
  if ((el = $('#start'))) el.onclick = start;
  if ((el = $('#again'))) el.onclick = start;
  if ((el = $('#resume')))
    el.onclick = () => {
      paused = false;
      panel.classList.add('hidden');
    };
  if ((el = $('#quit'))) el.onclick = toMenu;
}
function start() {
  if (pendingSpace) {
    clearTimeout(pendingSpace.timer);
    pendingSpace = null;
  }
  switchLock = 0;
  suppressSpaceRelease = false;
  headerRequest = null;
  for (const o of gameHiddenDecor) o.visible = false;
  broadcastCamera = createCameraState();
  contactShadows.visible = true;
  bootShadows.visible = true;
  keys = {};
  just = {};
  pressStarts = {};
  releaseQueue = [];
  initAudio();
  if (config.home === config.away) {
    alert('Elige dos equipos diferentes para distinguir las equipaciones.');
    return;
  }
  initGame();
  state = 'game';
  camera.position.set(0, 16, 19.42);
  camera.fov = 52;
  camera.up.set(0, 1, 0);
  cameraLook.set(0, 0, 0);
  camera.lookAt(cameraLook);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  panel.classList.add('hidden');
  menu.classList.add('hidden');
  $('#top').classList.add('hidden');
  $('#bottom').classList.add('hidden');
  $('#sidetag').classList.add('hidden');
  $('#shade').classList.add('game');
  hud.classList.remove('hidden');
  notify('PARA COMENZAR: PULSA X O ESPACIO', 5);
  startCrowdAmbience();
  if (presentationEnabled && !autoplay.active) openPresentation('intro');
}
function toMenu() {
  endScene(director);
  presentationOverlay.hidden = true;
  stopCrowdAmbience();
  if (fallbackView) toggleFallback(false);
  for (const o of gameHiddenDecor) o.visible = true;
  contactShadows.visible = false;
  bootShadows.visible = false;
  keys = {};
  just = {};
  pressStarts = {};
  releaseQueue = [];
  state = 'menu';
  paused = false;
  panel.classList.add('hidden');
  menu.classList.remove('hidden');
  $('#top').classList.remove('hidden');
  $('#bottom').classList.remove('hidden');
  $('#sidetag').classList.remove('hidden');
  $('#shade').classList.remove('game');
  hud.classList.add('hidden');
  clearPlayers();
  ball.position.set(0, BALL_RADIUS, 0);
}
$('#pauseButton').onclick = () => {
  if (state === 'game' && !paused) {
    paused = true;
    keys = {};
    just = {};
    pressStarts = {};
    releaseQueue = [];
    liveHUD.powerFill.style.width = '0%';
    showPanel('pause');
  }
};
document.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => showPanel(b.dataset.open)));
// Optional compatibility view shares the exact same simulation and controls.
const fallbackCanvas = document.createElement('canvas');
fallbackCanvas.id = 'fallbackView';
fallbackCanvas.style.cssText =
  'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none';
$('#scene').after(fallbackCanvas);
const fallbackCtx = fallbackCanvas.getContext('2d');
let fallbackView = false;
function toggleFallback(force) {
  fallbackView = typeof force === 'boolean' ? force : !fallbackView;
  fallbackCanvas.style.display = fallbackView ? 'block' : 'none';
  $('#scene').style.visibility = fallbackView ? 'hidden' : 'visible';
  $('#viewButton').textContent = fallbackView ? 'VOLVER A 3D (F3)' : 'VISTA 2D · F3';
  if (!fallbackView) {
    broadcastCamera = createCameraState();
    camera.position.set(0, 16, 19.42);
    camera.up.set(0, 1, 0);
    cameraLook.set(0, 0, 0);
    camera.lookAt(cameraLook);
    camera.updateProjectionMatrix();
  }
}
$('#viewButton').onclick = () => toggleFallback();
function drawFallback() {
  const w = innerWidth,
    h = innerHeight,
    dpr = Math.min(devicePixelRatio || 1, 1.5);
  if (fallbackCanvas.width !== Math.round(w * dpr) || fallbackCanvas.height !== Math.round(h * dpr)) {
    fallbackCanvas.width = Math.round(w * dpr);
    fallbackCanvas.height = Math.round(h * dpr);
  }
  let c = fallbackCtx;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#132a26';
  c.fillRect(0, 0, w, h);
  let scale = Math.min((w - 50) / 112, (h - 110) / 74),
    ox = w / 2,
    oy = h / 2;
  const X = (x) => ox + x * scale,
    Z = (z) => oy + z * scale;
  c.fillStyle = '#368b55';
  c.fillRect(X(-52.5), Z(-34), 105 * scale, 68 * scale);
  for (let i = 0; i < 10; i++) {
    c.fillStyle = i % 2 ? '#388e56' : '#318451';
    c.fillRect(X(-52.5 + i * 10.5), Z(-34), 10.5 * scale, 68 * scale);
  }
  c.strokeStyle = '#e4efdb';
  c.lineWidth = Math.max(1, scale * 0.16);
  c.strokeRect(X(-52.5), Z(-34), 105 * scale, 68 * scale);
  c.beginPath();
  c.moveTo(X(0), Z(-34));
  c.lineTo(X(0), Z(34));
  c.stroke();
  c.beginPath();
  c.arc(X(0), Z(0), 9.15 * scale, 0, Math.PI * 2);
  c.stroke();
  for (let side of [-1, 1]) {
    let gx = side < 0 ? -52.5 : 36;
    c.strokeRect(X(gx), Z(-20.16), 16.5 * scale, 40.32 * scale);
    c.strokeRect(X(side < 0 ? -52.5 : 47), Z(-9.16), 5.5 * scale, 18.32 * scale);
    c.strokeRect(X(side < 0 ? -54 : 52.5), Z(-3.66), 1.5 * scale, 7.32 * scale);
  }
  for (const p of players) {
    let x = X(p.g.position.x),
      y = Z(p.g.position.z),
      r = Math.max(4, scale * 0.85);
    c.beginPath();
    c.arc(x + 1, y + 2, r + 1, 0, 7);
    c.fillStyle = '#123b2c';
    c.fill();
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = p.i === 0 ? (p.team ? '#f3b63e' : '#a45fd0') : p.team ? '#2475c0' : '#d72e43';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = p === players[selected] ? '#fff17c' : '#fff';
    c.stroke();
    c.fillStyle = 'white';
    c.font = `bold ${Math.max(8, scale * 0.9)}px Arial`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(p.number), x, y);
    if (p === players[selected]) {
      c.fillStyle = '#ffdd55';
      c.beginPath();
      c.moveTo(x, y - r - 3);
      c.lineTo(x - 5, y - r - 12);
      c.lineTo(x + 5, y - r - 12);
      c.fill();
    }
  }
  if (fourthOfficial) {
    c.beginPath();
    c.arc(X(fourthOfficial.g.position.x), Z(fourthOfficial.g.position.z), Math.max(3, scale * 0.55), 0, 7);
    c.fillStyle = '#f5cd30';
    c.fill();
  }
  if (referee) {
    c.beginPath();
    c.arc(X(referee.g.position.x), Z(referee.g.position.z), Math.max(3, scale * 0.65), 0, 7);
    c.fillStyle = '#f5cd30';
    c.fill();
    c.strokeStyle = '#121212';
    c.stroke();
  }
  for (const a of assistants) {
    c.beginPath();
    c.arc(X(a.g.position.x), Z(a.g.position.z), Math.max(3, scale * 0.55), 0, 7);
    c.fillStyle = elapsed < a.signalUntil ? '#ff7b10' : '#f5cd30';
    c.fill();
  }
  c.beginPath();
  c.arc(X(ball.position.x), Z(ball.position.z), Math.max(3, scale * 0.38), 0, 7);
  c.fillStyle = '#fff';
  c.fill();
  c.strokeStyle = '#222';
  c.stroke();
}
const chargeKeys = new Set(['x', ' ', 'v', 'c', 'b']);
window.addEventListener('keydown', (e) => {
  let k = e.key.toLowerCase();
  if (director.scene) {
    if (['enter', 'escape', 'x', ' '].includes(k)) {
      e.preventDefault();
      finishPresentation();
      if (k !== 'x' && k !== ' ') return;
    } else {
      return;
    }
  }
  if (
    k === ' ' &&
    !e.repeat &&
    pendingSpace &&
    performance.now() <= pendingSpace.deadline &&
    state === 'game' &&
    !paused &&
    owner === pendingSpace.release.player &&
    !restart
  ) {
    e.preventDefault();
    clearTimeout(pendingSpace.timer);
    pendingSpace = null;
    suppressSpaceRelease = true;
    just.spaceDribble = true;
    keys[k] = true;
    return;
  }
  if (k === 'f3') {
    e.preventDefault();
    if (!e.repeat && state === 'game') toggleFallback();
    return;
  }
  if (k === 'f4') {
    e.preventDefault();
    if (!e.repeat && state === 'game' && !paused) {
      const views = ['tv', 'tactical', 'close'];
      config.cameraView = views[(views.indexOf(config.cameraView) + 1) % views.length];
      notify(
        'CÁMARA · ' + { tv: 'TELEVISIÓN', tactical: 'TÁCTICA', close: 'CERCANA' }[config.cameraView],
        1.2,
      );
    }
    return;
  }
  if (k === 'f2') {
    e.preventDefault();
    if (developerMode && !e.repeat) startAutoplay();
    return;
  }
  if (k === 'f1') {
    e.preventDefault();
    if (developerMode && !e.repeat) {
      cameraDebug.hidden = !cameraDebug.hidden;
      cameraDebugLast = 0;
      if (!cameraDebug.hidden && state === 'game') updateCameraDebug();
    }
    return;
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(k)) e.preventDefault();
  if (!keys[k]) {
    just[k] = true;
    if (
      chargeKeys.has(k) &&
      state === 'game' &&
      !paused &&
      (!restart ||
        restart.time <= 0 ||
        (['SAQUE DE PUERTA', 'CÓRNER'].includes(restart.type) && ['x', ' ', 'v'].includes(k)) ||
        (restart.manualFree && ['x', ' ', 'v', 'c', 'b'].includes(k)) ||
        (restart.type === 'PENALTI' && restart.team === 0 && ['c', 'b'].includes(k))) &&
      owner?.team === 0
    )
      pressStarts[k] = { time: performance.now(), player: owner };
  }
  keys[k] = true;
  if (k === 'escape' && state === 'game' && !paused) {
    paused = true;
    keys = {};
    just = {};
    pressStarts = {};
    releaseQueue = [];
    liveHUD.powerFill.style.width = '0%';
    showPanel('pause');
  } else if (k === 'escape' && state === 'game' && paused && $('#resume')) {
    paused = false;
    panel.classList.add('hidden');
  }
});
window.addEventListener('keyup', (e) => {
  let k = e.key.toLowerCase();
  if (k === ' ' && suppressSpaceRelease) {
    suppressSpaceRelease = false;
    delete pressStarts[k];
    keys[k] = false;
    return;
  }
  if (chargeKeys.has(k) && pressStarts[k]) {
    let v = pressStarts[k];
    if (state === 'game' && !paused) {
      let release = {
        key: k,
        seconds: (performance.now() - v.time) / 1000,
        player: v.player,
        spin: (keys.e ? 1 : 0) - (keys.r ? 1 : 0),
        aimX: (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0),
        aimZ: (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0),
      };
      if (k === ' ' && !v.player.keeperHolding && !restart && release.seconds < 0.26) {
        if (pendingSpace) clearTimeout(pendingSpace.timer);
        pendingSpace = {
          release,
          deadline: performance.now() + 300,
          timer: setTimeout(() => {
            if (pendingSpace?.release === release) {
              pendingSpace = null;
              if (state === 'game' && !paused && owner === release.player) releaseQueue.push(release);
            }
          }, 300),
        };
      } else releaseQueue.push(release);
    }
    delete pressStarts[k];
  }
  keys[k] = false;
});
window.addEventListener('blur', () => {
  keys = {};
  pressStarts = {};
  releaseQueue = [];
  liveHUD.powerFill.style.width = '0%';
});
// F2: isolated 5-minute AI-vs-AI match. Physics still advances at 1/60 s.
function startAutoplay() {
  let previousDuration = autoplay.active ? autoplay.previousDuration : config.duration;
  autoplay = {
    active: true,
    complete: false,
    previousDuration,
    accumulator: 0,
    sampleClock: 0,
    samples: 0,
    distanceSum: 0,
    clusterSamples: 0,
    spacingSamples: 0,
    spacingViolations: 0,
    minTeamDistance: Infinity,
    clusterPeak: 0,
    clusterExceed: 0,
    ballCrowdPeak: 0,
    ballCrowdExceed: 0,
    passes: [0, 0],
    onTarget: [0, 0],
    pendingShot: null,
  };
  config.duration = 5;
  keys = {};
  just = {};
  pressStarts = {};
  releaseQueue = [];
  start();
  if (state !== 'game') {
    autoplay.active = false;
    config.duration = previousDuration;
    return;
  }
  cameraDebug.hidden = false;
  cameraDebugLast = 0;
  notify('AUTOPLAY · IA CONTRA IA · 5 MIN ×4', 2);
}
function sampleAutoplay(dt) {
  autoplay.sampleClock += dt;
  if (autoplay.sampleClock < 0.5) return;
  autoplay.sampleClock -= 0.5;
  autoplay.samples++;
  let sum = 0;
  for (const p of players)
    sum += Math.hypot(p.g.position.x - ball.position.x, p.g.position.z - ball.position.z);
  autoplay.distanceSum += sum / Math.max(1, players.length);
  if (!restart && !cornerAttack) {
    autoplay.spacingSamples++;
    let min = Infinity;
    for (let i = 0; i < players.length; i++)
      for (let j = i + 1; j < players.length; j++)
        if (players[i].team === players[j].team)
          min = Math.min(
            min,
            Math.hypot(
              players[i].g.position.x - players[j].g.position.x,
              players[i].g.position.z - players[j].g.position.z,
            ),
          );
    autoplay.minTeamDistance = Math.min(autoplay.minTeamDistance, min);
    if (min < 6) autoplay.spacingViolations++;
  }
  if (restart?.type === 'CÓRNER' || cornerAttack) return;
  let max = 0;
  for (const p of players) {
    let n = 0;
    for (const q of players)
      if (Math.hypot(p.g.position.x - q.g.position.x, p.g.position.z - q.g.position.z) < 8) n++;
    max = Math.max(max, n);
  }
  let ballCount = players.filter(
    (p) => Math.hypot(p.g.position.x - ball.position.x, p.g.position.z - ball.position.z) < 8,
  ).length;
  autoplay.clusterSamples++;
  if (max > autoplay.clusterPeak) {
    autoplay.clusterPeak = max;
    autoplay.peakContext = {
      time: elapsed,
      restart: restart?.type || null,
      ball: [ball.position.x, ball.position.z],
    };
  }
  if (max > 4) autoplay.clusterExceed++;
  autoplay.ballCrowdPeak = Math.max(autoplay.ballCrowdPeak, ballCount);
  if (ballCount > 4) autoplay.ballCrowdExceed++;
}
function autoplayReport() {
  if (!autoplay.active && !autoplay.complete) return null;
  let possession = stats.possession[0] + stats.possession[1];
  return {
    status: autoplay.active ? 'en curso' : 'completo',
    simulatedSeconds: matchElapsed,
    simulationSeconds: elapsed,
    acceleration: 4,
    score: score.slice(),
    possession: stats.possession.map((x) => (possession ? (x / possession) * 100 : 0)),
    passes: autoplay.passes.slice(),
    completed: autoplay.passes.map((_, t) =>
      players
        .filter((p) => p.team === t)
        .reduce((sum, p) => sum + (observer.records.get(p)?.completed || 0), 0),
    ),
    shots: stats.shots.slice(),
    firstTouch: stats.firstTouch.slice(),
    shotsOnTarget: autoplay.onTarget.slice(),
    meanDistance: autoplay.samples ? autoplay.distanceSum / autoplay.samples : 0,
    samples: autoplay.samples,
    clusterSamples: autoplay.clusterSamples,
    spacingSamples: autoplay.spacingSamples,
    spacingViolations: autoplay.spacingViolations,
    minTeamDistance: Number.isFinite(autoplay.minTeamDistance) ? autoplay.minTeamDistance : null,
    clusterPeak: autoplay.clusterPeak,
    peakContext: autoplay.peakContext,
    clusterExceed: autoplay.clusterExceed,
    clusterIndex: autoplay.clusterSamples ? (autoplay.clusterExceed / autoplay.clusterSamples) * 100 : 0,
    ballCrowdPeak: autoplay.ballCrowdPeak,
    ballCrowdExceed: autoplay.ballCrowdExceed,
  };
}
function autoplayText() {
  let r = autoplayReport(),
    n = (x) => x.toFixed(1);
  return (
    'AUTOPLAY · ' +
    r.status.toUpperCase() +
    ' · ×4\nTiempo: ' +
    n(r.simulatedSeconds) +
    ' / 300 s\nPosesión: ' +
    n(r.possession[0]) +
    '% / ' +
    n(r.possession[1]) +
    '%\nPases: ' +
    r.passes.join(' / ') +
    '\nPases completados: ' +
    r.completed.join(' / ') +
    '\nTiros: ' +
    r.shots.join(' / ') +
    '\nA puerta*: ' +
    r.shotsOnTarget.join(' / ') +
    '\nGoles: ' +
    r.score.join(' / ') +
    '\nDistancia media al balón: ' +
    n(r.meanDistance) +
    ' m\nAgrupamiento >4 en 8 m: ' +
    n(r.clusterIndex) +
    '%\nMáximo en torno a un jugador: ' +
    r.clusterPeak +
    '\nMáximo en torno al balón: ' +
    r.ballCrowdPeak +
    '\nMuestras con compañeros <6 m: ' +
    r.spacingViolations +
    '/' +
    r.spacingSamples +
    '\n* goles o paradas hacia portería'
  );
}
function finishAutoplay() {
  autoplay.active = false;
  autoplay.complete = true;
  config.duration = autoplay.previousDuration;
  cameraDebugLast = 0;
  updateCameraDebug();
  console.log('AUTOPLAY RESULT', JSON.stringify(autoplayReport()));
}
function initAudio() {
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {
    console.warn('Audio no disponible', e);
  }
}
function sound(freq = 330, duration = 0.08) {
  if (!audioCtx || config.volume <= 0) return;
  let o = audioCtx.createOscillator(),
    gain = audioCtx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  gain.gain.setValueAtTime(config.volume * 0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  o.connect(gain);
  gain.connect(audioCtx.destination);
  o.start();
  o.stop(audioCtx.currentTime + duration);
}
function refreshClockStatus() {
  let reason = clockStopReason({ restart, halfBreak, subStage, paused }),
    node = liveHUD.clockStatus;
  if (node) {
    if (director.scene) reason = 'PRESENTACIÓN';
    let text = reason ? 'RELOJ PARADO · ' + reason : '';
    if (node.textContent !== text) node.textContent = text;
    node.classList.toggle('hidden', !reason);
  }
}
function notify(t, seconds = 1.6) {
  $('#toast').textContent = t;
  $('#toast').classList.remove('hidden');
  toastTime = seconds;
}
function dismissPlayer(p, reason) {
  if (!players.includes(p)) return;
  let current = players[selected];
  p.sentOff = true;
  dismissedPlayers.push(p);
  stats.red[p.team]++;
  updateCardIndicators();
  recordDecision(officials, 'roja', elapsed, {
    team: p.team,
    player: p.i,
    number: p.number,
    name: p.name,
    reason,
  });
  if (owner === p) owner = null;
  players.splice(players.indexOf(p), 1);
  playerGroup.remove(p.g);
  disposePlayerKit(p);
  if (current === p)
    current = players.find((q) => q.team === 0 && q.i !== 0) || players.find((q) => q.team === 0);
  selected = Math.max(0, players.indexOf(current));
  if (p.i === 0) {
    let replacement = players
      .filter((q) => q.team === p.team && q.i !== 0)
      .sort(
        (a, b) =>
          Math.abs(a.g.position.x + attackDirection(p.team) * 49) -
          Math.abs(b.g.position.x + attackDirection(p.team) * 49),
      )[0];
    if (replacement) {
      replacement.originalIndex = replacement.i;
      replacement.i = 0;
      replacement.keeperHolding = false;
      recordDecision(officials, 'portero_designado', elapsed, { team: p.team, player: replacement.number });
    }
  }
  buildPlayerBatches();
  teamPlanTimer = 0;
  if (players.filter((q) => q.team === p.team).length < 7) {
    abandonedReason =
      'PARTIDO SUSPENDIDO: ' +
      teams[p.team === 0 ? config.home : config.away].short +
      ' TIENE MENOS DE SIETE JUGADORES';
    paused = true;
    showPanel('end');
  }
}
function queueSubstitution(team, outNumber, inNumber) {
  let out = players.find((p) => p.team === team && p.number === outNumber),
    incoming = bench[team]?.find((p) => p.number === inNumber),
    halfTime = halfBreak > 0,
    error = canQueueSub(subs, { team, out, incoming, halfTime });
  if (!error && !restart && !halfTime && subs.windows[team] >= WINDOW_LIMIT)
    error = 'Se han agotado las tres ventanas.';
  if (error) return error;
  subs.pending.push({ team, out, incoming });
  recordDecision(officials, 'cambio_solicitado', elapsed, {
    team,
    out: out.number,
    incoming: incoming.number,
  });
  return null;
}
function showSubBoard(entry) {
  if (!fourthOfficial) return;
  let c = fourthOfficial.canvas,
    ctx = c.getContext('2d');
  ctx.fillStyle = '#080c0a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e0e8dc';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 122);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 75px monospace';
  ctx.fillStyle = '#ff4b4b';
  ctx.fillText(String(entry.out.number).padStart(2, '0'), 65, 70);
  ctx.fillStyle = '#51ef67';
  ctx.fillText(String(entry.incoming.number).padStart(2, '0'), 190, 70);
  fourthOfficial.texture.needsUpdate = true;
  fourthOfficial.board.visible = true;
  fourthOfficial.boardUntil = elapsed + 4;
}
function maybeScheduleAISub() {
  if (
    !restart ||
    restart.type === 'PENALTI' ||
    subStage ||
    subs.pending.length ||
    matchElapsed < config.duration * 15 ||
    elapsed < aiSubAt
  )
    return;
  let team = 1,
    out = players.filter((p) => p.team === team && p.i !== 0).sort((a, b) => a.stamina - b.stamina)[0],
    incoming = bench[team].find((p) => p.status === 'bench' && p.role === 'field');
  if (out && incoming && out.stamina < 0.65 && !queueSubstitution(team, out.number, incoming.number))
    aiSubAt = elapsed + 25;
  else aiSubAt = elapsed + 8;
}
function beginNextSub() {
  if (subStage || !subs.pending.length || (!restart && halfBreak <= 0) || restart?.type === 'PENALTI')
    return false;
  let entry = subs.pending.shift(),
    halfTime = halfBreak > 0,
    error = !players.includes(entry.out)
      ? 'El jugador ya no está disponible.'
      : canQueueSub(subs, { ...entry, halfTime });
  if (error) {
    recordDecision(officials, 'cambio_cancelado', elapsed, { team: entry.team, reason: error });
    if (entry.team === 0) notify('CAMBIO CANCELADO · ' + error, 3);
    return false;
  }
  let q = entry.out,
    side = q.g.position.z >= 0 ? 1 : -1;
  entry.halfTime = halfTime;
  entry.origin = q.g.position.clone();
  entry.exit = new THREE.Vector3(THREE.MathUtils.clamp(q.g.position.x, -52.3, 52.3), 0, side * 35.1);
  entry.phase = 'exit';
  entry.incoming.status = 'reserved';
  subStage = entry;
  showSubBoard(entry);
  officialSignal(
    'point',
    'SUSTITUCIÓN',
    entry.team,
    4,
    q.number + ' ' + q.name + ' → ' + entry.incoming.number + ' ' + entry.incoming.name,
  );
  recordDecision(officials, 'cambio_iniciado', elapsed, {
    team: entry.team,
    out: q.number,
    incoming: entry.incoming.number,
  });
  return true;
}
function advanceSubstitution(dt, visual) {
  let st = subStage;
  if (!st) return;
  elapsed += dt;
  refreshClockStatus();
  if (fourthOfficial) {
    fourthOfficial.boardUntil = elapsed + 4;
    animateOfficial(fourthOfficial, dt, 0, 'board');
    fourthOfficial.board.visible = true;
  }
  let p = st.phase === 'exit' ? st.out : st.replacement,
    target = st.phase === 'exit' ? st.exit : new THREE.Vector3(0, 0, -32.7),
    delta = target.clone().sub(p.g.position);
  delta.y = 0;
  let distance = delta.length(),
    step = Math.min(distance, dt * 9);
  if (distance > 0.001) {
    delta.normalize();
    p.g.position.addScaledVector(delta, step);
    p.g.rotation.y = Math.atan2(delta.x, delta.z);
    p.phase = advanceStride(p.phase, 8, dt);
    let swing = Math.sin(p.phase) * 0.65;
    p.legs[0].rotation.x = swing;
    p.legs[1].rotation.x = -swing;
    p.arms[0].rotation.x = -swing * 0.6;
    p.arms[1].rotation.x = swing * 0.6;
  }
  if (distance <= 0.12) {
    if (st.phase === 'exit') {
      let old = st.out,
        index = players.indexOf(old),
        wasSelected = players[selected] === old;
      old.replaced = true;
      old.g.visible = false;
      playerGroup.remove(old.g);
      disposePlayerKit(old);
      let replacement = makePlayer(old.team, old.i, 0, -34.6, st.incoming);
      replacement.home.copy(old.home);
      replacement.stamina = 1;
      players[index] = replacement;
      if (wasSelected) selected = index;
      if (owner === old) owner = replacement;
      if (restart?.player === old) restart.player = replacement;
      if (restart?.positions?.has(old)) {
        let dest = restart.positions.get(old);
        restart.positions.delete(old);
        restart.positions.set(replacement, dest);
      }
      st.replacement = replacement;
      st.phase = 'entry';
      buildPlayerBatches();
      teamPlanTimer = 0;
    } else {
      st.incoming.status = 'used';
      commitSub(subs, st, st.halfTime);
      recordDecision(officials, 'cambio_completado', elapsed, {
        team: st.team,
        out: st.out.number,
        incoming: st.incoming.number,
      });
      officialSignal('point', 'CAMBIO COMPLETADO', st.team, 4, st.out.number + ' → ' + st.incoming.number);
      subStage = null;
    }
  }
  if (visual) {
    let focus = fourthOfficial?.g.position || p.g.position,
      side = focus.z >= 0 ? 1 : -1;
    sceneCamera([focus.x + 5, 4, focus.z + side * 6], [focus.x, 1, focus.z], 52);
    updatePlayerBatches(true);
    updateOfficialBatches();
  }
}
function nearest(team) {
  let best = null,
    dist = Infinity;
  for (let p of players) {
    if (p.team !== team || p.i === 0) continue;
    let d = p.g.position.distanceToSquared(ball.position);
    if (d < dist) {
      dist = d;
      best = p;
    }
  }
  return best;
}
function kick(
  p,
  power,
  lift,
  target,
  kind = 'pass',
  sideSpin = 0,
  crossInfo = null,
  strategy = null,
  receiver = null,
) {
  if (owner !== p) return;
  if (autoplay.active) {
    if (kind === 'shot') autoplay.pendingShot = { team: p.team, side: attackDirection(p.team) };
    else {
      autoplay.passes[p.team]++;
      autoplay.pendingShot = null;
    }
  }
  if (kind === 'shot') observer.shot(p);
  else observer.pass(p, strategy || (p.team === 1 ? 'pase general' : 'pase manual'), elapsed);
  aerial = crossInfo
    ? {
        team: p.team,
        target: { x: target.x, z: target.z },
        flight: crossInfo.flight,
        start: elapsed,
        expires: elapsed + Math.min(3, crossInfo.flight + 1),
      }
    : null;
  p.keeperHolding = false;
  p.holdTime = 0;
  sound(kind === 'shot' ? 180 : 280, 0.08);
  if (kind === 'shot') stats.shots[p.team]++;
  p.actionTime = 0.35;
  p.finishStyle = null;
  if (pendingRestart) {
    restartOrigin = { type: pendingRestart, team: p.team, kicker: p };
    pendingRestart = null;
  } else {
    restartOrigin = null;
  }
  offside = nextKickExempt
    ? null
    : {
        team: p.team,
        candidates: offsideCandidates(p.team, attackDirection(p.team), ball.position.x, p, players),
      };
  nextKickExempt = false;
  passIntent =
    kind === 'pass' &&
    receiver &&
    receiver !== p &&
    receiver.team === p.team &&
    !offside?.candidates?.has(receiver)
      ? { team: p.team, receiver, started: elapsed, expires: elapsed + 3.8 }
      : null;
  if (passIntent && p.team === 0 && !autoplay.active) {
    selected = players.indexOf(receiver);
    switchLock = 0;
  }
  teamPlanTimer = 0;
  let dir = target.clone().sub(p.g.position);
  dir.y = 0;
  if (dir.lengthSq() < 0.01) dir.set(p.team === 0 ? 1 : -1, 0, 0);
  dir.normalize();
  owner = null;
  ball.position.copy(p.g.position).addScaledVector(dir, 0.65);
  ball.position.y = BALL_RADIUS;
  ballVel.copy(dir.multiplyScalar(power));
  ballVel.y = lift;
  ballSpin.set(0, sideSpin, 0);
  lastTouch = p.team;
  lastKicker = p;
  kickCooldown = 0.24;
}
function arrangeCorner(team, kicker, x, z) {
  let slots = cornerSlots(Math.sign(x), Math.sign(z)),
    positions = new Map(),
    attackers = players.filter((p) => p.team === team && p.i !== 0 && p !== kicker),
    defenders = players.filter((p) => p.team !== team && p.i !== 0);
  for (const [list, places] of [
    [attackers, slots.attack],
    [defenders, slots.defense],
  ])
    list.forEach((p, i) => {
      let loc = places[i % places.length];
      positions.set(p, new THREE.Vector3(loc.x, 0, loc.z));
    });
  return positions;
}
function setRestart(team, type, x, z) {
  replayBuffer = makeReplayBuffer();
  penaltyContext = null;
  if (subs) subs.stoppageId++;
  if (type === 'PENALTI') {
    x = attackDirection(team) * 41.5;
    z = 0;
  }
  if (officials.pending && team !== officials.pending.team) {
    let p = officials.pending;
    recordDecision(officials, 'ventaja_anulada', elapsed, { team: p.team });
    team = p.team;
    type = 'TIRO LIBRE DIRECTO';
    x = p.x;
    z = p.z;
  }
  officialRestart(type, team, x, z);
  passIntent = null;
  headerRequest = null;
  for (const player of players) {
    player.slide = 0;
    player.slideResolved = false;
  }
  if (autoplay.active) autoplay.pendingShot = null;
  cornerAttack = null;
  if (type === 'CÓRNER') stats.corners[team]++;
  if (type === 'SAQUE DE BANDA') stats.throwins[team]++;
  offside = null;
  restartOrigin = null;
  pendingRestart = type;
  nextKickExempt = ['SAQUE DE BANDA', 'CÓRNER', 'SAQUE DE PUERTA'].includes(type);
  let p =
    type === 'SAQUE DE PUERTA'
      ? players.find((q) => q.team === team && q.i === 0)
      : players
          .filter((q) => q.team === team && q.i !== 0)
          .sort(
            (a, b) =>
              a.g.position.distanceToSquared(new THREE.Vector3(x, 0, z)) -
              b.g.position.distanceToSquared(new THREE.Vector3(x, 0, z)),
          )[0];
  p.keeperHolding = false;
  p.holdTime = 0;
  restart = {
    team,
    type,
    x,
    z,
    player: p,
    time: 1.3,
    setupElapsed: 0,
    announced: false,
    positions: type === 'CÓRNER' ? arrangeCorner(team, p, x, z) : null,
    manualCorner: type === 'CÓRNER' && team === 0 && !autoplay.active,
    cornerAim: type === 'CÓRNER' ? { x: Math.sign(x) * 43, z: Math.sign(z) * 4 } : null,
    manualFree:
      team === 0 && !autoplay.active && ['TIRO LIBRE DIRECTO', 'TIRO LIBRE INDIRECTO'].includes(type),
    freeAim: 0,
    freeWall: null,
  };
  if (restart.manualFree) {
    let dx = attackDirection(team) * 52.5 - x,
      dz = -z,
      d = Math.hypot(dx, dz);
    if (d > 12 && d < 38) {
      let fx = dx / d,
        fz = dz / d,
        blockers = players
          .filter((q) => q.team !== team && q.i !== 0)
          .sort(
            (a, b) =>
              a.g.position.distanceToSquared(new THREE.Vector3(x + fx * 10, 0, z + fz * 10)) -
              b.g.position.distanceToSquared(new THREE.Vector3(x + fx * 10, 0, z + fz * 10)),
          )
          .slice(0, 3);
      restart.freeWall = new Map(
        blockers.map((q, i) => [
          q,
          new THREE.Vector3(x + fx * 9.8 - fz * (i - 1) * 0.85, 0, z + fz * 9.8 + fx * (i - 1) * 0.85),
        ]),
      );
    }
  }
  if (type === 'PENALTI') {
    let keeper = players.find((q) => q.team !== team && q.i === 0);
    keeper.g.position.set(attackDirection(team) * 52.15, 0, 0);
    keeper.vel.set(0, 0, 0);
    keeper.keeper.dive = 0;
    keeper.keeper.recover = 0;
    keeper.keeper.mode = 'guard';
    if (team === 1 && !autoplay.active) restart.time = 2.5;
    penaltyContext = {
      team,
      side: attackDirection(team),
      x,
      keeper,
      manualKeeper: team === 1 && !autoplay.active,
      phase: 'setup',
      aim: 0,
      flightTime: 0,
    };
    if (penaltyContext.manualKeeper) selected = players.indexOf(keeper);
  }
  owner = p;
  lastTouch = team;
  ballVel.set(0, 0, 0);
  ballSpin.set(0, 0, 0);
  tackleCooldown = 2.5;
  if (team === 0) selected = players.indexOf(p);
  notify(
    type === 'CÓRNER'
      ? 'CÓRNER · LOS EQUIPOS SE COLOCAN'
      : type === 'PENALTI'
        ? '¡PENALTI! · EL ÁRBITRO SEÑALA EL PUNTO'
        : officials.events.at(-2)?.kind === 'roja'
          ? 'FALTA · EXPULSIÓN'
          : officials.events.at(-2)?.kind === 'amarilla'
            ? 'FALTA · TARJETA AMARILLA'
            : type + ' · ' + teams[team === 0 ? config.home : config.away].short,
    type === 'CÓRNER' || type === 'PENALTI' ? 2.5 : 1.8,
  );
}
const tacticalAI = new TacticalFSM(1, defaultTacticalConfig),
  homeTacticalAI = new TacticalFSM(0, defaultTacticalConfig);
let teamPlans = [null, null],
  teamPlanTimer = 0,
  teamPlanOwner = null,
  teamStates = [createTeamState(), createTeamState()],
  wall = null,
  wallReturnCount = 0,
  aerial = null,
  matchSeeds = [0, 0],
  observer = new MatchObserver(),
  scouting = [null, null],
  scoutTimer = 0,
  lastKickoff = null,
  lastGoalKick = null;
function clampTacticalError(error, difficulty) {
  return THREE.MathUtils.clamp(
    error * (difficulty === 'Fácil' ? 1.5 : difficulty === 'Difícil' ? 0.55 : 1),
    0,
    0.5,
  );
}
// Procedural keeper behaviour: delayed reaction from present position/velocity only.
function keeperPlan(p, dt) {
  let elite = config.difficulty === 'Extremo',
    k = p.keeper,
    side = -attackDirection(p.team),
    goal = side * 49,
    opponent = owner && owner.team !== p.team;
  k.predictTimer = (k.predictTimer || 0) - dt;
  let threat = null,
    cross = null;
  if (!owner && !restart) {
    let abrupt =
      !k.lastVelocity ||
      Math.hypot(ballVel.x - k.lastVelocity.x, ballVel.y - k.lastVelocity.y, ballVel.z - k.lastVelocity.z) >
        5 ||
      !k.lastBall ||
      ball.position.distanceTo(k.lastBall) > 4 ||
      Math.abs((k.lastX ?? p.g.position.x) - p.g.position.x) > 0.8;
    if (k.predictTimer <= 0 || abrupt) {
      k.predictTimer = elite ? 0.045 : 0.1;
      k.lastVelocity = ballVel.clone();
      k.lastBall = ball.position.clone();
      k.lastX = p.g.position.x;
      k.threat = predictGoalkeeperThreat(ball.position, ballVel, p.g.position.x, ballSpin);
      k.cross = null;
      if (
        !k.threat &&
        ball.position.y > 0.65 &&
        Math.abs(ball.position.x - goal) < 19 &&
        Math.abs(ball.position.z) < 18
      )
        k.cross = predictReachableCross(
          ball.position,
          ballVel,
          ballSpin,
          p.g.position,
          side,
          p.quality,
          elite,
        );
    } else if (k.threat) k.threat.time = Math.max(0, k.threat.time - dt);
    threat = k.threat;
    cross = k.cross;
  } else {
    k.threat = null;
    k.cross = null;
    k.predictTimer = 0;
  }
  let wasDiving = k.dive > 0;
  k.dive = Math.max(0, k.dive - dt);
  k.recover = Math.max(0, k.recover - dt);
  k.punch = Math.max(0, (k.punch || 0) - dt);
  if (wasDiving && k.dive === 0)
    k.recover = elite ? 0.2 + (1 - p.quality) * 0.2 : 0.34 + (1 - p.quality) * 0.35;
  if (k.dive > 0) {
    k.mode = 'dive';
    return { x: p.g.position.x, z: k.targetZ ?? p.g.position.z, speed: elite ? 11.5 : 10 };
  }
  if (k.recover > 0) {
    k.mode = 'recover';
    return { x: p.g.position.x, z: p.g.position.z, speed: 0 };
  }
  if (threat) {
    k.seen += dt;
    let balance = Math.min(1, p.vel.length() / 8);
    let delay = elite
      ? 0.012 + (1 - p.quality) * 0.035 + balance * 0.012
      : 0.075 + (1 - p.quality) * 0.24 + balance * 0.05;
    if (k.seen >= delay) {
      let delta = threat.z - p.g.position.z;
      k.height = threat.y;
      if (
        Math.abs(delta) > 0.65 &&
        Math.abs(delta) < (elite ? 4.5 : 4.1) &&
        threat.time < (elite ? 1.05 : 0.85)
      ) {
        k.dive = 0.62;
        k.side = Math.sign(delta);
        k.targetZ = THREE.MathUtils.clamp(threat.z, -3.8, 3.8);
        k.mode = 'dive';
        return { x: p.g.position.x, z: k.targetZ ?? p.g.position.z, speed: elite ? 11.5 : 10 };
      }
      k.mode = Math.abs(delta) < 0.55 ? 'block' : 'adjust';
      return { x: p.g.position.x, z: THREE.MathUtils.clamp(threat.z, -3.5, 3.5), speed: elite ? 8.5 : 7 };
    }
  } else k.seen = 0;
  k.mode = 'guard';
  let x = goal,
    z = THREE.MathUtils.clamp(ball.position.z * (elite ? 0.48 : 0.38), -3.15, 3.15);
  if (opponent && Math.abs(ball.position.x - goal) < 16 && Math.abs(ball.position.z) < 12) {
    x = THREE.MathUtils.clamp(ball.position.x + side * 1.2, side < 0 ? -49 : 42, side < 0 ? -42 : 49);
    z = THREE.MathUtils.clamp(ball.position.z * (elite ? 1 : 0.85), -5.5, 5.5);
    k.mode = 'close-down';
  } else if (cross) {
    x = THREE.MathUtils.clamp(cross.x, side < 0 ? -49 : 43, side < 0 ? -43 : 49);
    z = THREE.MathUtils.clamp(cross.z, -7, 7);
    k.mode = 'cross';
  }
  return { x, z, speed: elite ? 8.5 : 7 };
}
function keeperPose(p) {
  let k = p.keeper;
  for (const arm of p.arms) arm.rotation.z = 0;
  if (k.mode === 'dive' || k.mode === 'block' || k.punch > 0) {
    let high = k.height > 1.3,
      amount = k.punch > 0 ? 2.05 : k.mode === 'dive' ? (high ? 1.9 : 1.15) : 0.65;
    for (let i = 0; i < 2; i++) {
      p.arms[i].rotation.z = (i === 0 ? -1 : 1) * amount;
      p.arms[i].rotation.x = high ? -0.28 : -0.1;
      p.forearms[i].rotation.x = -0.2;
    }
    if (k.mode === 'dive') {
      let localSign = k.side * Math.sin(p.g.rotation.y);
      let extension = Math.min(1, (0.62 - k.dive) * 7);
      p.g.rotation.z = Math.sign(localSign || k.side || 1) * (0.55 + 0.55 * extension);
      p.visual.position.y = -0.26 * extension;
    }
  }
}
function keeperHand(p, i) {
  p.g.updateMatrixWorld(true);
  return p.forearms[i].localToWorld(new THREE.Vector3(0, -0.15, 0.01));
}
function inKeeperBox(p) {
  return p.g.position.x * attackDirection(p.team) < -36 && Math.abs(p.g.position.z) < 20.16;
}
function keeperContact(p, start, end) {
  let candidates = [];
  p.g.updateMatrixWorld(true);
  if (inKeeperBox(p))
    for (let i = 0; i < 2; i++)
      candidates.push({
        part: 'hand',
        point: new THREE.Vector3(0, -0.15, 0.01).applyMatrix4(p.forearms[i].matrixWorld),
        radius: 0.25 + BALL_RADIUS,
      });
  if (inKeeperBox(p) && p.keeper.dive > 0) {
    let stretch = p.g.position.clone();
    stretch.y = THREE.MathUtils.clamp(p.keeper.height || 0.5, 0.32, 1.95);
    let extension = Math.min(1, (0.62 - p.keeper.dive) * 7);
    stretch.z += (p.keeper.side || 0) * (0.35 + 0.35 * extension);
    candidates.push({ part: 'hand', point: stretch, radius: 0.42 + BALL_RADIUS });
  }
  candidates.push(
    {
      part: 'body',
      point: new THREE.Vector3(0, 0.93, 0).applyMatrix4(p.g.matrixWorld),
      radius: 0.34 + BALL_RADIUS,
    },
    {
      part: 'leg',
      point: new THREE.Vector3(0, 0.33, 0).applyMatrix4(p.g.matrixWorld),
      radius: 0.34 + BALL_RADIUS,
    },
  );
  let best = null;
  for (let c of candidates) {
    let t = sweptSphere(start, end, c.point, c.radius);
    if (t !== null && (!best || t < best.t)) best = { t, part: c.part };
  }
  return best;
}
// Real-time tactical map: position of every player and the ball in pitch coordinates.
const miniCanvas = $('#minimap'),
  miniCtx = miniCanvas.getContext('2d');
let lastMiniDraw = 0,
  lastPossessionText = '',
  hudVisibleUntil = 0,
  hudLastPlayer = null,
  hudLastCards = '';
function setScoreboardTeams() {
  for (const [el, team] of [
    [liveHUD.homeBadge, teams[config.home]],
    [liveHUD.awayBadge, teams[config.away]],
  ]) {
    el.textContent = team.short;
    el.style.setProperty('--badge-color', '#' + team.color.toString(16).padStart(6, '0'));
    el.setAttribute('aria-label', 'Escudo de ' + team.name);
  }
}
function updateCardIndicators() {
  let key = stats.yellow.join(',') + '|' + stats.red.join(',');
  if (key === hudLastCards) return;
  hudLastCards = key;
  for (let t = 0; t < 2; t++) {
    let node = t ? liveHUD.awayCards : liveHUD.homeCards;
    node.innerHTML =
      (stats.yellow[t]
        ? '<span class="card-chip yellow-chip" title="' +
          stats.yellow[t] +
          ' amarillas">' +
          stats.yellow[t] +
          '</span>'
        : '') +
      (stats.red[t]
        ? '<span class="card-chip red-chip" title="' + stats.red[t] + ' rojas">' + stats.red[t] + '</span>'
        : '');
    node.setAttribute('aria-label', stats.yellow[t] + ' amarillas y ' + stats.red[t] + ' rojas');
  }
}
function updateMatchHUD(now, controlled) {
  if (!controlled) return;
  updateCardIndicators();
  if (hudLastPlayer !== controlled) {
    hudLastPlayer = controlled;
    hudVisibleUntil = elapsed + 4;
  }
  let charging = !!Object.values(pressStarts).find((a) => a.player === controlled),
    fatigue = controlled.stamina < 0.78 || !!keys.shift;
  liveHUD.controlledPanel.classList.toggle('hud-idle', elapsed > hudVisibleUntil && !charging && !fatigue);
  liveHUD.staminaMeter.classList.toggle('hidden', !fatigue);
  liveHUD.powerMeter.classList.toggle('hidden', !charging);
  liveHUD.staminaFill.style.width = Math.round(controlled.stamina * 100) + '%';
  if (now - lastMiniDraw < 80) return;
  lastMiniDraw = now;
  const c = miniCtx,
    w = miniCanvas.width,
    h = miniCanvas.height,
    pad = 7,
    fw = w - pad * 2,
    fh = h - pad * 2;
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(8,24,24,.78)';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(220,238,227,.38)';
  c.lineWidth = 1;
  c.strokeRect(pad, pad, fw, fh);
  c.beginPath();
  c.moveTo(w / 2, pad);
  c.lineTo(w / 2, h - pad);
  c.stroke();
  c.beginPath();
  c.ellipse(w / 2, h / 2, (fw * 9.15) / 105, (fh * 9.15) / 68, 0, 0, Math.PI * 2);
  c.stroke();
  const areaW = (fw * 16.5) / 105,
    areaH = (fh * 40.32) / 68;
  c.strokeRect(pad, (h - areaH) / 2, areaW, areaH);
  c.strokeRect(w - pad - areaW, (h - areaH) / 2, areaW, areaH);
  let pos = (x, z) => [
    pad + THREE.MathUtils.clamp((x + 52.5) / 105, 0, 1) * fw,
    pad + THREE.MathUtils.clamp((z + 34) / 68, 0, 1) * fh,
  ];
  for (const p of players) {
    let [x, y] = pos(p.g.position.x, p.g.position.z);
    c.beginPath();
    c.arc(x, y, 3.4, 0, Math.PI * 2);
    c.fillStyle = p.team === 0 ? '#f25055' : '#83cfff';
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = '#14282a';
    c.stroke();
    if (p === controlled) {
      c.beginPath();
      c.arc(x, y, 5.5, 0, Math.PI * 2);
      c.strokeStyle = '#e7ff7a';
      c.lineWidth = 2;
      c.stroke();
    }
  }
  let [bx, by] = pos(ball.position.x, ball.position.z);
  c.beginPath();
  c.arc(bx, by, 2.6, 0, Math.PI * 2);
  c.fillStyle = '#ffffff';
  c.fill();
  c.lineWidth = 1;
  c.strokeStyle = '#0b1814';
  c.stroke();
}
function cameraMetrics() {
  camera.updateMatrixWorld();
  let visible = 0,
    heights = [];
  for (const p of players) {
    let feet = new THREE.Vector3(p.g.position.x, 0, p.g.position.z).project(camera),
      head = new THREE.Vector3(p.g.position.x, 2.15, p.g.position.z).project(camera);
    if (
      feet.z >= -1 &&
      feet.z <= 1 &&
      head.z >= -1 &&
      head.z <= 1 &&
      feet.x >= -1 &&
      feet.x <= 1 &&
      head.x >= -1 &&
      head.x <= 1 &&
      feet.y >= -1 &&
      feet.y <= 1 &&
      head.y >= -1 &&
      head.y <= 1
    ) {
      visible++;
      heights.push((Math.abs(head.y - feet.y) * innerHeight) / 2);
    }
  }
  let angle = Math.atan2(
      camera.position.y - cameraLook.y,
      Math.hypot(camera.position.x - cameraLook.x, camera.position.z - cameraLook.z),
    ),
    tangent = Math.tan((camera.fov * Math.PI) / 360),
    fieldRows = 0;
  for (let j = 0; j < 100; j++) {
    let sy = 1 - (2 * (j + 0.5)) / 100,
      dy = -Math.sin(angle) + sy * tangent * Math.cos(angle),
      dz = -Math.cos(angle) - sy * tangent * Math.sin(angle),
      found = false;
    if (dy < 0) {
      let t = -camera.position.y / dy,
        gz = camera.position.z + t * dz;
      if (Math.abs(gz) <= 34)
        for (let i = 0; i < 80; i++) {
          let sx = (2 * (i + 0.5)) / 80 - 1,
            gx = camera.position.x + t * sx * tangent * camera.aspect;
          if (Math.abs(gx) <= 52.5) {
            found = true;
            break;
          }
        }
    }
    if (found) fieldRows++;
  }
  return {
    height: camera.position.y,
    zoom: camera.fov,
    distance: camera.position.distanceTo(ball.position),
    visible,
    smallest: heights.length ? Math.min(...heights) : 0,
    fieldRows,
    angle: (angle * 180) / Math.PI,
    action: broadcastCamera.goal?.action,
    mode: broadcastCamera.mode,
    position: camera.position.toArray(),
    look: cameraLook.toArray(),
    transition: broadcastCamera.transition?.elapsed ?? null,
  };
}
function updateCameraDebug() {
  if (cameraDebug.hidden || performance.now() - cameraDebugLast < 150) return;
  cameraDebugLast = performance.now();
  let m = cameraMetrics();
  cameraDebug.textContent =
    'CÁMARA · F1\nAltura: ' +
    m.height.toFixed(1) +
    ' m\nZoom (FOV): ' +
    m.zoom.toFixed(1) +
    '°\nDistancia al balón: ' +
    m.distance.toFixed(1) +
    ' m\nJugadores visibles: ' +
    m.visible +
    '/22\nAltura mínima visible: ' +
    m.smallest.toFixed(0) +
    ' px\nAltura de campo: ' +
    m.fieldRows +
    ' %\nÁngulo: ' +
    m.angle.toFixed(1) +
    '°\nPlano: ' +
    (m.mode || 'JUEGO');
  if (autoplay.active || autoplay.complete) cameraDebug.textContent += '\n\n' + autoplayText();
}
// Temporarily fade lower HUD panels only when they would cover the ball or a set-piece taker.
const cameraHudPanels = [
  document.querySelector('.match-card-left'),
  document.querySelector('.match-card-right'),
  document.querySelector('.minimap-wrap'),
].filter(Boolean);
let lastCameraHud = 0;
function protectCameraAction() {
  let now = performance.now();
  if (now - lastCameraHud < 80) return;
  lastCameraHud = now;
  camera.updateMatrixWorld();
  let points = [ball.position];
  if (restart && restart.player) points.push(restart.player.g.position);
  let projected = points.map((p) => {
    let q = new THREE.Vector3(p.x, p.y + 0.35, p.z).project(camera);
    return { x: ((q.x + 1) * innerWidth) / 2, y: ((1 - q.y) * innerHeight) / 2, depth: q.z };
  });
  for (const panel of cameraHudPanels) {
    let r = panel.getBoundingClientRect(),
      overlap = projected.some(
        (q) =>
          q.depth >= -1 &&
          q.depth <= 1 &&
          q.x >= r.left - 18 &&
          q.x <= r.right + 18 &&
          q.y >= r.top - 18 &&
          q.y <= r.bottom + 18,
      );
    panel.style.visibility = overlap ? 'hidden' : '';
  }
}
function updateBroadcastCamera(dt) {
  let pose = stepCamera(
    broadcastCamera,
    {
      ball: ball.position,
      players,
      attack: attackDirection(owner?.team ?? lastTouch),
      velocity: ballVel,
      restart:
        restart ||
        (penaltyContext?.phase === 'flight'
          ? { type: 'PENALTI', x: penaltyContext.x, team: penaltyContext.team }
          : null),
      aspect: camera.aspect,
      view: config.cameraView,
    },
    dt,
  );
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  cameraLook.set(pose.look.x, pose.look.y, pose.look.z);
  camera.up.set(0, 1, 0);
  camera.lookAt(cameraLook);
  if (Math.abs(camera.fov - pose.fov) > 0.005) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  protectCameraAction();
  updateCameraDebug();
}
function update(dt, visual = true) {
  if (paused || director.scene) return;
  if (presentationEnabled && !autoplay.active && !restart && !director.scene) captureReplay();
  if (!subStage && subs) {
    maybeScheduleAISub();
    beginNextSub();
  }
  if (subStage) {
    advanceSubstitution(dt, visual);
    just = {};
    releaseQueue = [];
    return;
  }
  let frameBall = { x: ball.position.x, y: ball.position.y, z: ball.position.z };
  if (halfBreak > 0) {
    refreshClockStatus();
    halfBreak = Math.max(0, halfBreak - dt);
    if (halfBreak <= 0) notify('SEGUNDA PARTE · COLOCACIÓN', 1.2);
    just = {};
    return;
  }
  elapsed += dt;
  if (matchClockRuns({ restart, halfBreak, subStage, paused })) matchElapsed += dt;
  let advantageResult = assessAdvantage(officials, {
    now: elapsed,
    ownerTeam: owner?.team ?? null,
    ballX: ball.position.x,
    lastTouch,
  });
  if (advantageResult) {
    recordDecision(
      officials,
      advantageResult.type === 'recall' ? 'ventaja_anulada' : 'ventaja_consumada',
      elapsed,
      { team: advantageResult.team },
    );
    if (advantageResult.type === 'recall' && !restart) {
      sound(850, 0.22);
      setRestart(advantageResult.team, 'TIRO LIBRE DIRECTO', advantageResult.x, advantageResult.z);
      notify('SIN VENTAJA · FALTA ANTERIOR', 2);
    }
  }
  if (cornerAttack) {
    cornerAttack.time -= dt;
    if (cornerAttack.time <= 0) cornerAttack = null;
  }
  if (owner && !restart) stats.possession[owner.team] += dt;
  if (autoplay.active) sampleAutoplay(dt);
  let halfLength = config.duration * 30,
    periodTime = matchElapsed - clockState.periodStart;
  if (clockState.penaltyInFlight && (owner || restart || ballVel.length() < 0.3))
    clockState.penaltyInFlight = false;
  if (periodTime >= halfLength && !clockState.announced) {
    clockState.announced = true;
    clockState.allowance = autoplay.active ? 0 : stoppageAllowance(clockState.lost, halfLength);
    if (clockState.allowance > 0.05) {
      let display = Math.max(1, Math.ceil((clockState.allowance / halfLength) * 45));
      showAddedBoard(display);
    }
  }
  let base = halfDone ? 45 : 0,
    mins = base + Math.min(45, (periodTime / halfLength) * 45),
    extra = (Math.max(0, periodTime - halfLength) * 45) / halfLength;
  let clockText =
    clockState.announced && clockState.allowance > 0.05
      ? String(base + 45) +
        ':00 +' +
        Math.floor(extra) +
        ':' +
        String(Math.floor((extra % 1) * 60)).padStart(2, '0')
      : String(Math.floor(mins)).padStart(2, '0') +
        ':' +
        String(Math.floor((mins % 1) * 60)).padStart(2, '0');
  if (clockText !== lastClockText) {
    $('#clock').textContent = clockText;
    lastClockText = clockText;
  }
  if (periodTime >= halfLength + clockState.allowance && !restart && !clockState.penaltyInFlight) {
    if (halfDone) {
      let wasAutoplay = autoplay.active;
      if (wasAutoplay) finishAutoplay();
      if (presentationEnabled && !wasAutoplay) {
        openPresentation('fulltime');
        just = {};
        return;
      }
      paused = true;
      showPanel('end');
      return;
    } else {
      if (presentationEnabled && !autoplay.active) {
        openPresentation('halftime');
        just = {};
        return;
      }
      beginSecondHalf();
      just = {};
      return;
    }
  }
  kickCooldown = Math.max(0, kickCooldown - dt);
  tackleCooldown = Math.max(0, tackleCooldown - dt);
  if (toastTime > 0) {
    toastTime -= dt;
    if (toastTime <= 0) $('#toast').classList.add('hidden');
  }
  switchLock = Math.max(0, switchLock - dt);
  if (!autoplay.active && owner && owner.team === 0 && !restart) selected = players.indexOf(owner);
  let controlled = players[selected];
  if (!autoplay.active && !restart && !penaltyContext?.manualKeeper && (!owner || owner.team !== 0)) {
    let choices = players
      .filter((p) => p.team === 0 && p.i !== 0)
      .sort(
        (a, b) =>
          a.g.position.distanceToSquared(ball.position) - b.g.position.distanceToSquared(ball.position),
      );
    if (just.q) {
      let n = choices.find((p) => p !== controlled);
      if (n) {
        selected = players.indexOf(n);
        controlled = n;
        switchLock = 1.1;
      }
    } else if (switchLock <= 0) {
      let intended = passIntent?.team === 0 ? passIntent.receiver : null,
        nearestCandidate = choices.find((q) => !intended || q !== lastKicker),
        nearEnough =
          nearestCandidate &&
          nearestCandidate !== intended &&
          nearestCandidate.g.position.distanceTo(ball.position) < 2.3 &&
          nearestCandidate.g.position.distanceTo(ball.position) + 1.5 <
            intended?.g.position.distanceTo(ball.position);
      let next = intended && !nearEnough ? intended : nearestCandidate || choices[0];
      if (
        next &&
        next !== controlled &&
        (intended ||
          controlled.g.position.distanceTo(ball.position) > next.g.position.distanceTo(ball.position) + 1.5)
      ) {
        controlled = next;
        selected = players.indexOf(next);
        switchLock = 0.65;
      }
    }
  }
  let playerText = controlled.number + '  ' + controlled.name;
  if (playerText !== lastPlayerText) {
    $('#playerLabel').textContent = playerText;
    $('#selectedRole').textContent =
      controlled.i === 0
        ? 'PORTERO'
        : controlled.i <= 4
          ? 'DEFENSA'
          : controlled.i <= 7 || (controlled.i === 8 && controlled.team === 0 && config.formation === '4-4-2')
            ? 'MEDIO'
            : 'DELANTERO';
    lastPlayerText = playerText;
  }
  let input = new THREE.Vector3(
    (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0),
    0,
    (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0),
  );
  if (input.lengthSq()) input.normalize();
  let release = releaseQueue.find((a) => a.player === owner && a.player === controlled) || null;
  releaseQueue = [];
  let activeEntry = Object.entries(pressStarts).find(
      ([, a]) => a.player === owner && a.player === controlled,
    ),
    active = activeEntry?.[1];
  let held = active ? Math.max(0, (performance.now() - active.time) / 1000) : 0,
    groundCharge = restart?.type === 'SAQUE INICIAL' || activeEntry?.[0] === 'x' || activeEntry?.[0] === ' ';
  liveHUD.chargeLabel.textContent = groundCharge ? 'DISTANCIA' : 'ALTURA (1,5 s = LARGUERO)';
  liveHUD.powerFill.style.width =
    Math.round((groundCharge ? chargeFraction(held) : heightIndicator(held)) * 100) + '%';
  liveHUD.chargeReadout.textContent =
    Math.min(groundCharge ? 1.2 : 3, held)
      .toFixed(1)
      .replace('.', ',') + ' s';
  if (aerial && (elapsed > aerial.expires || restart || owner)) aerial = null;
  if (passIntent && (elapsed > passIntent.expires || restart || owner)) passIntent = null;
  let aerialPoint = aerial ? crossInterceptPoint(aerial, ball.position, ballVel, elapsed) : null,
    aerialChasers = aerial
      ? [0, 1].map(
          (t) =>
            players
              .filter((q) => q.team === t && q.i !== 0 && q !== controlled)
              .sort(
                (a, b) =>
                  Math.hypot(a.g.position.x - aerialPoint.x, a.g.position.z - aerialPoint.z) -
                  Math.hypot(b.g.position.x - aerialPoint.x, b.g.position.z - aerialPoint.z),
              )[0],
        )
      : [];
  if (
    wall &&
    (elapsed > wall.expires ||
      restart ||
      (owner &&
        (owner.team !== wall.team ||
          (wall.returned && owner === wall.runner) ||
          (!wall.returned && owner !== wall.receiver))))
  )
    wall = null;
  observer.update({ players, owner, dt, now: elapsed, attack: attackDirection, restart });
  scoutTimer -= dt;
  if (scoutTimer <= 0 || !scouting[0]) {
    scoutTimer = 0.5;
    for (let t = 0; t < 2; t++) scouting[t] = observer.read(t, players, ball.position);
  }
  let closest = [nearest(0), nearest(1)];
  for (let t = 0; t < 2; t++) {
    let before = teamStates[t].phase;
    updateTeamState(teamStates[t], owner, lastTouch, t, dt);
    if (before !== teamStates[t].phase) teamPlanTimer = 0;
  }
  for (const fsm of [homeTacticalAI, tacticalAI])
    fsm.update({
      players,
      ball: ball.position,
      owner,
      lastTouch,
      attack: attackDirection(fsm.team),
      restart,
      dt,
      matchScore: score,
      elapsed: matchElapsed,
      durationSeconds: config.duration * 60,
      scouting: scouting[fsm.team],
      competitive: config.difficulty === 'Extremo' && (fsm.team === 1 || autoplay.active),
    });
  teamPlanTimer -= dt;
  if (teamPlanTimer <= 0 || teamPlanOwner !== owner || !teamPlans[0]) {
    teamPlanTimer = 0.25;
    teamPlanOwner = owner;
    for (let t = 0; t < 2; t++) {
      let fsm = t === 0 ? homeTacticalAI : tacticalAI;
      teamPlans[t] = planTeamShape({
        players,
        team: t,
        ball: ball.position,
        owner,
        lastTouch,
        attack: attackDirection(t),
        controlled: t === 0 && !autoplay.active ? controlled : null,
        phase: teamStates[t].phase,
        incoming: passIntent,
        pressRemaining: fsm.pressRemaining,
        time: elapsed,
        supportRadius: fsm.config.supportRadius,
        profile: fsm.profile,
        ballVelocity: ballVel,
        seed: matchSeeds[t],
        scouting: scouting[t],
        extreme: config.difficulty === 'Extremo' && (t === 1 || autoplay.active),
      });
    }
  }
  if (penaltyContext) {
    let pc = penaltyContext;
    if (pc.phase === 'flight') {
      pc.flightTime += dt;
      if (restart || owner || pc.flightTime > 2.8 || ballVel.length() < 0.3) {
        penaltyContext = null;
      }
    }
    if (penaltyContext && pc.manualKeeper) {
      let k = pc.keeper.keeper;
      k.dive = Math.max(0, k.dive - dt);
      k.recover = Math.max(0, k.recover - dt);
      if (k.dive <= 0 && k.mode === 'dive') {
        k.mode = 'recover';
        k.recover = 0.45;
      }
      if ((just.q || just.p) && k.dive <= 0 && k.recover <= 0) {
        k.side = (just.q ? -1 : 1) * pc.side;
        k.dive = 0.72;
        k.height = 1.3;
        k.mode = 'dive';
        k.targetZ = THREE.MathUtils.clamp(pc.keeper.g.position.z + k.side * 1.65, -3.35, 3.35);
      }
    }
    if (penaltyContext && pc.phase === 'setup' && !pc.manualKeeper) {
      let horizontal = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      pc.aim = THREE.MathUtils.clamp(pc.aim + horizontal * pc.side * 2.5 * dt, -3.15, 3.15);
    }
  }
  if (restart?.manualFree) {
    let horizontal = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    restart.freeAim = THREE.MathUtils.clamp(
      restart.freeAim + horizontal * attackDirection(restart.team) * 2.5 * dt,
      -3.5,
      3.5,
    );
  }
  if (restart?.manualCorner && restart.cornerAim) {
    restart.cornerAim.x = THREE.MathUtils.clamp(restart.cornerAim.x + input.x * 10 * dt, -51, 51);
    restart.cornerAim.z = THREE.MathUtils.clamp(restart.cornerAim.z + input.z * 10 * dt, -25, 25);
  }
  if (
    headerRequest &&
    (elapsed > headerRequest.expires || restart || owner || headerRequest.player !== controlled)
  )
    headerRequest = null;
  if (
    !owner &&
    !restart &&
    (aerial || cornerAttack) &&
    (just.c || just.b || just.p) &&
    controlled.i !== 0 &&
    Math.hypot(controlled.g.position.x - ball.position.x, controlled.g.position.z - ball.position.z) < 9
  ) {
    headerRequest = {
      player: controlled,
      expires: elapsed + 1.1,
      style: just.p ? 'chilena' : 'normal',
      aim: { x: input.x, z: input.z },
    };
  }
  if (just.z && !restart && owner !== controlled && controlled.slideCooldown <= 0) {
    let direction = input.lengthSq()
      ? input.clone()
      : new THREE.Vector3(Math.sin(controlled.g.rotation.y), 0, Math.cos(controlled.g.rotation.y));
    controlled.slide = SLIDE_DURATION;
    controlled.slideCooldown = 2.2;
    controlled.slideVector.copy(direction).multiplyScalar(14);
    controlled.slideResolved = false;
    stats.tackles[0]++;
    sound(120, 0.14);
  }
  if (
    ((just.t && input.lengthSq()) || just.spaceDribble) &&
    !restart &&
    owner === controlled &&
    !controlled.keeperHolding &&
    controlled.feintCooldown <= 0 &&
    controlled.slide <= 0
  ) {
    let d = input.lengthSq()
      ? input.clone()
      : new THREE.Vector3(Math.sin(controlled.g.rotation.y), 0, Math.cos(controlled.g.rotation.y));
    let side = Math.random() < 0.5 ? -1 : 1,
      move = makeDribble({
        index: controlled.i,
        quality: controlled.quality,
        direction: { x: d.x, z: d.z },
        side,
        random: just.t ? 0.99 : Math.random(),
      });
    controlled.dribble = move;
    controlled.feint = move.duration;
    controlled.feintCooldown = 1.4;
    controlled.stamina = Math.max(0, controlled.stamina - 0.018);
    controlled.feintVector = new THREE.Vector3(-d.z, 0, d.x);
    notify(move.type.toUpperCase(), 0.7);
  }
  if (owner && !restart && !owner.keeperHolding && tackleCooldown <= 0) {
    let defender = players
      .filter((q) => q.team !== owner.team && (q !== controlled || autoplay.active) && q.i !== 0)
      .sort(
        (a, b) =>
          a.g.position.distanceToSquared(owner.g.position) - b.g.position.distanceToSquared(owner.g.position),
      )[0];
    if (defender) {
      let delta = owner.g.position.clone().sub(defender.g.position);
      delta.y = 0;
      let distance = delta.length(),
        closing =
          distance > 0
            ? defender.vel.dot(delta.clone().normalize()) - owner.vel.dot(delta.clone().normalize())
            : 0;
      let rate = tackleOpportunity({
        distance,
        ballDistance: defender.g.position.distanceTo(ball.position),
        closingSpeed: closing,
        quality: defender.quality,
        stamina: defender.stamina,
        slideCooldown: defender.slideCooldown,
      });
      let elite = config.difficulty === 'Extremo' && (defender.team === 1 || autoplay.active),
        approach =
          owner.vel.length() > 0.8 && delta.clone().normalize().dot(owner.vel.clone().normalize()) > 0.65;
      let ballDelta = ball.position.clone().sub(defender.g.position).setY(0);
      if (
        rate &&
        (!elite || !approach) &&
        Math.random() < rate * (elite ? 1.6 : 1) * (0.65 + defender.personality.aggression * 0.7) * dt
      ) {
        defender.slide = SLIDE_DURATION;
        defender.slideCooldown = 2.8;
        defender.slideVector
          .copy((elite && ballDelta.lengthSq() > 0.1 ? ballDelta : delta).normalize())
          .multiplyScalar(13);
        defender.slideResolved = false;
        stats.tackles[defender.team]++;
      }
    }
  }
  for (let p of players) {
    let pos = p.g.position,
      desired = new THREE.Vector3();
    if (penaltyContext?.manualKeeper && p === penaltyContext.keeper) {
      let pc = penaltyContext,
        k = p.keeper;
      if (pc.phase === 'flight') {
        let horizontal = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        let target =
          k.dive > 0 ? k.targetZ : THREE.MathUtils.clamp(pos.z + horizontal * pc.side * 1.2, -3.3, 3.3);
        desired.set(0, 0, THREE.MathUtils.clamp((target - pos.z) * 5, -10, 10));
      } else desired.set(0, 0, 0);
    } else if (restart && p === restart.player) {
      desired.set(0, 0, 0);
    } else if (restart?.freeWall?.has(p)) {
      let target = restart.freeWall.get(p),
        distance = target.distanceTo(pos);
      if (distance > 0.15)
        desired
          .copy(target)
          .sub(pos)
          .setY(0)
          .normalize()
          .multiplyScalar(Math.min(7, distance * 2));
      else {
        p.vel.set(0, 0, 0);
        desired.set(0, 0, 0);
      }
    } else if (restart?.type === 'SAQUE DE PUERTA' && p.team !== restart.team) {
      let side = Math.sign(restart.x),
        q = p.g.position;
      if (q.x * side > 35.8 && Math.abs(q.z) < 20.45) {
        let dx = Math.abs(q.x - side * 35.6),
          dz = 20.65 - Math.abs(q.z),
          target =
            dx < dz
              ? new THREE.Vector3(side * 35.6, 0, q.z)
              : new THREE.Vector3(q.x, 0, (Math.sign(q.z) || 1) * 20.65);
        desired.copy(target).sub(q);
        desired.y = 0;
        if (desired.lengthSq() > 0.001) desired.normalize().multiplyScalar(7.5);
      } else desired.set(0, 0, 0);
    } else if (restart?.type === 'SAQUE DE PUERTA' && p.team === restart.team) {
      desired.set(0, 0, 0);
    } else if (restart?.type === 'SAQUE INICIAL' && restart.positions.has(p)) {
      if (restart.readyLocked) {
        p.vel.set(0, 0, 0);
        desired.set(0, 0, 0);
      } else {
        let waiting =
          p.team === 1 &&
          restart.setupElapsed < 15 &&
          players.some(
            (q) => q.team === 0 && q !== restart.player && q.g.position.x * attackDirection(0) > 0.04,
          );
        let t = restart.positions.get(p);
        desired.set(t.x, 0, t.z).sub(pos);
        desired.y = 0;
        if (!waiting && desired.length() > 0.22) desired.normalize().multiplyScalar(7.5);
        else desired.set(0, 0, 0);
      }
    } else if (p.slide > 0) {
      p.slide = Math.max(0, p.slide - dt);
      desired.copy(p.slideVector).normalize().multiplyScalar(slideSpeed(p.slide, p.slideVector.length()));
    } else if (restart?.type === 'CÓRNER' && restart.positions?.has(p)) {
      if (restart.settled) {
        p.vel.set(0, 0, 0);
        desired.set(0, 0, 0);
      } else {
        let target = restart.positions.get(p);
        desired.copy(target).sub(pos);
        desired.y = 0;
        let distance = desired.length();
        if (distance > 0.35) desired.multiplyScalar(Math.min(7, distance * 1.6) / distance);
        else desired.set(0, 0, 0);
      }
    } else if (!autoplay.active && p === controlled && !(p.i === 0 && !restart && owner !== p)) {
      if (restart?.type === 'CÓRNER') desired.set(0, 0, 0);
      else {
        desired
          .copy(input)
          .multiplyScalar(
            (keys.shift ? (owner === p ? 8.4 : 9.2) : 7.2) * (owner === p && keys.f ? 0.62 : 1),
          );
        if (!owner && !input.lengthSq() && passIntent?.receiver === p) {
          let meeting = interceptionTarget(ball.position, ballVel, pos);
          desired.set(meeting.x - pos.x, 0, meeting.z - pos.z);
          let distance = desired.length();
          if (distance > 0.25) desired.multiplyScalar(Math.min(6.7, distance * 2) / distance);
          else desired.set(0, 0, 0);
        }
        if (owner === p && p.feint > 0 && p.dribble && p.feintVector) {
          let f = dribbleFrame(p.dribble, p.feint);
          desired.addScaledVector(p.feintVector, f.lateral * 2);
        }
      }
    } else if (p.i === 0) {
      let plan = keeperPlan(p, dt);
      plan.speed *= 0.9 + p.quality * 0.13;
      desired.set(plan.x, 0, plan.z).sub(pos).multiplyScalar(3.2);
      if (desired.length() > plan.speed) desired.setLength(plan.speed);
      if (p === owner && p.keeperHolding) desired.set(0, 0, 0);
    } else if (cornerAttack && !owner && cornerAttack.positions.has(p)) {
      let target = cornerAttack.positions.get(p);
      if (p === closest[p.team]) target = ball.position;
      desired.copy(target).sub(pos);
      desired.y = 0;
      let distance = desired.length();
      if (distance > 0.3) desired.multiplyScalar(Math.min(6.5, distance * 1.8) / distance);
      else desired.set(0, 0, 0);
    } else {
      let attack = attackDirection(p.team);
      let target = p.home.clone();
      // Shape follows the ball. In possession, attackers make forward and wide runs.
      target.x += THREE.MathUtils.clamp(ball.position.x * 0.34, -16, 16);
      target.z += THREE.MathUtils.clamp(ball.position.z * 0.12, -4, 4);
      if (owner && owner.team === p.team && owner !== p) {
        target.x += attack * (p.i >= 8 ? 11 : p.i >= 5 ? 6 : 2);
        target.z += p.home.z > 0 ? 4 : p.home.z < 0 ? -4 : 0;
      } else if (owner && owner.team !== p.team) {
        target.x -= attack * 3;
        target.z += (ball.position.z - target.z) * 0.12;
      }
      if (p === closest[p.team] && owner?.team !== p.team) {
        target.copy(owner ? owner.g.position : ball.position);
        if (owner) target.addScaledVector(owner.vel, 0.18);
      }
      // A second defender closes the passing lane rather than leaving the carrier alone.
      if (owner && owner.team !== p.team && p !== closest[p.team] && p.i >= 5 && p.i <= 7) {
        target.lerp(owner.g.position, 0.13);
      }
      if (owner === p) {
        let route = openDribbleTarget(
          p,
          players.filter((q) => q.team !== p.team),
          attack,
        );
        target.set(route.x, 0, route.z);
      }
      if (p !== owner && !restart) {
        let plan = teamPlans[p.team],
          planned = plan?.targets.get(p);
        if (planned) target.set(planned.x, 0, planned.z);
        let chaseRole = ['balón suelto', 'recepción de pase', 'presión al balón', 'apoyo a presión'].includes(
          plan?.roles.get(p),
        );
        if (wall && wall.runner === p && owner === wall.receiver) target.set(wall.target.x, 0, wall.target.z);
        if (
          wall &&
          !owner &&
          chaseRole &&
          ((wall.returned && wall.runner === p) || (!wall.returned && wall.receiver === p))
        )
          target.set(
            THREE.MathUtils.clamp(ball.position.x + ballVel.x * 0.2, -52.3, 52.3),
            0,
            THREE.MathUtils.clamp(ball.position.z + ballVel.z * 0.2, -33.8, 33.8),
          );
      }
      if (
        aerial &&
        p === aerialChasers[p.team] &&
        !restart &&
        ['balón suelto', 'recepción de pase', 'presión al balón'].includes(teamPlans[p.team]?.roles.get(p))
      )
        target.set(aerialPoint.x, 0, aerialPoint.z);
      target.x = THREE.MathUtils.clamp(target.x, -52.3, 52.3);
      target.z = THREE.MathUtils.clamp(target.z, -33.8, 33.8);
      desired.copy(target).sub(pos);
      desired.y = 0;
      let remaining = desired.length(),
        threshold = p === closest[p.team] && owner?.team !== p.team ? 0.22 : 0.65;
      if (remaining > threshold) {
        let top =
          p.team === 1
            ? config.difficulty === 'Fácil'
              ? 6.1
              : config.difficulty === 'Extremo'
                ? 9.3
                : config.difficulty === 'Difícil'
                  ? 9
                  : 7.6
            : 7.2;
        desired.multiplyScalar(Math.min(top, remaining * 2.0) / remaining);
      } else desired.set(0, 0, 0);
    }
    if (restart?.type === 'SAQUE INICIAL' && !restart.readyLocked && p !== restart.player) {
      let sep = softSeparation(p, players, 6),
        space = opponentSpacing(p, players, null, 5.5);
      desired.x += sep.x * 3 + space.x * 2;
      desired.z += sep.z * 3 + space.z * 2;
    }
    if ((p !== controlled || autoplay.active) && p.i !== 0 && !restart) {
      let role = teamPlans[p.team]?.roles.get(p),
        sep = softSeparation(p, players, 6),
        sepWeight = role === 'recepción de pase' ? 1.2 : 5.5;
      desired.x += sep.x * sepWeight;
      desired.z += sep.z * sepWeight;
      if (
        p !== owner &&
        role !== 'presión al balón' &&
        role !== 'balón suelto' &&
        role !== 'recepción de pase'
      ) {
        let space = opponentSpacing(p, players, owner);
        let spaceWeight = role === 'marcaje individual' || role === 'cierre de pase' ? 1.7 : 3.5;
        desired.x += space.x * spaceWeight;
        desired.z += space.z * spaceWeight;
      }
    }
    if (p.i !== 0 && p.slide <= 0) desired.multiplyScalar(paceFactor(p.i, p.team));
    desired.multiplyScalar(speedFactor(p.stamina));
    p.controlTime = Math.max(0, p.controlTime - dt);
    if (p.controlTime > 0 && p !== controlled) desired.multiplyScalar(0.8);
    p.slideCooldown = Math.max(0, p.slideCooldown - dt);
    p.feint = Math.max(0, p.feint - dt);
    p.feintCooldown = Math.max(0, p.feintCooldown - dt);
    p.g.rotation.x = THREE.MathUtils.lerp(
      p.g.rotation.x,
      p.slide > 0 ? 1.15 : Math.min(0.11, p.vel.length() * 0.015),
      Math.min(1, dt * 9),
    );
    let oldVX = p.vel.x,
      oldVZ = p.vel.z,
      oldSpeed = Math.hypot(oldVX, oldVZ);
    let newVelocity =
      p.slide > 0
        ? advanceVelocity(p.vel, desired, dt)
        : p === controlled && !autoplay.active && !restart
          ? advanceVelocity(p.vel, desired, dt, { ...MOTION, acceleration: 36, braking: 40 })
          : p.i === 0
            ? advanceVelocity(p.vel, desired, dt, {
                ...MOTION,
                acceleration: p.keeper.dive > 0 ? 32 : 23,
                braking: 25,
              })
            : teamPlans[p.team]?.roles.get(p) === 'recepción de pase' && !restart
              ? advanceReceptionVelocity(p.vel, desired, dt)
              : advanceAgileVelocity(p.vel, desired, dt);
    let deltaX = (newVelocity.x - oldVX) / Math.max(dt, 0.001),
      deltaZ = (newVelocity.z - oldVZ) / Math.max(dt, 0.001),
      forwardAcceleration = oldSpeed > 0.3 ? (deltaX * oldVX + deltaZ * oldVZ) / oldSpeed : 0,
      lateralAcceleration = oldSpeed > 0.3 ? (deltaZ * oldVX - deltaX * oldVZ) / oldSpeed : 0;
    p.vel.set(newVelocity.x, 0, newVelocity.z);
    pos.addScaledVector(p.vel, dt);
    pos.x = THREE.MathUtils.clamp(pos.x, -54, 54);
    pos.z = THREE.MathUtils.clamp(pos.z, -35.5, 35.5);
    if (penaltyContext?.manualKeeper && p === penaltyContext.keeper) {
      pos.x = penaltyContext.side * 52.15;
      pos.z = THREE.MathUtils.clamp(pos.z, -3.35, 3.35);
    }
    if (p.i === 0 && p.keeperHolding) {
      let side = -attackDirection(p.team);
      pos.x = THREE.MathUtils.clamp(pos.x, side < 0 ? -51.8 : 36.1, side < 0 ? -36.1 : 51.8);
      pos.z = THREE.MathUtils.clamp(pos.z, -20, 20);
    }
    let speed = p.vel.length();
    p.stamina = advanceStamina(
      p.stamina,
      speed,
      dt,
      MOTION,
      p === controlled && !!keys.shift && input.lengthSq() > 0 && p.slide <= 0,
    );
    if (speed > 0.3) {
      let face =
        !owner &&
        p !== controlled &&
        p.i !== 0 &&
        p === closest[p.team] &&
        p.g.position.distanceTo(ball.position) < 6
          ? Math.atan2(ball.position.x - pos.x, ball.position.z - pos.z)
          : Math.atan2(p.vel.x, p.vel.z);
      p.g.rotation.y = advanceHeading(p.g.rotation.y, face, dt, {
        ...MOTION,
        turnRate: Math.max(2.8, 7 - speed * 0.4),
      });
      p.phase = advanceStride(p.phase, speed, dt);
    }
    if (p.mixer) {
      p.actionTime = Math.max(0, p.actionTime - dt);
      let next = speed > 5.6 ? 'Run' : 'Walk';
      if (next !== p.anim && p.actions[next]) {
        let old = p.actions[p.anim],
          action = p.actions[next];
        action.reset().fadeIn(0.18).play();
        if (old) old.fadeOut(0.18);
        p.anim = next;
      }
      if (p.actions[next]) {
        p.actions[next].paused = speed < 0.45;
        p.actions[next].timeScale = THREE.MathUtils.clamp(speed / 6, 0.65, 1.4);
      }
      p.mixer.update(dt);
    } else {
      p.actionTime = Math.max(0, p.actionTime - dt);
      let pose = locomotionPose({
          phase: p.phase,
          speed,
          acceleration: forwardAcceleration,
          lateralAcceleration,
          actionTime: p.actionTime,
        }),
        blend = Math.min(1, dt * 12);
      for (let i = 0; i < 2; i++) {
        p.legs[i].rotation.x = THREE.MathUtils.lerp(p.legs[i].rotation.x, pose.legs[i], blend);
        p.arms[i].rotation.x = THREE.MathUtils.lerp(p.arms[i].rotation.x, pose.arms[i], blend);
        p.knees[i].rotation.x = THREE.MathUtils.lerp(p.knees[i].rotation.x, pose.knees[i], blend);
        p.forearms[i].rotation.x = THREE.MathUtils.lerp(
          p.forearms[i].rotation.x,
          -0.18 - Math.abs(pose.legs[i]) * 0.45,
          blend,
        );
      }
      p.g.rotation.x = THREE.MathUtils.lerp(p.g.rotation.x, pose.lean, Math.min(1, dt * 7));
      p.g.rotation.z = THREE.MathUtils.lerp(p.g.rotation.z, pose.bank, Math.min(1, dt * 7));
      if (p.throwFollow > 0) {
        p.throwFollow = Math.max(0, p.throwFollow - dt);
        let raise = -Math.PI * 0.85 * Math.min(1, p.throwFollow / 0.35);
        p.arms[0].rotation.x = raise;
        p.arms[1].rotation.x = raise;
      }
    }
    p.jumpCooldown = Math.max(0, p.jumpCooldown - dt);
    if (
      (aerial || cornerAttack) &&
      !owner &&
      p.i !== 0 &&
      ((p === aerialChasers[p.team] && p !== controlled) || headerRequest?.player === p) &&
      p.jumpCooldown <= 0 &&
      ball.position.y > 1.0 &&
      ball.position.y < 2.3 &&
      Math.hypot(p.g.position.x - ball.position.x, p.g.position.z - ball.position.z) < 2.4
    ) {
      p.jumpTime = 0.6;
      p.jumpCooldown = 1.2;
    }
    p.jumpTime = Math.max(0, p.jumpTime - dt);
    p.visual.position.y = jumpHeight(p.jumpTime);

    if (p.controlTime > 0 && p.slide <= 0 && p.actionTime <= 0 && p.i !== 0) {
      let t = Math.min(1, p.controlTime / 0.3);
      p.knees[1].rotation.x += 0.35 * t;
      p.legs[1].rotation.x += 0.25 * t;
      p.g.rotation.x += 0.05 * t;
    }
    if (p.slide > 0 && p.i !== 0) {
      let ph = slidePhase(p.slide),
        extension = slideExtension(p.slide),
        recover = ph === 'incorporación' ? p.slide / (SLIDE_DURATION - 0.72) : 1;
      p.legs[0].rotation.x = -0.35 - 1.0 * extension * recover;
      p.legs[1].rotation.x = 0.35 * recover;
      p.knees[0].rotation.x = 0.45 * (1 - extension);
      p.knees[1].rotation.x = 1.0 * recover;
      p.arms[0].rotation.z = -0.5 * recover;
      p.arms[1].rotation.z = 0.5 * recover;
      p.g.rotation.x = 1.05 * recover;
      p.g.rotation.y = advanceHeading(p.g.rotation.y, Math.atan2(p.slideVector.x, p.slideVector.z), dt);
    } else if (p.i !== 0) {
      p.arms[0].rotation.z = 0;
      p.arms[1].rotation.z = 0;
    }
    if (p === controlled && owner === p && p.feint > 0 && p.dribble) {
      let f = dribbleFrame(p.dribble, p.feint);
      p.g.rotation.z += f.lean;
      p.legs[0].rotation.z = f.leg;
      p.legs[1].rotation.z = -f.leg;
      p.arms[0].rotation.z = -0.25;
      p.arms[1].rotation.z = 0.25;
    } else {
      p.legs[0].rotation.z = 0;
      p.legs[1].rotation.z = 0;
    }
    if (p.actionTime > 0 && p.finishStyle === 'cabeza' && p.i !== 0) {
      p.g.rotation.x = -0.18 + Math.sin((1 - p.actionTime / 0.35) * Math.PI) * 0.34;
    } else if (p.actionTime > 0 && p.finishStyle === 'volea' && p.i !== 0) {
      p.legs[1].rotation.x = -1.2;
      p.g.rotation.x = -0.18;
    } else if (p.actionTime > 0 && p.finishStyle === 'chilena' && p.i !== 0) {
      let t = Math.sin(Math.PI * (1 - p.actionTime / 0.8));
      p.g.rotation.x = -1.15 * t;
      p.legs[0].rotation.x = 0.8 * t;
      p.legs[1].rotation.x = -2.0 * t;
      p.arms[0].rotation.z = -0.8 * t;
      p.arms[1].rotation.z = 0.8 * t;
      p.visual.position.y += 0.65 * t;
    }
    if (p === controlled && active && (keys.c || keys.b) && !restart) {
      let charge = chargeFraction((performance.now() - active.time) / 1000);
      p.legs[1].rotation.x = 0.15 + charge * 0.65;
      p.knees[1].rotation.x = 0.2 + charge * 0.45;
      p.g.rotation.x = 0.07 + charge * 0.12;
    }
    if (
      p.i === 0 &&
      p !== owner &&
      (!restart || (penaltyContext?.manualKeeper && p === penaltyContext.keeper))
    ) {
      let dx = ball.position.x - p.g.position.x,
        dz = ball.position.z - p.g.position.z;
      if (Math.hypot(dx, dz) > 0.1) p.g.rotation.y = advanceHeading(p.g.rotation.y, Math.atan2(dx, dz), dt);
      keeperPose(p);
    }
  }
  // Slide contact uses direction and timing; discipline is a simplified simulation.
  for (const tackler of players) {
    if (
      slidePhase(tackler.slide) !== 'deslizamiento' ||
      tackler.slideResolved ||
      !owner ||
      owner.team === tackler.team ||
      restart
    )
      continue;
    let victim = owner,
      dir = tackler.slideVector.clone().normalize(),
      tip = tackler.g.position.clone().addScaledVector(dir, 0.42 + slideExtension(tackler.slide) * 0.82);
    tip.y = ball.position.y;
    let ballDistance = tip.distanceTo(ball.position),
      bodyDistance = tackler.g.position.distanceTo(victim.g.position),
      toBall = ball.position.clone().sub(tackler.g.position).setY(0).normalize(),
      alignment = dir.dot(toBall),
      behind = victim.vel.length() > 0.8 && dir.dot(victim.vel.clone().normalize()) > 0.65;
    let result = resolveSlide({
      ballDistance,
      bodyDistance,
      alignment,
      behind,
      quality: tackler.quality,
      random: Math.random(),
    });
    if (result === 'sin contacto') continue;
    tackler.slideResolved = true;
    if (result === 'falta') {
      stats.fouls[tackler.team]++;
      let q = victim.g.position,
        nearby = Math.min(
          Infinity,
          ...players
            .filter((p) => p.team !== victim.team && p !== tackler)
            .map((p) => Math.hypot(p.g.position.x - q.x, p.g.position.z - q.z)),
        ),
        review = reviewPenaltyLocation({
          victim: q,
          tackler: tackler.g.position,
          attack: attackDirection(victim.team),
          enabled: config.varEnabled,
        }),
        penaltyArea = review.penalty;
      recordDecision(officials, 'falta', elapsed, {
        team: victim.team,
        offender: tackler.i,
        x: q.x,
        z: q.z,
        bookable: behind,
        offenderNumber: tackler.number,
      });
      if (review.checked)
        recordDecision(officials, 'var_penalti', elapsed, {
          team: victim.team,
          initial: review.initial ? 'PENALTI' : 'TIRO LIBRE DIRECTO',
          result: review.penalty ? 'PENALTI' : 'TIRO LIBRE DIRECTO',
          point: review.point,
          approximate: true,
        });
      if (
        beginAdvantage(officials, {
          team: victim.team,
          x: q.x,
          z: q.z,
          now: elapsed,
          attack: attackDirection(victim.team),
          nearbyOpponent: nearby,
          velocity: victim.vel.length(),
          bookable: behind,
          inPenaltyArea: penaltyArea || review.checked,
        })
      ) {
        officialSignal('advantage', 'LEY DE LA VENTAJA', victim.team, 3);
        notify('LEY DE LA VENTAJA', 1.5);
      } else {
        let card = cardForSlide({
          behind,
          relativeSpeed: tackler.vel.clone().sub(victim.vel).length(),
          bodyDistance,
          previousYellows: tackler.yellows,
        });
        if (card === 'yellow' || card === 'second-yellow') {
          tackler.yellows++;
          stats.yellow[tackler.team]++;
          updateCardIndicators();
          recordDecision(officials, 'amarilla', elapsed, {
            team: tackler.team,
            player: tackler.i,
            number: tackler.number,
            name: tackler.name,
          });
        }
        if (card === 'red' || card === 'second-yellow') dismissPlayer(tackler, card);
        sound(850, 0.22);
        if (!paused) {
          setRestart(
            victim.team,
            penaltyArea ? 'PENALTI' : 'TIRO LIBRE DIRECTO',
            review.checked ? review.point.x : q.x,
            review.checked ? review.point.z : q.z,
          );
          if (review.checked && review.initial !== review.penalty)
            notify(review.penalty ? 'VAR · PENALTI SEÑALADO' : 'VAR · PENALTI ANULADO · TIRO LIBRE', 3.5);
          controlled = players[selected];
        }
      }
    } else {
      offside = null;
      restartOrigin = null;
      pendingRestart = null;
      lastTouch = tackler.team;
      tackleCooldown = 1.0;
      if (result === 'robo') {
        owner = tackler;
        observer.recovery(tackler);
        notify('¡ENTRADA LIMPIA!', 0.9);
      } else {
        owner = null;
        lastKicker = tackler;
        kickCooldown = 0.32;
        ballVel.copy(dir).multiplyScalar(4 + 2 * tackler.quality);
        ballVel.y = 0.35;
        notify('¡BALÓN DESVIADO!', 0.8);
      }
      sound(260, 0.08);
    }
  }
  // Physical pressure: defenders can dispossess, so dribbling requires space and sprinting.
  if (owner && !restart && !owner.keeperHolding && tackleCooldown <= 0) {
    let opponents = players
      .filter((q) => q.team !== owner.team && q.i !== 0)
      .sort(
        (a, b) =>
          a.g.position.distanceToSquared(owner.g.position) - b.g.position.distanceToSquared(owner.g.position),
      );
    let defender = opponents[0],
      d = defender ? defender.g.position.distanceTo(owner.g.position) : Infinity;
    if (defender && (defender !== controlled || autoplay.active) && defender.slide <= 0 && d < 1.65) {
      let chance = tackleSuccessChance(
        defender.team === 1 ? config.difficulty : 'Normal',
        owner.vel.length(),
        defender.vel.length(),
        defender.quality,
      );
      if (owner === controlled && keys.f) {
        let facing = new THREE.Vector3(Math.sin(owner.g.rotation.y), 0, Math.cos(owner.g.rotation.y)),
          direction = defender.g.position.clone().sub(owner.g.position).normalize(),
          behind = facing.dot(direction) < 0;
        chance *= shieldStealFactor({ quality: owner.quality, behind });
      }
      if (owner === controlled && owner.feint > 0) {
        let effect = feintStealFactor({ quality: owner.quality, remaining: owner.feint }),
          speedPenalty = Math.min(1, Math.max(0, (owner.vel.length() - 6) / 3));
        chance *= effect + (1 - effect) * speedPenalty;
      }
      chance = Math.min(0.92, chance * (1 + sprintExposure(owner.vel.length(), owner.quality)));
      if (Math.random() < chance) {
        owner = defender;
        observer.recovery(defender);
        restartOrigin = null;
        pendingRestart = null;
        offside = null;
        lastTouch = defender.team;
        defender.actionTime = 0.35;
        defender.decision = 0.2;
        stats.steals[defender.team]++;
        notify(defender.team === 0 ? '¡RECUPERACIÓN!' : '¡ROBA EL RIVAL!', 0.8);
        tackleCooldown = 0.9;
      } else tackleCooldown = 0.58;
    }
  }

  if (owner) {
    ballSpin.set(0, 0, 0);
    let p = owner,
      dir = new THREE.Vector3(Math.sin(p.g.rotation.y), 0, Math.cos(p.g.rotation.y));
    let desired = p.g.position.clone().addScaledVector(dir, 0.65 + sprintExposure(p.vel.length(), p.quality));
    if (p === controlled && p.feint > 0 && p.dribble && p.feintVector)
      desired.addScaledVector(p.feintVector, dribbleFrame(p.dribble, p.feint).ballOffset);
    if (p === controlled && keys.f && p.i !== 0) {
      let threat = players
        .filter((q) => q.team !== p.team)
        .sort(
          (a, b) =>
            a.g.position.distanceToSquared(p.g.position) - b.g.position.distanceToSquared(p.g.position),
        )[0];
      if (threat && threat.g.position.distanceTo(p.g.position) < 4) {
        let away = p.g.position.clone().sub(threat.g.position).setY(0).normalize();
        desired.copy(p.g.position).addScaledVector(away, 0.6);
      }
    }
    if (p.i === 0 && p.keeperHolding) {
      let h1 = keeperHand(p, 0),
        h2 = keeperHand(p, 1);
      ball.position.copy(h1.add(h2).multiplyScalar(0.5));
      p.holdTime += dt;
      if ((p.team === 1 || autoplay.active) && p.holdTime > 1.05) {
        let mates = players.filter((q) => q.team === p.team),
          opps = players.filter((q) => q.team !== p.team),
          outlet = selectKeeperOutlet(p, mates, opps, attackDirection(p.team));
        let target = outlet?.player.g.position || new THREE.Vector3(0, 0, 0),
          power = outlet ? THREE.MathUtils.clamp(Math.sqrt(5.8 * outlet.distance + 16), 12, 20) : 14;
        kick(p, power, 1.0, target, 'pass', 0, null, null, outlet?.player || null);
      }
    } else {
      ball.position.lerp(desired, Math.min(1, dt * 12));
      ball.position.y = BALL_RADIUS;
      let rollX = ball.position.x - frameBall.x,
        rollZ = ball.position.z - frameBall.z,
        rollDistance = Math.hypot(rollX, rollZ);
      if (rollDistance > 1e-5) {
        spinAxis.set(-rollZ / rollDistance, 0, rollX / rollDistance);
        ball.rotateOnWorldAxis(spinAxis, rollDistance / BALL_RADIUS);
      }
    }
    lastTouch = p.team;
    // A keeper can contest a dribbled ball too: the previous system only checked
    // swept contact for free balls, and treated keeper steals like outfield dribbles.
    if (owner === p && !restart && p.i !== 0) {
      let k = players.find((q) => q.i === 0 && q.team !== p.team),
        kp = k?.g.position;
      if (
        k &&
        inKeeperBox(k) &&
        ball.position.x * attackDirection(k.team) < -36 &&
        Math.abs(ball.position.z) < 20.16 &&
        ball.position.y < 0.65
      ) {
        let ground = { x: kp.x, y: BALL_RADIUS, z: kp.z },
          hit = sweptSphere(frameBall, ball.position, ground, 0.93);
        if (hit !== null) {
          owner = k;
          k.keeperHolding = true;
          k.holdTime = 0;
          k.actionTime = 0.35;
          k.keeper.mode = 'block';
          k.keeper.height = 0.35;
          k.vel.multiplyScalar(0.45);
          ballVel.set(0, 0, 0);
          ballSpin.set(0, 0, 0);
          lastTouch = k.team;
          lastKicker = null;
          offside = null;
          restartOrigin = null;
          pendingRestart = null;
          passIntent = null;
          observer.recovery(k);
          stats.steals[k.team]++;
          tackleCooldown = 1.5;
          notify('¡ATRAPA EL PORTERO!', 1);
        }
      }
    }
    if (owner === p && (p.team === 1 || autoplay.active) && !restart && !p.keeperHolding) {
      let ai = p.team === 0 ? homeTacticalAI : tacticalAI;
      p.decision -= dt;
      if (p.decision <= 0) {
        let difficultyFactor =
          config.difficulty === 'Fácil'
            ? 1.35
            : config.difficulty === 'Extremo'
              ? 0.55
              : config.difficulty === 'Difícil'
                ? 0.72
                : 1;
        p.decision =
          ai.config.reactionTime *
          difficultyFactor *
          (1.28 - p.quality * 0.35) *
          (0.85 + Math.random() * 0.3);
        let choice = ai.decide();
        if (
          wall &&
          wallReturnEligible(
            wall,
            ai.context,
            elapsed,
            passLaneClearance(
              p.g.position,
              wall.runner.g.position,
              players.filter((q) => q.team !== p.team),
            ),
          )
        )
          choice = { type: 'pass', receiver: wall.runner, power: 14, lead: 0.8, lift: 0, wallReturn: true };
        if (choice && choice.type !== 'dribble') {
          let ground = choice.type === 'pass' && choice.receiver && !choice.cross && (choice.lift || 0) < 1,
            shortPlan = ground ? shortPassPlan(p.g.position, choice.receiver) : null;
          let power = shortPlan?.power ?? choice.power;
          let dest =
            shortPlan?.target ||
            (choice.receiver
              ? passTarget(choice.receiver, p.g.position, power, Math.min(choice.lead ?? 0.7, 0.35))
              : choice.target);
          let error =
            clampTacticalError(ai.config.errorProbability, config.difficulty) *
            (1.35 - p.quality * 0.45) *
            (choice.type === 'shot'
              ? 1.2 - p.personality.finishing * 0.4
              : 1.2 - p.personality.passing * 0.4);
          if (Math.random() < error)
            dest = { x: dest.x + (Math.random() - 0.5) * 5, z: dest.z + (Math.random() - 0.5) * 5 };
          let target = new THREE.Vector3(
            THREE.MathUtils.clamp(dest.x, -51, 51),
            0,
            THREE.MathUtils.clamp(dest.z, -32, 32),
          );
          if (choice.wallReturn) {
            wall.returned = true;
            wall.expires = elapsed + 2.4;
            wallReturnCount++;
          } else if (choice.type === 'pass' && choice.receiver && !wall)
            wall = startOneTwo(
              p,
              choice.receiver,
              attackDirection(p.team),
              players.filter((q) => q.team !== p.team),
              elapsed,
            );
          kick(
            p,
            power,
            choice.lift || 0,
            target,
            choice.type === 'shot' ? 'shot' : 'pass',
            0,
            choice.cross || null,
            choice.wallReturn ? 'Pared' : choice.strategy || null,
            choice.receiver || null,
          );
        }
      }
    }
  } else {
    let oldX = ball.position.x,
      oldY = ball.position.y,
      oldZ = ball.position.z,
      grounded = ball.position.y <= BALL_RADIUS + 0.001 && ballVel.y <= 0.05;
    if (!grounded) ballVel.y -= BALL_PHYSICS.gravity * dt;
    let physics = ballForces(ballVel, ballSpin, dt, grounded);
    ballVel.set(physics.velocity.x, physics.velocity.y, physics.velocity.z);
    ballSpin.set(physics.spin.x, physics.spin.y, physics.spin.z);
    ball.position.addScaledVector(ballVel, dt);
    // Swept capsule collision catches side, front and glancing impacts with posts and bar.
    let startFrame = { x: oldX, y: oldY, z: oldZ },
      endFrame = { x: ball.position.x, y: ball.position.y, z: ball.position.z },
      frameHit = null;
    for (const side of [-1, 1]) {
      let gx = side * 52.5,
        margin = BALL_RADIUS + 0.06;
      if (Math.max(oldX, ball.position.x) < gx - margin || Math.min(oldX, ball.position.x) > gx + margin)
        continue;
      for (const [a, b] of [
        [
          { x: gx, y: 0, z: -3.66 },
          { x: gx, y: 2.44, z: -3.66 },
        ],
        [
          { x: gx, y: 0, z: 3.66 },
          { x: gx, y: 2.44, z: 3.66 },
        ],
        [
          { x: gx, y: 2.44, z: -3.66 },
          { x: gx, y: 2.44, z: 3.66 },
        ],
      ]) {
        let hit = sweepCapsule(startFrame, endFrame, a, b, BALL_RADIUS + 0.06);
        if (
          hit &&
          ballVel.x * hit.normal.x + ballVel.y * hit.normal.y + ballVel.z * hit.normal.z < -0.01 &&
          (!frameHit || hit.t < frameHit.t)
        )
          frameHit = hit;
      }
    }
    if (frameHit) {
      if (autoplay.active) autoplay.pendingShot = null;
      let bounce = surfaceBounce(ballVel, ballSpin, frameHit.normal, 0.52, 0.14, BALL_RADIUS);
      ball.position.set(
        frameHit.point.x + frameHit.normal.x * 0.003,
        frameHit.point.y + frameHit.normal.y * 0.003,
        frameHit.point.z + frameHit.normal.z * 0.003,
      );
      ballVel.set(bounce.velocity.x, bounce.velocity.y, bounce.velocity.z);
      ballSpin.set(bounce.spin.x, bounce.spin.y, bounce.spin.z);
      notify('¡AL PALO!', 0.7);
    }
    if (ball.position.y < BALL_RADIUS) {
      ball.position.y = BALL_RADIUS;
      if (ballVel.y < -0.65) {
        let bounce = surfaceBounce(
          ballVel,
          ballSpin,
          { x: 0, y: 1, z: 0 },
          BALL_PHYSICS.restitution,
          0.2,
          BALL_RADIUS,
        );
        ballVel.set(bounce.velocity.x, bounce.velocity.y, bounce.velocity.z);
        ballSpin.set(bounce.spin.x, bounce.spin.y, bounce.spin.z);
      } else ballVel.y = 0;
    }
    let angularSpeed = ballSpin.length();
    if (angularSpeed > 0.001) {
      spinAxis.copy(ballSpin).multiplyScalar(1 / angularSpeed);
      ball.rotateOnWorldAxis(spinAxis, angularSpeed * dt);
    }
    // Swept contact detects even fast shots between frames, not only at the endpoint.
    let startPos = { x: oldX, y: oldY, z: oldZ },
      endPos = { x: ball.position.x, y: ball.position.y, z: ball.position.z },
      receiver = null,
      first = Infinity,
      contactPart = null;
    for (const p of players) {
      if (p === lastKicker && kickCooldown > 0) continue;
      let reach = p.i === 0 ? 4 : slidePhase(p.slide) === 'deslizamiento' ? 2 : 0.95;
      if (!sweptNearXZ(startPos, endPos, p.g.position, reach)) continue;
      let hit,
        part = null;
      if (p.i === 0) {
        let c = keeperContact(p, startPos, endPos);
        hit = c?.t ?? null;
        part = c?.part ?? null;
      } else if (slidePhase(p.slide) === 'deslizamiento') {
        let foot = p.g.position
          .clone()
          .addScaledVector(p.slideVector.clone().normalize(), 0.42 + slideExtension(p.slide) * 0.82);
        foot.y = 0.24;
        hit = sweptSphere(startPos, endPos, foot, 0.3 + BALL_RADIUS);
        if (hit !== null) part = 'slide';
      } else {
        let attackingAir =
          (aerial?.team === p.team || cornerAttack?.team === p.team) &&
          (p !== controlled || headerRequest?.player === p);
        hit = sweptContact(
          startPos,
          endPos,
          { x: p.g.position.x, z: p.g.position.z },
          0.95,
          attackingAir ? 2.25 : 1.6,
        );
      }
      if (hit !== null && hit < first) {
        first = hit;
        receiver = p;
        contactPart = part;
      }
    }
    if (receiver) {
      passIntent = null;
      if (autoplay.active && autoplay.pendingShot) {
        let shot = autoplay.pendingShot;
        if (receiver.i === 0 && receiver.team !== shot.team) {
          let prediction = predictGoalkeeperThreat(startPos, ballVel, shot.side * 52.5, ballSpin);
          if (prediction && Math.abs(prediction.z) + BALL_RADIUS < 3.66 && prediction.y + BALL_RADIUS < 2.44)
            autoplay.onTarget[shot.team]++;
        }
        autoplay.pendingShot = null;
      }
      if (observer.pending && receiver.team !== observer.pending.team) observer.pending = null;
      let rx = oldX + (ball.position.x - oldX) * first,
        rz = oldZ + (ball.position.z - oldZ) * first;
      ball.position.y = oldY + (ball.position.y - oldY) * first;
      ball.position.x = rx;
      ball.position.z = rz;
      if (restartOrigin && restartOrigin.kicker === receiver) {
        setRestart(1 - receiver.team, 'TIRO LIBRE INDIRECTO', receiver.g.position.x, receiver.g.position.z);
      } else if (offside && offside.team === receiver.team && offside.candidates.has(receiver)) {
        setRestart(1 - receiver.team, 'FUERA DE JUEGO', receiver.g.position.x, receiver.g.position.z);
      } else if (contactPart === 'slide') {
        let normal = receiver.slideVector.clone().normalize();
        ballVel.reflect(normal).multiplyScalar(0.55);
        ballVel.y = Math.max(0.3, ballVel.y * 0.5);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.32;
        offside = null;
        restartOrigin = null;
        receiver.slideResolved = true;
        notify('¡BLOQUEO!', 0.8);
      } else if (receiver.i === 0) {
        let speed = ballVel.length(),
          pressure = players.filter(
            (q) => q.team !== receiver.team && q.i !== 0 && q.g.position.distanceTo(receiver.g.position) < 4,
          ).length,
          handling = keeperHandling({
            speed,
            quality: receiver.quality,
            height: ball.position.y,
            pressure,
            balance: Math.min(1, receiver.vel.length() / 8),
            part: contactPart,
            elite: config.difficulty === 'Extremo',
          }),
          caught =
            contactPart === 'hand' &&
            inKeeperBox(receiver) &&
            !handling.punch &&
            Math.random() < handling.catchChance;
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.45;
        offside = null;
        restartOrigin = null;
        cornerAttack = null;
        if (caught) {
          owner = receiver;
          if (receiver.team === 0) {
            selected = players.indexOf(receiver);
            controlled = receiver;
          }
          receiver.keeperHolding = true;
          receiver.holdTime = 0;
          ballVel.set(0, 0, 0);
          ballSpin.set(0, 0, 0);
          tackleCooldown = 1.5;
          notify('¡ATRAPA EL PORTERO!', 0.8);
        } else {
          let side = attackDirection(receiver.team);
          ballVel.x =
            side * Math.max(handling.punch ? 9 : 3, Math.abs(ballVel.x) * (handling.punch ? 0.65 : 0.4));
          ballVel.z = (ball.position.z - receiver.g.position.z) * 2 + ballVel.z * 0.35;
          ballVel.y = Math.max(handling.punch ? 3 : 0.8, Math.abs(ballVel.y) * 0.3);
          ballSpin.multiplyScalar(0.45);
          if (handling.punch) receiver.keeper.punch = 0.35;
          notify(
            handling.punch
              ? '¡DESPEJE DE PUÑOS!'
              : contactPart === 'hand'
                ? '¡DESPEJE DEL PORTERO!'
                : '¡BLOQUEA EL PORTERO!',
            0.8,
          );
        }
      } else if (
        receiver === controlled &&
        receiver.i !== 0 &&
        headerRequest?.player === receiver &&
        headerRequest.style === 'chilena' &&
        ball.position.y >= 0.75 &&
        ball.position.y <= 2.25 &&
        (aerial?.team === receiver.team || cornerAttack?.team === receiver.team)
      ) {
        let aim = headerRequest.aim,
          dir =
            Math.hypot(aim.x, aim.z) > 0.1
              ? new THREE.Vector3(aim.x, 0, aim.z)
              : new THREE.Vector3(
                  attackDirection(receiver.team) * 52 - receiver.g.position.x,
                  0,
                  -receiver.g.position.z,
                );
        dir.normalize();
        let pressure = players.filter(
          (q) => q.team !== receiver.team && q.g.position.distanceTo(receiver.g.position) < 2,
        ).length;
        let error = (Math.random() - 0.5) * (0.38 + pressure * 0.12);
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), error);
        ballVel.set(dir.x * 19, 1.4, dir.z * 19);
        ballSpin.set(0, 0, 0);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.45;
        receiver.actionTime = 0.8;
        receiver.finishStyle = 'chilena';
        offside = null;
        restartOrigin = null;
        cornerAttack = null;
        aerial = null;
        headerRequest = null;
        stats.shots[receiver.team]++;
        observer.shot(receiver);
        notify('¡CHILENA!', 1);
        sound(220, 0.1);
      } else if (
        receiver === controlled &&
        receiver.i !== 0 &&
        headerRequest?.player === receiver &&
        headerRequest.style === 'normal' &&
        ball.position.y < 1.35 &&
        (aerial?.team === receiver.team || cornerAttack?.team === receiver.team)
      ) {
        let aim = headerRequest.aim,
          dir =
            Math.hypot(aim.x, aim.z) > 0.1
              ? new THREE.Vector3(aim.x, 0, aim.z)
              : new THREE.Vector3(
                  attackDirection(receiver.team) * 52 - receiver.g.position.x,
                  0,
                  -receiver.g.position.z,
                );
        dir.normalize();
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.22);
        ballVel.set(dir.x * 19, 1.2, dir.z * 19);
        ballSpin.set(0, 0, 0);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.35;
        receiver.actionTime = 0.35;
        receiver.finishStyle = 'volea';
        offside = null;
        restartOrigin = null;
        cornerAttack = null;
        aerial = null;
        headerRequest = null;
        stats.shots[receiver.team]++;
        observer.shot(receiver);
        notify('¡REMATE DE PRIMERA!', 1);
        sound(220, 0.1);
      } else if (
        receiver.i !== 0 &&
        ball.position.y >= 1.35 &&
        ball.position.y <= 2.25 &&
        (aerial?.team === receiver.team || cornerAttack?.team === receiver.team) &&
        (receiver !== controlled || headerRequest?.player === receiver)
      ) {
        // Header is resolved only on swept contact, with directional error and pressure.
        let opponents = players.filter((q) => q.team !== receiver.team),
          pressure = opponents.filter(
            (q) =>
              Math.hypot(q.g.position.x - receiver.g.position.x, q.g.position.z - receiver.g.position.z) < 2,
          ).length,
          aim = receiver === controlled && headerRequest ? headerRequest.aim : null;
        let direction =
          aim && Math.hypot(aim.x, aim.z) > 0.1
            ? new THREE.Vector3(aim.x, 0, aim.z)
            : new THREE.Vector3(
                attackDirection(receiver.team) * 52 - receiver.g.position.x,
                0,
                -receiver.g.position.z,
              );
        direction.normalize();
        let chance = THREE.MathUtils.clamp(
            0.78 + (receiver.quality - 0.75) * 0.3 - pressure * 0.08,
            0.4,
            0.92,
          ),
          error =
            Math.random() < chance
              ? (Math.random() - 0.5) * 0.16
              : (Math.random() < 0.5 ? -1 : 1) * (0.32 + Math.random() * 0.25);
        direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), error);
        let speed = 12 + receiver.quality * 5;
        ballVel.set(direction.x * speed, -0.5, direction.z * speed);
        ballSpin.set(0, 0, 0);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.35;
        receiver.actionTime = 0.35;
        receiver.finishStyle = 'cabeza';
        offside = null;
        restartOrigin = null;
        cornerAttack = null;
        aerial = null;
        headerRequest = null;
        stats.shots[receiver.team]++;
        observer.shot(receiver);
        if (autoplay.active)
          autoplay.pendingShot = { team: receiver.team, side: attackDirection(receiver.team) };
        notify('¡REMATE DE CABEZA!', 0.9);
        sound(220, 0.1);
      } else if (
        cornerAttack &&
        receiver.team === cornerAttack.team &&
        receiver.i !== 0 &&
        receiver !== controlled
      ) {
        // First-time finish: redirect a cross towards goal, with a simple header when high.
        let target = new THREE.Vector3(
          cornerAttack.goalX,
          0,
          THREE.MathUtils.clamp(receiver.g.position.z * 0.12, -2, 2),
        );
        let dir = target.sub(receiver.g.position);
        dir.y = 0;
        dir.normalize();
        let isHeader = ball.position.y > 0.9;
        ballVel.set(dir.x * (isHeader ? 13 : 17), isHeader ? -0.4 : 1.2, dir.z * (isHeader ? 13 : 17));
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.35;
        restartOrigin = null;
        offside = null;
        stats.shots[receiver.team]++;
        if (autoplay.active)
          autoplay.pendingShot = { team: receiver.team, side: attackDirection(receiver.team) };
        cornerAttack = null;
        notify(isHeader ? '¡REMATE DE CABEZA!' : '¡REMATE!', 0.9);
        sound(220, 0.1);
      } else if (
        receiver !== controlled &&
        receiver.i >= 8 &&
        (() => {
          let own = receiver.g.position,
            goalX = attackDirection(receiver.team) * 52,
            distanceToGoal = Math.hypot(goalX - own.x, own.z),
            opps = players.filter((q) => q.team !== receiver.team),
            pressure = Math.min(30, ...opps.map((q) => q.g.position.distanceTo(own))),
            betterTeammate = players.some(
              (q) =>
                q.team === receiver.team &&
                q.i !== 0 &&
                q !== receiver &&
                Math.hypot(goalX - q.g.position.x, q.g.position.z) < distanceToGoal - 6 &&
                q.g.position.distanceTo(own) < 14 &&
                passLaneClearance(own, q.g.position, opps) > 2,
            );
          let f = finishAssessment({
            distanceToGoal,
            height: ball.position.y,
            speed: ballVel.length(),
            quality: receiver.quality,
            pressure,
            betterTeammate,
          });
          receiver.finishStyle = f.style;
          return f.attempt && Math.random() < f.chance;
        })()
      ) {
        let defenders = players.filter((q) => q.team !== receiver.team),
          goalZ = selectGoalTarget(receiver.g.position, attackDirection(receiver.team), defenders).target.z;
        goalZ += (Math.random() - 0.5) * (1 - receiver.quality) * 2;
        let dir = new THREE.Vector3(
          attackDirection(receiver.team) * 52 - receiver.g.position.x,
          0,
          goalZ - receiver.g.position.z,
        ).normalize();
        let high = receiver.finishStyle === 'cabeza',
          volley = receiver.finishStyle === 'volea',
          power = high ? 14 : volley ? 20 : 19;
        ballVel.set(dir.x * power, high ? 0.5 : volley ? 1.7 : 1.0, dir.z * power);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.35;
        receiver.actionTime = 0.35;
        cornerAttack = null;
        offside = null;
        restartOrigin = null;
        stats.shots[receiver.team]++;
        if (autoplay.active)
          autoplay.pendingShot = { team: receiver.team, side: attackDirection(receiver.team) };
        notify(high ? '¡REMATE DE CABEZA!' : volley ? '¡VOLEA!' : '¡REMATE DE PRIMERA!', 0.8);
      } else if (
        receiver.i !== 0 &&
        Math.random() >
          fieldControlChance(ballVel.length(), ball.position.y, receiver.quality, {
            runningSpeed: receiver.vel.length(),
            opponentDistance: Math.min(
              10,
              ...players
                .filter((q) => q.team !== receiver.team)
                .map((q) => q.g.position.distanceTo(receiver.g.position)),
            ),
            stamina: receiver.stamina,
            alignment:
              receiver.vel.length() > 0.5
                ? receiver.vel.clone().normalize().dot(ballVel.clone().setY(0).normalize())
                : 1,
          })
      ) {
        let normal = new THREE.Vector3(rx - receiver.g.position.x, 0, rz - receiver.g.position.z);
        if (normal.lengthSq() < 0.001) normal.set(-ballVel.x, 0, -ballVel.z);
        normal.normalize();
        let rebound = surfaceBounce(ballVel, ballSpin, normal, 0.28, 0.3, BALL_RADIUS);
        ballVel.set(rebound.velocity.x, rebound.velocity.y, rebound.velocity.z);
        ballVel.y = Math.max(ballVel.y, 0);
        ballSpin.set(rebound.spin.x, rebound.spin.y, rebound.spin.z);
        lastTouch = receiver.team;
        lastKicker = receiver;
        kickCooldown = 0.22;
        restartOrigin = null;
        offside = null;
      } else {
        let incoming = lastKicker,
          firstChoice = null;
        if (
          config.difficulty === 'Extremo' &&
          (receiver.team === 1 || autoplay.active) &&
          incoming &&
          incoming.team === receiver.team &&
          receiver !== incoming &&
          receiver !== controlled &&
          ball.position.y < 0.5 &&
          ballVel.length() < 18 &&
          Math.hypot(attackDirection(receiver.team) * 52 - receiver.g.position.x, receiver.g.position.z) > 23
        ) {
          let opponents = players.filter((q) => q.team !== receiver.team),
            forbidden = offsideCandidates(
              receiver.team,
              attackDirection(receiver.team),
              ball.position.x,
              receiver,
              players,
            );
          firstChoice = firstTouchOutlet({
            receiver,
            passer: incoming,
            teammates: players.filter((q) => q.team === receiver.team),
            opponents,
            attack: attackDirection(receiver.team),
            forbidden,
          });
          if (firstChoice && Math.random() > 0.7 + (receiver.quality - 0.75) * 0.25) firstChoice = null;
        }
        if (receiver.team !== lastTouch) observer.recovery(receiver);
        receiver.controlTime = 0.25 + (1 - receiver.quality) * 0.22;
        if (config.difficulty === 'Extremo' && (receiver.team === 1 || autoplay.active))
          receiver.decision = Math.min(receiver.decision, 0.18);
        owner = receiver;
        cornerAttack = null;
        lastTouch = receiver.team;
        restartOrigin = null;
        offside = null;
        if (firstChoice) {
          observer.update({
            players,
            owner: receiver,
            dt: 0,
            now: elapsed,
            attack: attackDirection,
            restart: null,
          });
          let pass = shortPassPlan(receiver.g.position, firstChoice.player),
            aim = new THREE.Vector3(pass.target.x, 0, pass.target.z);
          stats.firstTouch[receiver.team]++;
          kick(receiver, pass.power, 0, aim, 'pass', 0, null, 'Pase de primera', firstChoice.player);
        } else {
          ballVel.set(0, 0, 0);
          if (receiver.team === 0) {
            selected = players.indexOf(receiver);
            controlled = receiver;
          }
        }
      }
    }
  }
  if (owner && owner.team === 0 && owner !== controlled) {
    selected = players.indexOf(owner);
    controlled = owner;
  }
  if (!autoplay.active && !restart && owner === controlled && release && controlled.slide <= 0) {
    let dir = new THREE.Vector3(release.aimX, 0, release.aimZ);
    if (dir.lengthSq()) dir.normalize();
    else dir.set(Math.sin(controlled.g.rotation.y), 0, Math.cos(controlled.g.rotation.y));
    if (dir.lengthSq() < 0.01) dir.set(attackDirection(0), 0, 0);
    let key = release.key,
      charge = release.seconds;
    if (key === 'x' || key === ' ') {
      let mates = players
        .filter((p) => p.team === 0 && p !== controlled)
        .map((p) => ({ x: p.g.position.x + p.vel.x * 0.18, z: p.g.position.z + p.vel.z * 0.18, player: p }));
      let aim = assistedPassDirection(
        { x: controlled.g.position.x, z: controlled.g.position.z },
        { x: dir.x, z: dir.z },
        mates,
        manualPassRange(charge),
        0.95,
      );
      if (!aim.assisted && !release.aimX && !release.aimZ) {
        let near = mates
          .filter(
            (q) =>
              Math.hypot(q.x - controlled.g.position.x, q.z - controlled.g.position.z) > 2 &&
              Math.hypot(q.x - controlled.g.position.x, q.z - controlled.g.position.z) <=
                manualPassRange(charge),
          )
          .sort(
            (a, b) =>
              Math.hypot(a.x - controlled.g.position.x, a.z - controlled.g.position.z) -
              Math.hypot(b.x - controlled.g.position.x, b.z - controlled.g.position.z),
          )[0];
        if (near) {
          let x = near.x - controlled.g.position.x,
            z = near.z - controlled.g.position.z,
            distance = Math.hypot(x, z);
          aim = { x: x / distance, z: z / distance, distance, assisted: true, teammate: near };
        }
      }
      let speed = manualGroundPassSpeed(aim.distance || 0, charge, aim.assisted),
        angle =
          (Math.random() * 2 - 1) * passAngularError(controlled.quality, controlled.stamina, charge) * 0.65,
        passDirection = new THREE.Vector3(aim.x, 0, aim.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      let travel = Math.max(1, (aim.assisted ? aim.distance : 16) - 0.65),
        target = controlled.g.position.clone().addScaledVector(passDirection, travel + 0.65);
      kick(controlled, speed, 0, target, 'pass', 0, null, null, aim.teammate?.player || null);
      notify('PASE', 0.5);
    } else if (key === 'v') {
      let c = controlled,
        wide = Math.abs(c.g.position.z) > 14 && c.g.position.x * attackDirection(0) > 10,
        aim = { x: dir.x, z: dir.z },
        cross = wide
          ? selectCross({
              carrier: c,
              teammates: players.filter((p) => p.team === 0),
              opponents: players.filter((p) => p.team === 1),
              attack: attackDirection(0),
              aim,
            })
          : null;
      if (cross) {
        let scale = 0.7 + 0.55 * chargeFraction(charge),
          target = new THREE.Vector3(cross.target.x, 0, cross.target.z),
          power = THREE.MathUtils.clamp(cross.power * scale, 7, 27),
          trajectory = highCrossTrajectory(Math.max(1, cross.d - 0.65), power, charge);
        kick(c, power, trajectory.lift, target, 'pass', release.spin * 22, trajectory, null, cross.receiver);
        notify('CENTRO ' + cross.style.toUpperCase(), 0.7);
      } else {
        let mates = players
          .filter((p) => p.team === 0 && p !== c && p.i !== 0)
          .map((p) => ({
            x: p.g.position.x + p.vel.x * 0.18,
            z: p.g.position.z + p.vel.z * 0.18,
            player: p,
          }));
        let guide = assistedPassDirection({ x: c.g.position.x, z: c.g.position.z }, aim, mates, 42, 0.8),
          power = chargedSpeed(13, 24, charge),
          travel = Math.max(1, (guide.assisted ? guide.distance : 20) - 0.65),
          trajectory = wide
            ? highCrossTrajectory(travel, power, charge)
            : chargedKickTrajectory(travel, power, charge);
        let target = c.g.position
          .clone()
          .addScaledVector(new THREE.Vector3(guide.x, 0, guide.z), travel + 0.65);
        kick(
          c,
          power,
          trajectory.lift,
          target,
          'pass',
          release.spin * 22,
          wide || charge > 0.25 ? trajectory : null,
          null,
          guide.teammate?.player || null,
        );
      }
    } else if (key === 'c' || key === 'b') {
      let shot = shotParameters(key, charge, controlled.quality),
        goalDir = new THREE.Vector3(
          attackDirection(0) * 52.5 - controlled.g.position.x,
          0,
          -controlled.g.position.z,
        ),
        distance = goalDir.length();
      if (distance < 32 && goalDir.lengthSq() > 0.1) {
        goalDir.normalize();
        if (dir.dot(goalDir) > 0.86) dir.lerp(goalDir, 0.35).normalize();
      }
      let angle = (Math.random() * 2 - 1) * shot.angularError * (distance < 32 ? 0.75 : 1);
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      let forward = dir.x * attackDirection(0),
        lineDistance =
          forward > 0.12 ? (attackDirection(0) * 52.5 - controlled.g.position.x) / dir.x - 0.65 : 20;
      let trajectory = chargedKickTrajectory(Math.max(1, lineDistance), shot.power, charge);
      kick(
        controlled,
        shot.power,
        trajectory.lift,
        controlled.g.position.clone().add(dir),
        'shot',
        release.spin * 35,
      );
    }
  } else if (
    !restart &&
    (just.x || just[' '] || just.c) &&
    owner &&
    owner.team === 1 &&
    tackleCooldown <= 0 &&
    controlled.slide <= 0 &&
    controlled.g.position.distanceTo(owner.g.position) < 1.65 &&
    controlled.g.position.distanceTo(ball.position) < 1.5
  ) {
    let chance = tackleSuccessChance(
      'Normal',
      owner.vel.length(),
      controlled.vel.length(),
      controlled.quality,
    );
    tackleCooldown = 0.9;
    controlled.actionTime = 0.25;
    if (Math.random() < chance) {
      owner = controlled;
      observer.recovery(controlled);
      restartOrigin = null;
      pendingRestart = null;
      offside = null;
      lastTouch = 0;
      kickCooldown = 0.3;
      notify('¡ROBO!', 0.7);
    } else notify('¡INTENTO FALLIDO!', 0.6);
  }
  // The entire ball must cross the line. Award possession according to the last touch.
  if (!restart && Math.abs(ball.position.x) > 52.5 + BALL_RADIUS) {
    const side = Math.sign(ball.position.x);
    let outcome = goalLineOutcome(side, lastTouch, halfSign, ball.position.z, ball.position.y),
      original = outcome,
      varCorrection = null,
      crossing = goalLineCrossing(frameBall, ball.position, side, BALL_RADIUS);
    if (
      config.varEnabled &&
      crossing &&
      (outcome.type === 'goal' || (Math.abs(crossing.z) < 4.4 && crossing.y < 3))
    ) {
      let checked = goalLineOutcome(side, lastTouch, halfSign, crossing.z, crossing.y);
      recordDecision(officials, 'var_linea', elapsed, {
        original: outcome.type,
        result: checked.type,
        point: crossing,
      });
      if (checked.type !== outcome.type) {
        outcome = checked;
        varCorrection = checked.type === 'goal' ? 'VAR · GOL CONCEDIDO' : 'VAR · GOL ANULADO';
      } else if (checked.type === 'goal') varCorrection = 'VAR · GOL CONFIRMADO';
    }
    if (outcome.type === 'goal' && restartOrigin) {
      outcome = directRestartGoal(restartOrigin.type, restartOrigin.team, outcome.team);
      if (outcome.type !== 'goal') varCorrection = null;
    }
    if (outcome.type === 'goal') {
      let team = outcome.team;
      if (autoplay.active && autoplay.pendingShot?.team === team) autoplay.onTarget[team]++;
      if (autoplay.active) autoplay.pendingShot = null;
      recordDecision(officials, 'gol', elapsed, { team });
      officialSignal('point', varCorrection || 'GOL', team, 3);
      sound(850, 0.25);
      score[team]++;
      $('#score').textContent = score[0] + ' - ' + score[1];
      drawArenaScreen(score[0], score[1]);
      notify('¡GOOOOL!', 2);
      let scorer = lastKicker
        ? {
            name: lastKicker.name,
            number: lastKicker.number,
            team: lastKicker.team,
            own: lastKicker.team !== team,
          }
        : null;
      goalHistory.push({ team, scorer, minute: $('#clock').textContent });
      if (presentationEnabled && !autoplay.active) {
        captureReplay(true);
        openPresentation('goal', {
          team,
          scorer,
          player: lastKicker && lastKicker.team === team ? lastKicker : null,
          frames: replayBuffer.frames.slice(),
          endSnapshot: takeSnapshot(),
        });
        just = {};
        return;
      }
      resetPositions(1 - team);
    } else if (outcome.type === 'corner') {
      let spot = cornerPlacement(side, Math.sign(ball.position.z || 1));
      setRestart(outcome.team, 'CÓRNER', spot.x, spot.z);
    } else setRestart(outcome.team, 'SAQUE DE PUERTA', side * 47.5, 0);
    if (varCorrection && outcome.type !== 'goal') officialSignal('point', varCorrection, outcome.team, 4);
  }
  if (!restart && Math.abs(ball.position.z) > 34 + BALL_RADIUS) {
    setRestart(
      1 - lastTouch,
      'SAQUE DE BANDA',
      THREE.MathUtils.clamp(ball.position.x, -52, 52),
      Math.sign(ball.position.z) * 34,
    );
  }
  if (restart) {
    let r = restart,
      p = r.player;
    r.setupElapsed += dt;
    let isThrow = r.type === 'SAQUE DE BANDA',
      isCorner = r.type === 'CÓRNER',
      isKickoff = r.type === 'SAQUE INICIAL',
      isGoalKick = r.type === 'SAQUE DE PUERTA',
      isPenalty = r.type === 'PENALTI',
      sideline = Math.sign(r.z || 1);
    if (
      (isGoalKick || isCorner || r.manualFree) &&
      r.team === 0 &&
      !autoplay.active &&
      release &&
      (['x', ' ', 'v'].includes(release.key) || (r.manualFree && ['c', 'b'].includes(release.key)))
    ) {
      r.queuedRelease = release;
      if (r.time > 0)
        notify(
          isCorner
            ? 'CÓRNER PREPARADO · ESPERANDO COLOCACIÓN'
            : r.manualFree
              ? 'FALTA PREPARADA · ESPERANDO COLOCACIÓN'
              : 'SAQUE PREPARADO · ESPERANDO AL PORTERO',
          1.5,
        );
    }
    if (isPenalty) {
      let side = attackDirection(r.team),
        keeper = players.find((q) => q.team !== r.team && q.i === 0),
        pc = penaltyContext,
        manual = r.team === 0 && !autoplay.active;
      p.g.position.set(r.x - side * 1.0, 0, side * 1.05);
      p.g.rotation.y = Math.atan2(side, -side * 0.05);
      p.vel.set(0, 0, 0);
      keeper.g.position.x = side * 52.15;
      if (pc?.manualKeeper) {
        let k = keeper.keeper,
          horizontal = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        if (k.dive > 0)
          keeper.g.position.z = THREE.MathUtils.clamp(
            keeper.g.position.z + (k.targetZ - keeper.g.position.z) * Math.min(1, dt * 6),
            -3.35,
            3.35,
          );
        else if (k.recover <= 0)
          keeper.g.position.z = THREE.MathUtils.clamp(
            keeper.g.position.z + horizontal * side * 4 * dt,
            -3.35,
            3.35,
          );
      } else keeper.g.position.z = 0;
      keeper.g.rotation.y = Math.atan2(-side, 0);
      keeper.vel.set(0, 0, 0);
      let others = players.filter((q) => q !== p && q !== keeper);
      others.forEach((q, i) => {
        q.g.position.set(side * (i % 2 ? 28.5 : 31.5), 0, (Math.floor(i / 2) - 4.5) * 5.6);
        q.vel.set(0, 0, 0);
      });
      owner = p;
      ball.position.set(r.x, BALL_RADIUS, 0);
      ballVel.set(0, 0, 0);
      r.time = Math.max(0, r.time - dt);
      if (r.time <= 0 && !r.announced) {
        notify(manual ? 'PENALTI · ←/→ APUNTA · C TIRA' : 'PENALTI EN CONTRA · Q IZQUIERDA / P DERECHA', 4);
        sound(850, 0.18);
        r.announced = true;
      }
      if (manual && release && ['c', 'b'].includes(release.key)) r.queuedPenalty = release;
      let penaltyRelease = r.queuedPenalty,
        valid = manual && penaltyRelease;
      if (r.time <= 0 && (valid || !manual)) {
        let aimZ = manual ? pc.aim : (Math.random() - 0.5) * 5,
          charge = manual ? penaltyRelease.seconds : 0.5,
          target = new THREE.Vector3(side * 52.5, 0, aimZ),
          shot = shotParameters(manual ? penaltyRelease.key : 'c', charge, p.quality),
          trajectory = chargedKickTrajectory(11, shot.power, charge);
        recordDecision(officials, 'penalti_lanzado', elapsed, { team: r.team, kicker: p.i, aimZ });
        clockState.penaltyInFlight = true;
        restart = null;
        pc.phase = 'flight';
        pc.flightTime = 0;
        p.g.position.set(r.x - side * 0.3, 0, 0);
        kick(p, shot.power, trajectory.lift, target, 'shot');
        ball.position.set(r.x, BALL_RADIUS, 0);
        kickCooldown = 0.55;
        notify('¡PENALTI LANZADO!', 1);
      }
    } else {
      // Players run into their positions instead of teleporting. Wait for the taker
      // and most of the shape, with a maximum setup time so play cannot get stuck.
      if (isKickoff) {
        let spot = new THREE.Vector3(-attackDirection(r.team) * 0.7, 0, 0),
          delta = spot.clone().sub(p.g.position),
          distance = delta.length();
        if (distance > 0.03) {
          delta.normalize();
          p.g.position.addScaledVector(delta, Math.min(distance, 8 * speedFactor(p.stamina) * dt));
          p.g.rotation.y = advanceHeading(p.g.rotation.y, Math.atan2(delta.x, delta.z), dt);
          p.phase = advanceStride(p.phase, 7, dt);
          let swing = Math.sin(p.phase) * 0.6;
          p.legs[0].rotation.x = swing;
          p.legs[1].rotation.x = -swing;
        } else p.g.rotation.y = Math.atan2(attackDirection(p.team), 0);
        p.vel.set(0, 0, 0);
        if (!r.readyLocked && kickoffReady(players, r.team, p, attackDirection) && r.setupElapsed >= 0.7)
          r.readyLocked = true;
        r.time = r.readyLocked ? 0 : 0.01;
      } else if (isCorner) {
        let spot = new THREE.Vector3(r.x + Math.sign(r.x) * 0.75, 0, r.z + sideline * 0.75);
        let delta = spot.clone().sub(p.g.position);
        delta.y = 0;
        let distance = delta.length();
        if (distance > 0.08) {
          let step = Math.min(distance, 9 * speedFactor(p.stamina) * dt);
          delta.normalize();
          p.g.position.addScaledVector(delta, step);
          p.g.rotation.y = Math.atan2(delta.x, delta.z);
          p.phase += dt * 18;
          let swing = Math.sin(p.phase) * 0.65;
          p.legs[0].rotation.x = swing;
          p.legs[1].rotation.x = -swing;
          p.arms[0].rotation.x = -swing * 0.7;
          p.arms[1].rotation.x = swing * 0.7;
        } else {
          p.g.position.copy(spot);
          p.g.rotation.y = Math.atan2(-Math.sign(r.x), -sideline);
        }
        p.vel.set(0, 0, 0);
        let readyCount = 0,
          forwardTotal = 0,
          forwardReady = 0;
        for (const [player, target] of r.positions) {
          let arrived = player.g.position.distanceTo(target) < 2.0;
          if (arrived) readyCount++;
          if (player.team === r.team && Math.abs(target.x) >= 36 && Math.abs(target.z) <= 20.16) {
            forwardTotal++;
            if (arrived) forwardReady++;
          }
        }
        let teamReady = readyCount >= Math.ceil(r.positions.size * 0.7) && forwardReady === forwardTotal;
        r.time =
          distance < 0.4 && r.setupElapsed >= 1.5 && (teamReady || r.setupElapsed >= 9)
            ? 0
            : Math.max(0.01, 9 - r.setupElapsed);
      } else {
        let destination = new THREE.Vector3(r.x, 0, isThrow ? r.z + sideline * 0.3 : r.z),
          delta = destination.clone().sub(p.g.position),
          distance = delta.length();
        if (distance > 0.08) {
          delta.normalize();
          p.g.position.addScaledVector(delta, Math.min(distance, 8 * speedFactor(p.stamina) * dt));
          p.g.rotation.y = advanceHeading(p.g.rotation.y, Math.atan2(delta.x, delta.z), dt);
          p.phase += dt * 13;
          let swing = Math.sin(p.phase) * 0.55;
          p.legs[0].rotation.x = swing;
          p.legs[1].rotation.x = -swing;
          p.arms[0].rotation.x = -swing * 0.7;
          p.arms[1].rotation.x = swing * 0.7;
        } else {
          r.time -= dt;
          p.g.rotation.y = isThrow
            ? sideline > 0
              ? Math.PI
              : 0
            : Math.atan2(attackDirection(p.team), r.z > 0 ? -0.8 : 0.8);
        }
        p.vel.set(0, 0, 0);
      }
      owner = p;
      ballVel.set(0, 0, 0);
      if (isThrow) {
        let phase = THREE.MathUtils.clamp(1 - r.time / 1.3, 0, 1),
          lift = THREE.MathUtils.smoothstep(phase, 0.1, 0.9);
        p.arms[0].rotation.x = -Math.PI * 0.87 * lift;
        p.arms[1].rotation.x = -Math.PI * 0.87 * lift;
        // Stylised scoop from the feet, followed by holding the ball above and slightly behind the head.
        ball.position.set(r.x, THREE.MathUtils.lerp(BALL_RADIUS, 2.23, lift), r.z + sideline * 0.12 * lift);
      } else ball.position.set(r.x, BALL_RADIUS, r.z);
      // Enforce the required clearance before allowing the restart. For corners the
      // 10.15 m from the flag conservatively includes the 1 m corner arc.
      const exclusion = isThrow ? 2 : isCorner ? 10.15 : 9.15;
      const centre = isCorner
        ? new THREE.Vector3(Math.sign(r.x) * 52.5, 0, Math.sign(r.z) * 34)
        : new THREE.Vector3(r.x, 0, r.z);
      for (const opponent of players) {
        if (opponent.team === p.team) continue;
        if (
          isGoalKick &&
          opponent.g.position.x * Math.sign(r.x) > 36 &&
          Math.abs(opponent.g.position.z) < 20.16
        ) {
          let side = Math.sign(r.x),
            q = opponent.g.position,
            dx = Math.abs(q.x - side * 35.9),
            dz = 20.3 - Math.abs(q.z),
            dest =
              dx < dz
                ? new THREE.Vector3(side * 35.9, 0, q.z)
                : new THREE.Vector3(q.x, 0, (Math.sign(q.z) || 1) * 20.3);
          let move = dest.sub(q);
          move.y = 0;
          let length = move.length();
          if (length > 0.001)
            q.addScaledVector(move, Math.min(1, (9 * speedFactor(opponent.stamina) * dt) / length));
          continue;
        }
        let offset = opponent.g.position.clone().sub(centre);
        offset.y = 0;
        let d = offset.length();
        if (d < exclusion) {
          if (d < 0.01) offset.set(-Math.sign(centre.x || 1), 0, -Math.sign(centre.z || 1));
          offset.normalize();
          let target = isKickoff ? r.positions.get(opponent) : null,
            next = target
              ? new THREE.Vector3(target.x, 0, target.z)
              : centre.clone().addScaledVector(offset, exclusion + 0.05);
          next.x = THREE.MathUtils.clamp(next.x, -51.8, 51.8);
          next.z = THREE.MathUtils.clamp(next.z, -33.4, 33.4);
          if (next.distanceTo(centre) < exclusion) {
            offset.set(-Math.sign(centre.x || 1), 0, -Math.sign(centre.z || 1)).normalize();
            next.copy(centre).addScaledVector(offset, exclusion + 0.1);
          }
          let step = next.clone().sub(opponent.g.position);
          step.y = 0;
          let length = step.length();
          if (length > 0.001)
            opponent.g.position.addScaledVector(
              step,
              Math.min(1, (9 * speedFactor(opponent.stamina) * dt) / length),
            );
        }
      }
      if (
        r.manualFree &&
        r.freeWall &&
        r.setupElapsed < 8 &&
        [...r.freeWall].some(([q, t]) => q.g.position.distanceTo(t) > 0.8)
      )
        r.time = Math.max(0.01, r.time);
      if (
        isGoalKick &&
        r.time <= 0 &&
        players.some(
          (q) =>
            q.team !== r.team && q.g.position.x * Math.sign(r.x) > 36 && Math.abs(q.g.position.z) < 20.16,
        )
      )
        r.time = 0.01;
      if (isKickoff && r.time <= 0 && !kickoffReady(players, r.team, p, attackDirection)) r.time = 0.01;
      if (isCorner && r.time <= 0) {
        if (players.some((q) => q.team !== p.team && q.g.position.distanceTo(centre) < exclusion - 0.05))
          r.time = 0.01;
        else r.settled = true;
      }
      if (r.time <= 0) {
        if (r.team === 0 && !autoplay.active && !r.announced) {
          notify(
            isCorner
              ? 'CÓRNER · FLECHAS/WASD APUNTA · X RASO · V ALTO'
              : isKickoff
                ? 'SAQUE INICIAL · MANTÉN X Y SUELTA'
                : r.type + ' · X PASE RASO / V PASE ALTO',
            3,
          );
          r.announced = true;
        }
        let kickRelease = isGoalKick || isCorner || r.manualFree ? r.queuedRelease || null : release;
        let triggered = autoplay.active || r.team === 1 || (r.team === 0 && kickRelease);
        if (triggered) {
          if (isGoalKick)
            lastGoalKick = {
              team: r.team,
              taker: p.i,
              side: Math.sign(r.x),
              ball: ball.position.toArray(),
              opponents: players
                .filter((q) => q.team !== r.team)
                .map((q) => ({ x: q.g.position.x, z: q.g.position.z })),
            };
          if (isKickoff)
            lastKickoff = {
              team: r.team,
              taker: r.player.i,
              ready: kickoffReady(players, r.team, r.player, attackDirection),
              ball: ball.position.toArray(),
              opponents: players
                .filter((q) => q.team !== r.team)
                .map((q) => ({ x: q.g.position.x, z: q.g.position.z })),
              players: players.map((q) => ({
                team: q.team,
                i: q.i,
                x: q.g.position.x,
                z: q.g.position.z,
                attack: attackDirection(q.team),
              })),
            };
          restart = null;
          let mates = players
            .filter((q) => q.team === r.team && q !== p && q.i !== 0)
            .sort(
              (a, b) =>
                a.g.position.distanceToSquared(p.g.position) - b.g.position.distanceToSquared(p.g.position),
            );
          let aim =
            mates[0]?.g.position.clone() || new THREE.Vector3(r.x + attackDirection(r.team) * 10, 0, 0);
          let goalOutlet =
            isGoalKick && (r.team === 1 || autoplay.active)
              ? selectKeeperOutlet(
                  p,
                  players.filter((q) => q.team === r.team),
                  players.filter((q) => q.team !== r.team),
                  attackDirection(r.team),
                )
              : null;
          if (goalOutlet) aim = goalOutlet.player.g.position.clone();
          let aiShort = false;
          if ((r.team === 1 || autoplay.active) && isCorner) {
            let near = mates.find(
                (q) =>
                  q.g.position.distanceTo(p.g.position) < 14 && q.g.position.distanceTo(p.g.position) > 3,
              ),
              defenders = players.filter(
                (q) => q.team !== r.team && q.g.position.distanceTo(p.g.position) < 16,
              ).length;
            aiShort = !!near && defenders <= 1;
            if (aiShort) aim = near.g.position.clone();
            else {
              let runners = mates
                .filter((q) => Math.abs(q.g.position.x) > 35 && Math.abs(q.g.position.z) < 18)
                .sort(
                  (a, b) => Math.abs(a.g.position.z - sideline * 5) - Math.abs(b.g.position.z - sideline * 5),
                );
              if (runners[0]) aim = runners[0].g.position.clone();
            }
          }
          if (r.manualCorner) aim.set(r.cornerAim.x, 0, r.cornerAim.z);
          if (r.team === 0 && kickRelease && !r.manualCorner) {
            let intended = new THREE.Vector3(kickRelease.aimX, 0, kickRelease.aimZ);
            if (intended.lengthSq() > 0) aim = p.g.position.clone().addScaledVector(intended.normalize(), 12);
          }
          if (isThrow) aim.z = sideline > 0 ? Math.min(aim.z, r.z - 3) : Math.max(aim.z, r.z + 3);
          let isFreeShot = r.manualFree && ['c', 'b'].includes(kickRelease?.key);
          if (isFreeShot) aim.set(attackDirection(r.team) * 52.5, 0, r.freeAim);
          let manualRestart = r.team === 0 && !autoplay.active,
            longKick = manualRestart ? kickRelease?.key === 'v' : isCorner && !aiShort,
            restartReceiver = goalOutlet?.player || (!isThrow && !longKick ? mates[0] || null : null);
          if (r.manualCorner)
            restartReceiver =
              mates
                .slice()
                .sort(
                  (a, b) => a.g.position.distanceToSquared(aim) - b.g.position.distanceToSquared(aim),
                )[0] || null;
          if (manualRestart && (isKickoff || isGoalKick)) {
            let vec = aim.clone().sub(p.g.position);
            if (vec.lengthSq() > 0.01) {
              vec.normalize();
              let guide = assistedPassDirection(
                p.g.position,
                { x: vec.x, z: vec.z },
                mates.map((q) => ({ x: q.g.position.x, z: q.g.position.z, player: q })),
                42,
                0.95,
              );
              if (guide.assisted) {
                aim = p.g.position
                  .clone()
                  .addScaledVector(new THREE.Vector3(guide.x, 0, guide.z), guide.distance);
                restartReceiver = guide.teammate.player;
              } else if (isGoalKick) restartReceiver = null;
            }
          }
          let distanceToAim = Math.hypot(aim.x - r.x, aim.z - r.z);
          let strength =
            manualRestart && isGoalKick && !longKick
              ? manualGroundPassSpeed(distanceToAim, kickRelease.seconds, !!restartReceiver)
              : manualRestart
                ? chargedSpeed(longKick ? 13 : 9, longKick ? 23 : 18, kickRelease.seconds)
                : isCorner
                  ? longKick
                    ? 18
                    : 13
                  : goalOutlet
                    ? groundPassSpeed(goalOutlet.distance)
                    : 13;
          let loft =
            isKickoff || (isGoalKick && !manualRestart) || (manualRestart && !isThrow && !longKick)
              ? 0
              : manualRestart && !isThrow
                ? (isCorner
                    ? highCrossTrajectory(
                        Math.max(1, Math.hypot(aim.x - r.x, aim.z - r.z)),
                        strength,
                        kickRelease.seconds,
                      )
                    : chargedKickTrajectory(
                        Math.max(1, Math.hypot(aim.x - r.x, aim.z - r.z)),
                        strength,
                        kickRelease.seconds,
                      )
                  ).lift
                : longKick && isCorner
                  ? calibrateCross(Math.max(3, Math.hypot(aim.x - r.x, aim.z - r.z)), strength, 'bombeado')
                      .lift
                  : isThrow
                    ? 4
                    : longKick
                      ? 6.5
                      : isCorner
                        ? 0.35
                        : 1;
          if (isFreeShot) {
            let shot = shotParameters(kickRelease.key, kickRelease.seconds, p.quality),
              distance = Math.hypot(aim.x - r.x, aim.z - r.z);
            strength = shot.power;
            loft = chargedKickTrajectory(distance, strength, kickRelease.seconds).lift;
            restartReceiver = null;
          }
          kick(
            p,
            strength,
            loft,
            aim,
            isFreeShot ? 'shot' : 'pass',
            manualRestart && (longKick || isFreeShot) ? (kickRelease.spin || 0) * 22 : 0,
            null,
            null,
            restartReceiver,
          );
          if (isCorner && !aiShort)
            cornerAttack = { team: r.team, goalX: Math.sign(r.x) * 52.5, positions: r.positions, time: 4.5 };
          // Unlike a regular pass, re-start the trajectory at the actual stationary spot.
          if (isThrow) {
            ball.position.set(r.x, 2.23, r.z);
            p.throwFollow = 0.35;
            sound(450, 0.1);
          } else ball.position.set(r.x, BALL_RADIUS, r.z);
          kickCooldown = 0.55;
        }
      }
    }
  }
  updateAssistants(dt);
  if (fourthOfficial) {
    let showing = elapsed < fourthOfficial.boardUntil;
    fourthOfficial.board.visible = showing;
    animateOfficial(fourthOfficial, dt, 0, showing ? 'board' : '');
  }
  if (!officialPanel.hidden && elapsed >= Number(officialPanel.dataset.until)) officialPanel.hidden = true;
  if (referee) {
    let target = new THREE.Vector3(
      THREE.MathUtils.clamp(ball.position.x - 4 * attackDirection(lastTouch), -49, 49),
      0,
      THREE.MathUtils.clamp(ball.position.z + 4, -30, 30),
    );
    let delta = target.sub(referee.g.position),
      distance = delta.length(),
      speed = 0;
    if (distance > 1.2) {
      delta.normalize();
      let step = Math.min(distance - 1.2, dt * (distance > 10 ? 9 : 6));
      referee.g.position.addScaledVector(delta, step);
      speed = step / Math.max(dt, 0.001);
      referee.g.rotation.y = Math.atan2(delta.x, delta.z);
    }
    let signal = elapsed < referee.signalUntil ? referee.signal : '';
    if (signal && referee.team !== null && signal !== 'card')
      referee.g.rotation.y = attackDirection(referee.team) > 0 ? 0 : Math.PI;
    animateOfficial(referee, dt, speed, signal);
  }

  // Batched contact shading remains visible even in the no-shadow performance preset.
  if (visual) {
    updatePlayerVisibility();
    contactShadows.count = 0;
    bootShadows.count = 0;
    for (const p of players) {
      if (!p.inView) continue;
      contactDummy.position.set(p.g.position.x, 0.095, p.g.position.z);
      contactDummy.rotation.y = p.g.rotation.y;
      contactDummy.scale.setScalar(1);
      contactDummy.updateMatrix();
      contactShadows.setMatrixAt(contactShadows.count++, contactDummy.matrix);
      p.g.updateMatrixWorld(true);
      for (let j = 0; j < 2; j++) {
        bootWorld.setFromMatrixPosition(p.boots[j].matrixWorld);
        contactDummy.position.set(bootWorld.x, 0.1, bootWorld.z);
        contactDummy.rotation.y = p.g.rotation.y;
        let fade = THREE.MathUtils.clamp(1 - (bootWorld.y - 0.05) * 0.75, 0.35, 1);
        contactDummy.scale.setScalar(fade);
        contactDummy.updateMatrix();
        bootShadows.setMatrixAt(bootShadows.count++, contactDummy.matrix);
      }
    }
    contactShadows.instanceMatrix.needsUpdate = true;
    bootShadows.instanceMatrix.needsUpdate = true;
    updatePlayerBatches(false);
    updateOfficialBatches();
    // A visible selector follows the controlled footballer.
    marker.position.set(controlled.g.position.x, 0.12, controlled.g.position.z);
    marker.visible = true;
    selector.position.set(controlled.g.position.x, 2.65, controlled.g.position.z);
    selector.lookAt(camera.position);
    selector.visible = true;
    updateMatchHUD(performance.now(), controlled);
    cornerGuide.visible = cornerTarget.visible = !!(
      restart?.manualCorner ||
      restart?.manualFree ||
      (restart?.type === 'PENALTI' && restart.team === 0 && !autoplay.active)
    );
    liveHUD.penaltyHelp.classList.toggle('hidden', !penaltyContext);
    if (penaltyContext) {
      let mode = penaltyContext.manualKeeper ? 'keeper' : 'shooter';
      if (liveHUD.penaltyHelp.dataset.mode !== mode) {
        liveHUD.penaltyHelp.dataset.mode = mode;
        liveHUD.penaltyHelp.innerHTML = penaltyContext.manualKeeper
          ? '← / → O A / D · MOVER PORTERO &nbsp; | &nbsp; Q · TIRARSE A LA IZQUIERDA &nbsp; | &nbsp; P · TIRARSE A LA DERECHA'
          : '← / → O A / D · APUNTAR &nbsp; | &nbsp; C · TIRAR<br><small>MANTÉN C PARA AJUSTAR LA POTENCIA</small>';
      }
    }
    liveHUD.cornerHelp.classList.toggle('hidden', !restart?.manualCorner);
    liveHUD.freeKickHelp.classList.toggle('hidden', !restart?.manualFree);
    if (restart?.manualCorner) {
      let a = cornerGuide.geometry.attributes.position;
      a.setXYZ(0, restart.x, 0.23, restart.z);
      a.setXYZ(1, restart.cornerAim.x, 0.15, restart.cornerAim.z);
      a.needsUpdate = true;
      cornerGuide.geometry.computeBoundingSphere();
      cornerTarget.rotation.set(-Math.PI / 2, 0, 0);
      cornerTarget.position.set(restart.cornerAim.x, 0.16, restart.cornerAim.z);
    } else if (restart?.manualFree) {
      let goalX = attackDirection(restart.team) * 52.5,
        a = cornerGuide.geometry.attributes.position;
      a.setXYZ(0, restart.x, 0.23, restart.z);
      a.setXYZ(1, goalX, 1.15, restart.freeAim);
      a.needsUpdate = true;
      cornerGuide.geometry.computeBoundingSphere();
      cornerTarget.rotation.set(0, Math.PI / 2, 0);
      cornerTarget.position.set(goalX, 1.15, restart.freeAim);
    } else if (restart?.type === 'PENALTI' && restart.team === 0 && !autoplay.active) {
      let pc = penaltyContext,
        a = cornerGuide.geometry.attributes.position;
      a.setXYZ(0, restart.x, 0.23, 0);
      a.setXYZ(1, pc.side * 52.5, 1, pc.aim);
      a.needsUpdate = true;
      cornerGuide.geometry.computeBoundingSphere();
      cornerTarget.rotation.set(0, Math.PI / 2, 0);
      cornerTarget.position.set(pc.side * 52.5, 1, pc.aim);
    }
    updateBroadcastCamera(dt, controlled);
  }
  refreshClockStatus();
  just = {};
}
// Event-driven broadcast layer. During a scene, only presentation time advances.
const transitionCover = document.createElement('div');
transitionCover.id = 'broadcastTransition';
document.body.appendChild(transitionCover);
const presentationOverlay = document.createElement('div');
presentationOverlay.id = 'presentationOverlay';
presentationOverlay.hidden = true;
presentationOverlay.innerHTML =
  '<div class="broadcast-scrim"></div><div id="presentationCard" class="broadcast-card"></div><button id="presentationSkip" class="broadcast-skip">SALTAR · ENTER / X</button>';
document.body.appendChild(presentationOverlay);
$('#presentationSkip').onclick = () => finishPresentation();
function startCrowdAmbience() {
  if (!audioCtx || config.volume <= 0 || crowdSound) return;
  try {
    let length = audioCtx.sampleRate * 3,
      buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate),
      data = buffer.getChannelData(0),
      smoothed = 0;
    for (let i = 0; i < length; i++) {
      smoothed = 0.91 * smoothed + (Math.random() * 2 - 1) * 0.09;
      data[i] = smoothed * (0.72 + 0.28 * Math.sin((i / audioCtx.sampleRate) * 2.4));
    }
    let source = audioCtx.createBufferSource(),
      filter = audioCtx.createBiquadFilter(),
      gain = audioCtx.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    gain.gain.value = config.volume * 0.045;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    source.start();
    crowdSound = { source, gain };
  } catch (e) {
    console.warn('Ambiente no disponible', e);
  }
}
function stopCrowdAmbience() {
  if (!crowdSound) return;
  try {
    crowdSound.source.stop();
  } catch (e) {}
  crowdSound = null;
}
function cheerCrowd() {
  if (!crowdSound || !audioCtx) return;
  let g = crowdSound.gain.gain,
    t = audioCtx.currentTime;
  g.cancelScheduledValues(t);
  g.setTargetAtTime(config.volume * 0.12, t, 0.12);
  g.setTargetAtTime(config.volume * 0.045, t + 1.5, 0.8);
}
function beginSecondHalf() {
  halfDone = true;
  halfSign = -1;
  players.forEach((p) => {
    p.home.x *= -1;
    p.home.z *= -1;
  });
  clockState = { periodStart: matchElapsed, lost: 0, announced: false, allowance: 0 };
  resetPositions(1);
  replayBuffer = makeReplayBuffer();
  halfBreak = 2;
  refreshClockStatus();
  notify('DESCANSO · CAMBIO DE CAMPO', 1.9);
}
function takeSnapshot() {
  return {
    time: elapsed,
    ball: ball.position.toArray(),
    spin: [ball.rotation.x, ball.rotation.y, ball.rotation.z],
    players: players.map((p) => ({
      p,
      pos: p.g.position.toArray(),
      rotation: [p.g.rotation.x, p.g.rotation.y, p.g.rotation.z],
      height: p.visual.position.y,
      arms: p.arms.map((q) => [q.rotation.x, q.rotation.y, q.rotation.z]),
      legs: p.legs.map((q) => [q.rotation.x, q.rotation.y, q.rotation.z]),
      knees: p.knees.map((q) => [q.rotation.x, q.rotation.y, q.rotation.z]),
      forearms: p.forearms.map((q) => [q.rotation.x, q.rotation.y, q.rotation.z]),
    })),
  };
}
function captureReplay(force = false) {
  if (!force && elapsed - replayBuffer.last < replayBuffer.interval) return;
  pushReplay(replayBuffer, takeSnapshot(), force);
}
function mixAngle(a, b, t) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
}
function applySnapshot(a, b = a, t = 0) {
  if (!a || !b) return;
  const mix = (x, y) => x + (y - x) * t;
  ball.position.set(...a.ball.map((v, i) => mix(v, b.ball[i])));
  ball.rotation.set(...a.spin.map((v, i) => mixAngle(v, b.spin[i], t)));
  let bm = new Map(b.players.map((v) => [v.p, v]));
  for (const x of a.players) {
    let p = x.p,
      y = bm.get(p) || x;
    if (!players.includes(p)) continue;
    p.g.position.set(...x.pos.map((v, i) => mix(v, y.pos[i])));
    p.g.rotation.set(...x.rotation.map((v, i) => mixAngle(v, y.rotation[i], t)));
    p.visual.position.y = mix(x.height, y.height);
    for (const part of ['arms', 'legs', 'knees', 'forearms'])
      p[part].forEach((q, i) => q.rotation.set(...x[part][i].map((v, j) => mixAngle(v, y[part][i][j], t))));
  }
}
function roleName(p) {
  return p.i === 0
    ? 'POR'
    : p.i <= 4
      ? 'DEF'
      : p.i <= 7
        ? 'MED'
        : p.i === 8 && config.formation === '4-4-2' && p.team === 0
          ? 'MED'
          : 'DEL';
}
function teamData(team) {
  let tm = teams[team === 0 ? config.home : config.away],
    formation = team === 0 ? config.formation : '4-3-3',
    roster = players.filter((p) => p.team === team);
  return `<div class="bc-kicker">ALINEACIÓN INICIAL · ${formation}</div><h2><span class="bc-badge" style="--team:#${tm.color.toString(16).padStart(6, '0')}">${tm.short}</span> ${tm.name}</h2><div class="bc-lineup">${roster.map((p) => `<div><b>${p.number}</b><span>${p.name}${p.i === 0 ? ' <small>PORTERO</small>' : p.i === 5 ? ' <small>CAPITÁN*</small>' : ''}</span><em>${roleName(p)}</em></div>`).join('')}</div><small>*Capitán visual asignado para la presentación.</small>`;
}
function statsSummary() {
  let total = stats.possession[0] + stats.possession[1],
    pos = total ? Math.round((stats.possession[0] * 100) / total) : 50;
  let passTotals = [0, 1].map((team) => {
    let attempts = 0,
      completed = 0;
    for (const [player, record] of observer.records)
      if (player.team === team) {
        attempts += record.passes;
        completed += record.completed;
      }
    return attempts ? Math.round((100 * completed) / attempts) + ' %' : '—';
  });
  let goals =
    goalHistory
      .map(
        (g) =>
          `${teams[g.team === 0 ? config.home : config.away].short} · ${g.scorer ? g.scorer.name + (g.scorer.own ? ' (p.p.)' : '') : 'autor no identificado'} ${g.minute}`,
      )
      .join(' &nbsp; · &nbsp; ') || 'Sin goles';
  return `<div class="bc-result">${teams[config.home].short} <b>${score[0]} — ${score[1]}</b> ${teams[config.away].short}</div><div class="bc-goals">${goals}</div><div class="bc-stats">${[
    ['POSESIÓN', pos + ' %', 100 - pos + ' %'],
    ['TIROS', ...stats.shots],
    ['PASES PRECISOS*', ...passTotals],
    ['FALTAS', ...stats.fouls],
    ['CÓRNERES', ...stats.corners],
    ['AMARILLAS', ...stats.yellow],
    ['ROJAS', ...stats.red],
  ]
    .map(([name, a, b]) => `<div><b>${a}</b><span>${name}</span><b>${b}</b></div>`)
    .join(
      '',
    )}</div><small>*Precisión de pases estimada según recepciones registradas. Tiros a puerta: sin registro completo.</small>`;
}
function sceneCamera(position, look, fov = 52) {
  camera.position.set(...position);
  cameraLook.set(...look);
  camera.up.set(0, 1, 0);
  camera.lookAt(cameraLook);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}
function openPresentation(kind, data = {}) {
  if (!beginScene(director, kind, data)) return false;
  presentationOverlay.hidden = false;
  hud.classList.add('broadcast-scene');
  refreshClockStatus();
  marker.visible = false;
  selector.visible = false;
  keys = {};
  just = {};
  pressStarts = {};
  releaseQueue = [];
  if (kind === 'goal') {
    data.celebrants = players.filter((p) => p.team === data.team);
    data.origin = new Map(data.celebrants.map((p) => [p, p.g.position.clone()]));
    let lead = data.player || data.celebrants.find((p) => p.i !== 0);
    data.lead = lead;
    let pos = lead?.g.position || ball.position;
    data.corner = new THREE.Vector3(
      Math.sign(pos.x || attackDirection(data.team)) * 48,
      0,
      Math.sign(pos.z || 1) * 29,
    );
    cheerCrowd();
  }
  return true;
}
function finishPresentation() {
  if (!director.scene) return;
  let kind = director.scene;
  if (kind === 'goal' || kind === 'halftime') {
    transitionCover.style.transition = 'none';
    transitionCover.style.opacity = '.9';
    requestAnimationFrame(() => {
      transitionCover.style.transition = 'opacity .35s ease-out';
      transitionCover.style.opacity = '0';
    });
  }
  let data = endScene(director);
  presentationOverlay.hidden = true;
  hud.classList.remove('broadcast-scene');
  refreshClockStatus();
  if (kind === 'goal') {
    applySnapshot(data.endSnapshot);
    resetPositions(1 - data.team);
    replayBuffer = makeReplayBuffer();
    notify('SAQUE INICIAL', 1.5);
  } else if (kind === 'halftime') beginSecondHalf();
  else if (kind === 'fulltime') {
    paused = true;
    showPanel('end');
  }
  broadcastCamera = createCameraState();
  broadcastCamera.pose.position = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
  broadcastCamera.pose.look = { x: cameraLook.x, y: cameraLook.y, z: cameraLook.z };
  broadcastCamera.pose.fov = camera.fov;
  broadcastCamera.mode = 'PRESENTACIÓN';
  keys = {};
  just = {};
  pressStarts = {};
  releaseQueue = [];
}
function tickPresentation(dt) {
  let sceneState = advanceScene(director, dt);
  if (!sceneState) return;
  let { scene: kind, time: t, data } = sceneState;
  if (t >= SCENE_DURATION[kind]) {
    finishPresentation();
    return;
  }
  let card = $('#presentationCard'),
    html = '';
  if (kind === 'intro') {
    if (t < 3.3) {
      let a = t * 0.11;
      sceneCamera([Math.sin(a) * 14, 35, 56 - Math.cos(a) * 5], [0, 0, 0], 56);
      html = `<div class="bc-kicker">REAL FOOTBALL · PRESENTA</div><h2>Una noche de fútbol.</h2><div class="bc-result">${teams[config.home].short} <b>—</b> ${teams[config.away].short}</div><p>El estadio está listo para el partido.</p>`;
    } else if (t < 8.2) {
      sceneCamera([-21 + Math.sin(t * 0.35) * 4, 12, 28], [0, 0, 0], 52);
      html = teamData(0);
    } else if (t < 13) {
      sceneCamera([20 + Math.sin(t * 0.3) * 4, 12, 28], [0, 0, 0], 52);
      html = teamData(1);
    } else {
      sceneCamera([0, 18, 22], [0, 0, 0], 54);
      html = `<div class="bc-kicker">TODO LISTO</div><h2>Comienza el partido</h2><div class="bc-result">${teams[config.home].short} <b>0 — 0</b> ${teams[config.away].short}</div><p>El reloj arrancará al sacar de centro.</p>`;
    }
  } else if (kind === 'goal') {
    let tm = teams[data.team === 0 ? config.home : config.away],
      name = data.scorer
        ? data.scorer.name + (data.scorer.own ? ' · EN PROPIA PUERTA' : '')
        : 'AUTOR NO IDENTIFICADO',
      minute = goalHistory.at(-1)?.minute || '';
    if (t < 4.5) {
      let lead = data.lead,
        centre = data.corner;
      data.celebrants.forEach((p, i) => {
        let origin = data.origin.get(p),
          target = centre.clone();
        if (p !== lead) {
          let idx = data.celebrants.filter((q) => q !== lead).indexOf(p),
            angle = (idx * Math.PI * 2) / Math.max(1, data.celebrants.length - 1);
          target.x += Math.cos(angle) * 2.4;
          target.z += Math.sin(angle) * 2.4;
        }
        let delta = target.clone().sub(origin),
          distance = delta.length(),
          travel = Math.min(distance, t * (p === lead ? 7 : 6.5));
        if (distance > 0.01) p.g.position.copy(origin).addScaledVector(delta, travel / distance);
        if (distance > travel + 0.1) {
          p.g.rotation.y = Math.atan2(delta.x, delta.z);
          let swing = Math.sin(t * 13 + i) * 0.6;
          p.legs[0].rotation.x = swing;
          p.legs[1].rotation.x = -swing;
        } else {
          p.g.rotation.y = Math.atan2(centre.x - p.g.position.x, centre.z - p.g.position.z);
          p.arms[0].rotation.z = -1.0;
          p.arms[1].rotation.z = 1.0;
          p.visual.position.y = Math.max(0, Math.sin(t * 6 + i)) * 0.15;
        }
      });
      let q = lead?.g.position || centre;
      let side = Math.sign(q.x || 1),
        sz = Math.sign(q.z || 1);
      sceneCamera([q.x - side * 6, 4.5, q.z + sz * 7], [q.x, 1, q.z], 55);
      html = `<div class="bc-kicker">GOL · ${tm.short} · ${minute}</div><h2>${name}</h2><div class="bc-result">${teams[config.home].short} <b>${score[0]} — ${score[1]}</b> ${teams[config.away].short}</div>`;
    } else if (data.frames.length >= 3) {
      let start = data.frames[0].time,
        end = data.frames.at(-1).time,
        section = t < 8.2 ? 0 : 1,
        progress = section === 0 ? (t - 4.5) / 3.7 : (t - 8.2) / 3.8;
      let view = replayAt(data.frames, start + (end - start) * Math.max(0, Math.min(1, progress)));
      applySnapshot(view.a, view.b, view.alpha);
      let bx = ball.position.x,
        bz = ball.position.z;
      if (section === 0) sceneCamera([bx - 9, 16, Math.min(39, bz + 22)], [bx, 1, bz], 57);
      else {
        let side = Math.sign(data.endSnapshot.ball[0]) || 1;
        sceneCamera([side * 56, 6, 9], [bx, 1, bz], 55);
      }
      html = `<div class="bc-kicker">REPETICIÓN · ${section === 0 ? 'CÁMARA LATERAL' : 'DETRÁS DE PORTERÍA'}</div><h2>${name}</h2><p>Trayectoria registrada durante la jugada · ${minute}</p>`;
    } else {
      sceneCamera([0, 23, 33], [0, 0, 0], 55);
      html = `<div class="bc-kicker">GOL · ${tm.short}</div><h2>${name}</h2><p>No hay suficientes imágenes registradas para la repetición.</p>`;
    }
  } else if (kind === 'halftime' || kind === 'fulltime') {
    let a = t * 0.13;
    sceneCamera([Math.sin(a) * 9, 26, 38], [0, 0, 0], 55);
    html = `<div class="bc-kicker">${kind === 'halftime' ? 'DESCANSO' : 'FINAL DEL PARTIDO'}</div><h2>${kind === 'halftime' ? 'Primera parte' : 'Resultado final'}</h2>${statsSummary()}${kind === 'halftime' ? `<p>Preparando la segunda parte · ${Math.max(1, Math.ceil(SCENE_DURATION.halftime - t))} s</p>` : ''}`;
  }
  if (card.dataset.content !== html) {
    card.innerHTML = html;
    card.dataset.content = html;
  }
  updatePlayerBatches(true);
  updateOfficialBatches();
}

const cornerGuideGeometry = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(),
  new THREE.Vector3(),
]);
const cornerGuide = new THREE.Line(
  cornerGuideGeometry,
  new THREE.LineBasicMaterial({ color: 0x36d8ff, depthTest: false, transparent: true, opacity: 0.9 }),
);
cornerGuide.renderOrder = 100;
cornerGuide.visible = false;
scene.add(cornerGuide);
const cornerTarget = new THREE.Mesh(
  new THREE.RingGeometry(0.5, 0.7, 32),
  new THREE.MeshBasicMaterial({ color: 0xf1e661, depthTest: false, side: THREE.DoubleSide }),
);
cornerTarget.rotation.x = -Math.PI / 2;
cornerTarget.renderOrder = 100;
cornerTarget.visible = false;
scene.add(cornerTarget);
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.8, 1, 0.32 ? 32 : 32),
  new THREE.MeshBasicMaterial({ color: 0xc9ff58, side: THREE.DoubleSide }),
);
marker.rotation.x = -Math.PI / 2;
marker.visible = false;
scene.add(marker);
const pointerShape = new THREE.Shape();
pointerShape.moveTo(-0.3, 0.2);
pointerShape.lineTo(0.3, 0.2);
pointerShape.lineTo(0, -0.27);
pointerShape.closePath();
const selector = new THREE.Mesh(
  new THREE.ShapeGeometry(pointerShape),
  new THREE.MeshBasicMaterial({ color: 0xff3f42, depthTest: false, side: THREE.DoubleSide }),
);
selector.renderOrder = 20;
selector.visible = false;
scene.add(selector);
if (new URLSearchParams(location.search).has('test'))
  window.__footballDebug = {
    officialBatchComparison: () => {
      updateOfficialBatches();
      for (const p of officialBatchParts) p.source.visible = true;
      for (const b of officialBatches) b.visible = false;
      renderer.render(scene, camera);
      let unbatched = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      for (const p of officialBatchParts) p.source.visible = false;
      for (const b of officialBatches) b.visible = true;
      updateOfficialBatches();
      renderer.render(scene, camera);
      return {
        unbatched,
        batched: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles },
        batches: officialBatches.length,
        parts: officialBatchParts.length,
      };
    },
    officialFocus: (which = 'referee') => {
      let o =
        which === 'referee'
          ? referee
          : which === 'fourth'
            ? fourthOfficial
            : assistants.find((a) => a.side === 1);
      paused = true;
      camera.position.set(o.g.position.x + 3, 2.2, o.g.position.z + 4);
      camera.lookAt(o.g.position.x, 1.1, o.g.position.z);
      updateOfficialBatches();
      renderer.render(scene, camera);
    },
    resourceInfo: () => ({
      individualKitCreated,
      individualKitDisposed,
      individualKitLive: individualKitCreated - individualKitDisposed,
      textureCount: renderer.info.memory.textures,
    }),
    presentationTestKicker: (team, i) => {
      lastKicker = players.find((p) => p.team === team && p.i === i);
    },
    presentationReplaySample: (i) => {
      let f = (director.data?.frames || replayBuffer.frames)[i];
      return (
        f && {
          time: f.time,
          ball: f.ball.slice(),
          players: f.players.map((q) => ({ team: q.p.team, i: q.p.i, pos: q.pos.slice() })),
        }
      );
    },
    presentationTestEnable: (v) => {
      presentationEnabled = !!v;
    },
    presentationInfo: () => ({
      scene: director.scene,
      time: director.time,
      frameCount: director.data?.frames?.length || 0,
      goals: goalHistory.slice(),
      replayBuffer: replayBuffer.frames.length,
    }),
    presentationAdvance: (seconds) => {
      for (let n = 0; n < Math.ceil(seconds * 30) && director.scene; n++) tickPresentation(1 / 30);
    },
    presentationSkip: () => finishPresentation(),
    testPenaltyTime: (seconds) => {
      if (restart?.type === 'PENALTI') restart.time = seconds;
    },
    penaltyInfo: () => ({
      phase: penaltyContext?.phase,
      side: penaltyContext?.side,
      aim: penaltyContext?.aim,
      manualKeeper: penaltyContext?.manualKeeper,
      keeper: penaltyContext?.keeper && {
        x: penaltyContext.keeper.g.position.x,
        z: penaltyContext.keeper.g.position.z,
        mode: penaltyContext.keeper.keeper.mode,
        dive: penaltyContext.keeper.keeper.dive,
        direction: penaltyContext.keeper.keeper.side,
        bank: penaltyContext.keeper.g.rotation.z,
      },
      cameraMode: broadcastCamera.mode,
      guide: cornerGuide.visible,
    }),
    freeKickInfo: () => ({
      manual: !!restart?.manualFree,
      aim: restart?.freeAim,
      guide: cornerGuide.visible,
      cameraMode: broadcastCamera.mode,
      wall: restart?.freeWall
        ? [...restart.freeWall].map(([p, t]) => ({
            x: p.g.position.x,
            z: p.g.position.z,
            target: [t.x, t.z],
            i: p.i,
          }))
        : [],
      ball: [ball.position.x, ball.position.y, ball.position.z],
      clock: matchElapsed,
    }),
    cornerAimInfo: () => ({
      aim: restart?.cornerAim,
      manual: !!restart?.manualCorner,
      guide: cornerGuide.visible,
      cameraMode: broadcastCamera.mode,
      selected: players[selected]?.i,
    }),
    testStats: () => ({ firstTouch: stats.firstTouch.slice() }),
    subInfo: () => ({
      used: subs.used,
      windows: subs.windows,
      pending: subs.pending.map((q) => ({ team: q.team, out: q.out.number, incoming: q.incoming.number })),
      history: subs.history,
      stage: subStage && {
        team: subStage.team,
        phase: subStage.phase,
        out: subStage.out.number,
        incoming: subStage.incoming.number,
      },
      bench: bench.map((a) =>
        a.map((q) => ({ number: q.number, name: q.name, role: q.role, status: q.status })),
      ),
    }),
    testQueueSub: (team, out, inc) => queueSubstitution(team, out, inc),
    batchIntegrity: () => ({
      stale: playerBatchParts.filter((part) => !players.includes(part.player)).length,
      visibleSource: playerBatchParts.filter((part) => part.source.visible).length,
    }),
    testVarEnabled: (v) => {
      config.varEnabled = !!v;
    },
    testClock: (lost, secondsBefore = 0.1) => {
      clockState.lost = lost;
      matchElapsed = clockState.periodStart + config.duration * 30 - secondsBefore;
      elapsed = Math.max(elapsed, matchElapsed);
    },
    clockInfo: () => ({
      elapsed,
      matchElapsed,
      halfDone,
      halfBreak,
      stopped: !!director.scene || !matchClockRuns({ restart, halfBreak, subStage, paused }),
      stopReason: director.scene ? 'PRESENTACIÓN' : clockStopReason({ restart, halfBreak, subStage, paused }),
      ...clockState,
      board: !!fourthOfficial?.board.visible,
      clock: $('#clock').textContent,
    }),
    testCaution: (team, i) => {
      let q = players.find((p) => p.team === team && p.i === i);
      if (!q) return false;
      q.yellows++;
      stats.yellow[team]++;
      updateCardIndicators();
      recordDecision(officials, 'amarilla', elapsed, { team, player: i, number: q.number, name: q.name });
      if (q.yellows >= 2) dismissPlayer(q, 'second-yellow');
      return true;
    },
    officials: () => ({
      events: officials.events,
      pending: officials.pending,
      active: players.map((p) => ({ team: p.team, i: p.i, number: p.number })),
      dismissed: dismissedPlayers.map((p) => ({
        team: p.team,
        i: p.i,
        number: p.number,
        yellows: p.yellows,
      })),
      fourth: fourthOfficial && {
        x: fourthOfficial.g.position.x,
        z: fourthOfficial.g.position.z,
        board: fourthOfficial.board.visible,
      },
      referee: referee && {
        x: referee.g.position.x,
        z: referee.g.position.z,
        signal: elapsed < referee.signalUntil ? referee.signal : null,
        card: referee.card.visible,
        arm: referee.arms[1].rotation.z,
      },
      panel: {
        hidden: officialPanel.hidden,
        text: $('#officialText').textContent,
        team: $('#officialTeam').textContent,
      },
      assistants: assistants.map((a) => ({
        side: a.side,
        x: a.g.position.x,
        z: a.g.position.z,
        signal: elapsed < a.signalUntil ? a.signal : null,
      })),
    }),
    testAdvantage: (team = 0) => {
      let p = players.find((q) => q.team === team && q.i === 10);
      owner = p;
      lastTouch = team;
      restart = null;
      p.g.position.set(0, 0, 0);
      ball.position.set(0.65, 0.2, 0);
      return beginAdvantage(officials, {
        team,
        x: 0,
        z: 0,
        now: elapsed,
        attack: attackDirection(team),
        nearbyOpponent: 8,
        velocity: 3,
      });
    },
    testLoseAdvantage: () => {
      owner = players.find((q) => q.team === 1 && q.i === 10);
      lastTouch = 1;
    },
    testSlideFoul: (x = 0, z = 0, bookable = false) => {
      for (const q of players) {
        q.g.position.set(q.team === 0 ? -35 : 35, 0, (q.i - 5) * 5);
        q.vel.set(0, 0, 0);
        q.slide = 0;
      }
      let victim = players.find((q) => q.team === 0 && q.i === 10),
        tackler = players.find((q) => q.team === 1 && q.i === 3);
      victim.g.position.set(x, 0, z);
      tackler.g.position.set(x - (bookable === 'red' ? 0.35 : 0.6), 0, z);
      tackler.slide = 0.8;
      tackler.slideResolved = false;
      tackler.slideVector.set(bookable === true ? 6 : bookable === 'red' ? 20 : -6, 0, 0);
      if (bookable === 'red') {
        victim.vel.set(1.5, 0, 0);
        tackler.vel.set(17, 0, 0);
      } else if (bookable) victim.vel.set(4, 0, 0);
      owner = victim;
      selected = players.indexOf(victim);
      ball.position.set(x + 0.65, 0.2, z);
      lastTouch = 0;
      restart = null;
      tackleCooldown = 5;
    },
    testChargeRelease: (key, seconds, aimX = 1, aimZ = 0) => {
      releaseQueue.push({ key, seconds, player: owner, spin: 0, aimX, aimZ });
    },
    selectedPlayer: () => ({ team: players[selected]?.team, i: players[selected]?.i }),
    dribbleState: () => ({
      type: players[selected]?.dribble?.type,
      remaining: players[selected]?.feint,
      owner: owner?.i,
      stamina: players[selected]?.stamina,
      legsZ: players[selected]?.legs.map((q) => q.rotation.z),
      ball: ball.position.toArray(),
    }),
    ownerPlayer: () => owner && { team: owner.team, i: owner.i },
    testIncomingPass: (team) => {
      initGame();
      for (const q of players) {
        q.g.position.set(q.team === team ? -40 : 40, 0, (q.i - 5) * 5);
        q.vel.set(0, 0, 0);
      }
      let from = players.find((q) => q.team === team && q.i === 7),
        to = players.find((q) => q.team === team && q.i === 8);
      from.g.position.set(0, 0, 0);
      to.g.position.set(12, 0, 1);
      owner = from;
      selected = players.indexOf(team === 0 ? from : players.find((q) => q.team === 0 && q.i === 10));
      ball.position.set(0, BALL_RADIUS, 0);
      lastTouch = team;
      restart = null;
      offside = null;
      tackleCooldown = 8;
      kick(from, groundPassSpeed(12), 0.2, to.g.position.clone(), 'pass', 0, null, null, to);
      return { from: from.i, to: to.i };
    },
    passIntent: () => (passIntent ? { team: passIntent.team, receiver: passIntent.receiver.i } : null),
    autoplayStart: () => startAutoplay(),
    autoplayReport: () => autoplayReport(),
    cameraMetrics: () => cameraMetrics(),
    testHalf: (sign) => {
      if (sign !== halfSign) {
        halfSign = sign;
        for (const q of players) {
          q.home.x *= -1;
          q.home.z *= -1;
        }
      }
    },
    lastKickoff: () => lastKickoff,
    lastGoalKick: () => lastGoalKick,
    goalScenario: (side) => {
      for (const p of players) {
        p.g.position.set(0, 0, p.team === 0 ? -25 : 25);
        p.vel.set(0, 0, 0);
      }
      restart = null;
      restartOrigin = null;
      pendingRestart = null;
      owner = null;
      offside = null;
      ball.position.set(side * 49, 1, 0);
      ballVel.set(side * 25, 0, 0);
      ballSpin.set(0, 0, 0);
      lastTouch = side === halfSign ? 0 : 1;
      kickCooldown = 0;
      tackleCooldown = 10;
    },
    kickoff: (team) => resetPositions(team),
    kickoffStatus: () => ({
      restart: restart && {
        type: restart.type,
        team: restart.team,
        time: restart.time,
        taker: restart.player.i,
        ready:
          restart.type === 'SAQUE INICIAL'
            ? kickoffReady(players, restart.team, restart.player, attackDirection)
            : null,
      },
      ball: ball.position.toArray(),
      velocity: ballVel.toArray(),
      players: players.map((p) => ({
        team: p.team,
        i: p.i,
        x: p.g.position.x,
        z: p.g.position.z,
        attack: attackDirection(p.team),
      })),
    }),
    testSetup: (s = {}) => {
      initGame();
      for (const p of players) {
        p.g.position.set(p.team === 0 ? -47 : 47, 0, (p.i - 5) * 5);
        p.vel.set(0, 0, 0);
        p.slide = 0;
        p.slideCooldown = 0;
      }
      for (const q of s.players || []) {
        let p = players.find((v) => v.team === q.team && v.i === q.i);
        p.g.position.set(q.x, 0, q.z);
        if (q.vx || q.vz) p.vel.set(q.vx || 0, 0, q.vz || 0);
      }
      owner = s.owner ? players.find((p) => p.team === s.owner[0] && p.i === s.owner[1]) : null;
      if (owner && s.decision !== undefined) owner.decision = s.decision;
      selected = players.indexOf(players.find((p) => p.team === 0 && p.i === (s.controlled ?? 10)));
      let xyz = s.ball || [0, BALL_RADIUS, 0];
      ball.position.set(...xyz);
      let v = s.velocity || [0, 0, 0];
      ballVel.set(...v);
      ballSpin.set(0, 0, 0);
      lastTouch = s.lastTouch ?? owner?.team ?? 1;
      lastKicker = null;
      kickCooldown = 0;
      tackleCooldown = s.cooldown ?? 0;
      offside = null;
      restart = null;
      restartOrigin = null;
      pendingRestart = null;
      wall = null;
      aerial = null;
      passIntent = null;
      teamPlanOwner = null;
      teamPlanTimer = 0;
    },
    testAIPass: (team, from, to) => {
      let p = players.find((q) => q.team === team && q.i === from),
        r = players.find((q) => q.team === team && q.i === to);
      if (owner !== p || !r) return false;
      let plan = shortPassPlan(p.g.position, r);
      kick(
        p,
        plan.power,
        0,
        new THREE.Vector3(plan.target.x, 0, plan.target.z),
        'pass',
        0,
        null,
        'Prueba',
        r,
      );
      return true;
    },
    testSelect: (team, i, lock = false) => {
      let p = players.find((q) => q.team === team && q.i === i);
      if (p) {
        selected = players.indexOf(p);
        if (lock) switchLock = 2;
      }
      return !!p;
    },
    testPlayers: () =>
      players.map((p) => ({
        team: p.team,
        i: p.i,
        x: p.g.position.x,
        z: p.g.position.z,
        v: p.vel.length(),
        slide: p.slide,
        action: p.actionTime,
      })),
    frameShot: (z, y, vx = 25, vz = 0) => {
      for (const p of players) {
        p.g.position.set(0, 0, p.team === 0 ? -25 : 25);
        p.vel.set(0, 0, 0);
      }
      owner = null;
      restart = null;
      offside = null;
      lastKicker = null;
      kickCooldown = 0;
      tackleCooldown = 10;
      ball.position.set(49, y, z);
      ballVel.set(vx, 0, vz);
      ballSpin.set(0, 0, 0);
      lastTouch = 0;
    },
    scouting: (team) => {
      let s = scouting[team] || observer.read(team, players, ball.position);
      return {
        ...s,
        dominant: s.dominant?.name || null,
        beaten: [...s.beaten].map(([p, n]) => ({ name: p.name, count: n })),
      };
    },
    personalities: () => players.map((p) => ({ team: p.team, i: p.i, name: p.name, ...p.personality })),
    animationState: () => {
      let p = players[selected];
      return {
        phase: p.phase,
        visualHeight: p.visual.position.y,
        legs: p.legs.map((l) => l.rotation.x),
        pitch: p.g.rotation.x,
        bank: p.g.rotation.z,
      };
    },
    motionState: () => {
      let p = players[selected];
      return {
        x: p.g.position.x,
        z: p.g.position.z,
        vx: p.vel.x,
        vz: p.vel.z,
        speed: p.vel.length(),
        stamina: p.stamina,
        quality: p.quality,
        pace: paceFactor(p.i, p.team),
        controlTime: p.controlTime,
      };
    },
    blockScenario: () => {
      for (const q of players) {
        q.g.position.set(q.team === 0 ? -25 : 25, 0, (q.i - 5) * 5);
        q.vel.set(0, 0, 0);
        q.slide = 0;
      }
      let p = players.find((q) => q.team === 0 && q.i === 7);
      p.g.position.set(0, 0, 0);
      p.slide = 0.8;
      p.slideVector.set(12, 0, 0);
      p.slideResolved = false;
      selected = players.indexOf(p);
      ball.position.set(3, 0.25, 0);
      ballVel.set(-15, 0, 0);
      ballSpin.set(0, 0, 0);
      owner = null;
      restart = null;
      lastKicker = null;
      lastTouch = 1;
      kickCooldown = 0;
      tackleCooldown = 5;
    },
    duelState: () => {
      let p = players[selected];
      return {
        feint: p.feint,
        feintCooldown: p.feintCooldown,
        slide: p.slide,
        phase: slidePhase(p.slide),
        controlled: p.i,
        owner: owner?.team,
      };
    },
    crossScenario: () => {
      for (const q of players) {
        q.vel.set(0, 0, 0);
        q.g.position.set(q.team === 0 ? 0 : 46, 0, (q.i - 5) * 5);
      }
      let c = players.find((q) => q.team === 0 && q.i === 7),
        r = players.find((q) => q.team === 0 && q.i === 9);
      c.g.position.set(32, 0, 22);
      r.g.position.set(39, 0, 3);
      owner = c;
      selected = players.indexOf(c);
      lastTouch = 0;
      restart = null;
      tackleCooldown = 5;
      ball.position.set(32, BALL_RADIUS, 22);
      ballVel.set(0, 0, 0);
      return { carrier: c.i, receiver: r.i };
    },
    crossState: () => aerial && { team: aerial.team, target: aerial.target, flight: aerial.flight },
    testHeaderApproach: (manual = true) => {
      if (!aerial) return false;
      let p = players[selected];
      for (const q of players) {
        if (q !== p) {
          q.g.position.set(q.team === 0 ? -35 : -45, 0, (q.i - 5) * 5);
          q.vel.set(0, 0, 0);
        }
      }
      p.g.position.set(35, 0, 0);
      p.vel.set(0, 0, 0);
      ball.position.set(33.8, 1.8, 0);
      ballVel.set(12, 0, 0);
      ballSpin.set(0, 0, 0);
      owner = null;
      lastKicker = null;
      kickCooldown = 0;
      return true;
    },
    defenseScenario: () => {
      for (const q of players) {
        q.g.position.set(q.team === 0 ? -25 : 25, 0, (q.i - 5) * 5);
        q.vel.set(0, 0, 0);
        q.slide = 0;
        q.slideCooldown = 0;
      }
      let attacker = players.find((q) => q.team === 0 && q.i === 10),
        defender = players.find((q) => q.team === 1 && q.i === 3);
      attacker.g.position.set(0, 0, 0);
      defender.g.position.set(2.4, 0, 0);
      owner = attacker;
      selected = players.indexOf(attacker);
      ball.position.set(0.65, BALL_RADIUS, 0);
      lastTouch = 0;
      restart = null;
      tackleCooldown = 0;
      return { defender: defender.i };
    },
    defenseState: () =>
      players
        .filter((q) => q.team === 1 && q.i === 3)
        .map((q) => ({ slide: q.slide, cooldown: q.slideCooldown, x: q.g.position.x, z: q.g.position.z }))[0],
    wallState: () => ({
      active: !!wall,
      returned: wall?.returned,
      runner: wall?.runner.i,
      receiver: wall?.receiver.i,
      owner: owner && { team: owner.team, i: owner.i },
      target: wall?.target,
      returns: wallReturnCount,
    }),
    wallScenario: () => {
      for (const q of players) {
        q.vel.set(0, 0, 0);
        q.g.position.set(q.team === 0 ? -25 : 20, 0, (q.i - 5) * 5);
      }
      let passer = players.find((q) => q.team === 1 && q.i === 7),
        receiver = players.find((q) => q.team === 1 && q.i === 8),
        defender = players.find((q) => q.team === 0 && q.i === 4);
      passer.g.position.set(0, 0, 0);
      receiver.g.position.set(-8, 0, 4);
      defender.g.position.set(3, 0, 3);
      owner = passer;
      lastTouch = 1;
      restart = null;
      tackleCooldown = 5;
      wall = startOneTwo(
        passer,
        receiver,
        attackDirection(1),
        players.filter((q) => q.team === 0),
        elapsed,
      );
      kick(passer, 14, 0, receiver.g.position.clone(), 'pass');
    },
    teamShape: (team) => ({
      collectivePhase: teamStates[team].phase,
      phase: (team === 0 ? homeTacticalAI : tacticalAI).phase,
      profile: (team === 0 ? homeTacticalAI : tacticalAI).profile,
      roles: [...(teamPlans[team]?.roles || [])].map(([p, role]) => ({
        i: p.i,
        role,
        position: [p.g.position.x, p.g.position.z],
        target: teamPlans[team].targets.get(p),
      })),
    }),
    keeperHandShot: (team = 0, speed = 8) => {
      offside = null;
      restartOrigin = null;
      pendingRestart = null;
      cornerAttack = null;
      wall = null;
      aerial = null;
      let p = players.find((q) => q.team === team && q.i === 0);
      for (const q of players) if (q !== p) q.g.position.set(0, 0, q.team === 0 ? -25 : 25);
      p.g.position.set(-attackDirection(team) * 49, 0, 0);
      p.g.rotation.y = 0;
      p.vel.set(0, 0, 0);
      p.keeper = { dive: 0, recover: 0.8, side: 0, height: 1, seen: 0, mode: 'recover' };
      let h = keeperHand(p, 0),
        dir = h.clone().sub(p.g.position);
      dir.y = 0;
      dir.normalize();
      ball.position.copy(h).addScaledVector(dir, 0.8);
      ballVel.copy(dir).multiplyScalar(-speed);
      ballSpin.set(0, 0, 0);
      owner = null;
      restart = null;
      lastTouch = 1 - team;
      lastKicker = null;
      kickCooldown = 0;
      tackleCooldown = 2;
    },
    keeperProbe: (team = 0) => {
      let p = players.find((q) => q.team === team && q.i === 0),
        h = keeperHand(p, 0),
        dir = h.clone().sub(p.g.position);
      dir.y = 0;
      dir.normalize();
      let a = { x: h.x + dir.x, y: h.y, z: h.z + dir.z },
        b = { x: h.x - dir.x, y: h.y, z: h.z - dir.z };
      return { hand: h.toArray(), contact: keeperContact(p, a, b) };
    },
    keeperShot: (team, z = 2.4, y = 0.4, vy = 0) => {
      offside = null;
      restartOrigin = null;
      pendingRestart = null;
      cornerAttack = null;
      wall = null;
      aerial = null;
      let k = players.find((p) => p.team === team && p.i === 0);
      for (const p of players) if (p !== k) p.g.position.set(0, 0, p.team === 0 ? -25 : 25);
      let side = -attackDirection(team);
      k.g.position.set(side * 49, 0, 0);
      k.vel.set(0, 0, 0);
      k.keeper = { dive: 0, recover: 0, side: 0, height: 1, seen: 0, mode: 'guard' };
      k.keeperHolding = false;
      ball.position.set(side * 34, y, 0);
      ballVel.set(side * 22, vy, (z * 22) / 15);
      ballSpin.set(0, 0, 0);
      owner = null;
      restart = null;
      lastTouch = 1 - team;
      lastKicker = null;
      kickCooldown = 0;
      tackleCooldown = 2;
    },
    keepers: () =>
      players
        .filter((p) => p.i === 0)
        .map((p) => ({
          team: p.team,
          mode: p.keeper.mode,
          dive: p.keeper.dive,
          recover: p.keeper.recover,
          holding: p.keeperHolding,
          x: p.g.position.x,
          z: p.g.position.z,
          tilt: p.g.rotation.z,
          visualOffset: p.visual.position.y,
          quality: p.quality,
          hands: [keeperHand(p, 0).toArray(), keeperHand(p, 1).toArray()],
        })),
    simulate: (n, dt = 1 / 60, renderEvery = 1) => {
      for (let i = 0; i < n; i++) update(dt, (i + 1) % renderEvery === 0);
    },
    kits: () =>
      players.map((p) => ({
        team: p.team,
        i: p.i,
        name: p.name,
        number: p.number,
        club: teams[p.team === 0 ? config.home : config.away].short,
        boot: bootPalette[p.team * 11 + p.i],
      })),
    kitFocus: (team, i, back = false) => {
      paused = true;
      let p = players.find((q) => q.team === team && q.i === i);
      let a = p.g.rotation.y,
        forward = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      camera.position.copy(p.g.position).addScaledVector(forward, back ? -3 : 3);
      camera.position.y = 1.65;
      camera.lookAt(p.g.position.x, 1.25, p.g.position.z);
      updatePlayerBatches();
      renderer.render(scene, camera);
    },
    passScenario: () => {
      let q = players.find((p) => p.team === 1 && p.i === 10);
      q.g.position.set(0, 0, 0);
      q.vel.set(0, 0, 0);
      q.decision = 0.15;
      for (const p of players.filter((p) => p.team === 0)) {
        p.g.position.set(6 + (p.i % 3) * 4, 0, (p.i - 5) * 5);
        p.vel.set(0, 0, 0);
      }
      owner = q;
      lastTouch = 1;
      ball.position.set(0, BALL_RADIUS, 0);
      ballVel.set(0, 0, 0);
      restart = null;
      tackleCooldown = 8;
    },
    ai: () => ({
      phase: tacticalAI.phase,
      play: tacticalAI.currentPlay?.name,
      pressRemaining: tacticalAI.pressRemaining,
      decision: tacticalAI.context?.owner ? tacticalAI.decide(false)?.type || null : null,
      logs: tacticalAI.decisionLog.slice(-5),
      config: { ...tacticalAI.config },
    }),
    giveAI: (x, z) => {
      let q = players.find((p) => p.team === 1 && p.i === 10);
      q.g.position.set(x, 0, z);
      q.vel.set(0, 0, 0);
      q.decision = 0.15;
      owner = q;
      lastTouch = 1;
      ball.position.set(x, BALL_RADIUS, z);
      ballVel.set(0, 0, 0);
      restart = null;
      tackleCooldown = 5;
    },
    cameraAdvance: (n = 1) => {
      for (let i = 0; i < n; i++) updateBroadcastCamera(1 / 60, players[selected]);
    },
    cameraMove: (x, z, px = x, pz = z) => {
      let p = players[selected];
      p.g.position.set(px, 0, pz);
      p.vel.set(0, 0, 0);
      ball.position.set(x, BALL_RADIUS, z);
      ballVel.set(0, 0, 0);
      owner = null;
      kickCooldown = 10;
      tackleCooldown = 10;
      restart = null;
    },
    cornerProjection: () => {
      camera.updateMatrixWorld();
      if (!restart || restart.type !== 'CÓRNER') return null;
      let s = Math.sign(restart.x),
        project = (v) => v.clone().project(camera).toArray(),
        points = [];
      for (let x of [s * 36, s * 52.5])
        for (let z of [-20.16, 20.16])
          for (let y of [0, 2.2]) points.push(project(new THREE.Vector3(x, y, z)));
      return {
        ball: project(ball.position),
        taker: project(restart.player.g.position.clone().add(new THREE.Vector3(0, 1, 0))),
        area: points,
        players: players
          .filter((q) => q.g.position.x * s >= 36 && Math.abs(q.g.position.z) <= 20.16)
          .map((q) => project(q.g.position.clone().add(new THREE.Vector3(0, 1, 0)))),
      };
    },
    cameraState: () => {
      camera.updateMatrixWorld();
      let p = players[selected],
        project = (v) => v.clone().project(camera).toArray();
      return {
        position: camera.position.toArray(),
        look: cameraLook.toArray(),
        ball: project(ball.position),
        player: project(p.g.position.clone().add(new THREE.Vector3(0, 1, 0))),
      };
    },
    pose: () => {
      let p = players[selected];
      return p
        ? {
            legs: p.legs.map((l) => l.rotation.x),
            elbows: p.forearms.map((a) => a.rotation.x),
            actionTime: p.actionTime,
          }
        : null;
    },
    restart: (team, type, x, z) => {
      setRestart(team, type, x, z);
      restart.time = 0;
    },
    out: (x, z, t) => {
      restart = null;
      owner = null;
      ball.position.set(x, BALL_RADIUS, z);
      ballVel.set(0, 0, 0);
      lastTouch = t;
    },
    give: () => {
      let p = players.find((q) => q.team === 0 && q.i === 10);
      p.g.position.set(-24, 0, 0);
      p.vel.set(0, 0, 0);
      p.g.rotation.y = Math.PI / 2;
      owner = p;
      selected = players.indexOf(p);
      ball.position.set(-23.35, BALL_RADIUS, 0);
      ballVel.set(0, 0, 0);
      tackleCooldown = 5;
      restart = null;
    },
    gloves: () =>
      players
        .filter((p) => p.i === 0)
        .map((p) =>
          p.g
            .getObjectsByProperty('name', 'goalkeeper_glove')
            .map((g) => ({
              world: g.getWorldPosition(new THREE.Vector3()).toArray(),
              scale: g.getWorldScale(new THREE.Vector3()).toArray(),
            })),
        ),
    focus: (team) => {
      paused = true;
      let p = players.find((p) => p.i === 0 && p.team === team);
      camera.position.set(p.g.position.x + 3, 3, p.g.position.z + 6);
      camera.lookAt(p.g.position.x, 1, p.g.position.z);
      updatePlayerBatches();
      renderer.render(scene, camera);
    },
    getState: () => ({
      score: score.slice(),
      restart: restart && {
        type: restart.type,
        team: restart.team,
        time: restart.time,
        taker: restart.player.i,
        elapsed: restart.setupElapsed,
        x: restart.x,
        z: restart.z,
        kicker: [restart.player.g.position.x, restart.player.g.position.z],
        attackers: players
          .filter((p) => p.team === restart.team && p.i !== 0 && p !== restart.player)
          .map((p) => ({ x: p.g.position.x, z: p.g.position.z })),
        keeper: players
          .filter((p) => p.team === restart.team && p.i === 0)
          .map((p) => ({ x: p.g.position.x, z: p.g.position.z })),
        arms: restart.player.arms.map((a) => a.rotation.x),
        opponents: players
          .filter((p) => p.team !== restart.team)
          .map((p) => ({ x: p.g.position.x, z: p.g.position.z })),
      },
      owner: owner && owner.team,
      ball: [ball.position.x, ball.position.y, ball.position.z],
      velocity: [ballVel.x, ballVel.y, ballVel.z],
      spin: [ballSpin.x, ballSpin.y, ballSpin.z],
      stamina: players.map((p) => p.stamina),
      rival: players
        .filter((p) => p.team === 1 && p.i > 0)
        .map((p) => ({ i: p.i, x: p.g.position.x, z: p.g.position.z, v: p.vel.length() })),
      goalkeepers: players
        .filter((p) => p.i === 0)
        .map((p) => ({ team: p.team, number: p.number, bodyParts: p.g.children.length })),
      referee: !!referee,
      steals: stats.steals.slice(),
      renderCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      audience: crowdBodies.count,
    }),
  };
let last = performance.now();
function frame(now) {
  let rawDt = Math.max(0, (now - last) / 1000),
    dt = Math.min(rawDt, 0.05);
  last = now;
  // Slowly adapt render resolution in performance mode; gameplay simulation and rules stay unchanged.
  if (state === 'game' && !paused && config.quality === 'Rendimiento') {
    perfFrames++;
    let span = now - perfWindow;
    if (span >= 4000) {
      let fps = (perfFrames * 1000) / span;
      fpsShown = Math.round(fps);
      $('#perfInfo').textContent = 'RENDIMIENTO · ' + fpsShown + ' FPS';
      let cap = Math.min(devicePixelRatio || 1, 1);
      let next = renderScale;
      if (fps < 35) next = Math.max(0.55, renderScale - 0.1);
      else if (fps > 57) next = Math.min(cap, renderScale + 0.05);
      if (Math.abs(next - renderScale) > 0.01) {
        renderScale = next;
        renderer.setPixelRatio(renderScale);
        composer.setPixelRatio(renderScale);
      }
      perfFrames = 0;
      perfWindow = now;
    }
  } else {
    perfFrames = 0;
    perfWindow = now;
  }
  if (state === 'game') {
    if (director.scene && !paused) {
      tickPresentation(dt);
    } else if (autoplay.active) {
      autoplay.accumulator += Math.min(rawDt, 1) * 4;
      let n = 0;
      while (autoplay.active && autoplay.accumulator >= 1 / 60 && n++ < 240) {
        autoplay.accumulator -= 1 / 60;
        let visual = autoplay.accumulator < 1 / 60 || n === 240;
        update(1 / 60, visual && !fallbackView);
      }
    } else update(dt, !fallbackView);
    if (fallbackView && players[selected]) updateMatchHUD(performance.now(), players[selected]);
  } else {
    marker.visible = false;
    selector.visible = false;
    let t = now * 0.00008;
    camera.position.set(Math.sin(t) * 14, 32, 70 + Math.cos(t) * 8);
    camera.lookAt(0, 0, 0);
    ball.position.set(0, BALL_RADIUS, 0);
  }
  if (state === 'game' && !fallbackView) {
    updateBlades(ball.position.x, ball.position.z);
  }
  if (!fallbackView || state !== 'game') updateCrowd(now);
  sun.position.x = -30 + Math.sin(now * 0.00003) * 5;
  sun.intensity = 2.7 - (state === 'game' ? Math.min(1, matchElapsed / (config.duration * 60)) * 0.16 : 0);
  ballShadow.position.x = ball.position.x;
  ballShadow.position.z = ball.position.z;
  let altitude = Math.max(0, ball.position.y - BALL_RADIUS);
  ballShadow.material.opacity = 0.27 / (1 + altitude * 0.35);
  let spread = 1 + Math.min(altitude * 0.12, 1);
  ballShadow.scale.set(spread, spread, spread);
  if (fallbackView && state === 'game') {
    drawFallback();
  } else if (config.quality === 'Alto' || config.quality === 'Nativo') {
    bokehPass.materialBokeh.uniforms.focus.value = camera.position.distanceTo(cameraLook);
    composer.render();
  } else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
