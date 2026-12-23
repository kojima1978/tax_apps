"use client";

import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

type Direction = -1 | 1;
type Point = { x: number; y: number };

/** 動かした行の目印を出しておく時間。続けて押したクリックを同じ行の操作とみなすのもこの間だけ。 */
export const MOVED_ROW_MS = 4_000;
/** ポインターを「動かしていない」とみなす手ぶれの範囲。 */
const POINTER_TOLERANCE = 4;

/** 縦に送れる枠を内側から順に。表の枠が端まで来たら、残りはその外側（ページ全体）で送る。 */
function verticalScrollers(element: Element): Element[] {
  const scrollers: Element[] = [];
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (parent.scrollHeight > parent.clientHeight + 1 && /auto|scroll/.test(style.overflowY)) scrollers.push(parent);
    // モーダルの中なら、後ろのページは動かさない。
    if (style.position === "fixed") return scrollers;
  }
  return [...scrollers, document.scrollingElement ?? document.documentElement];
}

/** 画面をどれだけ送っていても変わらない、縦の位置。 */
const contentTop = (element: Element) => verticalScrollers(element).reduce((top, scroller) => top + scroller.scrollTop, element.getBoundingClientRect().top);

/**
 * ↑↓で動かした行に、フォーカスとポインターを付いて行かせる。
 *
 * 行を入れ替えると、押したボタンの場所には別の行のボタンが来る。そのまま続けて押すと今入れ替えた行を
 * 戻してしまい、2つ以上動かすたびに行を目で追って押し直すことになっていた。そこで
 * - 行が動いた分だけ画面を送り、押したボタンがポインターの下に残るようにする
 * - 送り切れないとき（短い表・画面の端）は、ポインターを動かさずに続けて押した分を同じ行の移動とみなす
 * - フォーカスは動かした行の同じボタンへ戻す（端に着いて押せなくなったら反対向きへ）
 *
 * keys は今の並び順。保存してから並びが変わる画面でも、変わった時点で追いかける。
 * onMove は動かせなかったとき false を返す。
 */
export function useMovedRowFollow(keys: readonly (string | number)[], onMove: (key: string, direction: Direction) => boolean) {
  const [movedKey, setMovedKey] = useState<string | null>(null);
  const last = useRef<{ key: string; direction: Direction; pointer: Point | null } | null>(null);
  const awaiting = useRef<{ fromIndex: number; top: number } | null>(null);
  const focusPending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scope = useRef<Element | null>(null);
  const order = keys.map(String);

  const buttonOf = (key: string, direction: Direction) => [...(scope.current?.querySelectorAll<HTMLButtonElement>("button[data-move-key]") ?? [])]
    .find((button) => button.dataset.moveKey === key && button.dataset.moveDirection === String(direction)) ?? null;

  function forget() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    last.current = null;
    awaiting.current = null;
    focusPending.current = false;
    setMovedKey(null);
  }

  // 並びが変わるのは操作の直後とは限らない（保存を待つ画面がある）ので、描画のたびに確かめる。
  useLayoutEffect(() => {
    const move = last.current;
    if (!move) return;
    const button = buttonOf(move.key, move.direction);
    if (!button) return;
    if (awaiting.current && order.indexOf(move.key) !== awaiting.current.fromIndex) {
      let distance = contentTop(button) - awaiting.current.top;
      awaiting.current = null;
      focusPending.current = true;
      for (const scroller of verticalScrollers(button)) {
        if (Math.abs(distance) < 1) break;
        const before = scroller.scrollTop;
        scroller.scrollTop = before + distance;
        distance -= scroller.scrollTop - before;
      }
    }
    if (!focusPending.current) return;
    const target = button.disabled ? buttonOf(move.key, move.direction === 1 ? -1 : 1) : button;
    if (!target || target.disabled) return;
    focusPending.current = false;
    // 保存を待つ間に別の場所へ移っていたら、呼び戻さない。
    if (document.activeElement === document.body || scope.current?.contains(document.activeElement)) target.focus({ preventScroll: true });
  });

  useEffect(() => {
    const release = (event: PointerEvent) => {
      const pointer = last.current?.pointer;
      if (pointer && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > POINTER_TOLERANCE) last.current!.pointer = null;
    };
    const releaseOnWheel = () => { if (last.current) last.current.pointer = null; };
    document.addEventListener("pointermove", release);
    document.addEventListener("wheel", releaseOnWheel, { passive: true });
    return () => {
      document.removeEventListener("pointermove", release);
      document.removeEventListener("wheel", releaseOnWheel);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function press(event: MouseEvent<HTMLButtonElement>, pressedKey: string, direction: Direction) {
    const pointer = event.detail > 0 ? { x: event.clientX, y: event.clientY } : null;
    const previous = last.current;
    const continued = pointer !== null && previous?.pointer != null && previous.direction === direction
      && Math.hypot(pointer.x - previous.pointer.x, pointer.y - previous.pointer.y) <= POINTER_TOLERANCE;
    const key = continued ? previous.key : pressedKey;
    scope.current = event.currentTarget.closest("[data-move-scope]");
    const button = buttonOf(key, direction) ?? event.currentTarget;
    const top = contentTop(button);
    // 端まで動かし終えた行を続けて押しても、下に来た別の行は動かさない。
    if (!onMove(key, direction)) {
      // 押した別の行のボタンにフォーカスが残らないよう、動かしていた行へ戻す。
      if (continued) (button.disabled ? buttonOf(key, direction === 1 ? -1 : 1) : button)?.focus({ preventScroll: true });
      return;
    }
    last.current = { key, direction, pointer };
    awaiting.current = { fromIndex: order.indexOf(key), top };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(forget, MOVED_ROW_MS);
    setMovedKey(key);
  }

  const movedIndex = movedKey === null ? -1 : order.indexOf(movedKey);
  return {
    /** ↑↓のボタンに渡す。囲む表・一覧には data-move-scope を付ける。 */
    buttonProps: (key: string | number, direction: Direction) => ({
      "data-move-key": String(key),
      "data-move-direction": String(direction),
      onClick: (event: MouseEvent<HTMLButtonElement>) => press(event, String(key), direction),
    }),
    isMoved: (key: string | number) => String(key) === movedKey,
    /** 動かした行の今の順番（1から）。目印が消えたら null。 */
    movedPosition: movedIndex < 0 ? null : movedIndex + 1,
    /** 保存に失敗して並びを戻すときに呼ぶ。 */
    forget,
  };
}
