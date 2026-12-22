import { useContext } from 'react';
import { SimulationInputContext, type SimulationInputContextValue } from './simulationInputContextCore';

export function useSimulationInput(): SimulationInputContextValue {
  const ctx = useContext(SimulationInputContext);
  if (!ctx) throw new Error('useSimulationInput must be used within SimulationInputProvider');
  return ctx;
}
