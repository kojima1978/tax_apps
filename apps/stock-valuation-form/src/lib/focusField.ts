/** 画面の入力欄を「バケット.項目」で探す（クリックで選ぶセルは name の代わりに data-field を持つ） */
export function findField(fieldName: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[name="${fieldName}"], [data-field="${fieldName}"]`);
}

/** 入力欄へ移動したことが分かるように、スクロール＋フォーカス＋一瞬ハイライトする */
export function focusAndFlash(el: HTMLElement): void {
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
  // style を書き換えて後で戻すと、その間に欄の色が変わったとき（選ぶと水色が消えるセル）古い色へ戻してしまう
  const shadow = 'inset 0 0 0 2px #2563eb';
  el.animate({ boxShadow: [shadow, shadow], backgroundColor: ['#dbeafe', '#dbeafe'] }, 1500);
}
