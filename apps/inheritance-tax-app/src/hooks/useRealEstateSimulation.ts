import { useCallback, useState } from 'react';
import type { RealEstateInvestmentInput, RealEstateSimulationResult } from '../types';
import { calculateRealEstateSimulation } from '../utils/realEstateCalculator';
import { compositionSignature, spouseModeSignature } from '../utils/heirComposition';
import { useSimulationInput } from '../contexts/useSimulationInput';
import { useCalculatedResult } from './useCalculatedResult';

const DEFAULT_INPUT: RealEstateInvestmentInput = {
  investmentAmount: 0,
  compressionRate: 40,
  leaseholdRightRate: 60,
  tenantRightRate: 30,
};

export function useRealEstateSimulation() {
  const base = useSimulationInput();
  const { composition, estateValue, spouseMode } = base;
  const [investment, setInvestment] = useState<RealEstateInvestmentInput>(DEFAULT_INPUT);
  const signature = JSON.stringify([
    estateValue,
    compositionSignature(composition),
    spouseModeSignature(composition, spouseMode),
    investment,
  ]);
  const { result, setResult, isResultStale } = useCalculatedResult<RealEstateSimulationResult>(signature);

  const updateInvestment = useCallback((patch: Partial<RealEstateInvestmentInput>) => {
    setInvestment(current => ({ ...current, ...patch }));
  }, []);

  const handleCalculate = useCallback(() => {
    setResult(calculateRealEstateSimulation(estateValue, composition, investment, spouseMode), signature);
  }, [estateValue, composition, investment, spouseMode, setResult, signature]);

  return {
    ...base,
    investment,
    updateInvestment,
    result, isResultStale,
    handleCalculate,
  };
}
