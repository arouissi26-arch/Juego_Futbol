// Biblioteca de clips creada por código (keyframes) para el esqueleto generado.
// No hay captura de movimiento: las poses están escritas a mano con el DSL de poses.js.
// Todos los golpeos se escriben para pierna derecha y la versión zurda se obtiene con mirror().
import { ACTIONS, GAITS } from '../sim/actions.js';
import { clipFromFn, clipFromKeys, mirror, upperBodyClip, NEUTRAL } from './poses.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// ---------------- locomoción ----------------
// φ = 0: apoyo del pie izquierdo; φ = 0,5: apoyo del derecho.
const GAIT_PARAMS = {
  walk: {
    hf: 22,
    he: 14,
    kc: 4,
    kms: 12,
    ksw: 58,
    ank: 10,
    toe: -14,
    beta: 0.6,
    bob: 0.018,
    walkBob: true,
    py: 6,
    sy: 7,
    arm: 18,
    elb: 18,
    lean: 2,
    sway: 0.016,
    ab: 8,
  },
  jog: {
    hf: 30,
    he: 18,
    kc: 14,
    kms: 34,
    ksw: 92,
    ank: 8,
    toe: -24,
    beta: 0.42,
    bob: 0.03,
    py: 8,
    sy: 10,
    arm: 30,
    elb: 72,
    lean: 6,
    sway: 0.006,
    ab: 12,
  },
  run: {
    hf: 40,
    he: 22,
    kc: 16,
    kms: 38,
    ksw: 108,
    ank: 6,
    toe: -30,
    beta: 0.36,
    bob: 0.038,
    py: 10,
    sy: 12,
    arm: 42,
    elb: 84,
    lean: 9,
    sway: 0.004,
    ab: 12,
  },
  sprint: {
    hf: 52,
    he: 24,
    kc: 18,
    kms: 40,
    ksw: 122,
    ank: 4,
    toe: -36,
    beta: 0.32,
    bob: 0.042,
    py: 11,
    sy: 13,
    arm: 58,
    elb: 92,
    lean: 15,
    sway: 0.003,
    ab: 10,
  },
  dribble: {
    hf: 30,
    he: 16,
    kc: 18,
    kms: 38,
    ksw: 88,
    ank: 8,
    toe: -24,
    beta: 0.42,
    bob: 0.028,
    py: 7,
    sy: 9,
    arm: 26,
    elb: 62,
    lean: 12,
    sway: 0.008,
    ab: 22,
    head: 18,
  },
  back: {
    hf: 16,
    he: 22,
    kc: 16,
    kms: 30,
    ksw: 70,
    ank: 6,
    toe: -18,
    beta: 0.45,
    bob: 0.024,
    py: 5,
    sy: 6,
    arm: 16,
    elb: 55,
    lean: 8,
    sway: 0.006,
    ab: 18,
    reverse: true,
  },
};
function legGait(psi, P) {
  const b = P.beta;
  let hip, knee, ank;
  if (psi < b) {
    const s = psi / b;
    hip = P.hf + (-P.he - P.hf) * s;
    knee = P.kc + (P.kms - P.kc) * Math.sin(Math.PI * s);
    ank = P.ank * (1 - s) + 8 * Math.sin(Math.PI * s) + P.toe * sm(0.7, 1, s);
  } else {
    const s = (psi - b) / (1 - b);
    hip = -P.he + (P.hf + P.he) * sm(0, 0.8, s) + P.hf * 0.12 * bump(s, 0.75, 0.15);
    knee = P.kc + (P.ksw - P.kc) * Math.sin(Math.PI * Math.min(1, s * 1.15)) ** 0.9;
    ank = P.toe * (1 - sm(0, 0.35, s)) + 10 * sm(0.3, 0.8, s) + (P.ank - 10) * sm(0.8, 1, s);
  }
  return { hip, knee, ank };
}
export function gaitPose(phi, P) {
  if (P.reverse) phi = 1 - phi;
  const L = legGait(phi % 1, P),
    Rr = legGait((phi + 0.5) % 1, P);
  const c = Math.cos(TAU * phi);
  const twice = P.walkBob ? Math.cos(2 * TAU * (phi - P.beta / 2)) : -Math.cos(2 * TAU * (phi - P.beta / 2));
  return {
    hy: -0.02 - (P.kms - 10) * 0.0012 + P.bob * 0.5 * twice,
    hx: P.sway * c,
    hp: P.lean * 0.45,
    hyaw: -P.py * c,
    hr: (P.walkBob ? 2 : 1) * Math.cos(TAU * phi),
    sp: P.lean * 0.7,
    sy: P.sy * c,
    np: -P.lean * 0.5 + (P.head || 0) * 0.5,
    hdp: -P.lean * 0.3 + (P.head || 0) * 0.5,
    ny: -P.sy * 0.4 * c,
    llf: L.hip,
    lk: L.knee,
    lan: L.ank,
    rlf: Rr.hip,
    rk: Rr.knee,
    ran: Rr.ank,
    lla: 3,
    rla: 3,
    laf: -P.arm * c * (P.reverse ? -1 : 1),
    raf: P.arm * c * (P.reverse ? -1 : 1),
    lab: P.ab,
    rab: P.ab,
    le: P.elb + 8 * Math.sin(TAU * phi),
    re: P.elb - 8 * Math.sin(TAU * phi),
    lf: 35,
    rf: 35,
  };
}
function strafePose(phi, s) {
  // desplazamiento lateral defensivo hacia la izquierda del jugador (s=1) o la derecha (s=-1)
  const w = Math.sin(TAU * phi);
  const lead = Math.max(0, w),
    trail = Math.max(0, -w);
  const p = {
    hy: -0.11 + 0.02 * Math.abs(Math.cos(TAU * phi)),
    hp: 10,
    sp: 8,
    np: -10,
    hdp: -6,
    lk: 38 + 10 * lead,
    rk: 38 + 10 * trail,
    llf: 22 + 6 * lead,
    rlf: 22 + 6 * trail,
    lla: 8 + 18 * lead,
    rla: 8 + 18 * trail,
    lan: 6,
    ran: 6,
    hx: 0.05 * w,
    lab: 32,
    rab: 32,
    laf: 30,
    raf: 30,
    le: 45,
    re: 45,
    lf: 25,
    rf: 25,
  };
  return s > 0 ? p : mirror(p);
}
function idlePose(t) {
  const b = Math.sin((TAU * t) / 3.2);
  return {
    sp: -1 + 1.2 * b,
    lc: 1.5 * b,
    rc: 1.5 * b,
    hx: 0.01 * Math.sin((TAU * t) / 6.4),
    hr: 0.8 * Math.sin((TAU * t) / 6.4),
    hy: -0.01,
    lk: 6,
    rk: 6,
    llf: 4,
    rlf: 4,
    lan: 2,
    ran: 2,
    hdy: 6 * Math.sin((TAU * t) / 6.4 + 1),
    lab: 10 + b,
    rab: 10 + b,
  };
}
function gkReadyPose(t) {
  const b = Math.sin((TAU * t) / 1.2);
  return {
    hy: -0.14 + 0.012 * b,
    hp: 14,
    sp: 12,
    np: -14,
    hdp: -8,
    lk: 42,
    rk: 42,
    llf: 30,
    rlf: 30,
    lla: 10,
    rla: 10,
    lan: 10,
    ran: 10,
    lab: 34,
    rab: 34,
    laf: 34,
    raf: 34,
    le: 48,
    re: 48,
    lf: 12,
    rf: 12,
    lth: 5,
    rth: 5,
  };
}

