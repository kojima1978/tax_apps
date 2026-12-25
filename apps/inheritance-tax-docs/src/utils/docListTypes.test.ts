import { describe, expect, it } from 'vitest';
import { MASTER_SEEDS } from '../../server/masterDefaults';
import { DOC_LIST_TYPE_LABELS, NOTARIAL_WILL_CATEGORIES, isDocListType, usesDeceasedName, type DocListType } from '@/constants';
import { LIST_NOTICES } from '@/constants/listNotices';
import { initializeEditableList } from './editableListUtils';

const types = Object.keys(DOC_LIST_TYPE_LABELS) as DocListType[];

describe('種別の一覧', () => {
  it('画面の種別とサーバの初期マスタが、コードも名前も同じ', () => {
    expect(Object.fromEntries(MASTER_SEEDS.map((seed) => [seed.code, seed.label]))).toEqual(DOC_LIST_TYPE_LABELS);
  });

  it('組み込みの書類リストは初期マスタと同じ中身', () => {
    for (const type of types) {
      const seed = MASTER_SEEDS.find((item) => item.code === type)!;
      expect(initializeEditableList(type).map((category) => [category.name, category.documents.length]))
        .toEqual(seed.categories.map((category) => [category.name, category.documents.length]));
    }
  });

  it('URL や保存値の文字列は、いまある種別だけを受け付ける', () => {
    expect(isDocListType('notarial-will')).toBe(true);
    expect(isDocListType('toString')).toBe(false);
    expect(isDocListType(null)).toBe(false);
  });
});

describe('公正証書遺言', () => {
  it('カテゴリと書類の ID が重複していない', () => {
    const ids = NOTARIAL_WILL_CATEGORIES.flatMap((category) => [category.id, ...category.documents.map((doc) => doc.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('6カテゴリ・23項目', () => {
    expect(NOTARIAL_WILL_CATEGORIES.map((category) => category.documents.length)).toEqual([5, 3, 3, 4, 3, 5]);
  });

  it('遺言者は存命なので被相続人名を使わない', () => {
    expect(usesDeceasedName('notarial-will')).toBe(false);
  });
});

describe('注意書き', () => {
  const allText = (type: DocListType) => {
    const { handling, excelExtra, printCautions, excelCautions } = LIST_NOTICES[type];
    return [handling, ...excelExtra, ...printCautions.map((notice) => notice.text), ...excelCautions].join('\n');
  };

  it('公正証書遺言には電子申告・相続開始日の文を出さない', () => {
    expect(allText('notarial-will')).not.toMatch(/電子申告|相続開始日/);
  });

  it('相続開始日から10日の文は相続税申告だけ', () => {
    expect(types.filter((type) => allText(type).includes('相続開始日'))).toEqual(['inheritance-tax']);
  });
});
