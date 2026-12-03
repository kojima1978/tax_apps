import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MasterCategory } from './masterDefaults.js';

type Db = typeof import('./db.js');

let workDir: string;
let db: Db;
let migrations: typeof import('./masterMigrations.js');
let seeds: typeof import('./masterDefaults.js')['MASTER_SEEDS'];

const POA_ID = 'power_of_attorney';
const DECEASED_RESIDENT_RECORD_ID = 'deceased_jyuminhyo';

const withDeceasedResidentRecord = (categories: MasterCategory[]): MasterCategory[] =>
  categories.map((category) => category.id === 'family'
    ? {
        ...category,
        documents: [
          ...category.documents,
          {
            id: DECEASED_RESIDENT_RECORD_ID,
            name: '被相続人（亡くなった方）の住民票の除票',
            description: '死亡時の住所を示す書類です。',
            howToGet: '亡くなった方の住所地の役所等で取得できます。',
            canDelegate: true,
          },
        ],
      }
    : category);

/** 委任状を足す前の版のシード（＝既存の PC の DB に入っている形） */
const withoutPoa = (categories: MasterCategory[]): MasterCategory[] =>
  categories.map((category) => ({ ...category, documents: category.documents.filter((doc) => doc.id !== POA_ID) }));

const readMaster = (code: string) => {
  const row = db.getDb().prepare('SELECT * FROM document_masters WHERE code = ?').get(code) as import('./db.js').DocumentMasterRow;
  return {
    version: row.version,
    draft: JSON.parse(row.draft_json) as MasterCategory[],
    published: JSON.parse(row.published_json) as MasterCategory[],
  };
};

const poaPlaces = (categories: MasterCategory[]) =>
  categories.flatMap((category) => category.documents.filter((doc) => doc.id === POA_ID).map(() => category.id));

beforeEach(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'master-migrations-test-'));
  process.env.DATABASE_PATH = join(workDir, 'masters.sqlite');
  vi.resetModules();
  db = await import('./db.js');
  migrations = await import('./masterMigrations.js');
  seeds = (await import('./masterDefaults.js')).MASTER_SEEDS;
});

afterEach(() => {
  db.closeDb();
  delete process.env.DATABASE_PATH;
  rmSync(workDir, { recursive: true, force: true });
});

describe('委任状を書類マスタへ足すマイグレーション', () => {
  it('既存の DB では相続税の「マイナンバー・印鑑証明書」の末尾へ足し、版を上げて履歴を残す', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => ({ ...seed, categories: withoutPoa(seed.categories) })));
    migrations.runMasterMigrations();

    const master = readMaster('inheritance-tax');
    expect(master.version).toBe(2);
    expect(poaPlaces(master.published)).toEqual(['identity']);
    expect(poaPlaces(master.draft)).toEqual(['identity']);
    expect(master.published.find((category) => category.id === 'identity')?.documents.at(-1)?.id).toBe(POA_ID);

    const versions = db.getDb().prepare("SELECT version FROM document_master_versions WHERE master_code = 'inheritance-tax' ORDER BY version").all();
    expect(versions).toEqual([{ version: 1 }, { version: 2 }]);
    const log = db.getDb().prepare("SELECT action, actor FROM audit_logs WHERE target_id = 'inheritance-tax'").get();
    expect(log).toMatchObject({ action: 'publish', actor: expect.stringContaining('システム') });

    // ほかの種別には足さない
    expect(readMaster('simplified').version).toBe(1);
    expect(poaPlaces(readMaster('simplified').published)).toEqual([]);
  });

  it('新しい DB はシードに入っているので何もしない。2回目も何もしない', () => {
    db.seedDocumentMastersIfEmpty(seeds);
    migrations.runMasterMigrations();
    migrations.runMasterMigrations();
    const master = readMaster('inheritance-tax');
    expect(master.version).toBe(1);
    expect(poaPlaces(master.published)).toEqual(['identity']);
  });

  it('一度流したあとに利用者が消した委任状は、起動し直しても足し戻さない', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => ({ ...seed, categories: withoutPoa(seed.categories) })));
    migrations.runMasterMigrations();
    const removed = JSON.stringify(withoutPoa(readMaster('inheritance-tax').published));
    db.getDb().prepare("UPDATE document_masters SET draft_json = ?, published_json = ? WHERE code = 'inheritance-tax'").run(removed, removed);

    migrations.runMasterMigrations();
    expect(poaPlaces(readMaster('inheritance-tax').published)).toEqual([]);
  });

  it('名前に「委任状」を含む書類を自分で足してあれば、二重には足さない', () => {
    const own = withoutPoa(seeds.find((seed) => seed.code === 'inheritance-tax')!.categories);
    own[1] = { ...own[1], documents: [...own[1].documents, { id: 'custom_1', name: '委任状（金融機関用）', description: '', howToGet: '', canDelegate: false }] };
    expect(migrations.withPowerOfAttorney(own)).toBeNull();
  });
});