// ---------------- acciones ----------------
const A = ACTIONS;
const READY = { hy: -0.04, lk: 14, rk: 14, llf: 8, rlf: 8, sp: 6, hp: 4 };
const ARMS_BAL = { lab: 38, laf: 18, le: 40, rab: 26, raf: -12, re: 30 };

function kickKeys(c, d, o = {}) {
  // golpeo con pierna derecha: armado → contacto en c → acompañamiento
  const back = o.back ?? 60,
    knee = o.knee ?? 92,
    twist = o.twist ?? 0,
    follow = o.follow ?? 62,
    ankle = o.ankle ?? -38,
    lean = o.lean ?? 14;
  return [
    [0, { ...READY }],
    [
      c * 0.45,
      {
        ...READY,
        ...ARMS_BAL,
        hy: -0.06,
        lk: 28,
        llf: 18,
        rlf: -back * 0.6,
        rk: knee * 0.7,
        rlt: twist * 0.6,
        ran: ankle * 0.4,
        sy: -10,
        sp: 4,
      },
    ],
    [
      c * 0.75,
      {
        ...ARMS_BAL,
        hy: -0.07,
        lk: 30,
        llf: 14,
        rlf: -back,
        rk: knee,
        rlt: twist,
        ran: ankle,
        sy: -18,
        sp: lean * 0.4,
        lab: 55,
        laf: 26,
        hp: 6,
      },
    ],
    [
      c,
      {
        ...ARMS_BAL,
        hy: -0.06,
        lk: 24,
        llf: 12,
        rlf: o.contactHip ?? 18,
        rk: o.contactKnee ?? 18,
        rlt: twist,
        ran: ankle,
        sy: 8,
        sp: lean,
        hp: 10,
        lab: 58,
        laf: 24,
        rab: 30,
        raf: -28,
        hyaw: o.hipYaw ?? 6,
        rla: o.legAbd ?? 0,
      },
    ],
    [
      c + (d - c) * 0.25,
      {
        ...ARMS_BAL,
        hy: -0.02 + (o.hop ?? 0.02),
        lk: 14,
        llf: 8,
        rlf: follow,
        rk: 30,
        rlt: twist * 0.6,
        ran: ankle * 0.7,
        sy: 16,
        sp: lean * 1.1,
        hp: 10,
        lab: 48,
        laf: 30,
        raf: -38,
        hyaw: 10,
        lan: -18,
      },
    ],
    [
      c + (d - c) * 0.6,
      { ...READY, rlf: follow * 0.35, rk: 30, sy: 8, sp: 8, lab: 24, rab: 18, hy: -0.06, lk: 20, rlt: 0 },
    ],
    [d, { ...READY }],
  ];
}
function headerKeys(c, d) {
  return [
    [0, { ...READY }],
    [
      c * 0.3,
      {
        hy: -0.16,
        lk: 62,
        rk: 62,
        llf: 50,
        rlf: 50,
        lan: 18,
        ran: 18,
        hp: 22,
        sp: 10,
        lab: 20,
        rab: 20,
        laf: -30,
        raf: -30,
        le: 30,
        re: 30,
      },
    ],
    [
      c * 0.62,
      {
        hy: 0.22,
        lk: 20,
        rk: 26,
        llf: 10,
        rlf: 18,
        lan: -30,
        ran: -30,
        sp: -14,
        np: -20,
        hdp: -15,
        lab: 70,
        rab: 70,
        laf: 40,
        raf: 40,
        le: 60,
        re: 60,
      },
    ],
    [
      c,
      {
        hy: 0.36,
        lk: 50,
        rk: 70,
        llf: 30,
        rlf: 44,
        lan: -25,
        ran: -25,
        sp: 18,
        np: 22,
        hdp: 18,
        lab: 60,
        rab: 60,
        laf: 30,
        raf: 30,
        le: 70,
        re: 70,
      },
    ],
    [
      c + (d - c) * 0.45,
      { hy: -0.12, lk: 52, rk: 48, llf: 40, rlf: 36, sp: 14, lab: 30, rab: 30, laf: 10, raf: 10 },
    ],
    [d, { ...READY }],
  ];
}
function diveKeys(c, d, level) {
  // estirada hacia la DERECHA del portero (−X); la izquierda sale con mirror()
  const hy = { low: -0.58, mid: -0.32, high: 0.24 }[level];
  const roll = { low: -82, mid: -68, high: -54 }[level];
  const armAb = { low: 150, mid: 160, high: 176 }[level];
  return [
    [0, gkReadyPose(0)],
    [c * 0.35, { ...gkReadyPose(0), hy: -0.22, hx: -0.06, lk: 62, rk: 50, hr: -12, lla: 10, rla: 22 }],
    [
      c,
      {
        hy,
        hx: -0.12,
        hr: roll,
        hp: 8,
        sp: 4,
        rab: armAb,
        rafx: 0,
        raf: 12,
        re: 8,
        lab: armAb - 18,
        laf: 20,
        le: 16,
        lla: 28,
        llf: 14,
        lk: 26,
        rla: 8,
        rk: 14,
        rf: 10,
        lf: 10,
        ny: -10,
      },
    ],
    [
      c + 0.25,
      {
        hy: Math.min(hy, -0.62) - 0.12,
        hx: -0.12,
        hr: -86,
        hp: 6,
        rab: 150,
        raf: 30,
        re: 30,
        lab: 140,
        laf: 40,
        le: 40,
        lla: 20,
        llf: 24,
        lk: 40,
        rk: 20,
      },
    ],
    [
      d - 0.3,
      {
        hy: -0.8,
        hx: -0.1,
        hr: -88,
        hp: 4,
        rab: 120,
        raf: 50,
        re: 40,
        lab: 110,
        laf: 60,
        le: 60,
        llf: 40,
        lk: 60,
        rk: 30,
      },
    ],
    [
      d,
      {
        hy: -0.8,
        hx: -0.1,
        hr: -88,
        hp: 4,
        rab: 110,
        raf: 60,
        re: 50,
        lab: 100,
        laf: 60,
        le: 70,
        llf: 45,
        lk: 70,
        rk: 35,
      },
    ],
  ];
}

