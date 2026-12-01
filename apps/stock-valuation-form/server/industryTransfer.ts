import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import { Prisma, type PrismaClient } from '@prisma/client';
import { BULK_TRANSACTION_OPTIONS, parseArchive, type ParsedArchive } from './industryArchive.js';
import { asRecord, ValidationError, toErrorResponse } from './validation.js';
import type { MasterField, TransferOptions, TransferPreview, TransferDiff } from './industryTransferTypes.js';

export const MASTER_FIELDS: readonly MasterField[] = ['name', 'description', 'level', 'largeName', 'middleName', 'smallName', 'dividend', 'profit', 'netAsset', 'previousYearAveragePrice'];
const FIELD_LABELS: Record<MasterField, string> = { name: '業種目名', description: '内容説明', level: '分類段階', largeName: '大分類', middleName: '中分類', smallName: '小分類', dividend: 'B（配当）', profit: 'C（利益）', netAsset: 'D（純資産）', previousYearAveragePrice: '前年平均' };
type CurrentArchive = Omit<ParsedArchive, 'categories'> & { categories: Array<Omit<ParsedArchive['categories'][number], 'dividend' | 'profit' | 'netAsset' | 'previousYearAveragePrice'> & { dividend: number | null; profit: number | null; netAsset: number | null; previousYearAveragePrice: number | null }> };
const keyOf = (p: { year: number; month: number }) => `${p.year}-${String(p.month).padStart(2, '0')}`;

export function parseTransfer(raw: unknown) {
  const body = asRecord(raw, '取込内容');
  const file = asRecord(body.archive, 'JSON');
  if (file.formatVersion !== undefined && file.formatVersion !== 1) throw new ValidationError('対応していないJSON形式です');
  const archive = parseArchive(file);
  if (archive.eraYear < 1 || archive.gregorianYear < 1000 || archive.gregorianYear > 9999) throw new ValidationError('評価年分が不正です');
  if (file.gregorianYear !== undefined && file.gregorianYear !== archive.gregorianYear) throw new ValidationError('JSONの元号年と西暦年が一致しません');
  const settings = asRecord(body.options, '取込方法');
  if (!['add', 'months', 'master', 'replace'].includes(String(settings.mode))) throw new ValidationError('取込方法を選んでください');
  const period = asRecord(settings.period, '対象期間');
  if (!['all', 'range'].includes(String(period.mode))) throw new ValidationError('対象期間が不正です');
  const from = typeof period.from === 'string' ? period.from : '';
  const to = typeof period.to === 'string' ? period.to : '';
  const validMonth = (v: string) => /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(v);
  if (period.mode === 'range' && (!validMonth(from) || !validMonth(to) || from > to)) throw new ValidationError('開始月・終了月を正しく指定してください');
  const fields = Array.isArray(settings.fields) ? settings.fields : [];
  if (fields.some(f => !MASTER_FIELDS.includes(f as MasterField))) throw new ValidationError('更新項目が不正です');
  if (settings.mode === 'master' && fields.length === 0) throw new ValidationError('基礎情報の更新項目を選んでください');
  if (settings.mode === 'replace' && period.mode !== 'all') throw new ValidationError('年分まるごと復元では月を限定できません');
  const scope = file.transferScope;
  if (scope !== undefined) {
    const record = asRecord(scope, '書出範囲');
    if (record.kind !== 'full' && record.kind !== 'partial') throw new ValidationError('書出範囲が不正です');
    if (settings.mode === 'replace' && record.kind !== 'full') throw new ValidationError('月を限定したJSONでは年分まるごと復元できません');
  }
  const options: TransferOptions = { mode: settings.mode as TransferOptions['mode'], period: { mode: period.mode as 'all' | 'range', from, to }, fields: [...new Set(fields)] as MasterField[] };
  for (const c of archive.categories) {
    if (c.number < 1 || !c.name.trim() || !c.largeName.trim()) throw new ValidationError('業種目番号・名称・大分類を確認してください');
    if (c.dividend < 0 || Math.abs(c.dividend * 10 - Math.round(c.dividend * 10)) > 1e-7) throw new ValidationError(`業種目${c.number}: Bは0以上・小数1桁で指定してください`);
    const seen = new Set<string>();
    for (const p of c.monthlyPrices) {
      if (seen.has(keyOf(p))) throw new ValidationError(`業種目${c.number}: ${keyOf(p)}が重複しています`);
      seen.add(keyOf(p));
      if (p.year < 1 || p.year > 9999) throw new ValidationError('月別株価の西暦年が不正です');
    }
  }
  archive.categories.sort((a,b) => a.number-b.number);
  archive.categories.forEach(c => c.monthlyPrices.sort((a,b) => keyOf(a).localeCompare(keyOf(b))));
  return { archive, options };
}

