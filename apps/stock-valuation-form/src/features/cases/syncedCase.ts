// 「この端末の入力は、案件に保存済みの内容と同じ」という控え。
//
// 入力そのものは localStorage にも残るので、画面を開き直したときに、それが保存済みの写しなのか
// まだ送れていない入力なのかを見分ける必要がある。見分けられないと、開くたびに書き戻して
// 見ただけの案件の更新日時まで動く（別の端末で入力している人の保存も止めてしまう）。
//
// 「未保存」ではなく「保存済み」の側に印を付ける。印が無い・別の案件の印なら未保存とみなし、
// 書き戻す側へ倒れる（送り忘れて入力を失うより、余分に送るほうがよい）。

const SYNCED_CASE_KEY = 'stock-valuation-form-case-synced';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const isCaseSynced = (id: number | null, store: Store = localStorage): boolean =>
  id !== null && store.getItem(SYNCED_CASE_KEY) === String(id);

export const markCaseSynced = (id: number, store: Store = localStorage): void =>
  store.setItem(SYNCED_CASE_KEY, String(id));

export const markCaseUnsynced = (store: Store = localStorage): void =>
  store.removeItem(SYNCED_CASE_KEY);
