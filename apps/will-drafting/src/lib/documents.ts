import { ASSET_TYPES } from './asset-types';
import type { HeirResult } from './heirs';
import type { CaseBody } from './schema';

/** 公正証書を作るときの必要書類（SPEC 8.4）。入力から要るものだけを出す */
export function requiredDocuments(body: CaseBody, heirs: HeirResult): string[] {
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const receivers = new Set(body.dispositions.flatMap((item) => item.shares.flatMap((share) => [share.personId, ...share.fallback.persons.map((entry) => entry.personId)])));
  if (body.provisions.residence.enabled && body.provisions.residence.personId) receivers.add(body.provisions.residence.personId);
  const received = body.persons.filter((person) => receivers.has(person.id));
  const sections = new Set(body.assets.map((asset) => ASSET_TYPES[asset.type].section));
  const { primary, next } = body.provisions.executor;
  const rows: [boolean, string][] = [
    [true, '遺言者の本人確認書類（印鑑登録証明書と実印など）'],
    [received.some((person) => heirIds.has(person.id)), '遺言者と相続人の続柄がわかる戸籍'],
    [received.some((person) => person.kind !== 'corporation' && !heirIds.has(person.id)), '相続人以外で財産を受け取る方の住民票'],
    [received.some((person) => person.kind === 'corporation'), '財産を受け取る法人の登記事項証明書'],
    [sections.has('realEstate'), '不動産の登記事項証明書と、固定資産税の評価証明書又は納税通知書'],
    [sections.has('financial'), '通帳・残高のわかる資料'],
    [true, '証人2人の氏名・住所・生年月日・職業'],
    [primary !== null || next !== null, '遺言執行者の氏名・住所・生年月日・職業'],
  ];
  return rows.filter(([needed]) => needed).map(([, label]) => label);
}

