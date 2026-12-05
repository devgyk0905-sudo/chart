/**
 * Wave ratios and rule checks for an Elliott drawing, by point.
 * Ratios: each wave against the wave it is usually measured by (2 vs 1, 3 vs 1, 4 vs 3, 5 vs 1;
 * B vs A, C vs A; triangle legs against the one before; X and Y against W).
 * Rules (impulse only): wave 2 never goes past the start of wave 1, wave 3 is never the shortest
 * of 1, 3 and 5, and wave 4 never enters wave 1's price range.
 */
export function waveNotes(name: string, v: number[]): { ratios: Array<string | undefined>; rules: Array<string | undefined> } {
  const ratios: Array<string | undefined> = [];
  const rules: Array<string | undefined> = [];
  const leg = (k: number) => (v[k] !== undefined && v[k - 1] !== undefined ? Math.abs(v[k] - v[k - 1]) : NaN);
  const put = (at: number, a: number, b: number) => {
    const r = leg(a) / leg(b);
    if (Number.isFinite(r) && at < v.length) ratios[at] = r.toFixed(3);
  };
  const plan: Record<string, Array<[number, number, number]>> = {
    elliottImpulse: [[2, 2, 1], [3, 3, 1], [4, 4, 3], [5, 5, 1]],
    elliottCorrection: [[2, 2, 1], [3, 3, 1]],
    elliottTriangle: [[2, 2, 1], [3, 3, 2], [4, 4, 3], [5, 5, 4]],
    elliottDoubleCombo: [[2, 2, 1], [3, 3, 1]],
    elliottTripleCombo: [[2, 2, 1], [3, 3, 1], [4, 4, 3], [5, 5, 1]],
  };
  for (const [at, a, b] of plan[name] ?? []) put(at, a, b);
  if (name === 'elliottImpulse' && v.length >= 3 && v.every((x) => Number.isFinite(x))) {
    const up = v[1] > v[0];
    const beyond = (x: number, ref: number) => (up ? x < ref : x > ref);
    if (beyond(v[2], v[0])) rules[2] = '2파가 1파 시작점을 넘음';
    if (v.length >= 6) {
      const [w1, w3, w5] = [leg(1), leg(3), leg(5)];
      if (w3 < w1 && w3 < w5) rules[3] = '3파가 가장 짧음';
    }
    if (v.length >= 5 && beyond(v[4], v[1])) rules[4] = '4파가 1파 영역에 들어감';
  }
  return { ratios, rules };
}
