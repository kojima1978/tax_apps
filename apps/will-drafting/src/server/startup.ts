import { getDb } from './db';

/** 失敗したら、古い形の DB のまま動かさずに止める */
export function openAtStartup(): void {
  try {
    getDb();
  } catch (error) {
    console.error('DB を開けないため起動を止めます', (error as { code?: string }).code ?? (error as Error).message);
    process.exit(1);
  }
}
