import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exampleCase } from '@/src/lib/sample';
import { emptyCaseBody } from '@/src/lib/schema';
import { createBackup, restoreBackup } from './backup';
import { copyCase, createCase, listCases, readCase, saveCase, setDeleted } from './cases';
import { addVersion, allVersions, currentTemplates } from './clauses';
import { migrate, openDb } from './db';
import { addPrintRecord, listPrintRecords, readPrintRecord } from './print-records';

let folder: string;
let db: Database.Database;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'will-')); db = openDb(join(folder, 'test.sqlite')); });
afterEach(() => { db.close(); rmSync(folder, { recursive: true }); });
const status = (run: () => unknown): unknown => { try { run(); return 'ok'; } catch (error) { return (error as { status?: number }).status ?? error; } };

describe('案件', () => {
  it('入れた中身がそのまま読める', () => {
    const body = exampleCase();
    body.persons[0].manualShare = { n: 1, d: 3 };
    body.dispositions[0].obligations = [{ id: 'o', kind: 'compensation', payerId: 'hanako', payeeId: 'ichiro', amount: 5, months: 6, content: '' }];
    body.overrides = [{ key: 'preamble', text: 'a', source: 'b' }];
    const { id } = createCase(db, body);
    expect(readCase(db, id).body).toEqual(body);
  });
  it('氏名の空白を揃え、氏名の無い新規は断る', () => {
    const body = { ...emptyCaseBody(), testator: { ...emptyCaseBody().testator, name: '甲野 太郎' } };
    expect(createCase(db, body).body.testator.name).toBe('甲野　太郎');
    expect(status(() => createCase(db, emptyCaseBody()))).toBe(400);
  });
  it('古い版からの保存は 409 で、何も変わらない', () => {
    const first = createCase(db, exampleCase());
    const second = saveCase(db, first.id, { ...first.body, plannedDate: '2027-01-01' }, first.updatedAt);
    expect(second.updatedAt > first.updatedAt).toBe(true);
    expect(status(() => saveCase(db, first.id, first.body, first.updatedAt))).toBe(409);
    expect(readCase(db, first.id)).toEqual(second);
  });
  it('途中で失敗したら、前の内容が残る', () => {
    const first = createCase(db, exampleCase());
    db.exec("CREATE TRIGGER fail BEFORE INSERT ON ClauseOverride BEGIN SELECT RAISE(ABORT, 'x'); END;");
    expect(status(() => saveCase(db, first.id, { ...first.body, persons: first.body.persons, plannedDate: '2027-01-01', overrides: [{ key: 'k', text: '', source: '' }] }, first.updatedAt))).not.toBe('ok');
    expect(readCase(db, first.id)).toEqual(first);
  });
  it('複製・ゴミ箱・戻す', () => {
    const first = createCase(db, exampleCase());
    const copy = copyCase(db, first.id);
    expect(copy.id).not.toBe(first.id);
    expect(readCase(db, copy.id).body).toEqual(first.body);
    setDeleted(db, first.id, true);
    expect([listCases(db, false).map((entry) => entry.id), listCases(db, true).map((entry) => entry.id)]).toEqual([[copy.id], [first.id]]);
    expect(status(() => saveCase(db, first.id, first.body, readCase(db, first.id).updatedAt))).toBe(409);
    setDeleted(db, first.id, false);
    expect(listCases(db, false)).toHaveLength(2);
  });
  it('1つの財産を2つの渡し方に入れることは DB でも止める', () => {
    const { id } = createCase(db, exampleCase());
    expect(() => db.prepare("INSERT INTO DispositionAsset (caseId, dispositionId, position, assetId) VALUES (?, 'd2', 9, 'home')").run(id)).toThrow(/UNIQUE/);
  });
});

describe('定型文', () => {
  it('直すと新しい版になり、前の版は残る', () => {
    const [first] = currentTemplates(db);
    const input = { ...first, text: `${first.text}　`, confirmedBy: '架空　花子', confirmedTitle: '弁護士', confirmedOn: '2026-12-01', expectedVersion: 1 };
    expect(addVersion(db, 'preamble', input).version).toBe(2);
    expect(allVersions(db).filter((entry) => entry.id === 'preamble').map((entry) => entry.version)).toEqual([2, 1]);
    expect(status(() => addVersion(db, 'preamble', input))).toBe(409);
    expect(status(() => addVersion(db, 'preamble', { ...input, expectedVersion: 2, confirmedOn: '' }))).toBe(400);
    expect(status(() => addVersion(db, 'preamble', { ...input, expectedVersion: 2, text: '{氏名}' }))).toBe(400);
  });
});

