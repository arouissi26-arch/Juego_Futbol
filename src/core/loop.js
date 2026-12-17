// Bucle de paso fijo con acumulador e interpolación para el render.
export const SIM_HZ = 60;
export const DT = 1 / SIM_HZ;

export function createFixedLoop({ step, render, maxSteps = 6 }) {
  let acc = 0;
  let last = 0;
  let running = false;
  let raf = 0;
  const loop = {
    timeScale: 1,
    paused: false,
    alpha: 0,
    frame(now) {
      if (!running) return;
      const dtReal = last ? Math.min(0.25, (now - last) / 1000) : 0;
      last = now;
      if (!loop.paused) acc += dtReal * loop.timeScale;
      let n = 0;
      while (acc >= DT && n < maxSteps) {
        step(DT);
        acc -= DT;
        n++;
      }
      if (n === maxSteps) acc = 0; // evita la espiral de la muerte
      loop.alpha = acc / DT;
      render(loop.alpha, dtReal);
      raf = requestAnimationFrame(loop.frame);
    },
    start() {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(loop.frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    // avanza n pasos de forma síncrona (pruebas)
    advance(nSteps) {
      for (let i = 0; i < nSteps; i++) step(DT);
      render(0, nSteps * DT);
    },
  };
  return loop;
}