const selected = (p: { year: number; month: number }, options: TransferOptions) => options.period.mode === 'all' || (keyOf(p) >= options.period.from && keyOf(p) <= options.period.to);

/** DBを書き換えず、実際の登録に使う最終状態と全差分を一度に作る。 */
export function planTransfer(current: CurrentArchive | null, archive: ParsedArchive, options: TransferOptions) {
  if (current && (current.era !== archive.era || current.eraYear !== archive.eraYear)) throw new ValidationError('登録済み年分の元号年とJSONの元号年が一致しません');
  if (!current && options.mode === 'master') throw new ValidationError('基礎情報の更新は登録済みの年分を選んでください');
  const diffs: TransferDiff[] = [];
  const next = structuredClone(current ?? { ...archive, categories: [] });
  const beforeByNumber = new Map(current?.categories.map(c => [c.number, c]) ?? []);
  const occupiedMonths = new Set(current?.categories.flatMap(c => c.monthlyPrices.map(keyOf)) ?? []);
  const months = new Set<string>();
  const addDiff = (c: { number: number; name: string }, field: string, before: string | number | null, after: string | number | null, kind: TransferDiff['kind'], month: string | null = null) => diffs.push({ number: c.number, name: c.name, field, before, after, kind, month });
  if (options.mode === 'replace') next.categories = [];
  for (const c of archive.categories) {
    const old = beforeByNumber.get(c.number);
    if (current && !old && options.mode !== 'replace' && (options.mode === 'master' || c.monthlyPrices.some(p => selected(p, options)))) throw new ValidationError(`業種目${c.number}は登録されていません。分類の変更は年分まるごと復元を使用してください`);
    if (old && (options.mode === 'add' || options.mode === 'months') && ['name','largeName','middleName','smallName','level'].some(f => old[f as MasterField] !== c[f as MasterField])) throw new ValidationError(`業種目${c.number}の名称・分類が登録済みデータと異なります。基礎情報を確認してください`);
    let result = next.categories.find(x => x.number === c.number);
    if (!result || options.mode === 'replace') {
      if (current && options.mode !== 'replace') continue;
      result = { ...c, monthlyPrices: [] };
      next.categories.push(result);
    }
    const updateMaster = options.mode === 'replace' || !current;
    for (const field of MASTER_FIELDS) {
      if (updateMaster || (options.mode === 'master' && options.fields.includes(field))) {
        const before = old?.[field] ?? null;
        const after = c[field];
        addDiff(c, FIELD_LABELS[field], before, after, !old ? 'added' : before === after ? 'unchanged' : 'changed');
        Object.assign(result, { [field]: after });
      }
    }
    if (options.mode === 'master') continue;
    for (const p of c.monthlyPrices.filter(p => selected(p, options))) {
      const month = keyOf(p);
      months.add(month);
      const before = old?.monthlyPrices.find(x => keyOf(x) === month);
      const skip = options.mode === 'add' && occupiedMonths.has(month);
      for (const field of ['price', 'twoYearAveragePrice'] as const) addDiff(c, field === 'price' ? '株価' : '2年平均', before?.[field] ?? null, p[field], skip ? 'skipped' : !before ? 'added' : before[field] === p[field] ? 'unchanged' : 'changed', month);
      if (!skip) {
        result.monthlyPrices = result.monthlyPrices.filter(x => keyOf(x) !== month);
        result.monthlyPrices.push(p);
      }
    }
  }
  if ((options.mode === 'add' || options.mode === 'months') && months.size === 0) throw new ValidationError('指定範囲に月別株価がありません');
  if (options.mode === 'replace') {
    for (const old of current?.categories ?? []) {
      const after = next.categories.find(c => c.number === old.number);
      if (!after) for (const field of MASTER_FIELDS) addDiff(old, FIELD_LABELS[field], old[field], null, 'deleted');
      for (const p of old.monthlyPrices) if (!after?.monthlyPrices.some(x => keyOf(x) === keyOf(p))) {
        addDiff(old, '株価', p.price, null, 'deleted', keyOf(p));
        addDiff(old, '2年平均', p.twoYearAveragePrice, null, 'deleted', keyOf(p));
      }
    }
  }
  next.categories.sort((a,b)=>a.number-b.number);
  next.categories.forEach(c=>c.monthlyPrices.sort((a,b)=>keyOf(a).localeCompare(keyOf(b))));
  if (options.mode === 'master' && next.categories.some(c => [c.dividend,c.profit,c.netAsset,c.previousYearAveragePrice].some(v=>v===null))) throw new ValidationError('比準要素が欠けています。B・C・D・前年平均をまとめて更新してください');
  const counts: TransferPreview['counts'] = { added: 0, changed: 0, deleted: 0, unchanged: 0, skipped: 0 };
  diffs.forEach(d => counts[d.kind]++);
  const revision = createHash('sha256').update(JSON.stringify({ current, archive, options })).digest('hex');
  const preview: TransferPreview = { revision, label: archive.label, gregorianYear: archive.gregorianYear, exists: current !== null, counts, months: [...months].sort(), diffs };
  return { next, preview };
}

