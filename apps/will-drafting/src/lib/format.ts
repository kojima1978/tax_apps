import { floorYen, type Fraction } from './fraction';

/** 金額。マイナスは△、カンマ区切り */
export const yenText = (value: number): string => `${value < 0 ? '△' : ''}${Math.abs(value).toLocaleString('ja-JP')}円`;
export const fractionYen = (value: Fraction): string => yenText(floorYen(value));

export const dateTimeText = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};