describe('利用者識別番号を書類マスタへ足すマイグレーション', () => {
  const ETAX_ID = 'etax_user_id';
  const withoutEtax = (categories: MasterCategory[]): MasterCategory[] =>
    categories.map((category) => ({ ...category, documents: category.documents.filter((doc) => doc.id !== ETAX_ID) }));
  const identityIds = (categories: MasterCategory[]) =>
    categories.find((category) => category.id === 'identity')?.documents.map((doc) => doc.id);
  const etaxPlaces = (categories: MasterCategory[]) =>
    categories.flatMap((category) => category.documents.filter((doc) => doc.id === ETAX_ID).map(() => category.id));

  it('シードでは印鑑証明書の次・委任状の前（4番目）にある', () => {
    const master = seeds.find((seed) => seed.code === 'inheritance-tax')!;
    expect(identityIds(master.categories)).toEqual(['mynumber', 'identity_doc', 'heir_inkan', ETAX_ID, POA_ID]);
    expect(seeds.filter((seed) => seed.code !== 'inheritance-tax').flatMap((seed) => etaxPlaces(seed.categories))).toEqual([]);
  });

  it('既存の DB では印鑑証明書の直後へ足し、下書きと公開版の両方に入れて版と履歴を残す', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => ({ ...seed, categories: withoutEtax(seed.categories) })));
    migrations.runMasterMigrations();

    const master = readMaster('inheritance-tax');
    expect(master.version).toBe(2);
    expect(identityIds(master.published)).toEqual(['mynumber', 'identity_doc', 'heir_inkan', ETAX_ID, POA_ID]);
    expect(identityIds(master.draft)).toEqual(['mynumber', 'identity_doc', 'heir_inkan', ETAX_ID, POA_ID]);
    expect(db.getDb().prepare("SELECT actor FROM audit_logs WHERE target_id = 'inheritance-tax'").get())
      .toMatchObject({ actor: expect.stringContaining('利用者識別番号') });
    expect(etaxPlaces(readMaster('simplified').published)).toEqual([]);
  });

  it('委任状より前の版の DB でも、委任状の前・印鑑証明書の後に並ぶ', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => ({ ...seed, categories: withoutEtax(withoutPoa(seed.categories)) })));
    migrations.runMasterMigrations();
    expect(identityIds(readMaster('inheritance-tax').published)).toEqual(['mynumber', 'identity_doc', 'heir_inkan', ETAX_ID, POA_ID]);
  });

  it('並べ替えてあっても崩さない。印鑑証明書が無ければ委任状の前、どちらも無ければ末尾', () => {
    const doc = (id: string) => ({ id, name: id, description: '', howToGet: '', canDelegate: false });
    const identity = (ids: string[]): MasterCategory[] => [
      { id: 'identity', name: 'マイナンバー・印鑑証明書', documents: ids.map(doc) } as MasterCategory,
    ];
    expect(identityIds(migrations.withEtaxUserId(identity(['heir_inkan', 'mynumber', POA_ID]))!))
      .toEqual(['heir_inkan', ETAX_ID, 'mynumber', POA_ID]);
    expect(identityIds(migrations.withEtaxUserId(identity(['mynumber', POA_ID, 'identity_doc']))!))
      .toEqual(['mynumber', ETAX_ID, POA_ID, 'identity_doc']);
    expect(identityIds(migrations.withEtaxUserId(identity(['mynumber']))!)).toEqual(['mynumber', ETAX_ID]);
  });

  it('同じ id か、名前に「利用者識別番号」を含む書類があれば足さない', () => {
    const own = withoutEtax(seeds.find((seed) => seed.code === 'inheritance-tax')!.categories);
    own[10] = { ...own[10], documents: [...own[10].documents, { id: 'custom_9', name: 'e-Tax の利用者識別番号', description: '', howToGet: '', canDelegate: false }] };
    expect(migrations.withEtaxUserId(own)).toBeNull();
  });

  it('一度流したあとに利用者が消したら、起動し直しても足し戻さない', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => ({ ...seed, categories: withoutEtax(seed.categories) })));
    migrations.runMasterMigrations();
    const removed = JSON.stringify(withoutEtax(readMaster('inheritance-tax').published));
    db.getDb().prepare("UPDATE document_masters SET draft_json = ?, published_json = ? WHERE code = 'inheritance-tax'").run(removed, removed);

    migrations.runMasterMigrations();
    expect(etaxPlaces(readMaster('inheritance-tax').published)).toEqual([]);
  });
});

