// A balanced attacking corner: six targets in the box, one short option,
// and two players holding the halfway line. Nine players plus the taker;
// the goalkeeper remains back. Defenders mix marking and cover.
export function cornerSlots(goalSide, touchlineSide = 1) {
  const side = goalSide >= 0 ? 1 : -1,
    wing = touchlineSide >= 0 ? 1 : -1;
  const attack = [
    { x: side * 39, z: -10 },
    { x: side * 39, z: 10 },
    { x: side * 44, z: -9 },
    { x: side * 44, z: 9 },
    { x: side * 48, z: -7 },
    { x: side * 48, z: 7 },
    { x: side * 33, z: wing * 18 },
    { x: side * -5, z: -14 },
    { x: side * -5, z: 14 },
  ];
  const defense = [
    { x: side * 40, z: -12 },
    { x: side * 40, z: 0 },
    { x: side * 40, z: 12 },
    { x: side * 45, z: -11 },
    { x: side * 45, z: 0 },
    { x: side * 45, z: 11 },
    { x: side * 48, z: 0 },
    { x: side * 32, z: -15 },
    { x: side * 32, z: 15 },
    { x: side * 14, z: 0 },
  ];
  return { attack, defense };
}
