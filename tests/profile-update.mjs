import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } });
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1200);
await p.click('[data-open=play]');
await p.click('#start');
let client = await p.context().newCDPSession(p);
await client.send('Profiler.enable');
await client.send('Profiler.setSamplingInterval', { interval: 1000 });
await client.send('Profiler.start');
let vals = await p.evaluate(() => {
  Math.random = () => 0.5;
  let d = __footballDebug,
    r = [];
  for (let i = 0; i < 5; i++) {
    d.testSetup({ ball: [0, 5, 0], velocity: [0, 0, 0], cooldown: 999 });
    let st = performance.now();
    d.simulate(800, 1 / 60, 1);
    r.push(performance.now() - st);
  }
  return r;
});
let { profile } = await client.send('Profiler.stop'),
  nodes = new Map(profile.nodes.map((n) => [n.id, n])),
  time = {};
for (let i = 0; i < (profile.samples || []).length; i++) {
  let n = nodes.get(profile.samples[i]),
    k = n?.callFrame.functionName || '(anonymous)',
    dt = profile.timeDeltas?.[i] || 1000;
  time[k] = (time[k] || 0) + dt;
}
console.log('RUNS', JSON.stringify(vals));
console.log(
  'TOP',
  JSON.stringify(
    Object.entries(time)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 35),
  ),
);
await b.close();
