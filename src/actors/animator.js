// Animador de un futbolista: árbol de mezcla 2D de locomoción con sincronía de pies, capa de acciones
// con fundidos, capa de tronco superior (máscara de huesos), inclinación procedimental y mirada al balón.
// El tiempo de cada clip lo dicta la simulación (fase de zancada y act.t), así que el fotograma de contacto
// del clip coincide con el tick en que la simulación suelta el balón.
import * as THREE from 'three';
import { GAITS, ACTIONS, CELEBRATIONS } from '../sim/actions.js';

const FWD = [
  ['idle', 0],
  ['walk', GAITS.walk.speed],
  ['jog', GAITS.jog.speed],
  ['run', GAITS.run.speed],
  ['sprint', GAITS.sprint.speed],
];
const GAIT_LOOPS = [
  'walk',
  'jog',
  'run',
  'sprint',
  'dribble',
  'back',
  'strafeL',
  'strafeR',
  'gkStrafeL',
  'gkStrafeR',
];
const UPPER_GESTURES = new Set(['protest', 'point', 'whistle', 'card', 'flag', 'greet', 'applaud']);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q3 = new THREE.Quaternion();
const _e = new THREE.Euler();

export class PlayerAnimator {
  constructor(ch, lib) {
    this.ch = ch;
    this.lib = lib;
    this.mixer = new THREE.AnimationMixer(ch.root);
    this.loco = {};
    for (const n of ['idle', 'gkReady', ...GAIT_LOOPS]) {
      if (!lib[n]) continue;
      const a = this.mixer.clipAction(lib[n]);
      a.play();
      a.setEffectiveWeight(0);
      this.loco[n] = a;
    }
    this.act = null; // { key, action, w }
    this.fading = []; // acciones saliendo
    this.upper = null;
    this.acc = 0;
    this.lean = 0;
    this.pitch = 0;
    this.prevYaw = null;
    this.prevSpeed = 0;
    this.look = new THREE.Quaternion();
    this.bones = ch.bones;
  }

  // Elige el clip de acción para el estado de la simulación.
  clipFor(act) {
    let name = act.type;
    if (name === 'celebrate') name = 'cel_' + CELEBRATIONS[(act.data?.style ?? 0) % CELEBRATIONS.length];
    const side = act.side === 'L' ? '_L' : '_R';
    return this.lib[name + side] ? name + side : this.lib[name] ? name : null;
  }

  // s: estado de render del jugador { speed, vx, vz, yaw, phase, act, role, owner, lookX, lookY, lookZ, x, z }
  // rate: frecuencia de actualización según distancia a la cámara (60/30/15 Hz)
  update(s, dt, rate = 60) {
    this.acc += dt;
    if (this.acc < 1 / rate - 1e-4) return false;
    const step = this.acc;
    this.acc = 0;
    this.blendLocomotion(s, step);
    this.blendAction(s, step);
    this.mixer.update(0); // los tiempos ya están fijados: solo evaluar
    this.procedural(s, step);
    return true;
  }

