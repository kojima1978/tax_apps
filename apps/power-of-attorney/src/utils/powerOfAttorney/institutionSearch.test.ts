import { describe, expect, it } from 'vitest';
import type { InstitutionType } from '@/constants/financialProcedures';
import { matchesInstitution } from './institutionSearch';

const item = (name: string, kind: InstitutionType, aliases = '') => ({ name, kind, aliases });

describe('matchesInstitution', () => {
  it('略称でも正式名でも、入力の途中でも当たる', () => {
    const shinkin = item('徳島信用金庫', '信用金庫');
    for (const query of ['', '信金', '徳島信金', '信用', '徳島信用金庫', '徳島 信金', '信金　徳島']) {
      expect(matchesInstitution(shinkin, query), query).toBe(true);
    }
    expect(matchesInstitution(shinkin, '高知 信金')).toBe(false);
    expect(matchesInstitution(shinkin, '信組')).toBe(false);
  });

  it('名前に出てこない業態の呼び名・旧名・異体字でも当たる', () => {
    expect(matchesInstitution(item('JA徳島市', 'JAバンク'), '農協')).toBe(true);
    expect(matchesInstitution(item('香川県農業協同組合', 'JAバンク', 'JA香川県'), 'ＪＡ香川')).toBe(true);
    expect(matchesInstitution(item('ゆうちょ銀行', 'ゆうちょ銀行'), '郵便局')).toBe(true);
    expect(matchesInstitution(item('百十四銀行', '地方銀行'), '地銀')).toBe(true);
    expect(matchesInstitution(item('野村證券', '証券会社'), '野村証券')).toBe(true);
    expect(matchesInstitution(item('SMBC信託銀行', '信託銀行', 'プレスティア'), 'プレスティア')).toBe(true);
  });
});