async function readCurrent(db: Prisma.TransactionClient, gregorianYear: number): Promise<CurrentArchive | null> {
  const year = await db.industryYear.findUnique({ where: { gregorianYear }, include: { categories: { orderBy: { number: 'asc' }, include: { metric: true, monthlyPrices: { orderBy: [{ year: 'asc' }, { month: 'asc' }] } } } } });
  return year ? { era: year.era, eraYear: year.eraYear, label: year.label, gregorianYear, categories: year.categories.map(c=>({number:c.number,largeName:c.largeName,middleName:c.middleName,smallName:c.smallName,name:c.name,level:c.level,description:c.description,dividend:c.metric ? Number(c.metric.dividend) : null,profit:c.metric?.profit??null,netAsset:c.metric?.netAsset??null,previousYearAveragePrice:c.metric?.previousYearAveragePrice??null,monthlyPrices:c.monthlyPrices.map(p=>({year:p.year,month:p.month,price:p.price,twoYearAveragePrice:p.twoYearAveragePrice}))})) } : null;
}

const BACKUP_PATTERN = /^\d{4}-\d+-[a-f0-9-]{36}\.json$/;
export function createIndustryTransferRouter(db: PrismaClient, backupDir = path.resolve('output/industry-backups')) {
  const router = new Hono();
  router.get('/industry-transfer/backups', async c => {
    const year = c.req.query('year');
    if (!year || !/^\d{4}$/.test(year)) return c.json({error:'年分を指定してください'},400);
    const files = await fs.readdir(backupDir).catch((e: NodeJS.ErrnoException) => { if(e.code==='ENOENT') return []; throw e; });
    return c.json({backups:files.filter(f=>BACKUP_PATTERN.test(f)&&f.startsWith(`${year}-`)).sort().reverse()});
  });
  router.get('/industry-transfer/backups/:id', async c => {
    const id = c.req.param('id');
    if(!BACKUP_PATTERN.test(id)) return c.json({error:'バックアップが見つかりません'},404);
    const data = await fs.readFile(path.join(backupDir,id),'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT') return null;throw e;});
    if(data===null) return c.json({error:'バックアップが見つかりません'},404);
    c.header('Content-Type','application/json; charset=utf-8');
    c.header('Content-Disposition',`attachment; filename="industry-backup-${id}"`);
    return c.body(data);
  });
  for (const action of ['preview','apply'] as const) router.post(`/industry-transfer/${action}`, async c => {
    try {
      const raw = asRecord(await c.req.json(),'取込内容');
      const {archive,options} = parseTransfer(raw);
      const result = await db.$transaction(async tx => {
        const current = await readCurrent(tx,archive.gregorianYear);
        const {next,preview} = planTransfer(current,archive,options);
        if(action==='preview') return {preview};
        if(raw.revision!==preview.revision) throw new TransferConflict('データまたは設定が変わっています。差分を再確認してください');
        if(options.mode==='replace' && raw.confirmYear!==archive.label) throw new ValidationError('復元する年分を入力して確認してください');
        if(preview.counts.added+preview.counts.changed+preview.counts.deleted===0) return {label:archive.label,backupId:null,counts:preview.counts};
        let backupId: string | null = null;
        if(current) {
          backupId = `${archive.gregorianYear}-${Date.now()}-${randomUUID()}.json`;
          const temporary = path.join(backupDir,`${backupId}.tmp`);
          try {
            await fs.mkdir(backupDir,{recursive:true});
            const handle = await fs.open(temporary,'wx',0o600);
            try {await handle.writeFile(JSON.stringify({formatVersion:1,exportedAt:new Date().toISOString(),...current,transferScope:{kind:'full'}},null,2)+'\n');await handle.sync();} finally {await handle.close();}
            await fs.rename(temporary,path.join(backupDir,backupId));
          } catch {
            await fs.unlink(temporary).catch(()=>undefined);
            throw new BackupError('更新前のバックアップを保存できなかったため、登録を中止しました。保存先の空き容量と権限を確認してください');
          }
        }
        const year = await tx.industryYear.upsert({where:{gregorianYear:archive.gregorianYear},create:{era:archive.era,eraYear:archive.eraYear,gregorianYear:archive.gregorianYear,label:archive.label},update:{}});
        if(options.mode==='replace') await tx.industryCategory.deleteMany({where:{yearId:year.id}});
        for (const category of next.categories) {
          const {monthlyPrices,dividend,profit,netAsset,previousYearAveragePrice,...base} = category;
          const existing = await tx.industryCategory.findUnique({where:{yearId_number:{yearId:year.id,number:category.number}}});
          const record = existing ?? await tx.industryCategory.create({data:{...base,yearId:year.id}});
          if(!existing || options.mode==='master' || options.mode==='replace') {
            await tx.industryCategory.update({where:{id:record.id},data:base});
            if(dividend!==null && profit!==null && netAsset!==null && previousYearAveragePrice!==null) await tx.industryMetric.upsert({where:{categoryId:record.id},create:{categoryId:record.id,dividend,profit,netAsset,previousYearAveragePrice},update:{dividend,profit,netAsset,previousYearAveragePrice}});
          }
          if(options.mode==='master') continue;
          const changedMonths = new Set(preview.diffs.filter(d=>d.number===category.number && d.month && (d.kind==='added'||d.kind==='changed')).map(d=>d.month));
          for(const price of monthlyPrices.filter(p=>!existing || options.mode==='replace' || changedMonths.has(keyOf(p)))) {
            await tx.industryMonthlyPrice.upsert({where:{categoryId_year_month:{categoryId:record.id,year:price.year,month:price.month}},create:{categoryId:record.id,...price},update:{price:price.price,twoYearAveragePrice:price.twoYearAveragePrice}});
          }
        }
        return {label:archive.label,backupId,counts:preview.counts};
      },{...BULK_TRANSACTION_OPTIONS,isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      return c.json(result);
    } catch(error) {
      if(error instanceof BackupError) return c.json({error:error.message},503);
      if(error instanceof SyntaxError) return c.json({error:'JSONとして読み込めません'},400);
      if(error instanceof TransferConflict || (error instanceof Prisma.PrismaClientKnownRequestError && error.code==='P2034')) return c.json({error:'データが更新されました。差分を再確認してください'},409);
      const {body,status}=toErrorResponse(error);return c.json(body,status);
    }
  });
  return router;
}
class TransferConflict extends Error {}
class BackupError extends Error {}
