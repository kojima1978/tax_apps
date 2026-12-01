import { describe, expect, it } from 'vitest';
import { parseTransfer, planTransfer } from '../industryTransfer.js';
import { parseArchive } from '../industryArchive.js';
import type { TransferOptions, TransferMode } from '../industryTransferTypes.js';

function archive() { return parseArchive({era:'令和',eraYear:8,categories:[{number:1,name:'建設業',largeName:'建設業',middleName:'',smallName:'',level:'LARGE',description:'内容',dividend:14.3,profit:75,netAsset:595,previousYearAveragePrice:579,monthlyPrices:[{year:2026,month:7,price:737,twoYearAveragePrice:611},{year:2026,month:8,price:724,twoYearAveragePrice:622}]}]}); }
const options = (mode: TransferMode):TransferOptions => ({mode,period:{mode:'all',from:'',to:''},fields:['dividend']});

describe('取込計画のデータ保護',()=>{
  it('既存の月は上書きせず新しい月だけ追加する',()=>{
    const current=archive();current.categories[0]!.monthlyPrices.pop();
    const incoming=archive();incoming.categories[0]!.monthlyPrices[0]!.price=999;
    const result=planTransfer(current,incoming,options('add'));
    expect(result.next.categories[0]!.monthlyPrices.map(p=>p.price)).toEqual([737,724]);
    expect(result.preview.counts).toMatchObject({added:2,skipped:2,changed:0});
    expect(current.categories[0]!.monthlyPrices).toHaveLength(1);
  });
  it('登録途中の月も「未登録月」扱いにしない',()=>{
    const current=archive();current.categories.push({...structuredClone(current.categories[0]!),number:2,monthlyPrices:[]});
    const incoming=structuredClone(current);incoming.categories[1]!.monthlyPrices=[{year:2026,month:7,price:12,twoYearAveragePrice:10}];
    const result=planTransfer(current,incoming,options('add'));
    expect(result.next.categories[1]!.monthlyPrices).toEqual([]);
    expect(result.preview.counts.added).toBe(0);
  });
  it('指定月だけ上書きし他の月・基礎情報を維持する',()=>{
    const current=archive(),incoming=archive();incoming.categories[0]!.dividend=99;incoming.categories[0]!.monthlyPrices.forEach(p=>p.price=999);
    const result=planTransfer(current,incoming,{...options('months'),period:{mode:'range',from:'2026-08',to:'2026-08'}});
    expect(result.next.categories[0]!.monthlyPrices.map(p=>p.price)).toEqual([737,999]);
    expect(result.next.categories[0]!.dividend).toBe(14.3);
    expect(result.preview.months).toEqual(['2026-08']);
  });
  it('基礎情報は選択した項目だけ更新する',()=>{
    const current=archive(),incoming=archive();incoming.categories[0]!.dividend=20;incoming.categories[0]!.profit=999;incoming.categories[0]!.monthlyPrices=[];
    const result=planTransfer(current,incoming,options('master'));
    expect(result.next.categories[0]).toMatchObject({dividend:20,profit:75,monthlyPrices:current.categories[0]!.monthlyPrices});
    expect(result.preview.counts.changed).toBe(1);
  });
  it('完全復元ではJSONにない業種目と月を削除対象にする',()=>{
    const current=archive();current.categories.push({...structuredClone(current.categories[0]!),number:2});
    const incoming=archive();incoming.categories[0]!.monthlyPrices.pop();
    const result=planTransfer(current,incoming,options('replace'));
    expect(result.next.categories).toHaveLength(1);
    expect(result.next.categories[0]!.monthlyPrices).toHaveLength(1);
    expect(result.preview.diffs.some(d=>d.kind==='deleted'&&d.number===2)).toBe(true);
    expect(result.preview.diffs.some(d=>d.kind==='deleted'&&d.month==='2026-08')).toBe(true);
  });
  it('全月削除の完全復元も差分に明示する',()=>{
    const current=archive(),incoming=archive();incoming.categories[0]!.monthlyPrices=[];
    expect(planTransfer(current,incoming,options('replace')).preview.counts.deleted).toBe(4);
  });
  it('未登録年分では基礎情報と指定月だけを作る',()=>{
    const result=planTransfer(null,archive(),{...options('add'),period:{mode:'range',from:'2026-08',to:'2026-08'}});
    expect(result.next.categories[0]!.monthlyPrices.map(p=>p.month)).toEqual([8]);
    expect(result.preview.exists).toBe(false);
  });
  it('既存データ・入力値・設定のどれかが変われば確認済みトークンが変わる',()=>{
    const current=archive(),incoming=archive();const first=planTransfer(current,incoming,options('months')).preview.revision;
    const changed=archive();changed.categories[0]!.profit=12;
    expect(planTransfer(changed,incoming,options('months')).preview.revision).not.toBe(first);
    expect(planTransfer(current,changed,options('months')).preview.revision).not.toBe(first);
    expect(planTransfer(current,incoming,options('add')).preview.revision).not.toBe(first);
  });
  it('同じ番号でも分類が異なれば月別取込を止める',()=>{
    const incoming=archive();incoming.categories[0]!.name='異なる業種目';
    expect(()=>planTransfer(archive(),incoming,options('months'))).toThrow('名称・分類');
  });
});

describe('取込リクエストの検証',()=>{
  const request=()=>({archive:archive(),options:options('months')});
  it('年月の重複を拒否する',()=>{const r=request();r.archive.categories[0]!.monthlyPrices.push(r.archive.categories[0]!.monthlyPrices[0]!);expect(()=>parseTransfer(r)).toThrow('重複');});
  it('元号年と西暦が矛盾すれば拒否する',()=>{const r=request();r.archive.gregorianYear=2025;expect(()=>parseTransfer(r)).toThrow('一致しません');});
  it('月指定JSONでの完全復元を拒否する',()=>{const r=request();r.options.mode='replace';expect(()=>parseTransfer({...r,archive:{...r.archive,transferScope:{kind:'partial'}}})).toThrow('月を限定したJSON');});
  it('逆転した期間を拒否する',()=>{const r=request();r.options.period={mode:'range',from:'2026-08',to:'2026-07'};expect(()=>parseTransfer(r)).toThrow('開始月');});
  it('DBで丸められる小数値を拒否する',()=>{const r=request();r.archive.categories[0]!.dividend=14.34;expect(()=>parseTransfer(r)).toThrow('小数1桁');});
  it('旧形式の年分JSONは互換性を維持する',()=>{const r=request();expect(parseTransfer(r).archive.categories).toHaveLength(1);});
});
