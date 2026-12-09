/**
 * 설정 → 기능: features the user switches on or off. Kept under a scandle. key, so the choice
 * syncs across devices; a change (here or from sync) is announced with 'scandle:features'.
 */
export interface FeatureFlag {
  id: FeatureId;
  label: string;
  description: string;
  /** Shown as (테스트): may be removed or changed. */
  test?: boolean;
}

export type FeatureId = 'candlePatterns' | 'autoFib' | 'autoPatterns' | 'tpo';

export const FEATURE_FLAGS: readonly FeatureFlag[] = [
  { id: 'candlePatterns', label: '캔들 패턴 인식', description: '장악형·망치형·도지·샛별형 등을 캔들 위아래에 표시합니다.' },
  { id: 'autoFib', label: '자동 피보나치 되돌림', description: '최근 큰 고점과 저점을 찾아 되돌림 구간을 그립니다.' },
  { id: 'autoPatterns', label: '오토 차트 패턴', description: '헤드앤숄더·이중 천정/바닥·삼각형·쐐기형을 찾아 표시합니다.', test: true },
  { id: 'tpo', label: '시간 가격 기회 (TPO)', description: '하루를 30분 단위 알파벳으로 쌓아 가격대별 머문 시간을 보여 줍니다. 1시간봉 이하에서만 그립니다.' },
];

const KEY = 'scandle.features';

export function readFlags(): Partial<Record<FeatureId, boolean>> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Partial<Record<FeatureId, boolean>>) : {};
  } catch {
    return {};
  }
}

export function isOn(id: FeatureId): boolean {
  return readFlags()[id] === true;
}

export function setFlag(id: FeatureId, on: boolean): void {
  const next = { ...readFlags(), [id]: on };
  if (!on) delete next[id];
  try {
    if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new CustomEvent('scandle:features'));
}

/** Calls `fn` now and whenever the switches change (on this device or from sync). */
export function watchFlags(fn: () => void): void {
  fn();
  window.addEventListener('scandle:features', fn);
  window.addEventListener('scandle:synced', (e) => {
    const keys = (e as CustomEvent<string[]>).detail;
    if (!Array.isArray(keys) || keys.includes(KEY)) fn();
  });
}