describe('亡くなった方の住民票の除票を書類マスタから外すマイグレーション', () => {
  const places = (categories: MasterCategory[]) =>
    categories.flatMap((category) => category.documents.filter((document) => document.id === DECEASED_RESIDENT_RECORD_ID));

  it('既存DBの下書きと公開版から削除し、版と操作履歴を残す', () => {
    const legacySeeds = seeds.map((seed) => seed.code === 'inheritance-tax'
      ? { ...seed, categories: withDeceasedResidentRecord(seed.categories) }
      : seed);
    db.seedDocumentMastersIfEmpty(legacySeeds);

    migrations.runMasterMigrations();

    const master = readMaster('inheritance-tax');
    expect(places(master.draft)).toEqual([]);
    expect(places(master.published)).toEqual([]);
    expect(master.version).toBe(2);
    expect(db.getDb().prepare("SELECT version FROM document_master_versions WHERE master_code = 'inheritance-tax' ORDER BY version").all())
      .toEqual([{ version: 1 }, { version: 2 }]);
    expect(db.getDb().prepare("SELECT actor FROM audit_logs WHERE target_id = 'inheritance-tax'").get())
      .toMatchObject({ actor: expect.stringContaining('住民票の除票') });
  });

  it('新しいDBでは何も変えず、後から利用者が追加した書類は再起動で削除しない', () => {
    db.seedDocumentMastersIfEmpty(seeds);
    migrations.runMasterMigrations();
    expect(readMaster('inheritance-tax').version).toBe(1);

    const current = readMaster('inheritance-tax');
    const restored = JSON.stringify(withDeceasedResidentRecord(current.published));
    db.getDb().prepare("UPDATE document_masters SET draft_json = ?, published_json = ? WHERE code = 'inheritance-tax'")
      .run(restored, restored);
    migrations.runMasterMigrations();

    expect(places(readMaster('inheritance-tax').published)).toHaveLength(1);
  });
});

