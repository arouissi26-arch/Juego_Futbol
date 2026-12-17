import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const file = process.argv[2],
  b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto((/^https?:/.test(file) ? file : pathToFileURL(file).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let d = __footballDebug,
    stats = { keeper: [], defense: [], passing: [] };
  function rand(seed) {
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function move(down, key) {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }));
  }
  for (let sign of [1, -1])
    for (let z of [0, 1.5, 3])
      for (let seed of [1, 2, 3, 4]) {
        rand(seed);
        d.testSetup();
        d.testHalf(sign);
        let players = [];
        for (let t of [0, 1])
          for (let i = 0; i <= 10; i++) players.push({ team: t, i, x: t === 0 ? -25 : 15, z: (i - 5) * 5 });
        players.push({ team: 0, i: 10, x: sign * 39, z }, { team: 1, i: 0, x: sign * 49, z: 0 });
        d.testSetup({ players, owner: [0, 10], controlled: 10, ball: [sign * 39.65, 0.2, z] });
        d.testHalf(sign);
        move(true, sign === 1 ? 'ArrowRight' : 'ArrowLeft');
        move(true, 'Shift');
        let end;
        for (let i = 0; i < 250; i++) {
          d.simulate(1, 1 / 60, 20);
          end = d.getState();
          if (end.score[0] || end.owner === 1 || end.restart) break;
        }
        move(false, sign === 1 ? 'ArrowRight' : 'ArrowLeft');
        move(false, 'Shift');
        stats.keeper.push({
          sign,
          z,
          seed,
          goal: !!end.score[0],
          keeper: !end.score[0] && end.owner === 1,
          holding: !end.score[0] && d.keepers().find((k) => k.team === 1)?.holding,
          owner: end.owner,
          ball: end.ball,
        });
      }
  for (let seed = 1; seed <= 20; seed++) {
    rand(seed);
    d.testSetup();
    let players = [];
    for (let t of [0, 1])
      for (let i = 0; i <= 10; i++) players.push({ team: t, i, x: t === 0 ? -35 : 30, z: (i - 5) * 5 });
    players.push(
      { team: 0, i: 10, x: 0, z: 0 },
      { team: 1, i: 3, x: 10, z: 0 },
      { team: 1, i: 2, x: 15, z: 6 },
      { team: 1, i: 4, x: 17, z: -6 },
      { team: 1, i: 0, x: 49, z: 0 },
    );
    d.testSetup({ players, owner: [0, 10], controlled: 10, ball: [0.65, 0.2, 0] });
    move(true, 'ArrowRight');
    move(true, 'Shift');
    let s;
    for (let i = 0; i < 360; i++) {
      d.simulate(1, 1 / 60, 20);
      s = d.getState();
      if (s.owner !== 0 || s.score[0] || s.restart) break;
    }
    move(false, 'ArrowRight');
    move(false, 'Shift');
    stats.defense.push({ seed, goal: !!s.score[0], possession: s.owner, ball: s.ball });
  }
  for (let seed = 1; seed <= 24; seed++) {
    rand(seed);
    let players = [];
    for (let t of [0, 1])
      for (let i = 0; i <= 10; i++) players.push({ team: t, i, x: t === 0 ? -35 : 35, z: (i - 5) * 5 });
    players.push(
      { team: 1, i: 7, x: 0, z: 0 },
      { team: 1, i: 8, x: -10, z: ((seed % 3) - 1) * 4 },
      { team: 1, i: 9, x: -8, z: 8 },
      { team: 1, i: 10, x: -12, z: -8 },
      { team: 0, i: 0, x: -49, z: 0 },
    );
    d.testSetup({ players, owner: [1, 7], ball: [-0.65, 0.2, 0], decision: 0, cooldown: 10 });
    let started = false,
      receiver = null,
      outcome = 'none',
      time = 0;
    for (let i = 0; i < 360; i++) {
      d.simulate(1, 1 / 60, 20);
      let s = d.getState(),
        it = d.passIntent();
      if (it && !started) {
        started = true;
        receiver = it.receiver;
      }
      if (started && d.testStats?.().firstTouch[1] > 0) {
        outcome = 'first-touch';
        time = i / 60;
        break;
      }
      if (started && (s.owner !== null || s.restart)) {
        outcome =
          s.owner === 1
            ? d.ownerPlayer()?.i === receiver
              ? 'completed'
              : 'other teammate'
            : s.owner === 0
              ? 'intercepted'
              : 'restart';
        time = i / 60;
        break;
      }
    }
    stats.passing.push({ seed, started, receiver, outcome, time });
  }
  return stats;
});
console.log(
  JSON.stringify({
    keeper: {
      total: r.keeper.length,
      goals: r.keeper.filter((x) => x.goal).length,
      possessions: r.keeper.filter((x) => x.keeper).length,
      rows: r.keeper,
    },
    defense: {
      total: r.defense.length,
      goals: r.defense.filter((x) => x.goal).length,
      turnovers: r.defense.filter((x) => x.possession !== 0).length,
      rows: r.defense,
    },
    passing: {
      total: r.passing.length,
      attempts: r.passing.filter((x) => x.started).length,
      completed: r.passing.filter((x) => x.outcome === 'completed' || x.outcome === 'first-touch').length,
      firstTouch: r.passing.filter((x) => x.outcome === 'first-touch').length,
      rows: r.passing,
    },
  }),
);
assert.deepEqual(errs, []);
await b.close();
