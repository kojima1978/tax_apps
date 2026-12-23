import { CASE_SECTIONS, type CaseSectionKey } from '@/utils/caseSections';

export interface CaseLocation {
  caseId: string | null;
  section: CaseSectionKey;
}

const DEFAULT_SECTION: CaseSectionKey = 'summary';

/** 開いているお客様と画面を URL から読む。再読込・戻る・使い方画面からの戻りで同じ場所を開くため。 */
export function parseCaseLocation(search: string): CaseLocation {
  const params = new URLSearchParams(search);
  const section = CASE_SECTIONS.find(item => item.key === params.get('section'))?.key ?? DEFAULT_SECTION;
  return { caseId: params.get('case') || null, section };
}

export function buildCaseSearch({ caseId, section }: CaseLocation): string {
  if (!caseId) return '';
  const params = new URLSearchParams({ case: caseId });
  if (section !== DEFAULT_SECTION) params.set('section', section);
  return `?${params.toString()}`;
}
