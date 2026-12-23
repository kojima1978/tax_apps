import { describe, expect, it } from 'vitest';
import { calcAgeAt, calcCurrentAge, formatWarekiDate, todayInJapan } from './dateUtils';

describe('todayInJapan', () => {
  it('UTC ではまだ前日の朝でも、日本の日付になる', () => {
    expect(todayInJapan(new Date('2026-12-23T22:30:00Z'))).toBe('2026-12-24');
    expect(todayInJapan(new Date('2026-12-23T14:59:00Z'))).toBe('2026-12-23');
  });
});

describe('満年齢', () => {
  it('誕生日の当日に1つ増える', () => {
    expect(calcAgeAt('1970-04-01', '2026-03-31')).toBe(55);
    expect(calcAgeAt('1970-04-01', '2026-04-01')).toBe(56);
  });

  it('日本時間の誕生日で増える', () => {
    expect(calcCurrentAge('1970-04-01', new Date('2026-03-31T15:30:00Z'))).toBe(56);
  });

  it('読めない日付・生まれる前は null', () => {
    expect(calcAgeAt('', '2026-04-01')).toBeNull();
    expect(calcAgeAt('1970-02-30', '2026-04-01')).toBeNull();
    expect(calcAgeAt('2027-01-01', '2026-04-01')).toBeNull();
  });
});

describe('formatWarekiDate', () => {
  it.each([
    ['2019-04-30', '平成31年4月30日'],
    ['2019-05-01', '令和元年5月1日'],
    ['1989-01-07', '昭和64年1月7日'],
    ['1989-01-08', '平成元年1月8日'],
    ['1970-04-01', '昭和45年4月1日'],
    ['2026-02-29', ''],
    ['', ''],
  ])('%s → %s', (value, expected) => {
    expect(formatWarekiDate(value)).toBe(expected);
  });
});
