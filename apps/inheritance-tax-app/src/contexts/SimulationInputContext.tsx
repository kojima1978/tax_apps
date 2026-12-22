import { useMemo, useState, type ReactNode } from 'react';
import { createDefaultComposition } from '../constants';
import type { HeirComposition, SpouseAcquisitionMode } from '../types';
import { SimulationInputContext } from './simulationInputContextCore';

/** 相続人・遺産総額などを画面間で共有する。メモリだけで持ち、再読み込みで消える */
export const SimulationInputProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [composition, setComposition] = useState<HeirComposition>(createDefaultComposition);
  const [estateValue, setEstateValue] = useState(0);
  const [spouseMode, setSpouseMode] = useState<SpouseAcquisitionMode>({ mode: 'legal' });
  const [spouseOwnEstate, setSpouseOwnEstate] = useState(0);

  const value = useMemo(() => ({
    composition, setComposition,
    estateValue, setEstateValue,
    spouseMode, setSpouseMode,
    spouseOwnEstate, setSpouseOwnEstate,
  }), [composition, estateValue, spouseMode, spouseOwnEstate]);

  return <SimulationInputContext.Provider value={value}>{children}</SimulationInputContext.Provider>;
};
