import {
  MAX_IMPROVEMENT_LINKS, type ImprovementRequest, type ImprovementStatus,
} from '../../constants/improvementRequests.js';

export type ImprovementText = { title: string; description: string; links: string };
export type ImprovementField = keyof ImprovementText;
export type ImprovementDraft = ImprovementText & { status: ImprovementStatus; response: string; images: number[] };

const FIELD_LABEL = { title: '件名', description: '依頼内容', links: '関連リンク', status: '対応状況', response: '対応メモ' } as const;
export type ImprovementConflict = { label: string; latest: string };

/** 関連リンクを1行1件で読む。画面とサーバーの両方が使い、誤りは何件目かを添えて投げる */
export function parseImprovementLinks(value: unknown): string[] {
  const entries: unknown = typeof value === 'string' ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : value;
  if (!Array.isArray(entries) || entries.length > MAX_IMPROVEMENT_LINKS) {
    throw new Error(`関連リンクは${MAX_IMPROVEMENT_LINKS}件まで登録できます。`);
  }
  return [...new Set(entries.map((entry: unknown, index) => {
    if (typeof entry !== 'string' || entry.length > 2000 || !/^https?:\/\//i.test(entry) || !URL.canParse(entry)) {
      throw new Error(`関連リンクの${index + 1}件目は、http:// または https:// から始まるURLを1行に1件で入力してください。`);
    }
    const url = new URL(entry);
    if (url.username || url.password || url.href.length > 2000) throw new Error(`関連リンクの${index + 1}件目のURLを確認してください。`);
    return url.href;
  }))];
}

/** 保存できない最初の欄を返す */
export function findImprovementError({ title, description, links }: ImprovementText): { field: ImprovementField; message: string } | null {
  if (!title.trim()) return { field: 'title', message: '件名を入力してください。' };
  if (!description.trim()) return { field: 'description', message: '依頼内容を入力してください。' };
  try { parseImprovementLinks(links); }
  catch (error) { return { field: 'links', message: (error as Error).message }; }
  return null;
}

const searchKey = (text: string) => text.normalize('NFKC').toLowerCase();

/** 空白で区切った語をすべて含む依頼。対応メモと登録者からも探せる */
export function matchesImprovement(item: ImprovementRequest, query: string): boolean {
  const target = searchKey(`${item.title}\n${item.description}\n${item.response}\n${item.reporter}`);
  return searchKey(query).split(/\s+/).every((word) => target.includes(word));
}

export function toImprovementDraft({ title, description, links, status, response, images }: ImprovementRequest): ImprovementDraft {
  return { title, description, links: links.join('\n'), status, response, images };
}

/**
 * 編集中に他の利用者が先に保存したとき、触っていない欄は最新の内容に替え、自分が変えた欄は入力を残す。
 * 両方が別の内容に変えた欄は conflicts で知らせる。
 */
export function mergeImprovementDraft(before: ImprovementRequest, draft: ImprovementDraft, latest: ImprovementRequest) {
  const base = toImprovementDraft(before);
  const theirs = toImprovementDraft(latest);
  const pick = <K extends keyof typeof FIELD_LABEL>(key: K): ImprovementDraft[K] => draft[key] === base[key] ? theirs[key] : draft[key];
  const conflicts: ImprovementConflict[] = (Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[])
    .filter((key) => draft[key] !== base[key] && theirs[key] !== base[key] && draft[key] !== theirs[key])
    .map((key) => ({ label: FIELD_LABEL[key], latest: theirs[key] }));
  const removed = base.images.filter((id) => !draft.images.includes(id));
  const merged: ImprovementDraft = {
    title: pick('title'), description: pick('description'), links: pick('links'), status: pick('status'), response: pick('response'),
    images: theirs.images.filter((id) => !removed.includes(id)),
  };
  return { draft: merged, conflicts };
}
