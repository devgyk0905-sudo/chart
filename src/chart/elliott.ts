/**
 * Wave ratios and rule checks for an Elliott drawing, by point.
 * Ratios, as the matching Fibonacci tool reads them: 2 vs 1 and 4 vs 3 (retracement), 3 from wave
 * 1's start against 1 (retracement drawn 1 → 0), 5 vs 1 (extension 0 → 1 → 4); B vs A, C vs A;
 * triangle legs against the one before; Y against W and, in W-X-Y-X-Z, Z against Y (X is not measured).
 * `v` is prices, or log prices when the Fibonacci tools measure in log.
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
    elliottImpulse: [[2, 2, 1], [4, 4, 3], [5, 5, 1]],
    elliottCorrection: [[2, 2, 1], [3, 3, 1]],
    elliottTriangle: [[2, 2, 1], [3, 3, 2], [4, 4, 3], [5, 5, 4]],
    elliottDoubleCombo: [[3, 3, 1]],
    elliottTripleCombo: [[3, 3, 1], [5, 5, 3]],
  };
  for (const [at, a, b] of plan[name] ?? []) put(at, a, b);
  // Wave 3 as a Fibonacci retracement drawn from 1 back to 0 reads it: from wave 1's start, not
  // from wave 2's end.
  if (name === 'elliottImpulse' && v.length > 3) {
    const r = Math.abs(v[3] - v[0]) / leg(1);
    if (Number.isFinite(r)) ratios[3] = r.toFixed(3);
  }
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
