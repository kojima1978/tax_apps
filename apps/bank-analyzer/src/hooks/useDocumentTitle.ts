import { useEffect } from 'react';

const APP_NAME = '銀行取引分析';

// 画面を開いている間だけブラウザのタブ名を変える。何枚も開いたときに見分けるため。
// null の間（読み込み中など）は変えない。印刷する書面は exact を付ける ── タブ名が用紙の端と
// PDF のファイル名に出るので、アプリ名を付けない
export function useDocumentTitle(title: string | null, { exact = false }: { exact?: boolean } = {}) {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = exact ? title : `${title} | ${APP_NAME}`;
    return () => {
      document.title = before;
    };
  }, [title, exact]);
}
