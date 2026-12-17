// RNG con semilla (mulberry32). El estado vive en un objeto serializable { s }.
export function seedRng(seed) {
  return { s: seed >>> 0 || 0x9e3779b9 };
}
export function rand(r) {
  let t = (r.s = (r.s + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (r, a, b) => a + (b - a) * rand(r);
export const randInt = (r, n) => Math.floor(rand(r) * n);
export const chance = (r, p) => rand(r) < p;
// gaussiana aproximada (suma de 3 uniformes)
export const randNormal = (r) => (rand(r) + rand(r) + rand(r) - 1.5) * 1.15;
