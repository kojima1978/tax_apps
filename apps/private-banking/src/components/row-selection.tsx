"use client";

import { type ChangeEvent, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Pencil, Trash2, X } from "lucide-react";

export type MoveDirection = -1 | 1;

/**
 * 表の行を選び（複数可）、選んだ行への操作を表の上の操作欄（RowToolbar）にまとめる。
 * 行を押すとその行だけ、チェックを押すとその行を足し引き、Shift を押しながらだと間の行も選ぶ。画面は移らない。
 * 文字をなぞってコピーする使い方があるので、文字を選択しているときは選んだ行も変えない。
 */
export function useRowSelection(rowKeys: Array<string | number>, onMove: (keys: string[], direction: MoveDirection) => boolean) {
  const allKeys = rowKeys.map(String);
  const tableBody = useRef<HTMLTableSectionElement>(null);
  /** Shift で範囲を選ぶときの起点。最後に押した行。 */
  const anchor = useRef<string | null>(null);
  const [stored, setStored] = useState<ReadonlySet<string>>(new Set());
  const [moved, setMoved] = useState<MoveDirection | null>(null);
  // 削除などで表から消えた行は、選んでいない扱いにする。
  const keys = allKeys.filter((key) => stored.has(key));
  const placement = keys.map((key) => allKeys.indexOf(key)).join();
  const hasSelection = keys.length > 0;

  function select(next: Iterable<string>) {
    setMoved(null);
    setStored(new Set(next));
  }
  function toggle(key: string) {
    anchor.current = key;
    select(keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key]);
  }
  function selectRange(key: string) {
    const from = anchor.current === null ? -1 : allKeys.indexOf(anchor.current);
    const to = allKeys.indexOf(key);
    if (from < 0) return toggle(key);
    select([...keys, ...allKeys.slice(Math.min(from, to), Math.max(from, to) + 1)]);
  }
  function move(targets: string[], direction: MoveDirection) {
    if (onMove(targets, direction)) setMoved(direction);
  }

  // 動かした行は必ず見える位置へ送る。複数なら、動かした向きの先頭の行に合わせる。
  useLayoutEffect(() => {
    if (moved === null) return;
    const rows = tableBody.current?.querySelectorAll<HTMLElement>("tr[data-selected]") ?? [];
    rows[moved === -1 ? 0 : rows.length - 1]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [placement, moved]);

  // Escape はダイアログを閉じるのにも使う。閉じる処理より先に見て、開いている間は選択を残す。
  useEffect(() => {
    if (!hasSelection) return;
    const release = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector('[role="dialog"], [role="menu"]')) return;
      setMoved(null);
      setStored(new Set());
    };
    document.addEventListener("keydown", release, true);
    return () => document.removeEventListener("keydown", release, true);
  }, [hasSelection]);

  const isControl = (event: MouseEvent) => Boolean((event.target as HTMLElement).closest("a, button, input, label, select"));
  return {
    /** 選んでいる行のキー。表の並び順。 */
    keys,
    /** 1行だけ選んでいるときの位置（0から）。それ以外は -1。 */
    index: keys.length === 1 ? allKeys.indexOf(keys[0]) : -1,
    moved: moved !== null,
    clear: () => select([]),
    moveSelected: (direction: MoveDirection) => { if (hasSelection) move(keys, direction); },
    /** 保存に失敗して並びを戻すときに呼ぶ。 */
    forgetMove: () => setMoved(null),
    bodyProps: { ref: tableBody, "data-row-selection": "" },
    rowProps: (rowKey: string | number) => {
      const key = String(rowKey);
      return {
        "data-selected": stored.has(key) ? "" : undefined,
        // Shift を押しながらの範囲選択で、文字まで選択されないようにする。
        onMouseDown: (event: MouseEvent<HTMLTableRowElement>) => { if (event.shiftKey && !isControl(event)) event.preventDefault(); },
        onClick: (event: MouseEvent<HTMLTableRowElement>) => {
          if (isControl(event)) return;
          if (event.shiftKey) selectRange(key);
          else if (event.ctrlKey || event.metaKey) toggle(key);
          else if (window.getSelection()?.isCollapsed === false) return;
          else { anchor.current = key; select([key]); }
          event.currentTarget.querySelector<HTMLInputElement>(".row-select input")?.focus({ preventScroll: true });
        },
        onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
          if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
          event.preventDefault();
          const targets = keys.includes(key) ? keys : [key];
          if (targets !== keys) { anchor.current = key; select(targets); }
          move(targets, event.key === "ArrowUp" ? -1 : 1);
        },
      };
    },
    checkboxProps: (rowKey: string | number) => ({
      checked: stored.has(String(rowKey)),
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        if ((event.nativeEvent as globalThis.MouseEvent).shiftKey) selectRange(String(rowKey));
        else toggle(String(rowKey));
      },
    }),
    allProps: {
      checked: hasSelection && keys.length === allKeys.length,
      disabled: allKeys.length === 0,
      ref: (input: HTMLInputElement | null) => { if (input) input.indeterminate = hasSelection && keys.length < allKeys.length; },
      onChange: () => select(keys.length === allKeys.length ? [] : allKeys),
    },
  };
}

