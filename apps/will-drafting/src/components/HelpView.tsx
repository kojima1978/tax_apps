'use client';

import { HELP_LEAD, HELP_SECTIONS } from '@/src/lib/help-content';
import { HelpDocument } from '@/src/shared/help-doc/HelpDocument';

export function HelpView() {
  return <HelpDocument appName="遺言書作成補助" lead={HELP_LEAD} sections={HELP_SECTIONS} />;
}
