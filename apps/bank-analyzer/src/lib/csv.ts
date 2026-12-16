// 画面から保存する CSV のセル。Excel で開いても式として動かないよう、= + @ - で始まる値は ' を前に付ける
export function csvCell(value: string): string {
  const safe = /^[\s﻿]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

// 行の配列から CSV の本文（CRLF 区切り）。BOM は保存する側で付ける
export const csvText = (rows: readonly (readonly string[])[]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
