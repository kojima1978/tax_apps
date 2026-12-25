import { getDb, writeAuditLog, type DocumentMasterRow } from './db.js';
import type { MasterCategory } from './masterDefaults.js';
import {
  CATEGORIES,
  ETAX_USER_ID_DOCUMENT,
  POWER_OF_ATTORNEY_DOCUMENT,
  isEtaxUserIdDocument,
  isPowerOfAttorneyDocument,
} from '../src/constants/documents.js';
import { NOTARIAL_WILL_CATEGORIES } from '../src/constants/notarialWillDocuments.js';

/**
 * 稼働中の DB へ1回だけ流すデータの手直し。
 * - 書類マスタへ、あとから定数に足した書類を届ける（シードは空の DB にしか入らないので、
 *   定数を直しただけでは既存の PC に出てこない）
 * 1回ごとに app_migrations へ印を残し、2回目は何もしない ── 利用者がマスタ管理で
 * 消した書類や、外したつながりを、起動し直すたびに戻さないため。
 */

const INHERITANCE_TAX_MASTER_CODE = 'inheritance-tax';
const NOTARIAL_WILL_MASTER_CODE = 'notarial-will';
const IDENTITY_CATEGORY_ID = 'identity';

/**
 * code の書類マスタを1回だけ手直しする。下書きと公開版の両方へ transform を当て、
 * 公開版が変わったら版を上げて document_master_versions と操作履歴に残す（マスタ管理の「公開」と同じ形）。
 * transform は変えるものが無ければ null を返す。
 */
function migrateMaster(
  code: string,
  name: string,
  actor: string,
  transform: (categories: MasterCategory[]) => MasterCategory[] | null,
): void {
  const db = getDb();
  if (db.prepare('SELECT 1 FROM app_migrations WHERE name = ?').get(name)) return;

  const migrate = db.transaction(() => {
    const row = db.prepare('SELECT * FROM document_masters WHERE code = ?').get(code) as DocumentMasterRow | undefined;
    if (row) {
      const published = JSON.parse(row.published_json) as MasterCategory[];
      const nextDraft = transform(JSON.parse(row.draft_json) as MasterCategory[]);
      const nextPublished = transform(published);
      if (nextDraft) {
        db.prepare(`
          UPDATE document_masters SET draft_json = ?, draft_updated_at = datetime('now') WHERE code = ?
        `).run(JSON.stringify(nextDraft), row.code);
      }
      if (nextPublished) {
        // 画面は公開版しか読まないので、公開版は版を上げて履歴にも残す
        const nextVersion = row.version + 1;
        const payload = JSON.stringify(nextPublished);
        db.prepare(`
          UPDATE document_masters SET published_json = ?, version = ?, published_at = datetime('now') WHERE code = ?
        `).run(payload, nextVersion, row.code);
        db.prepare(`
          INSERT INTO document_master_versions (master_code, version, payload_json) VALUES (?, ?, ?)
        `).run(row.code, nextVersion, payload);
        writeAuditLog({
          targetType: 'document_master',
          targetId: row.code,
          targetName: row.label,
          action: 'publish',
          actor,
          before: { code: row.code, label: row.label, version: row.version, categories: published },
          after: { code: row.code, label: row.label, version: nextVersion, categories: nextPublished },
        });
      }
    }
    db.prepare('INSERT INTO app_migrations (name) VALUES (?)').run(name);
  });
  migrate();
}

const migrateInheritanceTaxMaster = (
  name: string,
  actor: string,
  transform: (categories: MasterCategory[]) => MasterCategory[] | null,
): void => migrateMaster(INHERITANCE_TAX_MASTER_CODE, name, actor, transform);

/** 委任状が無ければ「マイナンバー・印鑑証明書」の末尾（無ければ先頭の区分）へ足す。足さなければ null */
export const withPowerOfAttorney = (categories: MasterCategory[]): MasterCategory[] | null => {
  if (categories.length === 0) return null;
  if (categories.some((category) => category.documents.some(isPowerOfAttorneyDocument))) return null;
  const target = categories.find((category) => category.id === IDENTITY_CATEGORY_ID) ?? categories[0];
  return categories.map((category) => category === target
    ? { ...category, documents: [...category.documents, { ...POWER_OF_ATTORNEY_DOCUMENT, canDelegate: false }] }
    : category);
};

/**
 * 利用者識別番号が無ければ「マイナンバー・印鑑証明書」へ足す。位置は印鑑証明書の直後、
 * 無ければ委任状の前、それも無ければ区分の末尾（区分が無ければ先頭の区分）。
 * 利用者がマスタ管理で並べ替えていても、その並びは崩さず1行差し込むだけ。足さなければ null
 */
