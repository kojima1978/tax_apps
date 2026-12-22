import { describe, expect, it } from 'vitest';
import { draftFromQuery } from './draftFromQuery';

describe('draftFromQuery', () => {
  it('空の検索語は何も写さない', () => {
    expect(draftFromQuery('  ')).toEqual({});
  });

  it('漢字やかなを含む語は氏名へ（前後の空白は落とす）', () => {
    expect(draftFromQuery(' 架空 花子 ')).toEqual({ name: '架空 花子' });
    expect(draftFromQuery('かくう')).toEqual({ name: 'かくう' });
    expect(draftFromQuery('株式会社架空商事')).toEqual({ name: '株式会社架空商事' });
  });

  it('カタカナだけの語はフリガナへ（長音・全角空白も含む）', () => {
    expect(draftFromQuery('カクウ　ハナコ')).toEqual({ nameKana: 'カクウ　ハナコ' });
    expect(draftFromQuery('ターロー')).toEqual({ nameKana: 'ターロー' });
  });
});
