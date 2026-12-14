import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type RowId = number | string;
type DropSide = "before" | "after";
type Target<Id> = { id: Id; side: DropSide };
type Drag<Id> = { id: Id; target: Target<Id> | null };
type PointerDrag = { pointerId: number; startY: number; x: number; y: number; frame: number };

export function reorderBulkRows<Row extends { id: RowId }>(
  rows: Row[], canMove: (row: Row) => boolean, id: Row["id"], target: Target<Row["id"]>,
) {
  const movable = rows.filter(canMove);
  const source = movable.find((row) => row.id === id);
  if (!source || id === target.id) return null;
  const ordered = movable.filter((row) => row !== source);
  const targetIndex = ordered.findIndex((row) => row.id === target.id);
  if (targetIndex < 0) return null;
  ordered.splice(targetIndex + (target.side === "after" ? 1 : 0), 0, source);
  let index = 0;
  const next = rows.map((row) => canMove(row) ? ordered[index++] : row);
  const from = rows.indexOf(source) + 1;
  const to = next.indexOf(source) + 1;
  return from === to ? null : { next, from, to };
}

export function useBulkRowReorder<Id extends RowId>(
  ids: Id[], disabled: boolean, onMove: (id: Id, target: Target<Id>) => void,
) {
  const [drag, setDrag] = useState<Drag<Id> | null>(null);
  const current = useRef<Drag<Id> | null>(null);
  const pointer = useRef<PointerDrag | null>(null);
  useEffect(() => () => {
    if (pointer.current) cancelAnimationFrame(pointer.current.frame);
  }, []);

  function select(next: Drag<Id> | null) {
    current.current = next;
    setDrag(next);
  }

  function finish(drop: boolean) {
    if (pointer.current) cancelAnimationFrame(pointer.current.frame);
    pointer.current = null;
    const active = current.current;
    select(null);
    if (drop && !disabled && active?.target) onMove(active.id, active.target);
  }

  function rowClasses(id: Id, first: boolean, last: boolean) {
    if (drag?.id === id) return " is-dragged-row";
    if (drag?.target?.id !== id) return "";
    if (drag.target.side === "before") return first ? " is-drop-before" : "";
    return `${last ? " is-drop-after" : ""}${first && !last ? " is-drop-after-group" : ""}`;
  }

  function handleProps(id: Id) {
    function updateTarget(handle: HTMLButtonElement, x: number, y: number) {
      const body = handle.closest("tbody");
      const hit = document.elementFromPoint(x, y)?.closest<HTMLTableRowElement>("tr[data-bulk-sort-id]");
      const active = current.current;
      if (!active) return;
      const targetId = hit && hit.parentElement === body
        ? ids.find((candidate) => String(candidate) === hit.dataset.bulkSortId)
        : undefined;
      let target: Target<Id> | null = null;
      if (body && targetId !== undefined && targetId !== id) {
        const group = Array.from(body.rows).filter((row) => row.dataset.bulkSortId === String(targetId));
        const top = group[0].getBoundingClientRect().top;
        const bottom = group[group.length - 1].getBoundingClientRect().bottom;
        target = { id: targetId, side: y < (top + bottom) / 2 ? "before" : "after" };
      }
      if (target?.id !== active.target?.id || target?.side !== active.target?.side) select({ id, target });
    }

    function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (disabled || !event.isPrimary || event.button !== 0 || pointer.current) return;
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      const gesture = { pointerId: event.pointerId, startY: event.clientY, x: event.clientX, y: event.clientY, frame: 0 };
      pointer.current = gesture;
      const scroll = handle.closest<HTMLElement>("[data-bulk-reorder-scroll]");
      function scrollNearEdge() {
        if (pointer.current !== gesture) return;
        if (scroll && current.current) {
          const { top, bottom } = scroll.getBoundingClientRect();
          const step = gesture.y < top + 52 ? -12 : gesture.y > bottom - 85 ? 12 : 0;
          const previous = scroll.scrollTop;
          scroll.scrollTop += step;
          if (scroll.scrollTop !== previous) updateTarget(handle, gesture.x, gesture.y);
        }
        gesture.frame = requestAnimationFrame(scrollNearEdge);
      }
      gesture.frame = requestAnimationFrame(scrollNearEdge);
    }

    function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const gesture = pointer.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      if (!current.current && Math.abs(gesture.y - gesture.startY) < 5) return;
      if (!current.current) select({ id, target: null });
      updateTarget(event.currentTarget, gesture.x, gesture.y);
    }

    function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      const active = current.current;
      const activate = event.key === " " || event.key === "Enter";
      const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (disabled || (!activate && !(active?.id === id && (step || event.key === "Escape")))) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        finish(false);
      } else if (activate) {
        if (active?.id === id) finish(true);
        else select({ id, target: null });
      } else if (active) {
        const targetId = ids[ids.indexOf(active.target?.id ?? id) + step];
        if (targetId === undefined) return;
        const originalIndex = ids.indexOf(id);
        select({ id, target: targetId === id ? null : { id: targetId, side: ids.indexOf(targetId) < originalIndex ? "before" : "after" } });
        if (targetId !== id) {
          const body = event.currentTarget.closest("tbody");
          Array.from(body?.rows ?? []).find((row) => row.dataset.bulkSortId === String(targetId))?.scrollIntoView?.({ block: "nearest" });
        }
      }
    }

    return {
      className: "icon-button bulk-drag-handle",
      disabled: disabled || ids.length < 2 || !ids.includes(id),
      "aria-pressed": drag?.id === id,
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        if (pointer.current?.pointerId !== event.pointerId) return;
        if (current.current) updateTarget(event.currentTarget, event.clientX, event.clientY);
        finish(true);
      },
      onPointerCancel: () => finish(false),
      onLostPointerCapture: () => { if (pointer.current) finish(false); },
      onKeyDown,
      onBlur: () => { if (!pointer.current && current.current?.id === id) finish(false); },
    };
  }

  return { drag, rowClasses, handleProps, cancel: () => finish(false) };
}
