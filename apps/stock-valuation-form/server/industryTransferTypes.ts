export type TransferMode = 'add' | 'months' | 'master' | 'replace';
export type MasterField = 'name' | 'description' | 'level' | 'largeName' | 'middleName' | 'smallName' | 'dividend' | 'profit' | 'netAsset' | 'previousYearAveragePrice';
export interface TransferPeriod { mode: 'all' | 'range'; from: string; to: string }
export interface TransferOptions { mode: TransferMode; period: TransferPeriod; fields: MasterField[] }
export interface TransferDiff {
  kind: 'added' | 'changed' | 'deleted' | 'unchanged' | 'skipped';
  number: number;
  name: string;
  field: string;
  month: string | null;
  before: string | number | null;
  after: string | number | null;
}
export interface TransferPreview {
  revision: string;
  label: string;
  gregorianYear: number;
  exists: boolean;
  counts: Record<TransferDiff['kind'], number>;
  months: string[];
  diffs: TransferDiff[];
}
export interface TransferResult { label: string; backupId: string | null; counts: TransferPreview['counts'] }
