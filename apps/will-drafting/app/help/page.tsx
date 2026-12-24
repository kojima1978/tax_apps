import type { Metadata } from 'next';
import { AppHeader } from '@/src/components/AppHeader';
import { HelpView } from '@/src/components/HelpView';

export const metadata: Metadata = { title: '使い方 | 遺言書作成補助' };

export default function Page() {
  return <><AppHeader /><HelpView /></>;
}