function buildActionKeys() {
  const K = {};
  const k = (name, keys, opts) => (K[name] = { keys, opts });
  k(
    'pass',
    kickKeys(A.pass.contact, A.pass.dur, {
      back: 34,
      knee: 64,
      twist: 52,
      follow: 34,
      ankle: 8,
      lean: 10,
      contactHip: 16,
      contactKnee: 12,
      hipYaw: 14,
      hop: 0,
    }),
  );
  k('kickIn', K.pass.keys);
  k(
    'toePoke',
    kickKeys(A.toePoke.contact, A.toePoke.dur, {
      back: 20,
      knee: 50,
      twist: 0,
      follow: 30,
      ankle: -20,
      lean: 12,
      hop: 0,
    }),
  );
  k(
    'nutmeg',
    kickKeys(A.nutmeg.contact, A.nutmeg.dur, {
      back: 18,
      knee: 45,
      twist: 30,
      follow: 20,
      ankle: 0,
      lean: 14,
      hop: 0,
    }),
  );
  k(
    'selfPass',
    kickKeys(A.selfPass.contact, A.selfPass.dur, {
      back: 22,
      knee: 50,
      twist: 10,
      follow: 26,
      ankle: -10,
      lean: 14,
      hop: 0,
    }),
  );
  k(
    'shot',
    kickKeys(A.shot.contact, A.shot.dur, {
      back: 62,
      knee: 100,
      twist: 6,
      follow: 72,
      ankle: -42,
      lean: 16,
      hop: 0.05,
    }),
  );
  k(
    'finesse',
    kickKeys(A.finesse.contact, A.finesse.dur, {
      back: 50,
      knee: 88,
      twist: 34,
      follow: 64,
      ankle: -15,
      lean: 12,
      hipYaw: 16,
    }),
  );
  k(
    'longPass',
    kickKeys(A.longPass.contact, A.longPass.dur, {
      back: 58,
      knee: 94,
      twist: 18,
      follow: 80,
      ankle: -30,
      lean: -6,
      contactHip: 24,
      hop: 0.03,
    }),
  );
  k(
    'cross',
    kickKeys(A.cross.contact, A.cross.dur, {
      back: 56,
      knee: 92,
      twist: 30,
      follow: 78,
      ankle: -24,
      lean: -8,
      contactHip: 26,
      hipYaw: 18,
    }),
  );
  k(
    'gkKick',
    kickKeys(A.gkKick.contact, A.gkKick.dur, {
      back: 64,
      knee: 96,
      twist: 10,
      follow: 88,
      ankle: -36,
      lean: -10,
      contactHip: 28,
      hop: 0.06,
    }),
  );
  k(
    'volley',
    kickKeys(A.volley.contact, A.volley.dur, {
      back: 40,
      knee: 70,
      twist: 0,
      follow: 70,
      ankle: -40,
      lean: -4,
      contactHip: 60,
      contactKnee: 20,
      legAbd: 30,
      hop: 0.03,
    }).map(([t, p]) => [t, t > 0.05 && t < 0.6 ? { ...p, hr: 22 } : p]),
  );
  k('backheel', [
    [0, { ...READY }],
    [0.14, { ...READY, rlf: 30, rk: 40, sp: 8 }],
    [A.backheel.contact, { ...READY, rlf: -38, rk: 62, ran: 12, sp: 16, lk: 22, hy: -0.06 }],
    [0.42, { ...READY, rlf: -20, rk: 40 }],
    [A.backheel.dur, { ...READY }],
  ]);
  k('flick', [
    [0, { ...READY }],
    [0.16, { ...READY, rlf: 20, rk: 40, ran: 20, lk: 24, hy: -0.06 }],
    [A.flick.contact, { ...READY, rlf: 52, rk: 30, ran: 35, sp: -8, lk: 18, hy: -0.03, lab: 40, rab: 40 }],
    [0.5, { ...READY, rlf: 30, rk: 50, sp: -4 }],
    [A.flick.dur, { ...READY }],
  ]);
  k('solePull', [
    [0, { ...READY }],
    [0.1, { ...READY, rlf: 28, rk: 26, ran: 28 }],
    [A.solePull.contact, { ...READY, rlf: -6, rk: 34, ran: 22, sp: 10, lk: 20 }],
    [0.38, { ...READY, rlf: 2, rk: 22 }],
    [A.solePull.dur, { ...READY }],
  ]);
  k('croqueta', [
    [0, { ...READY }],
    [0.1, { ...READY, rla: -6, rlf: 14, rk: 22, rlt: 30, hx: 0.03 }],
    [A.croqueta.contact, { ...READY, rla: -18, rlf: 12, rk: 18, rlt: 45, hx: 0.06, lla: 14, lk: 20 }],
    [0.34, { ...READY, lla: 20, llf: 10, lk: 18, llt: 40, hx: 0.08 }],
    [A.croqueta.dur, { ...READY }],
  ]);
  k('stepover', [
    [0, { ...READY }],
    [0.14, { ...READY, rlf: 34, rk: 50, rla: -16, hx: 0.04, sr: 6 }],
    [0.3, { ...READY, rlf: 30, rk: 40, rla: 22, hx: -0.06, sr: -10, lk: 26 }],
    [0.46, { ...READY, rla: 14, rk: 22, hx: -0.08, hy: -0.08, lk: 30, sr: -12, lab: 40, rab: 20 }],
    [A.stepover.dur, { ...READY }],
  ]);
  k('roulette', [
    [0, { ...READY }],
    [A.roulette.contact, { ...READY, hyaw: -90, rlf: 14, ran: 25, rk: 20 }],
    [0.42, { ...READY, hyaw: -190, llf: 12, lan: 25, lk: 26, rk: 30 }],
    [0.65, { ...READY, hyaw: -300, rlf: 10, rk: 20 }],
    [A.roulette.dur, { ...READY, hyaw: -360 }],
  ]);
  k('fakeShot', [
    [0, { ...READY }],
    [0.2, { ...READY, ...ARMS_BAL, rlf: -52, rk: 92, ran: -30, lk: 30, sy: -16 }],
    [0.32, { ...READY, ...ARMS_BAL, rlf: 4, rk: 30, ran: -10, lk: 26, sy: 6, hx: -0.06 }],
    [A.fakeShot.dur, { ...READY }],
  ]);
  k('header', headerKeys(A.header.contact, A.header.dur));
  k('chest', [
    [0, { ...READY }],
    [0.12, { ...READY, sp: -14, hp: -6, lab: 48, rab: 48, laf: 10, raf: 10, le: 40, re: 40, np: 18 }],
    [
      A.chest.contact,
      {
        ...READY,
        sp: -24,
        hp: -8,
        lab: 55,
        rab: 55,
        laf: 4,
        raf: 4,
        le: 50,
        re: 50,
        np: 26,
        lk: 22,
        rk: 22,
        hy: -0.04,
      },
    ],
    [0.42, { ...READY, sp: 6, lab: 30, rab: 30, np: 12 }],
    [A.chest.dur, { ...READY }],
  ]);
  k('thigh', [
    [0, { ...READY }],
    [A.thigh.contact, { ...READY, rlf: 72, rk: 74, lk: 16, sp: 10, lab: 40, rab: 30, laf: 20 }],
    [0.36, { ...READY, rlf: 30, rk: 40 }],
    [A.thigh.dur, { ...READY }],
  ]);
  k('trap', [
    [0, { ...READY }],
    [A.trap.contact, { ...READY, rlf: 24, rk: 28, ran: 16, rlt: 20, lk: 22, sp: 10, hy: -0.05 }],
    [0.3, { ...READY, rlf: 8, rk: 16 }],
    [A.trap.dur, { ...READY }],
  ]);
  k('tackle', [
    [0, { ...READY }],
    [0.12, { ...READY, hy: -0.1, lk: 40, llf: 30, sp: 14, rlf: 10, rk: 40, lab: 30, rab: 30 }],
    [
      A.tackle.contact,
      {
        hy: -0.18,
        lk: 58,
        llf: 44,
        lan: 14,
        rlf: 52,
        rk: 12,
        rla: 16,
        rlt: 40,
        ran: 8,
        sp: 18,
        hp: 6,
        lab: 42,
        laf: 20,
        rab: 30,
        raf: -20,
        le: 40,
      },
    ],
    [0.5, { ...READY, hy: -0.1, lk: 40, rlf: 30, rk: 30 }],
    [A.tackle.dur, { ...READY }],
  ]);
  const slideEnd = {
    hy: -0.78,
    hp: -42,
    sp: 12,
    np: 20,
    rlf: 74,
    rk: 4,
    ran: -10,
    llf: 30,
    lk: 108,
    lla: 18,
    lab: 64,
    laf: -24,
    le: 20,
    rab: 48,
    raf: -10,
    re: 30,
  };
  k('slide', [
    [0, gaitPose(0.1, GAIT_PARAMS.run)],
    [0.16, { hy: -0.4, hp: -18, sp: 10, llf: 30, lk: 80, rlf: 50, rk: 30, lab: 40, rab: 40 }],
    [A.slide.contact, { ...slideEnd, rlf: 82 }],
    [0.9, slideEnd],
    [A.slide.dur, { ...slideEnd, rlf: 60, rk: 20 }],
  ]);
  k('charge', [
    [0, { ...READY }],
    [
      A.charge.contact,
      { ...READY, hr: 18, sr: 12, lc: 12, lab: 16, laf: -10, le: 70, hx: 0.06, lk: 30, rk: 20 },
    ],
    [A.charge.dur, { ...READY }],
  ]);
  const prone = {
    hy: -0.83,
    hp: 86,
    sp: 2,
    np: -40,
    hdp: -20,
    lab: 70,
    rab: 70,
    laf: 90,
    raf: 90,
    le: 80,
    re: 80,
    lk: 10,
    rk: 20,
    llf: -4,
    rlf: 0,
  };
  k('fall', [
    [0, { ...READY }],
    [0.16, { ...READY, sp: 30, hp: 20, lab: 30, rab: 30, laf: 70, raf: 70, lk: 30, rk: 50, rlf: -30 }],
    [0.5, { hy: -0.6, hp: 60, sp: 14, lab: 40, rab: 40, laf: 100, raf: 100, le: 30, re: 30, lk: 30, rk: 40 }],
    [0.75, prone],
    [A.fall.dur, prone],
  ]);
  k('getUp', [
    [0, prone],
    [
      0.35,
      {
        hy: -0.5,
        hp: 50,
        sp: 18,
        lk: 110,
        rk: 110,
        llf: 92,
        rlf: 90,
        lan: 20,
        ran: 20,
        lab: 20,
        rab: 20,
        laf: 60,
        raf: 60,
        le: 10,
        re: 10,
      },
    ],
    [0.7, { hy: -0.2, hp: 24, sp: 14, lk: 62, rk: 62, llf: 50, rlf: 50, lab: 20, rab: 20 }],
    [A.getUp.dur, { ...NEUTRAL }],
  ]);
  k('getUpBack', [
    [0, slideEnd],
    [
      0.4,
      { hy: -0.6, hp: -10, sp: 30, lk: 120, rk: 110, llf: 100, rlf: 95, lab: 30, rab: 30, laf: 40, raf: 40 },
    ],
    [0.72, { hy: -0.22, hp: 20, sp: 14, lk: 64, rk: 64, llf: 50, rlf: 50 }],
    [A.getUp.dur, { ...NEUTRAL }],
  ]);
  const hold = { laf: 60, raf: 60, lab: 18, rab: 18, le: 92, re: 92, lf: 40, rf: 40 };
  k('throwIn', [
    [0, { ...READY, ...hold }],
    [
      0.45,
      {
        ...READY,
        laf: 168,
        raf: 168,
        lab: 14,
        rab: 14,
        le: 110,
        re: 110,
        sp: -24,
        hp: -6,
        np: -12,
        lk: 18,
        rlf: -12,
        rk: 22,
        lf: 40,
        rf: 40,
      },
    ],
    [
      A.throwIn.contact,
      {
        ...READY,
        laf: 140,
        raf: 140,
        lab: 14,
        rab: 14,
        le: 18,
        re: 18,
        sp: 12,
        np: 10,
        lk: 14,
        rlf: -16,
        rk: 14,
      },
    ],
    [1.0, { ...READY, laf: 95, raf: 95, le: 10, re: 10, sp: 18 }],
    [A.throwIn.dur, { ...READY }],
  ]);
  k('gkDiveLow', diveKeys(A.gkDiveLow.contact, A.gkDiveLow.dur, 'low'));
  k('gkDiveMid', diveKeys(A.gkDiveMid.contact, A.gkDiveMid.dur, 'mid'));
  k('gkDiveHigh', diveKeys(A.gkDiveHigh.contact, A.gkDiveHigh.dur, 'high'));
  k('gkCatch', [
    [0, gkReadyPose(0)],
    [
      A.gkCatch.contact,
      {
        ...gkReadyPose(0),
        laf: 72,
        raf: 72,
        lab: 14,
        rab: 14,
        le: 88,
        re: 88,
        lf: 60,
        rf: 60,
        sp: 20,
        hy: -0.1,
      },
    ],
    [0.4, { ...READY, laf: 50, raf: 50, lab: 16, rab: 16, le: 120, re: 120, lf: 70, rf: 70, sp: 16 }],
    [
      A.gkCatch.dur,
      { ...READY, laf: 50, raf: 50, lab: 16, rab: 16, le: 115, re: 115, lf: 60, rf: 60, sp: 8 },
    ],
  ]);
  k('gkPunch', [
    [0, gkReadyPose(0)],
    [0.12, { ...gkReadyPose(0), hy: -0.2, laf: 60, raf: 60, le: 110, re: 110, lf: 90, rf: 90 }],
    [
      A.gkPunch.contact,
      {
        hy: 0.28,
        lk: 40,
        rk: 60,
        llf: 20,
        rlf: 40,
        laf: 155,
        raf: 155,
        lab: 10,
        rab: 10,
        le: 6,
        re: 6,
        lf: 95,
        rf: 95,
        sp: -4,
      },
    ],
    [0.5, { hy: -0.08, lk: 40, rk: 40, laf: 80, raf: 80, le: 40, re: 40 }],
    [A.gkPunch.dur, { ...READY }],
  ]);
  const ballHold = { laf: 50, lab: 16, le: 115, lf: 60 };
  k('gkThrow', [
    [0, { ...READY, ...ballHold, raf: 50, rab: 16, re: 115, rf: 60 }],
    [
      0.3,
      { ...READY, laf: 80, lab: 30, le: 20, rab: 40, raf: -45, re: 40, rf: 60, sy: -26, llf: 20, lk: 20 },
    ],
    [
      A.gkThrow.contact,
      {
        ...READY,
        laf: 20,
        lab: 20,
        le: 30,
        rab: 20,
        raf: 150,
        re: 8,
        rf: 20,
        sy: 18,
        sp: 14,
        llf: 26,
        lk: 26,
        rlf: -14,
      },
    ],
    [0.78, { ...READY, raf: 70, re: 20, sp: 14, sy: 10 }],
    [A.gkThrow.dur, { ...READY }],
  ]);
  k('gkSmother', [
    [0, gkReadyPose(0)],
    [
      0.16,
      { hy: -0.3, hp: 40, sp: 20, lk: 70, rk: 70, llf: 50, rlf: 50, laf: 70, raf: 70, lab: 20, rab: 20 },
    ],
    [
      A.gkSmother.contact,
      {
        hy: -0.74,
        hp: 78,
        sp: 6,
        np: -40,
        lk: 10,
        rk: 20,
        llf: -10,
        rlf: -6,
        laf: 140,
        raf: 140,
        lab: 22,
        rab: 22,
        le: 20,
        re: 20,
        lf: 40,
        rf: 40,
      },
    ],
    [
      A.gkSmother.dur,
      {
        hy: -0.8,
        hp: 84,
        np: -40,
        lk: 20,
        rk: 30,
        laf: 110,
        raf: 110,
        lab: 30,
        rab: 30,
        le: 60,
        re: 60,
        lf: 70,
        rf: 70,
      },
    ],
  ]);
  const cruz = {
    hy: -0.42,
    hp: 6,
    sp: 6,
    llf: 68,
    lk: 112,
    lan: -10,
    rla: 62,
    rlf: 6,
    rk: 4,
    rlt: 30,
    lab: 84,
    rab: 84,
    laf: 18,
    raf: 18,
    le: 10,
    re: 10,
    lf: 10,
    rf: 10,
  };
  k('gkCross', [
    [0, gkReadyPose(0)],
    [A.gkCross.contact, cruz],
    [0.75, cruz],
    [A.gkCross.dur, { ...gkReadyPose(0) }],
  ]);
  k('brake', [
    [0, gaitPose(0.2, GAIT_PARAMS.run)],
    [
      0.18,
      {
        hy: -0.12,
        hp: -12,
        sp: -10,
        llf: 34,
        lk: 36,
        rlf: -4,
        rk: 40,
        lan: 18,
        ran: 0,
        lab: 38,
        rab: 38,
        laf: 30,
        raf: 30,
        le: 40,
        re: 40,
      },
    ],
    [A.brake.dur, { ...READY }],
  ]);
  k('turn180', [
    [0, { ...READY }],
    [
      0.2,
      { hy: -0.12, sp: 14, hp: 8, hyaw: 20, sy: 30, llf: 30, lk: 46, rlf: -10, rk: 30, lab: 40, rab: 30 },
    ],
    [A.turn180.dur, { ...READY }],
  ]);
  // ---- emociones ----
  const cel = (keys) => keys;
  k(
    'cel_avion',
    cel([
      [0, { lab: 88, rab: 88, laf: 0, raf: 0, le: 4, re: 4, lf: 0, rf: 0, sr: 0 }],
      [0.8, { lab: 90, rab: 86, le: 4, re: 4, sr: 16, hr: 6, lf: 0, rf: 0 }],
      [1.6, { lab: 86, rab: 90, le: 4, re: 4, sr: -16, hr: -6, lf: 0, rf: 0 }],
      [2.4, { lab: 90, rab: 86, le: 4, re: 4, sr: 14, lf: 0, rf: 0 }],
      [A.celebrate.dur, { lab: 88, rab: 88, le: 4, re: 4, lf: 0, rf: 0 }],
    ]),
  );
  const pump = (t, up) => ({
    raf: up ? 165 : 120,
    rab: 30,
    re: up ? 30 : 110,
    rf: 95,
    rth: 80,
    laf: 40,
    lab: 30,
    le: 100,
    lf: 95,
    sp: up ? -10 : 4,
    np: up ? -24 : 0,
  });
  k(
    'cel_puno',
    cel([
      [0, pump(0, 0)],
      [0.4, pump(0, 1)],
      [0.8, pump(0, 0)],
      [1.2, pump(0, 1)],
      [1.6, pump(0, 0)],
      [2.0, pump(0, 1)],
      [2.6, pump(0, 0)],
      [A.celebrate.dur, pump(0, 1)],
    ]),
  );
  const sky = {
    laf: 172,
    raf: 172,
    lab: 12,
    rab: 12,
    le: 6,
    re: 6,
    lf: 90,
    rf: 90,
    lth: 70,
    rth: 70,
    sp: -12,
    np: -30,
    hdp: -20,
  };
  k(
    'cel_cielo',
    cel([
      [0, { ...NEUTRAL }],
      [0.5, sky],
      [2.6, { ...sky, laf: 168, raf: 168 }],
      [A.celebrate.dur, sky],
    ]),
  );
  const salute = { raf: 70, rab: 70, re: 135, rf: 0, rth: 0, sp: -4, np: -6, at: 0 };
  k(
    'cel_saludo',
    cel([
      [0, { ...NEUTRAL }],
      [0.4, salute],
      [2.6, salute],
      [A.celebrate.dur, salute],
    ]),
  );
  const hug = { laf: 70, raf: 70, lab: 78, rab: 78, le: 55, re: 55, lf: 50, rf: 50, sp: 18, np: 10 };
  k(
    'cel_grupo',
    cel([
      [0, { ...NEUTRAL }],
      [0.6, hug],
      [1.4, { ...hug, hx: 0.04, hr: 4 }],
      [2.2, { ...hug, hx: -0.04, hr: -4 }],
      [A.celebrate.dur, hug],
    ]),
  );
  const knees = {
    hy: -0.56,
    hp: -26,
    sp: -18,
    np: -30,
    hdp: -20,
    llf: -14,
    rlf: -14,
    lk: 112,
    rk: 112,
    lan: -40,
    ran: -40,
    lab: 100,
    rab: 100,
    laf: 20,
    raf: 20,
    le: 10,
    re: 10,
    lf: 10,
    rf: 10,
  };
  k(
    'cel_rodillas',
    cel([
      [0, gaitPose(0.3, GAIT_PARAMS.run)],
      [0.35, { ...knees, hy: -0.4 }],
      [0.7, knees],
      [2.6, { ...knees, lab: 110, rab: 110 }],
      [A.celebrate.dur, knees],
    ]),
  );
  const jumpUp = {
    hy: 0.34,
    lk: 70,
    rk: 80,
    llf: 40,
    rlf: 50,
    laf: 160,
    raf: 165,
    lab: 20,
    rab: 20,
    le: 40,
    re: 30,
    lf: 95,
    rf: 95,
    sp: -14,
    np: -26,
  };
  const crouch = {
    hy: -0.2,
    lk: 70,
    rk: 70,
    llf: 56,
    rlf: 56,
    lan: 20,
    ran: 20,
    hp: 20,
    sp: 16,
    laf: 20,
    raf: 20,
    le: 90,
    re: 90,
    lf: 95,
    rf: 95,
  };
  k(
    'cel_salto',
    cel([
      [0, { ...NEUTRAL }],
      [0.4, crouch],
      [0.75, jumpUp],
      [1.1, crouch],
      [1.6, { ...NEUTRAL, laf: 150, raf: 150, le: 60, re: 60, lf: 95, rf: 95 }],
      [A.celebrate.dur, { ...NEUTRAL, laf: 150, raf: 150, le: 60, re: 60, lf: 95, rf: 95 }],
    ]),
  );
  const onHead = {
    laf: 128,
    raf: 128,
    lab: 52,
    rab: 52,
    le: 148,
    re: 148,
    lf: 30,
    rf: 30,
    sp: 8,
    np: 14,
    hdp: 18,
  };
  k('disappoint', [
    [0, { ...NEUTRAL }],
    [0.45, onHead],
    [1.8, { ...onHead, hdp: 26, ny: 8 }],
    [A.disappoint.dur, onHead],
  ]);
  const lament = {
    hy: -0.34,
    lk: 80,
    rk: 80,
    llf: 70,
    rlf: 70,
    lan: 20,
    ran: 20,
    hp: 36,
    sp: 24,
    laf: 86,
    raf: 86,
    lab: 24,
    rab: 24,
    le: 140,
    re: 140,
    np: 30,
    hdp: 20,
    lf: 40,
    rf: 40,
  };
  k('lament', [
    [0, { ...NEUTRAL }],
    [0.5, lament],
    [A.lament.dur, lament],
  ]);
  const clap = (open) => ({
    laf: 70,
    raf: 70,
    lab: open ? 30 : 14,
    rab: open ? 30 : 14,
    le: 92,
    re: 92,
    lf: 5,
    rf: 5,
    np: -10,
  });
  const claps = [];
  for (let i = 0; i <= 12; i++) claps.push([(i / 12) * A.applaud.dur, clap(i % 2 === 0)]);
  k('applaud', claps);
  const wave = (s) => ({ rab: 150, raf: 20, re: 30, rat: s * 25, rf: 0, rth: 0, np: -6 });
  k('greet', [
    [0, { ...NEUTRAL }],
    [0.35, wave(1)],
    [0.7, wave(-1)],
    [1.05, wave(1)],
    [1.4, wave(-1)],
    [A.greet.dur, { ...NEUTRAL }],
  ]);
  const palms = (s) => ({
    lab: 42,
    rab: 42,
    laf: 30,
    raf: 30,
    le: 70,
    re: 70,
    lat: -40,
    rat: -40,
    lf: 0,
    rf: 0,
    ny: s * 14,
    sp: -4,
  });
  k('protest', [
    [0, { ...NEUTRAL }],
    [0.3, palms(1)],
    [0.7, palms(-1)],
    [1.1, palms(1)],
    [A.protest.dur, { ...NEUTRAL }],
  ]);
  // ---- árbitros ----
  const whistle = { raf: 68, rab: 22, re: 148, rf: 60, np: -8, hdp: -6 };
  k('whistle', [
    [0, { ...NEUTRAL }],
    [0.25, whistle],
    [0.75, whistle],
    [A.whistle.dur, { ...NEUTRAL }],
  ]);
  const pointP = { rab: 82, raf: 40, re: 2, rf: 80, rth: 40, sy: -10, ny: -20 };
  k('point', [
    [0, { ...NEUTRAL }],
    [0.3, pointP],
    [1.0, pointP],
    [A.point.dur, { ...NEUTRAL }],
  ]);
  const card = { rab: 18, raf: 176, re: 0, rf: 70, rth: 60, sp: -4, np: -10 };
  k('card', [
    [0, { ...NEUTRAL }],
    [0.4, card],
    [1.3, card],
    [A.card.dur, { ...NEUTRAL }],
  ]);
  const flag = { rab: 24, raf: 172, re: 4, rf: 90, rth: 70 };
  k('flag', [
    [0, { ...NEUTRAL }],
    [0.35, flag],
    [1.2, flag],
    [A.flag.dur, { ...NEUTRAL }],
  ]);
  return K;
}