type RowSelection = ReturnType<typeof useRowSelection>;

/** 行の先頭に置く、選択のチェックと番号。 */
export function RowSelector({ selection, rowKey, number, label }: { selection: RowSelection; rowKey: string | number; number: number; label: string }) {
  return <label className="row-select"><input type="checkbox" aria-label={`No.${number} ${label}を選ぶ`} {...selection.checkboxProps(rowKey)} /><span>{number}</span></label>;
}

/** 見出しに置く、すべての行の選択。 */
export function AllRowsSelector({ selection }: { selection: RowSelection }) {
  return <label className="row-select"><input type="checkbox" aria-label="すべての行を選ぶ" title="すべての行を選ぶ" {...selection.allProps} /><span>No.</span></label>;
}

/** 表の上にいつも出しておく操作欄。選んでいない間は押せないだけで、選んでもボタンの場所は動かない。 */
export function RowToolbar({ selection, label, canMove, moveDisabled, busy, onEdit, onCopy, onDelete, children }: {
  selection: RowSelection;
  /** 1行だけ選んでいるときの、その行の名前。 */
  label: string;
  canMove: (direction: MoveDirection) => boolean;
  /** 並び替えの受け付けを止める。並び替えを保存している間も続けて押せる画面では false のままにする。 */
  moveDisabled: boolean; busy: boolean;
  onEdit: () => void; onCopy?: () => void; onDelete: () => void;
  /** 右端に置く、表そのものの操作。 */
  children?: ReactNode;
}) {
  const toolbar = useRef<HTMLDivElement>(null);
  const pressed = useRef<MoveDirection | null>(null);
  const count = selection.keys.length;
  const single = count === 1;
  // 修正とコピーは1件ずつの操作。複数のときに押せない理由を、ボタンの説明に出す。
  const singleOnly = (title: string) => count > 1 ? `${title}（1件だけ選んだときに使えます）` : title;
  // ↑↓を続けて押せるよう、端に着いて押せなくなったらフォーカスを反対向きへ移す。保存中に止まる画面では、戻るまで待つ。
  useLayoutEffect(() => {
    if (pressed.current === null) return;
    const buttonOf = (direction: MoveDirection) => toolbar.current?.querySelector<HTMLButtonElement>(`[data-direction="${direction}"]`);
    const same = buttonOf(pressed.current);
    const target = canMove(pressed.current) ? same : buttonOf(pressed.current === 1 ? -1 : 1);
    if (!target || target.disabled) return;
    pressed.current = null;
    if (document.activeElement === document.body || toolbar.current?.contains(document.activeElement)) target.focus({ preventScroll: true });
  });
  function press(direction: MoveDirection) {
    pressed.current = direction;
    selection.moveSelected(direction);
  }
  return <div ref={toolbar} className="row-toolbar no-print" role="group" aria-label="選んだ行の操作">
    <div className="row-toolbar-actions">
      <button type="button" className="icon-button" aria-label="上へ移動" title="上へ移動" data-direction={-1} disabled={moveDisabled || !canMove(-1)} onClick={() => press(-1)}><ArrowUp /></button>
      <button type="button" className="icon-button" aria-label="下へ移動" title="下へ移動" data-direction={1} disabled={moveDisabled || !canMove(1)} onClick={() => press(1)}><ArrowDown /></button>
      <span className="row-toolbar-divider" aria-hidden="true" />
      <button type="button" className="button" title={singleOnly("修正")} disabled={busy || !single} onClick={onEdit}><Pencil />修正</button>
      {onCopy ? <button type="button" className="button" aria-label="コピーして下に追加" title={singleOnly("コピーして下に追加")} disabled={busy || !single} onClick={onCopy}><Copy /><span>コピー<span className="row-toolbar-long">して下に追加</span></span></button> : null}
      <button type="button" className="button danger" disabled={busy || count === 0} onClick={onDelete}><Trash2 />削除</button>
    </div>
    <p className="row-toolbar-status">{count === 0 ? <span>行を選ぶと操作できます</span> : <>
      <strong>{single ? `No.${selection.index + 1} ${label}` : `${count}件を選択中`}</strong>
      <button type="button" className="icon-button" aria-label="選択を解除" title="選択を解除（Esc）" onClick={selection.clear}><X /></button>
    </>}</p>
    {children}
    <p className="sr-only" role="status">{!selection.moved ? "" : single ? `${label}を${selection.index + 1}番目へ移動しました` : `${count}件を移動しました`}</p>
  </div>;
}
