// Pure rules helpers, metres and x-axis in attacking direction.
export function offsideCandidates(attackingTeam, attackingDirection, ballX, kicker, players) {
  const opponents = players
    .filter((p) => p.team !== attackingTeam)
    .map((p) => p.g.position.x * attackingDirection)
    .sort((a, b) => b - a);
  if (opponents.length < 2) return new Set();
  const line = opponents[1];
  return new Set(
    players.filter(
      (p) =>
        p.team === attackingTeam &&
        p !== kicker &&
        p.g.position.x * attackingDirection > 0 &&
        p.g.position.x * attackingDirection > ballX * attackingDirection + 0.05 &&
        p.g.position.x * attackingDirection > line + 0.05,
    ),
  );
}
export function goalLineOutcome(side, lastTouch, homeAttackDirection, ballZ, ballY, radius = 0.2) {
  const defender = side === homeAttackDirection ? 1 : 0;
  if (Math.abs(ballZ) + radius < 3.66 && ballY + radius < 2.44) return { type: 'goal', team: 1 - defender };
  return lastTouch === defender
    ? { type: 'corner', team: 1 - defender }
    : { type: 'goalKick', team: defender };
}
// A restart is direct until another player touches it. Own goals from any restart
// cannot be scored directly; indirect free kicks and throw-ins also cannot score
// directly in the opposing goal.
export function directRestartGoal(type, restartingTeam, scoringTeam) {
  if (scoringTeam !== restartingTeam) return { type: 'corner', team: scoringTeam };
  if (type === 'SAQUE DE BANDA' || type === 'FUERA DE JUEGO' || type === 'TIRO LIBRE INDIRECTO')
    return { type: 'goalKick', team: 1 - scoringTeam };
  return { type: 'goal', team: scoringTeam };
}
// Place the centre within the nearest quarter-circle (radius 1 m).
export function cornerPlacement(goalSide, touchlineSide) {
  const sx = goalSide >= 0 ? 1 : -1,
    sz = touchlineSide >= 0 ? 1 : -1;
  return { x: sx * 52, z: sz * 33.5 };
}
