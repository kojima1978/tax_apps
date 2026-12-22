import { createContext, type Dispatch, type SetStateAction } from 'react';
import type { HeirComposition, SpouseAcquisitionMode } from '../types';

/** 複数の画面で共通の入力。画面を移っても入れ直さずに済むよう1か所で持つ */
export interface SimulationInputContextValue {
  composition: HeirComposition;
  setComposition: Dispatch<SetStateAction<HeirComposition>>;
  /** 遺産総額（万円） */
  estateValue: number;
  setEstateValue: Dispatch<SetStateAction<number>>;
  spouseMode: SpouseAcquisitionMode;
  setSpouseMode: Dispatch<SetStateAction<SpouseAcquisitionMode>>;
  /** 配偶者の固有財産（万円。1次2次比較・タイムライン） */
  spouseOwnEstate: number;
  setSpouseOwnEstate: Dispatch<SetStateAction<number>>;
}

export const SimulationInputContext = createContext<SimulationInputContextValue | null>(null);
