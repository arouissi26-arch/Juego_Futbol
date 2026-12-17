import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1700);
await p.click('[data-open=play]');
await p.click('#start');
for (let half of [1, -1])
  for (let team of [0, 1]) {
    let setup = await p.evaluate(
      ({ half, team }) => {
        let d = __footballDebug;
        d.testSetup();
        d.testHalf(half);
        let ownSide = (team === 0 ? -1 : 1) * half,
          spot = 47.5 * ownSide;
        d.testSetup({
          players: [
            ...Array.from({ length: 10 }, (_, j) => ({ team, i: j + 1, x: 0, z: (j - 5) * 5 })),
            ...Array.from({ length: 10 }, (_, j) => ({ team: 1 - team, i: j + 1, x: 0, z: (j - 5) * 5 })),
            { team, i: 0, x: spot - ownSide * 1.5, z: 0 },
            { team, i: 4, x: spot - ownSide * 15, z: 5 },
            { team: 1 - team, i: 9, x: spot - ownSide * 6, z: 0 },
          ],
          ball: [spot, 0.2, 0],
          cooldown: 20,
        });
        d.testHalf(half);
        d.restart(team, 'SAQUE DE PUERTA', spot, 0);
        d.simulate(1);
        let state = d.getState();
        return {
          taker: state.restart?.taker,
          owner: state.owner,
          side: Math.sign(spot),
          ball: state.ball,
          selected: d.selectedPlayer(),
        };
      },
      { half, team },
    );
    assert.equal(setup.taker, 0, JSON.stringify(setup));
    if (team === 0) assert.equal(setup.selected.i, 0);
    let result = await p.evaluate(
      ({ team, side }) => {
        let d = __footballDebug,
          seen = null,
          wait = 0;
        for (let i = 0; i < 1800; i++) {
          d.simulate(1);
          let s = d.getState();
          if (!s.restart) {
            seen = s;
            wait = i;
            break;
          }
          if (s.restart.time <= 0 && team === 0) {
            let inside = s.restart.opponents.some((q) => q.x * side > 36 && Math.abs(q.z) < 20.16);
            if (inside) throw Error('Saque autorizado con rival dentro del área');
            d.testChargeRelease('x', 0.6, -side, 0);
            d.simulate(1);
            seen = d.getState();
            wait = i;
            break;
          }
        }
        if (!seen || seen.restart) throw Error('No salió el saque ' + JSON.stringify(seen?.restart));
        let immediately = seen.velocity,
          start = seen.ball,
          maxDist = 0,
          touches = [];
        for (let i = 0; i < 240; i++) {
          d.simulate(1);
          let st = d.getState(),
            o = d.ownerPlayer();
          maxDist = Math.max(maxDist, Math.hypot(st.ball[0] - start[0], st.ball[2] - start[2]));
          if (o && !touches.some((v) => v.team === o.team && v.i === o.i)) touches.push(o);
        }
        return {
          wait,
          immediately,
          after: d.getState(),
          selected: d.selectedPlayer(),
          maxDist,
          touches,
          last: d.lastGoalKick(),
        };
      },
      { team, side: setup.side },
    );
    assert.ok(Math.hypot(...result.immediately) > 1, JSON.stringify(result));
    assert.ok(result.wait < 1800);
    assert.equal(result.last.taker, 0);
    assert.ok(
      result.last.opponents.every((q) => q.x * result.last.side <= 36 || Math.abs(q.z) >= 20.16),
      JSON.stringify(result.last),
    );
    assert.ok(result.after.ball.every(Number.isFinite));
    assert.ok(result.maxDist > 5, JSON.stringify(result));
    console.log(
      'OK saque portero',
      JSON.stringify({
        half,
        team,
        wait: result.wait,
        velocity: result.immediately,
        ball: result.after.ball,
        owner: result.after.owner,
        restart: result.after.restart?.type,
        maxDist: result.maxDist,
        touches: result.touches,
      }),
    );
  }
for (const half of [1, -1])
  for (const defendingTeam of [0, 1]) {
    let out = await p.evaluate(
      ({ half, defendingTeam }) => {
        let d = __footballDebug;
        d.testSetup();
        d.testHalf(half);
        let side = (defendingTeam === 0 ? -1 : 1) * half;
        d.out(side * 53, 8, 1 - defendingTeam);
        d.simulate(1);
        return d.getState().restart;
      },
      { half, defendingTeam },
    );
    assert.equal(out?.type, 'SAQUE DE PUERTA');
    assert.equal(out.team, defendingTeam);
    assert.equal(out.taker, 0);
    console.log('OK salida real por línea de gol', half, defendingTeam);
  }
assert.deepEqual(errors, []);
await b.close();