describe('通帳を過去10年分へ直すマイグレーション', () => {
  const OLD_NAME = '過去7年分の通帳又は入出金履歴';
  const OLD_HOW_TO_GET = 'お手元にあるものをご用意ください。7年分なくても構いません。';
  const tsucho = (categories: MasterCategory[]) =>
    categories.flatMap((category) => category.documents).find((doc) => doc.id === 'cash_tsucho');
  const withSevenYears = (categories: MasterCategory[], overrides: { name?: string; howToGet?: string } = {}): MasterCategory[] =>
    categories.map((category) => ({
      ...category,
      documents: category.documents.map((doc) => doc.id === 'cash_tsucho'
        ? { ...doc, name: OLD_NAME, howToGet: OLD_HOW_TO_GET, ...overrides }
        : doc),
    }));
  const seedSevenYears = (overrides?: { name?: string; howToGet?: string }) =>
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => seed.code === 'inheritance-tax'
      ? { ...seed, categories: withSevenYears(seed.categories, overrides) }
      : seed));

  it('シードは過去10年分で、取得案内に取引履歴の取り寄せ方がある', () => {
    const doc = tsucho(seeds.find((seed) => seed.code === 'inheritance-tax')!.categories)!;
    expect(doc.name).toBe('過去10年分の通帳又は入出金履歴');
    expect(doc.howToGet).toContain('10年分なくても構いません');
    expect(doc.howToGet).toContain('取引履歴');
  });

  it('既存の DB では名前と取得案内を直し、下書きと公開版の両方に入れて版と履歴を残す', () => {
    seedSevenYears();
    migrations.runMasterMigrations();

    const master = readMaster('inheritance-tax');
    const expected = tsucho(seeds.find((seed) => seed.code === 'inheritance-tax')!.categories);
    expect(master.version).toBe(2);
    expect(tsucho(master.published)).toEqual(expected);
    expect(tsucho(master.draft)).toEqual(expected);
    expect(db.getDb().prepare("SELECT actor FROM audit_logs WHERE target_id = 'inheritance-tax'").get())
      .toMatchObject({ actor: expect.stringContaining('10年') });
  });

  it('利用者が直した名前・案内は触らず、元の文面のままの欄だけ直す', () => {
    seedSevenYears({ name: '過去5年分の通帳' });
    migrations.runMasterMigrations();
    const doc = tsucho(readMaster('inheritance-tax').published)!;
    expect(doc.name).toBe('過去5年分の通帳');
    expect(doc.howToGet).toContain('取引履歴');

    expect(migrations.withTsuchoTenYears(withSevenYears(seeds.find((seed) => seed.code === 'inheritance-tax')!.categories, { name: 'A', howToGet: 'B' }))).toBeNull();
  });

  it('新しい DB は何もしない。一度流したあとに7年へ戻されても、起動し直して書き換えない', () => {
    db.seedDocumentMastersIfEmpty(seeds);
    migrations.runMasterMigrations();
    expect(readMaster('inheritance-tax').version).toBe(1);

    const reverted = JSON.stringify(withSevenYears(readMaster('inheritance-tax').published));
    db.getDb().prepare("UPDATE document_masters SET draft_json = ?, published_json = ? WHERE code = 'inheritance-tax'").run(reverted, reverted);
    migrations.runMasterMigrations();
    expect(tsucho(readMaster('inheritance-tax').published)?.name).toBe(OLD_NAME);
  });
});