export const withEtaxUserId = (categories: MasterCategory[]): MasterCategory[] | null => {
  if (categories.length === 0) return null;
  if (categories.some((category) => category.documents.some(isEtaxUserIdDocument))) return null;
  const target = categories.find((category) => category.id === IDENTITY_CATEGORY_ID) ?? categories[0];
  const documents = [...target.documents];
  const afterInkan = documents.findIndex((doc) => doc.id === 'heir_inkan');
  const beforePoa = documents.findIndex(isPowerOfAttorneyDocument);
  const at = afterInkan >= 0 ? afterInkan + 1 : beforePoa >= 0 ? beforePoa : documents.length;
  documents.splice(at, 0, { ...ETAX_USER_ID_DOCUMENT, canDelegate: false });
  return categories.map((category) => category === target ? { ...category, documents } : category);
};

type LegacyDocumentText = { name: string; howToGet?: string };
const SEED_DOCUMENTS = [...CATEGORIES, ...NOTARIAL_WILL_CATEGORIES].flatMap((category) => category.documents);

/**
 * 書類の名前・取得案内を、古い既定の文面から今のシードの文面へ直す変換を作る。
 * 書き換えるのは古い既定の文面のままの欄だけ（マスタ管理で利用者が直した名前・案内は触らない）。変えなければ null
 */
const replaceLegacyDocumentText = (documentId: string, legacy: LegacyDocumentText) => {
  const seed = SEED_DOCUMENTS.find((doc) => doc.id === documentId)!;
  return (categories: MasterCategory[]): MasterCategory[] | null => {
    let changed = false;
    const next = categories.map((category) => ({
      ...category,
      documents: category.documents.map((doc) => {
        if (doc.id !== documentId) return doc;
        const name = doc.name === legacy.name ? seed.name : doc.name;
        const howToGet = legacy.howToGet !== undefined && doc.howToGet === legacy.howToGet ? seed.howToGet : doc.howToGet;
        if (name === doc.name && howToGet === doc.howToGet) return doc;
        changed = true;
        return { ...doc, name, howToGet };
      }),
    }));
    return changed ? next : null;
  };
};

/** 通帳の書類を「過去7年分」から「過去10年分」へ直し、取得案内に取引履歴の取り寄せ方を足す */
export const withTsuchoTenYears = replaceLegacyDocumentText('cash_tsucho', {
  name: '過去7年分の通帳又は入出金履歴',
  howToGet: 'お手元にあるものをご用意ください。7年分なくても構いません。',
});

/** 証券会社の取引明細を「過去7年間」から「過去10年間」へ直す（通帳と期間をそろえる） */
export const withSecuritiesTenYears = replaceLegacyDocumentText('sec_torihiki', { name: '過去7年間の取引明細' });

const withWillPropertyTaxName = replaceLegacyDocumentText('will_kotei_shisan', { name: '固定資産税の納税通知書・課税明細書' });
const withWillNayoseName = replaceLegacyDocumentText('will_nayose', { name: '名寄帳' });

/** 公正証書遺言の不動産の書類名を「固定資産税の納税通知書」「名寄帳・評価明細書」へ直す */
export const withWillPropertyDocumentNames = (categories: MasterCategory[]): MasterCategory[] | null => {
  const renamed = withWillPropertyTaxName(categories);
  return withWillNayoseName(renamed ?? categories) ?? renamed;
};

export function runMasterMigrations(): void {
  migrateInheritanceTaxMaster('add-power-of-attorney-document', 'システム（委任状を書類リストへ追加）', withPowerOfAttorney);
  migrateInheritanceTaxMaster(
    'remove-deceased-resident-record-document',
    'システム（亡くなった方の住民票の除票を必要書類から削除）',
    withoutDeceasedResidentRecord,
  );
  migrateInheritanceTaxMaster('add-etax-user-id-document', 'システム（利用者識別番号を書類リストへ追加）', withEtaxUserId);
  migrateInheritanceTaxMaster('tsucho-ten-years', 'システム（通帳を過去10年分へ・取引履歴の取得方法を追加）', withTsuchoTenYears);
  migrateInheritanceTaxMaster('securities-ten-years', 'システム（証券会社の取引明細を過去10年間へ）', withSecuritiesTenYears);
  migrateMaster(
    NOTARIAL_WILL_MASTER_CODE,
    'will-property-document-names',
    'システム（公正証書遺言の不動産の書類名を変更）',
    withWillPropertyDocumentNames,
  );
}

const DECEASED_RESIDENT_RECORD_ID = 'deceased_jyuminhyo';

/** 亡くなった方の住民票の除票を必要書類から外す。無ければ null */
export const withoutDeceasedResidentRecord = (categories: MasterCategory[]): MasterCategory[] | null => {
  let changed = false;
  const next = categories.map((category) => {
    const documents = category.documents.filter((document) => document.id !== DECEASED_RESIDENT_RECORD_ID);
    if (documents.length === category.documents.length) return category;
    changed = true;
    return { ...category, documents };
  });
  return changed ? next : null;
};