describe('印刷の控えと全件の控え', () => {
  it('印刷の控えに、文面・版・計算の結果が残る', () => {
    const record = createCase(db, exampleCase());
    const { id } = addPrintRecord(db, record.id, { kind: 'summary', expectedUpdatedAt: record.updatedAt }, '架空');
    const { snapshot } = readPrintRecord(db, record.id, id);
    expect(snapshot.heirs[0].share).toBe('1/2');
    expect(snapshot.templates.every((entry) => entry.version === 1 && !entry.confirmed)).toBe(true);
    expect(status(() => addPrintRecord(db, record.id, { kind: 'summary', expectedUpdatedAt: 'old' }, ''))).toBe(409);
  });
  it('控えから元どおりに戻り、戻す前の DB も残る', () => {
    const record = createCase(db, exampleCase());
    addPrintRecord(db, record.id, { kind: 'summary', expectedUpdatedAt: record.updatedAt }, '');
    setDeleted(db, copyCase(db, record.id).id, true);
    const backup = JSON.parse(JSON.stringify(createBackup(db)));
    createCase(db, exampleCase());
    expect(restoreBackup(db, backup).cases).toBe(2);
    const { exportedAt: _a, ...after } = JSON.parse(JSON.stringify(createBackup(db)));
    const { exportedAt: _b, ...before } = backup;
    expect(after).toEqual(before);
    expect(listPrintRecords(db, record.id)).toHaveLength(1);
    addPrintRecord(db, record.id, { kind: 'notarial', output: 'word', expectedUpdatedAt: readCase(db, record.id).updatedAt }, '');
    expect(listPrintRecords(db, record.id).map((entry) => entry.output).sort()).toEqual(['print', 'word']);
    expect(readdirSync(join(folder, 'before-restore'))).toHaveLength(1);
  });
  it('壊れた控えでは何も変わらない', () => {
    const record = createCase(db, exampleCase());
    const backup = JSON.parse(JSON.stringify(createBackup(db)));
    backup.cases[0].body.persons.pop();
    expect(status(() => restoreBackup(db, backup))).toBe(400);
    expect(status(() => restoreBackup(db, { cases: [] }))).toBe(400);
    expect(readCase(db, record.id)).toEqual(record);
  });
});

it('新しすぎる版の DB は開かない', () => {
  db.pragma('user_version = 99');
  expect(() => migrate(db)).toThrow();
});

describe('使わなかった列（sourceId・lineageKey）', () => {
  const columnsOf = (target: Database.Database, table: string) => (target.pragma(`table_info(${table})`) as { name: string }[]).map((column) => column.name);

  it('版1の DB は、案件を残したまま列だけが消える', () => {
    const old = new Database(':memory:');
    old.pragma('foreign_keys = ON');
    migrate(old, 1);
    expect(columnsOf(old, 'Person')).toContain('sourceId');
    old.exec(`INSERT INTO WillCase VALUES ('c', '甲野　太郎', '', '', '', '', '', '', '', 'undecided', '', 'consulting', 0, 0, 0, 0, '[]', '', '', NULL);
      INSERT INTO Person VALUES ('c', 'p', 0, 'relative', '甲野　花子', '', 'spouse', '', NULL, '', '', '', 0, '', 0, '', 0, 0, 'null', 'null', '', '');
      INSERT INTO Asset VALUES ('c', 'a', 0, 'land', '{}', 30000000, '', '', 'メモ', '', '');`);
    migrate(old);
    for (const table of ['Person', 'Asset']) expect(columnsOf(old, table)).not.toEqual(expect.arrayContaining(['sourceId']));
    for (const table of ['Person', 'Asset']) expect(columnsOf(old, table)).not.toEqual(expect.arrayContaining(['lineageKey']));
    expect(old.prepare('SELECT name FROM Person').get()).toEqual({ name: '甲野　花子' });
    expect(old.prepare('SELECT value, memo FROM Asset').get()).toEqual({ value: 30000000, memo: 'メモ' });
    expect(old.pragma('foreign_key_check')).toEqual([]);
    old.close();
  });

  it('2項目が入った古い控えも復元できる', () => {
    const { id } = createCase(db, exampleCase());
    const before = readCase(db, id).body;
    const backup = JSON.parse(JSON.stringify(createBackup(db)));
    for (const row of [...backup.cases[0].body.persons, ...backup.cases[0].body.assets]) Object.assign(row, { sourceId: '', lineageKey: '' });
    restoreBackup(db, backup);
    expect(readCase(db, id).body).toEqual(before);
  });
});
