// 使い捨てPostgreSQL専用。通常の npm test では接続しない。
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createIndustryTransferRouter } from '../industryTransfer.js';
import { createIndustryRouter } from '../routes/industry.js';
import { createIndustryYear, parseArchive } from '../industryArchive.js';
import type { TransferMode, TransferOptions, TransferPreview } from '../industryTransferTypes.js';

const url=process.env.INDUSTRY_TRANSFER_TEST_DATABASE_URL;
describe.skipIf(!url)('業種目取込の実DB検証（使い捨てPostgreSQL）',()=>{
  let db:PrismaClient;
  let backupDir:string;
  let sequence=0;
  beforeAll(async()=>{
    const target=new URL(url!);
    if(!target.hostname.startsWith('svf-transfer-check-') || target.pathname!=='/transfer_test') throw new Error('使い捨てテストDB以外では実行できません');
    db=new PrismaClient({datasourceUrl:url!});await db.$connect();backupDir=await fs.mkdtemp(path.join(os.tmpdir(),'industry-transfer-'));
  });
  afterAll(async()=>{await db?.$disconnect();});
  async function setup() {
    const eraYear=100+(sequence++);
    const archive=parseArchive({era:'令和',eraYear,categories:[1,2].map(number=>({number,name:'建設業',largeName:'建設業',level:'LARGE',description:'説明',dividend:14.3,profit:75,netAsset:595,previousYearAveragePrice:579,monthlyPrices:[{year:2018+eraYear,month:7,price:737,twoYearAveragePrice:611}]}))});
    await createIndustryYear(db,archive);
    return archive;
  }
  const options=(mode:TransferMode):TransferOptions=>({mode,period:{mode:'all',from:'',to:''},fields:['profit']});
  function router(dir=backupDir){return createIndustryTransferRouter(db,dir);}
  async function request(app:ReturnType<typeof router>,action:string,body:unknown){return app.request(`/industry-transfer/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
  async function preview(app:ReturnType<typeof router>,body:unknown) {const r=await request(app,'preview',body);expect(r.status).toBe(200);return (await r.json() as {preview:TransferPreview}).preview;}
  async function exported(year:number) {const r=await createIndustryRouter(db).request(`/industry-years/${year}/export`);const data=await r.json() as Record<string,unknown>;delete data.exportedAt;return data;}

  it('未登録月だけ追加し、既存の月・基礎情報を保存する',async()=>{
    const original=await setup();const incoming=structuredClone(original);const year=original.gregorianYear;
    incoming.categories.forEach(c=>{c.profit=999;c.monthlyPrices[0]!.price=999;c.monthlyPrices.push({year,month:8,price:724,twoYearAveragePrice:622});});
    const app=router();const body={archive:incoming,options:options('add')};const p=await preview(app,body);
    expect(p.counts).toMatchObject({added:4,changed:0,skipped:4});
    const r=await request(app,'apply',{...body,revision:p.revision});expect(r.status).toBe(200);
    const stored=await db.industryCategory.findMany({where:{year:{gregorianYear:year}},include:{metric:true,monthlyPrices:{orderBy:{month:'asc'}}}});
    expect(stored.map(c=>c.metric?.profit)).toEqual([75,75]);
    expect(stored[0]!.monthlyPrices.map(p=>p.price)).toEqual([737,724]);
    const replay=await request(app,'apply',{...body,revision:p.revision});expect(replay.status).toBe(409);
  });
  it('選択した月だけを上書きし、他の月を削除しない',async()=>{
    const original=await setup();const year=original.gregorianYear;const incoming=structuredClone(original);
    incoming.categories.forEach(c=>{c.monthlyPrices[0]!.price=800;c.monthlyPrices.push({year,month:8,price:900,twoYearAveragePrice:700});});
    const opts=options('months');opts.period={mode:'range',from:`${year}-08`,to:`${year}-08`};
    const app=router();const body={archive:incoming,options:opts};const p=await preview(app,body);
    expect((await request(app,'apply',{...body,revision:p.revision})).status).toBe(200);
    const rows=await db.industryMonthlyPrice.findMany({where:{category:{year:{gregorianYear:year}}},orderBy:[{categoryId:'asc'},{month:'asc'}]});
    expect(rows.map(p=>p.price)).toEqual([737,900,737,900]);
  });
  it('選択した基礎情報だけを更新する',async()=>{
    const original=await setup();const incoming=structuredClone(original);incoming.categories.forEach(c=>{c.profit=80;c.netAsset=999;c.monthlyPrices=[];});
    const app=router();const body={archive:incoming,options:options('master')};const p=await preview(app,body);
    expect((await request(app,'apply',{...body,revision:p.revision})).status).toBe(200);
    const row=await db.industryCategory.findFirstOrThrow({where:{year:{gregorianYear:original.gregorianYear}},include:{metric:true,monthlyPrices:true}});
    expect(row.metric).toMatchObject({profit:80,netAsset:595});expect(row.monthlyPrices[0]!.price).toBe(737);
  });
  it('完全復元の削除前にバックアップを保存し、そのJSONから元に戻せる',async()=>{
    const original=await setup();const before=await exported(original.gregorianYear);const incoming=structuredClone(original);incoming.categories.pop();incoming.categories[0]!.monthlyPrices=[];
    const app=router();const body={archive:incoming,options:options('replace')};const p=await preview(app,body);
    expect(p.counts.deleted).toBeGreaterThan(0);
    expect((await request(app,'apply',{...body,revision:p.revision,confirmYear:'別の年分'})).status).toBe(400);
    const r=await request(app,'apply',{...body,revision:p.revision,confirmYear:original.label});expect(r.status).toBe(200);
    const {backupId}=await r.json() as {backupId:string};
    const backupResponse=await app.request(`/industry-transfer/backups/${backupId}`);expect(backupResponse.status).toBe(200);
    const backup=await backupResponse.json();
    expect(await db.industryCategory.count({where:{year:{gregorianYear:original.gregorianYear}}})).toBe(1);
    const restoreBody={archive:backup,options:options('replace')};const restore=await preview(app,restoreBody);
    expect((await request(app,'apply',{...restoreBody,revision:restore.revision,confirmYear:original.label})).status).toBe(200);
    expect(await exported(original.gregorianYear)).toEqual(before);
  });
  it('確認後にDBが変わった場合は登録を中止する',async()=>{
    const original=await setup();const app=router();const body={archive:original,options:options('months')};const p=await preview(app,body);
    const row=await db.industryMonthlyPrice.findFirstOrThrow({where:{category:{year:{gregorianYear:original.gregorianYear}}}});
    await db.industryMonthlyPrice.update({where:{id:row.id},data:{price:123}});
    expect((await request(app,'apply',{...body,revision:p.revision})).status).toBe(409);
    expect((await db.industryMonthlyPrice.findUniqueOrThrow({where:{id:row.id}})).price).toBe(123);
  });
  it('バックアップに失敗した場合は登録を中止し、元データを維持する',async()=>{
    const original=await setup();const before=await exported(original.gregorianYear);const incoming=structuredClone(original);incoming.categories[0]!.profit=99;
    const blockingFile=path.join(backupDir,'not-a-directory');await fs.writeFile(blockingFile,'blocked');
    const app=router(blockingFile);const body={archive:incoming,options:options('master')};const p=await preview(app,body);
    expect((await request(app,'apply',{...body,revision:p.revision})).status).toBe(503);
    expect(await exported(original.gregorianYear)).toEqual(before);
  });
  it('処理途中のDBエラーでは完全復元全体をロールバックする',async()=>{
    const original=await setup();const before=await exported(original.gregorianYear);const incoming=structuredClone(original);incoming.categories[1]!.profit=2147483648;
    const app=router();const body={archive:incoming,options:options('replace')};const p=await preview(app,body);
    expect((await request(app,'apply',{...body,revision:p.revision,confirmYear:original.label})).status).toBe(500);
    expect(await exported(original.gregorianYear)).toEqual(before);
  });
});
