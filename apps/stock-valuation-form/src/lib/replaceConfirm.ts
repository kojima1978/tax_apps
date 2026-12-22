/**
 * 開いている帳票の中身を丸ごと入れ替える前の確認文（全データリセット・読込 (JSON)）。
 *
 * 案件を開いていれば自動保存で DB の案件も入れ替わる。画面だけの操作に見えるので、
 * どの案件がどうなるかを名指しで書く。
 *
 * @param caseTitle 開いている案件の名前。案件に入っていなければ null
 * @param hasInput 入力があるか（あれば実行前に JSON の控えを落とす）
 */
export function replaceConfirmMessage(
  action: 'reset' | 'import',
  caseTitle: string | null,
  hasInput: boolean,
): string {
  const reset = action === 'reset';
  return [
    reset ? '全データをリセットします。' : '開いている帳票の内容を、読み込むファイルの内容に置き換えます。',
    ...(caseTitle === null
      ? []
      : ['', `対象の案件：${caseTitle}`, reset ? '保存済みのこの案件も空になります。' : '保存済みのこの案件も置き換わります。']),
    '',
    ...(hasInput ? ['この操作は取り消せません。実行前に今の内容をJSONファイルに書き出します。'] : []),
    'よろしいですか？',
  ].join('\n');
}
