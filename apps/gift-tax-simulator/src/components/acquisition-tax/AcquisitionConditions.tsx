import type { Dispatch, SetStateAction } from 'react';
import type { AcquisitionConditions } from '@/hooks/useAcquisitionConditions';
import type { TransactionType } from '@/lib/real-estate-tax';
import { ACQUISITION_MIN_DATE, ACQUISITION_MAX_DATE } from '@/lib/acquisition-breakdown';
import { formatDecimalInputValue } from '@/lib/utils';

type Props = {
    conditions: AcquisitionConditions;
    setConditions: Dispatch<SetStateAction<AcquisitionConditions>>;
    includeBuilding: boolean;
    transactionType: TransactionType;
    isResidential: boolean;
    bothLandTypes?: boolean;
    buildingYear?: string;
};
export function AcquisitionLandConditions({ conditions: c, setConditions: set, includeBuilding, transactionType, bothLandTypes }: Props) {
    if (transactionType === 'inheritance') return null;
    return <>
        <div className="input-item">
            <label>土地取得日<input type="date" min={ACQUISITION_MIN_DATE} max={ACQUISITION_MAX_DATE} value={c.landAcquisitionDate} onChange={e => set(p => ({...p, landAcquisitionDate:e.target.value, landReliefTarget:'none'}))}/></label>
            <small>登記予定日とは別です。</small>
        </div>
        {bothLandTypes && <div className="input-item"><label className="checkbox-label"><input type="checkbox" checked={c.separateLandUnits} onChange={e => set(p => ({...p, separateLandUnits:e.target.checked}))}/> 2区分は免税点を個別判定する取得単位と確認済み</label></div>}
        <div className="input-item">
            <label>住宅用地の税額軽減<select value={c.landReliefTarget} onChange={e => set(p => ({...p, landReliefTarget:e.target.value as AcquisitionConditions['landReliefTarget']}))}>
                <option value="none">適用しない・要件未確認</option>
                <option value="residential">宅地等（要件確認済み）</option>
                <option value="other">その他の土地（要件確認済み）</option>
            </select></label>
            <small>住宅の軽減要件、取得時期、所有・取得者の関係を確認して選択してください。</small>
        </div>
        {c.landReliefTarget === 'other' && <div className="input-item"><label>その他の土地の全体面積（㎡）<input inputMode="decimal" value={c.otherLandArea} onChange={e => set(p => ({...p, otherLandArea:formatDecimalInputValue(e.target.value)}))}/></label></div>}
        {c.landReliefTarget !== 'none' && !includeBuilding && <>
            <div className="input-item"><label>軽減対象住宅の全体床面積（㎡）<input inputMode="decimal" value={c.relatedHousingArea} onChange={e => set(p => ({...p, relatedHousingArea:formatDecimalInputValue(e.target.value)}))}/></label></div>
            <div className="input-item"><label>軽減対象住宅の取得持分</label><div className="share-fraction">
                <input aria-label="住宅持分 分子" type="number" min="1" value={c.relatedHousingNumerator} onChange={e => set(p => ({...p, relatedHousingNumerator:e.target.value}))}/><span>/</span>
                <input aria-label="住宅持分 分母" type="number" min="1" value={c.relatedHousingDenominator} onChange={e => set(p => ({...p, relatedHousingDenominator:e.target.value}))}/>
            </div><small>取得日・適用床面積要件も事前確認してください。</small></div>
        </>}
    </>;
}
export function AcquisitionBuildingConditions({conditions:c,setConditions:set,transactionType,isResidential,buildingYear}:Props) {
    if (transactionType === 'inheritance') return null;
    return <>
        <div className="input-item"><label>建物取得日<input type="date" min={ACQUISITION_MIN_DATE} max={ACQUISITION_MAX_DATE} value={c.buildingAcquisitionDate} onChange={e => set(p => ({...p,buildingAcquisitionDate:e.target.value,housingRelief:'none',landReliefTarget:'none'}))}/></label></div>
        {isResidential && <div className="input-item">
            <label>住宅の課税標準控除<select value={c.housingRelief} onChange={e => set(p => ({...p,housingRelief:e.target.value as AcquisitionConditions['housingRelief'],seismicCertified:false,areaMinimumOverride:'normal',landReliefTarget:'none'}))}>
                <option value="none">適用しない・要件未確認</option>
                <option value="new">新築・新築未使用住宅（要件確認済み）</option>
                {transactionType !== 'new_build' && <option value="used">中古住宅（個人の自己居住・要件確認済み）</option>}
            </select></label>
            <small>中古は個人の自己居住用、旧耐震は取得前の適合証明等が必要。新築は戸数・未使用・地域要件を確認。</small>
        </div>}
        {isResidential && c.housingRelief === 'used' && buildingYear && Number(buildingYear) < 1982 && <div className="input-item">
            <label className="checkbox-label"><input type="checkbox" checked={c.seismicCertified} onChange={e => set(p => ({...p,seismicCertified:e.target.checked}))}/> 取得日前2年以内の耐震基準適合証明等を確認済み</label>
        </div>}
        {isResidential && c.housingRelief === 'new' && <div className="input-item"><label>床面積の例外<select value={c.areaMinimumOverride} onChange={e => set(p => ({...p,areaMinimumOverride:e.target.value as AcquisitionConditions['areaMinimumOverride']}))}>
            <option value="normal">通常</option><option value="40">令和8年3月以前・戸建以外の貸家（40㎡下限）</option><option value="50">令和8年4月以降・特定地域（50㎡下限）</option>
        </select></label></div>}
    </>;
}