describe('委任者の被相続人欄を被相続人DBへ写すマイグレーション', () => {
  /** 被相続人DBを作る前の形（deceased_name 列がある版）を再現する */
  const withLegacyColumn = () => {
    const columns = db.getDb().prepare('PRAGMA table_info(poa_principals)').all() as { name: string }[];
    if (!columns.some((column) => column.name === 'deceased_name')) {
      db.getDb().exec("ALTER TABLE poa_principals ADD COLUMN deceased_name TEXT NOT NULL DEFAULT ''");
    }
  };
  const insertPrincipal = (name: string, deceasedName: string, deleted = false) => {
    withLegacyColumn();
    return Number(db.getDb().prepare('INSERT INTO poa_principals (name, deceased_name, deleted_at) VALUES (?, ?, ?)')
      .run(name, deceasedName, deleted ? '2026-10-01 00:00:00' : null).lastInsertRowid);
  };
  const hasLegacyColumn = () =>
    (db.getDb().prepare('PRAGMA table_info(poa_principals)').all() as { name: string }[])
      .some((column) => column.name === 'deceased_name');
  const deceasedRows = () => db.getDb().prepare('SELECT id, name FROM poa_deceased ORDER BY id').all() as { id: number; name: string }[];
  const heirsOf = (deceasedId: number) => (db.getDb().prepare(`
    SELECT p.name FROM poa_deceased_heirs h JOIN poa_principals p ON p.id = h.principal_id WHERE h.deceased_id = ? ORDER BY p.id
  `).all(deceasedId) as { name: string }[]).map((row) => row.name);

  it('同じ名前（空白・全角半角の違いは無視）を1人にまとめてつなぐ。ゴミ箱の中もつなぎ、写したら列を落とす', () => {
    insertPrincipal('架空 太郎', '架空 一郎');
    insertPrincipal('架空 花子', '架空一郎');
    insertPrincipal('架空 次郎', '架空 花江', true);
    insertPrincipal('仮名 三郎', '');
    migrations.runMasterMigrations();

    const rows = deceasedRows();
    expect(rows.map((row) => row.name)).toEqual(['架空 一郎', '架空 花江']);
    expect(heirsOf(rows[0].id)).toEqual(['架空 太郎', '架空 花子']);
    expect(heirsOf(rows[1].id)).toEqual(['架空 次郎']);
    // 列は落ちる（二重持ちを残さない）。元の書き方は操作履歴に残る
    expect(hasLegacyColumn()).toBe(false);
    const log = db.getDb().prepare("SELECT action, actor FROM audit_logs WHERE target_type = 'poa_deceased' ORDER BY id").all();
    expect(log).toEqual([
      { action: 'create', actor: expect.stringContaining('システム') },
      { action: 'create', actor: expect.stringContaining('システム') },
    ]);
  });

  it('2回目は何もしない（外したつながりや消した被相続人を戻さない）', () => {
    insertPrincipal('架空 太郎', '架空 一郎');
    migrations.runMasterMigrations();
    db.getDb().prepare('DELETE FROM poa_deceased_heirs').run();
    // 列を足し戻しても、1回写した印があるので二度目は写さない（落とすだけ）
    insertPrincipal('架空 花子', '架空 花江');

    migrations.runMasterMigrations();
    expect(hasLegacyColumn()).toBe(false);
    expect(deceasedRows().map((row) => row.name)).toEqual(['架空 一郎']);
    expect(heirsOf(deceasedRows()[0].id)).toEqual([]);
  });

  it('列が無い（＝新しい）DB では何もしない', () => {
    migrations.runMasterMigrations();
    expect(hasLegacyColumn()).toBe(false);
    expect(deceasedRows()).toEqual([]);
    expect(db.getDb().prepare("SELECT 1 FROM app_migrations WHERE name = 'poa-deceased-from-principals'").get()).toBeUndefined();
  });
});

describe('証券会社の取引明細を過去10年間へ直すマイグレーション', () => {
  const OLD_NAME = '過去7年間の取引明細';
  const securities = (categories: MasterCategory[]) =>
    categories.flatMap((category) => category.documents).find((doc) => doc.id === 'sec_torihiki');
  const withSevenYears = (categories: MasterCategory[], name = OLD_NAME): MasterCategory[] =>
    categories.map((category) => ({
      ...category,
      documents: category.documents.map((doc) => doc.id === 'sec_torihiki' ? { ...doc, name } : doc),
    }));
  const inheritanceSeed = () => seeds.find((seed) => seed.code === 'inheritance-tax')!.categories;

  it('シードは過去10年間で、通帳と期間がそろっている', () => {
    expect(securities(inheritanceSeed())?.name).toBe('過去10年間の取引明細');
  });

  it('既存の DB では名前を直し、説明・取得案内はそのまま。下書きと公開版の両方に入れて版と履歴を残す', () => {
    db.seedDocumentMastersIfEmpty(seeds.map((seed) => seed.code === 'inheritance-tax'
      ? { ...seed, categories: withSevenYears(seed.categories) }
      : seed));
    migrations.runMasterMigrations();

    const master = readMaster('inheritance-tax');
    expect(master.version).toBe(2);
    expect(securities(master.published)).toEqual(securities(inheritanceSeed()));
    expect(securities(master.draft)).toEqual(securities(inheritanceSeed()));
    expect(db.getDb().prepare("SELECT actor FROM audit_logs WHERE target_id = 'inheritance-tax'").get())
      .toMatchObject({ actor: expect.stringContaining('取引明細') });
  });

  it('利用者が直した名前は触らない', () => {
    expect(migrations.withSecuritiesTenYears(withSevenYears(inheritanceSeed(), '過去5年間の取引明細'))).toBeNull();
    expect(migrations.withSecuritiesTenYears(inheritanceSeed())).toBeNull();
  });
});
