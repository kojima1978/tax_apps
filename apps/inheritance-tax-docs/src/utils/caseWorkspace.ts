import type { EditableDocumentList, Trash } from '../constants';

export type CaseSnapshot = {
  clientName: string;
  deceasedName: string;
  personInCharge: string;
  personInChargeContact: string;
  targetYear: number;
  documentList: EditableDocumentList;
  trash: Trash;
};

export type SavedCase = CaseSnapshot & { id: string; title: string; updatedAt: string };
export type CaseBook = { activeId: string | null; cases: SavedCase[] };

export const caseBookKey = (scope: string) => `inheritance_tax_docs_cases_${scope}`;

export function readCaseBook(scope: string): CaseBook {
  const raw = localStorage.getItem(caseBookKey(scope));
  if (!raw) return { activeId: null, cases: [] };
  const book = JSON.parse(raw) as CaseBook;
  if (!Array.isArray(book.cases)) throw new Error('案件データが不正です');
  return book;
}

export function saveCaseBook(scope: string, book: CaseBook) {
  localStorage.setItem(caseBookKey(scope), JSON.stringify(book));
}

export function updateSelectedDocuments(list: EditableDocumentList, keys: ReadonlySet<string>, action: 'submitted' | 'pending' | 'exclude' | 'include'): EditableDocumentList {
  const date = new Date().toISOString().split('T')[0];
  return list.map(category => ({ ...category, documents: category.documents.map(doc => {
    if (!keys.has(`${category.id}:${doc.id}`)) return doc;
    if (action === 'submitted') return { ...doc, checked: true, checkedDate: doc.checkedDate || date };
    if (action === 'pending') return { ...doc, checked: false, checkedDate: undefined };
    return { ...doc, excluded: action === 'exclude' };
  }) }));
}

export function applyCaseTemplate(list: EditableDocumentList, includedCategories: readonly string[]): EditableDocumentList {
  const included = new Set(includedCategories);
  return list.map(category => ({ ...category, isDisabled: !included.has(category.name) }));
}
