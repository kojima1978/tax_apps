import { describe, expect, it } from 'vitest';
import { abbreviateCompanyName, companyDisplayShortName } from './companyName.js';

// 会社名はすべて架空（リポジトリは公開）
describe('abbreviateCompanyName', () => {
  it('頭の法人格は前に、末尾の法人格は後ろに略記で残す', () => {
    expect(abbreviateCompanyName('税理士法人架空')).toBe('（税）架空');
    expect(abbreviateCompanyName('行政書士法人架空')).toBe('（行）架空');
    expect(abbreviateCompanyName('架空商事株式会社')).toBe('架空商事（株）');
    expect(abbreviateCompanyName('一般社団法人 架空協会')).toBe('（一社）架空協会');
  });

  it('長い法人格を先に見る（社会保険労務士法人）', () => {
    expect(abbreviateCompanyName('社会保険労務士法人架空')).toBe('（社労）架空');
  });

  it('法人格が無い・法人格だけの名前はそのまま', () => {
    expect(abbreviateCompanyName('架空事務所')).toBe('架空事務所');
    expect(abbreviateCompanyName('税理士法人')).toBe('税理士法人');
  });
});

describe('companyDisplayShortName', () => {
  it('手で決めた略式名称が優先、空なら法人格の略記', () => {
    expect(companyDisplayShortName('税理士法人架空', '架空税理士')).toBe('架空税理士');
    expect(companyDisplayShortName('税理士法人架空', '  ')).toBe('（税）架空');
  });
});
