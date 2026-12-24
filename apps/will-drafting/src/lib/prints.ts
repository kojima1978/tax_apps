import type { DraftStyle } from './compose';

/** 印刷物の種類（SPEC 8章） */
export const PRINTS = {
  summary: { label: '遺言内容の説明資料', style: 'notarial' },
  holograph: { label: '自筆証書の下書き', style: 'holograph' },
  inventory: { label: '財産目録', style: 'holograph' },
  notarial: { label: '公正証書の文案・関係者一覧', style: 'notarial' },
} as const satisfies Record<string, { label: string; style: DraftStyle }>;
export type PrintKind = keyof typeof PRINTS;
export const PRINT_KINDS = Object.keys(PRINTS) as PrintKind[];

/** 印刷したときの控え。計算の結果は、ここにだけ残す */
export interface PrintSnapshot {
  caseUpdatedAt: string;
  clauses: { number: number | null; section: string; text: string; items: string[][]; overridden: boolean }[];
  templates: { id: string; version: number; confirmed: boolean }[];
  checks: { level: string; title: string; detail: string }[];
  heirs: { name: string; share: string; reserve: string }[];
  reserve: { blockers: string[]; rows: { name: string; reserveAmount: number; received: number; shortage: number }[] };
  body: unknown;
}
export interface PrintRecordSummary { id: string; kind: PrintKind; printedAt: string; operatorName: string }
export interface PrintRecord extends PrintRecordSummary { snapshot: PrintSnapshot }
