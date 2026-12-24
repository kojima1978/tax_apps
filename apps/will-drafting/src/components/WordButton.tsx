'use client';

import type { Document } from 'docx';
import { useState } from 'react';
import { ApiError, downloadBlob, messageOf } from '@/src/lib/api';
import { exportFileName } from '@/src/lib/export-filename';

/** Word で書き出す。docx の部品は大きいので、押したときに読み込む */
export function WordButton({ names, build, disabled, onError }: { names: string[]; build: () => Promise<Document | null>; disabled?: boolean; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    onError('');
    try {
      const word = await build();
      if (!word) return;
      const { Packer } = await import('docx');
      downloadBlob(exportFileName(names, 'docx'), await Packer.toBlob(word));
    } catch (failure) {
      onError(failure instanceof ApiError ? messageOf(failure) : 'Word のファイルを作れませんでした');
    } finally {
      setBusy(false);
    }
  };
  return <button type="button" className="btn" disabled={disabled || busy} onClick={() => void run()}>{busy ? '作成中…' : 'Word で書き出す'}</button>;
}
