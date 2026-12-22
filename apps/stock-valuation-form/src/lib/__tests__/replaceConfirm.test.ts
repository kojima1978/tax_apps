import { describe, expect, it } from 'vitest';
import { replaceConfirmMessage } from '../replaceConfirm';

const TITLE = '甲田製作所　令和8年分';

describe('replaceConfirmMessage', () => {
  it('案件を開いていれば、案件名と保存済みの案件も変わることを書く', () => {
    expect(replaceConfirmMessage('reset', TITLE, true)).toContain(`対象の案件：${TITLE}\n保存済みのこの案件も空になります。`);
    expect(replaceConfirmMessage('import', TITLE, true)).toContain(`対象の案件：${TITLE}\n保存済みのこの案件も置き換わります。`);
  });

  it('案件に入っていなければ案件のことは書かない', () => {
    expect(replaceConfirmMessage('reset', null, true)).not.toContain('案件');
  });

  it('控えを書き出すと書くのは、入力があるときだけ', () => {
    expect(replaceConfirmMessage('reset', TITLE, true)).toContain('JSONファイルに書き出します');
    expect(replaceConfirmMessage('reset', TITLE, false)).not.toContain('JSONファイル');
  });
});
