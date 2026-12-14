"use client";

import { type ChangeEvent, useId, useState } from "react";
import { findMunicipalityCandidates, municipalities, prefectureNames, propertyLocationOf, type Municipality } from "@/lib/municipality";
import type { AssetDetails } from "@/lib/portfolio-view";
import { composedPropertyLocation, normalizeLotNumber, type PropertyLocation } from "@/lib/property-location";

const datalistId = "property-municipality-options";

export function PrefectureDatalist({ id, query }: { id: string; query: string }) {
  return <datalist id={id}>{prefectureNames.filter((name) => name.includes(query.trim())).map((name) => <option key={name} value={name} />)}</datalist>;
}

/** 市区町村の入力候補（都道府県から書いた名前）。1件ずつの入力とまとめて入力で共有する。 */
export function MunicipalityDatalist({ id, prefecture }: { id: string; prefecture?: string }) {
  return <datalist id={id}>{municipalities.filter((item) => !prefecture || item.prefecture === prefecture).map((item) => <option key={item.code} value={prefecture ? item.city : item.name} />)}</datalist>;
}

/** 市区町村の欄の下に出す案内。同じ名前が複数あるときは候補を挙げる（表に無いのとは分けて知らせる）。 */
export function municipalityHintFor(name: string): { municipality: Municipality | null; text: string; warning: boolean } {
  if (!name.trim()) return { municipality: null, text: "", warning: false };
  const candidates = findMunicipalityCandidates(name);
  if (candidates.length === 1) return { municipality: candidates[0], text: "", warning: false };
  if (candidates.length > 1) {
    return { municipality: null, text: `同じ名前の市区町村が複数あります（${candidates.map((item) => item.name).join("・")}）。都道府県から入力してください。`, warning: true };
  }
  return { municipality: null, text: "候補にない市区町村です。入力内容を確認してください。", warning: true };
}

/**
 * 物件の基本情報のうち所在の欄（市区町村・大字町名・字・地番・家屋番号・原文）。
 * 「物件の基本情報」の2列の枠にそのまま並ぶよう、ラベルを並べて返す。
 * 構造を保存していない古い明細は、原文から分けた案を入れて開く（保存するまでデータは変わらない）。
 */
export function PropertyLocationFields({ details, propertyType }: { details: AssetDetails; propertyType: string }) {
  const [initial] = useState(() => propertyLocationOf(details));
  const prefectureListId = useId();
  const [location, setLocation] = useState<PropertyLocation>(initial.location);
  const change = (key: keyof PropertyLocation) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setLocation((current) => ({ ...current, [key]: event.target.value }));
  const municipalityHint = municipalityHintFor(location.municipalityName ? `${location.prefectureName}${location.municipalityName}` : "");
  const isBuilding = propertyType === "BUILDING";
  const preview = composedPropertyLocation({ ...location, lotNumber: normalizeLotNumber(location.lotNumber), houseNumber: isBuilding ? normalizeLotNumber(location.houseNumber) : "" });
  return <>
    <label>県<input name="assetDetail.prefectureName" list={prefectureListId} value={location.prefectureName} onChange={change("prefectureName")} pattern={prefectureNames.join("|")} title="候補から都道府県名を選択してください" autoComplete="off" required /><PrefectureDatalist id={prefectureListId} query={location.prefectureName} /></label>
    <label>市区町村<input name="assetDetail.municipalityName" list={datalistId} value={location.municipalityName} onChange={change("municipalityName")} required autoComplete="off" /><MunicipalityDatalist id={datalistId} prefecture={location.prefectureName} />{municipalityHint.warning ? <small className="asset-detail-hint warning">{municipalityHint.text}</small> : null}</label>
    <label>大字<input name="assetDetail.townName" value={location.townName} onChange={change("townName")} maxLength={100} placeholder="町名・大字を入力" /></label>
    <label>小字・丁目<input name="assetDetail.aza" value={location.aza} onChange={change("aza")} maxLength={100} placeholder="入力したとおりに表示します" /></label>
    <label>番地<input name="assetDetail.lotNumber" value={location.lotNumber} onChange={change("lotNumber")} required /></label>
    {isBuilding ? <label>家屋番号<input name="assetDetail.houseNumber" value={location.houseNumber} onChange={change("houseNumber")} /></label> : null}
    {location.source && !preview ? <details className="position-field-wide"><summary>移行できていない住所を確認</summary><p>{location.source}</p><p className="asset-detail-hint warning">県・市区町村・番地を入力して保存すると、原文を削除します。</p></details> : null}
    {preview ? <p className="position-field-wide asset-detail-hint" aria-live="polite">一覧・印刷での表示：{preview}</p> : null}
  </>;
}
