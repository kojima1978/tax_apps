import { describe, expect, it } from 'vitest';
import { DEFAULT_PRINT_SETTINGS, parsePrintSettings } from '../printSettings';

describe('parsePrintSettings', () => {
  it('控えた設定をそのまま戻す', () => {
    const settings = { scope: 'current', pageNumbers: true } as const;
    expect(parsePrintSettings(JSON.stringify(settings))).toEqual(settings);
  });

  it('控えが無い・壊れているときは既定に戻す', () => {
    for (const stored of [null, '', '{', 'null', '[]', '"current"']) {
      expect(parsePrintSettings(stored)).toEqual(DEFAULT_PRINT_SETTINGS);
    }
  });

  it('知らない値の項目だけ既定にする', () => {
    expect(parsePrintSettings('{"scope":"all","pageNumbers":true}')).toEqual({ scope: 'selected', pageNumbers: true });
    expect(parsePrintSettings('{"scope":"current","pageNumbers":"yes"}')).toEqual({ scope: 'current', pageNumbers: false });
  });
});
