import type { ReactNode } from 'react';
import { CaseFooter } from '@/src/components/CaseFooter';
import { CaseHeader } from '@/src/components/CaseHeader';
import { CaseSidebar } from '@/src/components/CaseNav';
import { CaseProvider } from '@/src/components/case-context';

/** 案件の入力はここで持ち、タブを移っても失わない */
export default async function CaseLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  return (
    <CaseProvider key={id} id={id}>
      <CaseHeader />
      <div className="flex print:block">
        <CaseSidebar />
        <div className="min-w-0 flex-1">
          <main className="mx-auto max-w-[1500px] p-4 print:max-w-none print:p-0">{children}</main>
          <CaseFooter />
        </div>
      </div>
    </CaseProvider>
  );
}
