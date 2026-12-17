// Small, deterministic presentation director; it never advances match physics.
export function createDirector() {
  return { scene: null, time: 0, data: null };
}
export function beginScene(d, scene, data = {}) {
  if (d.scene) return false;
  d.scene = scene;
  d.time = 0;
  d.data = data;
  return true;
}
export function endScene(d) {
  const data = d.data;
  d.scene = null;
  d.time = 0;
  d.data = null;
  return data;
}
export function advanceScene(d, dt) {
  if (!d.scene) return null;
  d.time += Math.max(0, dt);
  return { scene: d.scene, time: d.time, data: d.data };
}
export const SCENE_DURATION = { intro: 14, goal: 12, halftime: 7, fulltime: 7 };
// Replay only captures actual transforms; no physics or AI is rerun.
export function makeReplayBuffer(duration = 6, interval = 0.1) {
  return { duration, interval, last: -Infinity, frames: [] };
}
export function pushReplay(buffer, frame, force = false) {
  if (!force && frame.time - buffer.last < buffer.interval) return;
  buffer.last = frame.time;
  buffer.frames.push(frame);
  while (buffer.frames.length > 1 && frame.time - buffer.frames[0].time > buffer.duration)
    buffer.frames.shift();
}
export function replayAt(frames, time) {
  if (!frames.length) return null;
  if (frames.length === 1 || time <= frames[0].time) return { a: frames[0], b: frames[0], alpha: 0 };
  for (let i = 1; i < frames.length; i++)
    if (time <= frames[i].time) {
      let a = frames[i - 1],
        b = frames[i];
      return { a, b, alpha: Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time || 1))) };
    }
  return { a: frames.at(-1), b: frames.at(-1), alpha: 0 };
}
