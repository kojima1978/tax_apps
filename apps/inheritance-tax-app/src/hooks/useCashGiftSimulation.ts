import { useState, useMemo, useCallback, useTransition } from 'react';
import type { GiftRecipient, CashGiftSimulationResult } from '../types';
import { calculateCashGiftSimulation, getGiftRecipientOptions, getGiftTaxTypeForHeirId, optimizeGiftAmounts } from '../utils';
import { compositionSignature, spouseModeSignature } from '../utils/heirComposition';
import { useSimulationInput } from '../contexts/useSimulationInput';
import { useCalculatedResult } from './useCalculatedResult';
import { useCleanOptions } from './useCleanOptions';

export function useCashGiftSimulation() {
  const base = useSimulationInput();
  const {
    composition,
    setComposition: setBaseComposition,
    estateValue,
    setEstateValue: setBaseEstateValue,
    spouseMode,
    setSpouseMode: setBaseSpouseMode,
  } = base;

  const [recipients, setRecipientsState] = useState<GiftRecipient[]>([]);
  const [optimizationUndoAmounts, setOptimizationUndoAmounts] = useState<Map<string, number> | null>(null);

  const recipientOptions = useMemo(
    () => getGiftRecipientOptions(composition),
    [composition],
  );

  const getRecipientId = useCallback((r: GiftRecipient) => r.heirId, []);
  const setRecipientId = useCallback((r: GiftRecipient, id: string, label: string) => ({
    ...r,
    heirId: id,
    heirLabel: label,
    taxType: getGiftTaxTypeForHeirId(id),
  }), []);

  // 相続人のみ cleanOptions でクリーン、相続人以外はそのまま保持
  const heirRecipientsRaw = useMemo(() => recipients.filter(r => r.isHeir), [recipients]);
  const nonHeirRecipients = useMemo(() => recipients.filter(r => !r.isHeir), [recipients]);
  const cleanedHeirRecipients = useCleanOptions(heirRecipientsRaw, recipientOptions, getRecipientId, setRecipientId);
  const cleanedNonHeirRecipients = useMemo(
    () => nonHeirRecipients.map(r => {
      const fallbackSource = recipientOptions[0];
      if (!r.sourceHeirId) {
        return fallbackSource
          ? { ...r, sourceHeirId: fallbackSource.id, sourceHeirLabel: fallbackSource.label }
          : r;
      }
      const source = recipientOptions.find(opt => opt.id === r.sourceHeirId);
      return source
        ? { ...r, sourceHeirLabel: source.label }
        : fallbackSource
          ? { ...r, sourceHeirId: fallbackSource.id, sourceHeirLabel: fallbackSource.label }
          : { ...r, sourceHeirId: undefined, sourceHeirLabel: undefined };
    }),
    [nonHeirRecipients, recipientOptions],
  );
  const cleanedRecipients = useMemo(
    () => [...cleanedHeirRecipients, ...cleanedNonHeirRecipients],
    [cleanedHeirRecipients, cleanedNonHeirRecipients],
  );

  const signatureOf = useCallback((giftRecipients: GiftRecipient[]) => JSON.stringify([
    estateValue,
    compositionSignature(composition),
    spouseModeSignature(composition, spouseMode),
    giftRecipients,
  ]), [estateValue, composition, spouseMode]);
  const { result, setResult, clearResult, isResultStale } = useCalculatedResult<CashGiftSimulationResult>(
    signatureOf(cleanedRecipients),
  );
  const [overAllocatedHeirsError, setOverAllocatedHeirsError] = useState<string[]>([]);
  const [isOptimizing, startOptimization] = useTransition();

  const setRecipients = useCallback((nextRecipients: GiftRecipient[]) => {
    setOptimizationUndoAmounts(null);
    setRecipientsState(nextRecipients);
  }, []);

  const setComposition: typeof setBaseComposition = useCallback(nextComposition => {
    setOptimizationUndoAmounts(null);
    setBaseComposition(nextComposition);
  }, [setBaseComposition]);

  const setEstateValue: typeof setBaseEstateValue = useCallback(nextEstateValue => {
    setOptimizationUndoAmounts(null);
    setBaseEstateValue(nextEstateValue);
  }, [setBaseEstateValue]);

  const setSpouseMode: typeof setBaseSpouseMode = useCallback(nextSpouseMode => {
    setOptimizationUndoAmounts(null);
    setBaseSpouseMode(nextSpouseMode);
  }, [setBaseSpouseMode]);

  const commitSimulationResult = useCallback((giftRecipients: GiftRecipient[]) => {
    const simResult = calculateCashGiftSimulation(estateValue, composition, giftRecipients, spouseMode);
    if (simResult.overAllocatedHeirs.length > 0) {
      clearResult();
      setOverAllocatedHeirsError(simResult.overAllocatedHeirs);
      return;
    }
    setOverAllocatedHeirsError([]);
    setResult(simResult, signatureOf(giftRecipients));
  }, [estateValue, composition, spouseMode, setResult, clearResult, signatureOf]);

  const handleCalculate = useCallback(() => {
    if (estateValue <= 0 || cleanedRecipients.length === 0 || cleanedRecipients.every(r => r.annualAmount <= 0 || r.years <= 0)) {
      clearResult();
      setOverAllocatedHeirsError([]);
      return;
    }
    commitSimulationResult(cleanedRecipients);
  }, [estateValue, cleanedRecipients, clearResult, commitSimulationResult]);

  const optimizationBlockedReason = useMemo(() => {
    if (estateValue <= 0) return '先に遺産総額を入力してください';
    if (cleanedRecipients.length === 0) return '受贈者を追加してください';
    if (cleanedRecipients.some(r => r.years <= 0)) return 'すべての受贈者の贈与年数を選択してください';
    if (cleanedRecipients.some(r => !r.isHeir && (!r.heirLabel.trim() || !r.sourceHeirId))) {
      return '関係者の受贈者名と財源相続人を入力してください';
    }
    return null;
  }, [estateValue, cleanedRecipients]);

  const handleOptimizeGiftAmounts = useCallback(() => {
    if (optimizationBlockedReason) return;

    startOptimization(() => {
      setOptimizationUndoAmounts(new Map(recipients.map(recipient => [recipient.id, recipient.annualAmount])));
      const optimized = optimizeGiftAmounts(
        estateValue,
        composition,
        cleanedRecipients,
        spouseMode,
      );
      const annualAmountById = new Map(optimized.map(r => [r.id, r.annualAmount]));
      setRecipientsState(current => current.map(recipient => ({
        ...recipient,
        annualAmount: annualAmountById.get(recipient.id) ?? recipient.annualAmount,
      })));
      // 署名は画面に入る値（金額だけ差し替えたもの）で控える
      commitSimulationResult(cleanedRecipients.map(recipient => ({
        ...recipient,
        annualAmount: annualAmountById.get(recipient.id) ?? recipient.annualAmount,
      })));
    });
  }, [optimizationBlockedReason, recipients, estateValue, composition, cleanedRecipients, spouseMode, commitSimulationResult]);

  const handleUndoOptimization = useCallback(() => {
    if (!optimizationUndoAmounts) return;

    const restoredRecipients = recipients.map(recipient => ({
      ...recipient,
      annualAmount: optimizationUndoAmounts.get(recipient.id) ?? recipient.annualAmount,
    }));
    const restoredCleanedRecipients = cleanedRecipients.map(recipient => ({
      ...recipient,
      annualAmount: optimizationUndoAmounts.get(recipient.id) ?? recipient.annualAmount,
    }));

    setRecipientsState(restoredRecipients);
    setOptimizationUndoAmounts(null);

    if (restoredCleanedRecipients.length === 0 || restoredCleanedRecipients.every(r => r.annualAmount <= 0 || r.years <= 0)) {
      clearResult();
      setOverAllocatedHeirsError([]);
      return;
    }

    commitSimulationResult(restoredCleanedRecipients);
  }, [optimizationUndoAmounts, recipients, cleanedRecipients, clearResult, commitSimulationResult]);

  const totalGiftsInput = useMemo(
    () => cleanedRecipients.reduce((s, r) => s + r.annualAmount * r.years, 0),
    [cleanedRecipients],
  );

  return {
    ...base,
    setComposition,
    setEstateValue,
    setSpouseMode,
    recipients, setRecipients,
    recipientOptions,
    cleanedRecipients,
    result, isResultStale,
    handleCalculate,
    handleOptimizeGiftAmounts,
    handleUndoOptimization,
    canUndoOptimization: optimizationUndoAmounts !== null,
    isOptimizing,
    optimizationBlockedReason,
    totalGiftsInput,
    overAllocatedHeirsError,
  };
}
