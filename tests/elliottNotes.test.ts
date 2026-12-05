import { describe, expect, it } from 'vitest';
import { waveNotes } from '../src/chart/elliott';

describe('waveNotes', () => {
  it('measures impulse waves against the usual references', () => {
    // 0→1 +100, 1→2 -61.8, 2→3 +161.8, 3→4 -38.2% of wave 3, 4→5 +100
    const v = [100, 200, 138.2, 300, 238.2, 338.2];
    const { ratios, rules } = waveNotes('elliottImpulse', v);
    expect(ratios[2]).toBe('0.618');
    expect(ratios[3]).toBe('1.618');
    expect(ratios[4]).toBe('0.382');
    expect(ratios[5]).toBe('1.000');
    expect(rules.filter(Boolean)).toHaveLength(0);
  });

  it('flags the three impulse rules', () => {
    expect(waveNotes('elliottImpulse', [100, 200, 90]).rules[2]).toBeTruthy();
    expect(waveNotes('elliottImpulse', [100, 200, 150, 250, 190]).rules[4]).toBeTruthy();
    expect(waveNotes('elliottImpulse', [100, 200, 150, 180, 170, 300]).rules[3]).toBeTruthy();
  });

  it('works for downward impulses too', () => {
    const { rules } = waveNotes('elliottImpulse', [300, 200, 250, 100, 180, 50]);
    expect(rules.filter(Boolean)).toHaveLength(0);
  });

  it('gives B and C against A for corrections', () => {
    const { ratios } = waveNotes('elliottCorrection', [200, 100, 150, 50]);
    expect(ratios[2]).toBe('0.500');
    expect(ratios[3]).toBe('1.000');
  });
});
