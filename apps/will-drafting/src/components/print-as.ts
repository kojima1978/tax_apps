/** 印刷ダイアログを開く。題名が PDF のファイル名の候補になる */
export function printAs(fileName: string): void {
  const title = document.title;
  document.title = fileName.replace(/\.pdf$/, '');
  window.print();
  document.title = title;
}
