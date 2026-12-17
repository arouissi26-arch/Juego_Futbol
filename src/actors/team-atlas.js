// Atlas por equipo (1024×1024): escudo, patrocinador, dígitos del dorsal y nombres en la espalda.
// Un solo canvas por equipo en el partido; cambiar de equipo lo redibuja (no crea texturas nuevas).
import * as THREE from 'three';

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

export function luminance(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
export const contrast = (bg, a = '#ffffff', b = '#111111') => (luminance(bg) > 0.55 ? b : a);

// Escudo generado: forma, partición, iniciales y estrellas (diseño original por equipo)
export function drawCrest(ctx, team, x, y, size) {
  const c = team.colors;
  const seed = [...team.name].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const shape = team.crestShape ?? seed % 4;
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  const s = size / 2 - 6;
  const path = new Path2D();
  if (shape === 0) {
    path.moveTo(-s * 0.85, -s * 0.9);
    path.lineTo(s * 0.85, -s * 0.9);
    path.lineTo(s * 0.85, s * 0.05);
    path.quadraticCurveTo(s * 0.8, s * 0.75, 0, s);
    path.quadraticCurveTo(-s * 0.8, s * 0.75, -s * 0.85, s * 0.05);
    path.closePath();
  } else if (shape === 1) path.arc(0, 0, s * 0.95, 0, Math.PI * 2);
  else if (shape === 2) {
    path.moveTo(0, -s);
    path.lineTo(s * 0.9, 0);
    path.lineTo(0, s);
    path.lineTo(-s * 0.9, 0);
    path.closePath();
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      if (i) path.lineTo(Math.cos(a) * s, Math.sin(a) * s);
      else path.moveTo(Math.cos(a) * s, Math.sin(a) * s);
    }
    path.closePath();
  }
  ctx.fillStyle = c.shirt2;
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = c.shirt;
  const part = (seed >> 3) % 3;
  if (part === 0) ctx.fillRect(-s, -s, s, s * 2);
  else if (part === 1) for (let i = -3; i < 3; i++) ctx.fillRect(i * s * 0.34, -s, s * 0.17, s * 2);
  else {
    ctx.rotate(-0.6);
    ctx.fillRect(-s * 2, -s * 0.22, s * 4, s * 0.44);
  }
  ctx.restore();
  ctx.lineWidth = size * 0.05;
  ctx.strokeStyle = c.trim || '#f2c94c';
  ctx.stroke(path);
  ctx.fillStyle = contrast(c.shirt);
  ctx.strokeStyle = contrast(c.shirt) === '#ffffff' ? '#111' : '#fff';
  ctx.lineWidth = size * 0.035;
  ctx.font = `900 ${size * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(team.short, 0, s * 0.12);
  ctx.fillText(team.short, 0, s * 0.12);
  ctx.fillStyle = c.trim || '#f2c94c';
  const stars = (seed >> 5) % 4;
  for (let i = 0; i < stars; i++) star(ctx, (i - (stars - 1) / 2) * s * 0.36, -s * 0.58, s * 0.13);
  ctx.restore();
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
}

export function createTeamAtlas() {
  const canvas =
    typeof OffscreenCanvas !== 'undefined' && false
      ? new OffscreenCanvas(1024, 1024)
      : document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return { canvas, tex, ctx: canvas.getContext('2d') };
}

const imgCache = new Map();
function loadImage(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
  imgCache.set(src, p);
  return p;
}

// Redibuja el atlas para un equipo y sus jugadores. `names` = 16 apellidos.
export async function paintTeamAtlas(atlas, team, names = []) {
  const { ctx, tex } = atlas;
  ctx.clearRect(0, 0, 1024, 1024);
  if (team.crest) {
    const im = await loadImage(team.crest);
    if (im) {
      const k = Math.min(240 / im.width, 240 / im.height);
      ctx.drawImage(im, 128 - (im.width * k) / 2, 128 - (im.height * k) / 2, im.width * k, im.height * k);
    } else drawCrest(ctx, team, 0, 0, 256);
  } else drawCrest(ctx, team, 0, 0, 256);
  // patrocinador ficticio
  const txt = contrast(team.colors.shirt);
  ctx.fillStyle = txt;
  ctx.font = `900 86px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(640, 64);
  const w = Math.min(700, ctx.measureText(team.sponsor || 'NOVA').width);
  ctx.scale(Math.min(1, 700 / Math.max(1, ctx.measureText(team.sponsor || 'NOVA').width)), 1);
  ctx.fillText((team.sponsor || 'NOVA').toUpperCase(), 0, 6);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(640 - w / 2 - 34, 64, 18, 0, Math.PI * 2);
  ctx.fill();
  // dígitos
  const numFill = team.colors.number || txt;
  const numStroke = contrast(numFill, '#ffffff', '#111111');
  ctx.font = `900 88px ${FONT}`;
  for (let d = 0; d < 10; d++) {
    const cx = 256 + d * 64 + 32,
      cy = 128 + 50;
    ctx.lineWidth = 6;
    ctx.strokeStyle = numStroke;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(0.62, 1);
    ctx.strokeText(String(d), 0, 0);
    ctx.fillStyle = numFill;
    ctx.fillText(String(d), 0, 0);
    ctx.restore();
  }
  // nombres
  ctx.font = `900 38px ${FONT}`;
  names.slice(0, 16).forEach((n, i) => {
    ctx.fillStyle = numFill;
    const y = 256 + i * 48 + 26;
    const m = ctx.measureText(n.toUpperCase()).width;
    ctx.save();
    ctx.translate(512, y);
    ctx.scale(Math.min(1, 900 / m), 1);
    ctx.fillText(n.toUpperCase(), 0, 0);
    ctx.restore();
  });
  tex.needsUpdate = true;
  return atlas;
}
