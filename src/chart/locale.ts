import { registerLocale } from 'klinecharts';

/** Korean labels for the chart's own crosshair box (시간, 시가, 고가 ...). */
export const KO_LOCALE = 'ko-KR';
registerLocale(KO_LOCALE, {
  time: '시간: ',
  open: '시가: ',
  high: '고가: ',
  low: '저가: ',
  close: '종가: ',
  volume: '거래량: ',
  turnover: '거래대금: ',
  change: '변동: ',
  second: 'S',
  minute: '',
  hour: 'H',
  day: 'D',
  week: 'W',
  month: 'M',
  year: 'Y',
});
