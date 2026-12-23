"use client";

import { type KeyboardEvent, type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Pencil, Trash2, X } from "lucide-react";

type Direction = -1 | 1;

/**
 * 表の行を1つ選び、選んだ行への操作を画面下の帯（RowSelectionBar）にまとめる。
 * 行を押しても選ぶだけで、画面は移らない。文字をなぞってコピーする使い方があるので、文字を選択しているときは選んだ行も変えない。
 */
export function useRowSelection(rowKeys: Array<string | number>, onMove: (key: string, direction: Direction) => boolean) {
  const keys = rowKeys.map(String);
  const name = useId();
  const tableBody = useRef<HTMLTableSectionElement>(null);
  const [storedKey, setStoredKey] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const index = storedKey === null ? -1 : keys.indexOf(storedKey);
  // 削除などで表から消えた行は、選んでいない扱いにする。
  const selectedKey = index < 0 ? null : storedKey;

  function select(key: string) {
    setMoved(false);
    setStoredKey(key);
  }
  function clear() {
    setMoved(false);
    setStoredKey(null);
  }
  function move(key: string, direction: Direction) {
    setStoredKey(key);
    const accepted = onMove(key, direction);
    if (accepted) setMoved(true);
    return accepted;
  }

  // 動かした行は必ず見える位置へ送る。選んだだけのときは、下の帯に隠れる場合にだけ送る（押した場所がむやみに動かないように）。
  useLayoutEffect(() => {
    if (selectedKey === null) return;
    const row = tableBody.current?.querySelector<HTMLElement>("tr[data-selected]");
    const bar = document.querySelector<HTMLElement>(".row-selection-bar");
    if (!row || (!moved && bar && row.getBoundingClientRect().bottom <= bar.getBoundingClientRect().top)) return;
    row.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selectedKey, index, moved]);

  // Escape はダイアログを閉じるのにも使う。閉じる処理より先に見て、開いている間は選択を残す。
  useEffect(() => {
    if (selectedKey === null) return;
    const release = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"], [role="menu"]')) return;
      setMoved(false);
      setStoredKey(null);
    };
    document.addEventListener("keydown", release, true);
    return () => document.removeEventListener("keydown", release, true);
  }, [selectedKey]);

  return {
    /** 選んでいる行の位置（0から）。選んでいなければ -1。 */
    index,
    moved,
    clear,
    moveSelected: (direction: Direction) => { if (selectedKey !== null) move(selectedKey, direction); },
    /** 保存に失敗して並びを戻すときに呼ぶ。 */
    forgetMove: () => setMoved(false),
    bodyProps: { ref: tableBody, "data-row-selection": "" },
    rowProps: (key: string | number) => ({
      "data-selected": String(key) === selectedKey ? "" : undefined,
      onClick: (event: MouseEvent<HTMLTableRowElement>) => {
        if ((event.target as HTMLElement).closest("a, button, input, label, select")) return;
        if (window.getSelection()?.isCollapsed === false) return;
        select(String(key));
        event.currentTarget.querySelector<HTMLInputElement>(".row-select input")?.focus({ preventScroll: true });
      },
      onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
        if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
        event.preventDefault();
        move(String(key), event.key === "ArrowUp" ? -1 : 1);
      },
    }),
    radioProps: (key: string | number) => ({ name, checked: String(key) === selectedKey, onChange: () => select(String(key)) }),
  };
}

type RowSelection = ReturnType<typeof useRowSelection>;

/** 行の先頭に置く、選択の丸印と番号。 */
export function RowSelector({ selection, rowKey, number, label }: { selection: RowSelection; rowKey: string | number; number: number; label: string }) {
  return <label className="row-select"><input type="radio" aria-label={`No.${number} ${label}を選ぶ`} {...selection.radioProps(rowKey)} /><span>{number}</span></label>;
}

export function RowSelectionBar({ selection, label, canMove, moveDisabled, busy, onEdit, onCopy, onDelete }: {
  selection: RowSelection; label: string;
  canMove: (direction: Direction) => boolean;
  /** 並び替えの受け付けを止める。並び替えを保存している間も続けて押せる画面では false のままにする。 */
  moveDisabled: boolean; busy: boolean;
  onEdit: () => void; onCopy?: () => void; onDelete: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const pressed = useRef<Direction | null>(null);
  // ↑↓を続けて押せるよう、端に着いて押せなくなったらフォーカスを反対向きへ移す。保存中に止まる画面では、戻るまで待つ。
  useLayoutEffect(() => {
    if (pressed.current === null) return;
    const buttonOf = (direction: Direction) => bar.current?.querySelector<HTMLButtonElement>(`[data-direction="${direction}"]`);
    const same = buttonOf(pressed.current);
    const target = canMove(pressed.current) ? same : buttonOf(pressed.current === 1 ? -1 : 1);
    if (!target || target.disabled) return;
    pressed.current = null;
    if (document.activeElement === document.body || bar.current?.contains(document.activeElement)) target.focus({ preventScroll: true });
  });
  function press(direction: Direction) {
    pressed.current = direction;
    selection.moveSelected(direction);
  }
  return <div ref={bar} className="row-selection-bar no-print" role="group" aria-label="選んだ行の操作">
    <p className="row-selection-name"><span>選択中：</span><strong>No.{selection.index + 1} {label}</strong></p>
    <div className="row-selection-actions">
      <button type="button" className="icon-button" aria-label="上へ移動" title="上へ移動" data-direction={-1} disabled={moveDisabled || !canMove(-1)} onClick={() => press(-1)}><ArrowUp /></button>
      <button type="button" className="icon-button" aria-label="下へ移動" title="下へ移動" data-direction={1} disabled={moveDisabled || !canMove(1)} onClick={() => press(1)}><ArrowDown /></button>
      <button type="button" className="button secondary" disabled={busy} onClick={onEdit}><Pencil />修正</button>
      {onCopy ? <button type="button" className="button secondary" aria-label="コピーして下に追加" disabled={busy} onClick={onCopy}><Copy /><span>コピー<span className="row-selection-long">して下に追加</span></span></button> : null}
      <button type="button" className="button secondary danger" disabled={busy} onClick={onDelete}><Trash2 />削除</button>
    </div>
    <button type="button" className="icon-button row-selection-clear" aria-label="選択を解除" title="選択を解除（Esc）" onClick={selection.clear}><X /></button>
    <p className="sr-only" role="status">{selection.moved ? `${label}を${selection.index + 1}番目へ移動しました` : ""}</p>
  </div>;
}