let LIB = null;
// Devuelve la biblioteca completa (se construye una vez; unos 140 clips).
export function getClipLibrary() {
  if (LIB) return LIB;
  const clips = {};
  const add = (c) => (clips[c.name] = c);
  for (const [name, P] of Object.entries(GAIT_PARAMS))
    add(clipFromFn(name, GAITS[name].cycle, (t) => gaitPose(t / GAITS[name].cycle, P)));
  add(clipFromFn('strafeL', GAITS.strafe.cycle, (t) => strafePose(t / GAITS.strafe.cycle, 1)));
  add(clipFromFn('strafeR', GAITS.strafe.cycle, (t) => strafePose(t / GAITS.strafe.cycle, -1)));
  add(clipFromFn('idle', 6.4, idlePose));
  add(clipFromFn('gkReady', 1.2, gkReadyPose));
  add(
    clipFromFn('gkStrafeL', GAITS.strafe.cycle, (t) => ({
      ...strafePose(t / GAITS.strafe.cycle, 1),
      laf: 36,
      raf: 36,
      lab: 36,
      rab: 36,
      le: 46,
      re: 46,
      lf: 12,
      rf: 12,
    })),
  );
  add(
    clipFromFn('gkStrafeR', GAITS.strafe.cycle, (t) => ({
      ...strafePose(t / GAITS.strafe.cycle, -1),
      laf: 36,
      raf: 36,
      lab: 36,
      rab: 36,
      le: 46,
      re: 46,
      lf: 12,
      rf: 12,
    })),
  );
  const K = buildActionKeys();
  for (const [name, { keys }] of Object.entries(K)) {
    const dur = keys[keys.length - 1][0];
    const loop = /^cel_|applaud/.test(name);
    add(clipFromKeys(name + '_R', dur, keys, { loop: false }));
    add(
      clipFromKeys(
        name + '_L',
        dur,
        keys.map(([t, p]) => [t, mirror({ ...NEUTRAL, ...p })]),
        { loop: false },
      ),
    );
    if (loop || /disappoint|protest|whistle|point|card|flag|greet/.test(name))
      add(upperBodyClip(clips[name + '_R']));
  }
  LIB = clips;
  return clips;
}
export { GAIT_PARAMS };