  blendLocomotion(s, dt) {
    const L = this.loco;
    const c = Math.cos(s.yaw),
      sn = Math.sin(s.yaw);
    // velocidad en ejes locales (adelante = +z local)
    const f = s.vx * sn + s.vz * c;
    const lat = s.vx * c - s.vz * sn;
    const sp = Math.hypot(f, lat);
    const w = {};
    for (const k in L) w[k] = 0;
    const gk = s.role === 'gk';
    if (sp < 0.25) {
      w[gk && L.gkReady ? 'gkReady' : 'idle'] = 1;
    } else {
      const dirF = Math.max(0, f / sp),
        dirB = Math.max(0, -f / sp),
        dirS = Math.abs(lat) / sp;
      const tot = dirF + dirB + dirS;
      // adelante: interpolación entre las velocidades de referencia de cada marcha
      if (dirF > 0) {
        const spd = sp;
        for (let i = 1; i < FWD.length; i++) {
          if (spd <= FWD[i][1] || i === FWD.length - 1) {
            const [a, va] = FWD[i - 1],
              [b, vb] = FWD[i];
            const t = Math.min(1, (spd - va) / (vb - va));
            let na = a,
              nb = b;
            if (s.owner && (nb === 'jog' || nb === 'run') && L.dribble) nb = 'dribble';
            if (s.owner && (na === 'jog' || na === 'run') && L.dribble) na = 'dribble';
            w[na] += (1 - t) * (dirF / tot);
            w[nb] += t * (dirF / tot);
            break;
          }
        }
      }
      if (dirB > 0) w.back += dirB / tot;
      if (dirS > 0) {
        const k = gk && L.gkStrafeL ? (lat > 0 ? 'gkStrafeL' : 'gkStrafeR') : lat > 0 ? 'strafeL' : 'strafeR';
        w[k] += dirS / tot;
      }
    }
    // fase común: todas las marchas tienen el apoyo izquierdo en φ = 0 → los pies coinciden al mezclar
    const locoW = this.act ? 1 - this.act.w : 1;
    for (const k in L) {
      const a = L[k];
      a.setEffectiveWeight(w[k] * locoW);
      if (GAIT_LOOPS.includes(k)) a.time = (s.phase % 1) * a.getClip().duration;
      else a.time = (a.time + dt) % a.getClip().duration;
    }
  }

