import { useState, useMemo, useCallback } from 'react';
import type { InsuranceContract, InsuranceSimulationResult } from '../types';
import { calculateInsuranceSimulation, getBeneficiaryOptions } from '../utils';
import { compositionSignature, spouseModeSignature } from '../utils/heirComposition';
import { useSimulationInput } from '../contexts/useSimulationInput';
import { useCalculatedResult } from './useCalculatedResult';
import { useCleanOptions } from './useCleanOptions';

export function useInsuranceSimulation() {
  const base = useSimulationInput();
  const { composition, estateValue, spouseMode } = base;

  const [existingContracts, setExistingContracts] = useState<InsuranceContract[]>([]);
  const [newContracts, setNewContracts] = useState<InsuranceContract[]>([]);

  const beneficiaryOptions = useMemo(
    () => getBeneficiaryOptions(composition),
    [composition],
  );

  const getContractId = useCallback((c: InsuranceContract) => c.beneficiaryId, []);
  const setContractId = useCallback((c: InsuranceContract, id: string, label: string) => ({ ...c, beneficiaryId: id, beneficiaryLabel: label }), []);
  const cleanedExisting = useCleanOptions(existingContracts, beneficiaryOptions, getContractId, setContractId);
  const cleanedNew = useCleanOptions(newContracts, beneficiaryOptions, getContractId, setContractId);

  const signature = JSON.stringify([
    estateValue,
    compositionSignature(composition),
    spouseModeSignature(composition, spouseMode),
    cleanedExisting,
    cleanedNew,
  ]);
  const { result, setResult, clearResult, isResultStale } = useCalculatedResult<InsuranceSimulationResult>(signature);

  const handleCalculate = useCallback(() => {
    if (estateValue <= 0 || [...cleanedExisting, ...cleanedNew].length === 0) {
      clearResult();
      return;
    }
    setResult(calculateInsuranceSimulation(estateValue, composition, cleanedExisting, cleanedNew, spouseMode), signature);
  }, [estateValue, composition, cleanedExisting, cleanedNew, spouseMode, setResult, clearResult, signature]);

  return {
    ...base,
    existingContracts, setExistingContracts,
    newContracts, setNewContracts,
    beneficiaryOptions,
    cleanedExisting,
    cleanedNew,
    result, isResultStale,
    handleCalculate,
  };
}
