import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: '遺言書作成補助',
  description: '家族関係・財産・分け方から、遺言書の文案と確認事項をまとめる業務支援アプリ',
  icons: { icon: '/will-drafting/favicon.svg' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