  blendAction(s, dt) {
    const act = s.act;
    const key = act
      ? act.type + ':' + (act.side || '') + ':' + (act.data?.style ?? '') + ':' + (act.seq ?? 0)
      : null;
    const upperOnly = act && UPPER_GESTURES.has(act.type) && s.speed > 0.6;
    // salida de la acción anterior
    if (this.act && (!act || this.act.key !== key || upperOnly)) {
      this.fading.push(this.act);
      this.act = null;
    }
    if (act && !this.act && !upperOnly) {
      const name = this.clipFor(act);
      if (name) {
        const a = this.mixer.clipAction(this.lib[name]);
        a.reset();
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
        a.play();
        // fundido de entrada corto para golpeos (0,1 s) y más largo para gestos (0,25 s)
        const fin = ACTIONS[act.type]?.contact != null ? 0.1 : 0.22;
        this.act = { key, action: a, w: 0, fin, name };
      }
    }
    if (this.act) {
      const a = this.act;
      a.w = Math.min(1, a.w + dt / a.fin);
      // el clip va con el reloj de la simulación (contacto exacto)
      a.action.time = Math.min(act.t, a.action.getClip().duration - 1e-3);
      // fundido de salida al final de la acción
      const rem = act.dur - act.t;
      const out = rem < 0.18 && !/fall|slide|gkDive|celebrate/.test(act.type) ? Math.max(0, rem / 0.18) : 1;
      a.action.setEffectiveWeight(a.w * out);
      if (out < 1) a.w = Math.min(a.w, out + 1e-3);
    }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i];
      f.w -= dt / 0.18;
      if (f.w <= 0) {
        f.action.stop();
        this.fading.splice(i, 1);
      } else f.action.setEffectiveWeight(f.w * (this.act ? 1 - this.act.w : 1));
    }
    // capa de tronco superior (gesto mientras corre)
    if (upperOnly) {
      const name = act.type + '_R_upper';
      if (this.lib[name] && (!this.upper || this.upper.name !== name)) {
        this.upper?.action.stop();
        const a = this.mixer.clipAction(this.lib[name]);
        a.reset().play();
        this.upper = { name, action: a, w: 0 };
      }
    }
    if (this.upper) {
      this.upper.w = upperOnly ? Math.min(1, this.upper.w + dt / 0.2) : this.upper.w - dt / 0.2;
      if (this.upper.w <= 0) {
        this.upper.action.stop();
        this.upper = null;
      } else {
        this.upper.action.setEffectiveWeight(this.upper.w * 3);
        if (act) this.upper.action.time = Math.min(act.t, this.upper.action.getClip().duration - 1e-3);
      }
    }
  }

  // Inclinación lateral en curvas, inclinación hacia delante al acelerar y mirada al balón.
  procedural(s, dt) {
    const B = this.bones;
    const hips = B.Hips;
    if (!hips) return;
    let yawRate = 0;
    if (this.prevYaw != null) {
      let d = s.yaw - this.prevYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      yawRate = d / Math.max(dt, 1e-3);
    }
    this.prevYaw = s.yaw;
    const accel = (s.speed - this.prevSpeed) / Math.max(dt, 1e-3);
    this.prevSpeed = s.speed;
    const busy = s.act && !/trap|chest|thigh|celebrate|disappoint|lament|protest/.test(s.act.type);
    const k = 1 - Math.exp(-dt * 8);
    const leanT = busy ? 0 : THREE.MathUtils.clamp(-yawRate * s.speed * 0.022, -0.32, 0.32);
    const pitchT = busy ? 0 : THREE.MathUtils.clamp(accel * 0.012, -0.12, 0.14);
    this.lean += (leanT - this.lean) * k;
    this.pitch += (pitchT - this.pitch) * k;
    if (Math.abs(this.lean) > 1e-4 || Math.abs(this.pitch) > 1e-4) {
      _e.set(this.pitch, 0, this.lean);
      _q.setFromEuler(_e);
      hips.quaternion.premultiply(_q);
    }
    // mirada: cabeza y cuello giran hacia el punto de interés (límite ±70° de giro, ±35° de cabeceo)
    const head = B.Head,
      neck = B.Neck;
    if (
      !head ||
      s.lookX == null ||
      (s.act && /gkDive|slide|fall|getUp|bicycle|header|celebrate/.test(s.act.type))
    )
      return;
    this.ch.root.updateMatrixWorld(true);
    head.getWorldPosition(_v);
    _v2.set(s.lookX, s.lookY, s.lookZ).sub(_v);
    if (_v2.lengthSq() < 0.04) return;
    // dirección en el espacio del cuerpo (raíz): +z adelante
    _q.copy(this.ch.root.quaternion).invert();
    _v2.applyQuaternion(_q).normalize();
    let yaw = Math.atan2(_v2.x, _v2.z);
    let pit = -Math.asin(THREE.MathUtils.clamp(_v2.y, -1, 1));
    yaw = THREE.MathUtils.clamp(yaw, -1.2, 1.2);
    pit = THREE.MathUtils.clamp(pit, -0.45, 0.6);
    // aplicar en espacio del mundo y convertir a local de cada hueso
    const apply = (bone, f) => {
      _e.set(pit * f, yaw * f, 0, 'YXZ');
      _q.setFromEuler(_e);
      _q.premultiply(this.ch.root.quaternion);
      _q2.copy(this.ch.root.quaternion).invert();
      _q.multiply(_q2); // rotación delta en mundo
      bone.parent.getWorldQuaternion(_q2);
      _q2.invert();
      bone.getWorldQuaternion(_q3);
      _q3.premultiply(_q);
      bone.quaternion.copy(_q2.multiply(_q3));
      bone.updateMatrixWorld(true);
    };
    apply(neck, 0.35);
    apply(head, 0.55);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.ch.root);
  }
}

// Posición mundial de la puntera del pie que golpea (para pegar el balón al pie en el contacto).
export function footWorld(ch, side, out = new THREE.Vector3()) {
  const b =
    ch.bones[side === 'L' ? 'LeftToeBase' : 'RightToeBase'] ||
    ch.bones[side === 'L' ? 'LeftFoot' : 'RightFoot'];
  if (!b) return null;
  return b.getWorldPosition(out);
}
export function handsWorld(ch, out = new THREE.Vector3()) {
  const l = ch.bones.LeftHand,
    r = ch.bones.RightHand;
  if (!l || !r) return null;
  l.getWorldPosition(out);
  r.getWorldPosition(_v);
  return out.add(_v).multiplyScalar(0.5);
}
