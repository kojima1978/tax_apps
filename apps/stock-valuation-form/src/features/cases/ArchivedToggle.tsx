import type { CaseSummary } from './api';
import { groupCasesByCompany } from './caseGroups';
import { casesInView } from './caseTrash';
import type { CaseStore } from './useCases';

export function ArchivedToggle({ store, items = store.allCases, company = false, disabled = false }: {
  store: CaseStore;
  items?: readonly CaseSummary[];
  company?: boolean;
  disabled?: boolean;
}) {
  const active = casesInView(items, false);
  const count = company ? active.length : groupCasesByCompany(active).length;
  const trashed = casesInView(items, true).length;
  return <div className="case-view-switch" role="group" aria-label="案件の表示切替">
    <button type="button" aria-pressed={!store.includeArchived} disabled={disabled} onClick={() => store.setIncludeArchived(false)}>
      {company ? '年分一覧' : '会社一覧'}<span>{count}{company ? '件' : '社'}</span>
    </button>
    <button type="button" aria-pressed={store.includeArchived} disabled={disabled} onClick={() => store.setIncludeArchived(true)}>
      ゴミ箱<span>{trashed}件</span>
    </button>
  </div>;
}
