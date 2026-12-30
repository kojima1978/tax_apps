import { useId } from 'react';
import { COMPANY_DIRECTORY_URL } from '@/constants/navigation';
import { useCompanyInfo, type CompanyInfo } from '@/shared/staff-directory/company';

/** プルダウン末尾の「会社を追加・編集…」の値。会社ID と重ならない文字列にする。 */
const MANAGE_OPTION = 'manage';

type CompanyFieldProps = {
  /** 切り替えた直後に呼ぶ（書類リストが会社ごとに入れ替わったことを知らせるため）。 */
  onSwitched?: (company: CompanyInfo) => void;
};

/**
 * 見出し行の「会社」欄。どの会社の書類リストを開いているかを常に見せる。
 *
 * 共有の CompanySwitcher は会社が1つなら何も出さないが、ここでは書類リストと参考資料が
 * 会社ごとに別物なので、1社でもプルダウンにして「ここで切り替える」ことを見せる。
 * 1社だと選ぶものが無いので、末尾の「会社を追加・編集…」から社員台帳を別タブで開く
 * （編集中の書類リストを置いていかないため別タブ。台帳を直してこの画面へ戻ると反映）。
 * 共有部品を直すと8アプリの写しに波及するため、このアプリの中だけに置いている。
 */
export const CompanyField = ({ onSwitched }: CompanyFieldProps) => {
  const { company, companies, status, selectCompany } = useCompanyInfo();
  const labelId = useId();

  const handleChange = (value: string) => {
    // 選択値は company.id に縛ってあるので、管理を選んでも表示は今の会社のまま戻る
    if (value === MANAGE_OPTION) {
      window.open(COMPANY_DIRECTORY_URL, '_blank', 'noopener');
      return;
    }
    const id = Number(value);
    if (id === company.id) return;
    selectCompany(id);
    const next = companies.find((c) => c.id === id);
    if (next) onSwitched?.(next);
  };

  return (
    <div className="min-w-52 flex-[1.4] text-xs font-bold text-slate-600 dark:text-slate-300">
      <span id={labelId}>会社</span>
      {status === 'ok' ? (
        <select
          value={company.id ?? ''}
          onChange={(e) => handleChange(e.target.value)}
          className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          aria-labelledby={labelId}
        >
          {companies.map((c) => (
            <option key={c.id} value={c.id ?? ''}>{c.name}</option>
          ))}
          <option disabled>──────────</option>
          <option value={MANAGE_OPTION}>会社を追加・編集…</option>
        </select>
      ) : (
        <span className="mt-1 block min-h-10 py-2 text-sm font-bold text-slate-800 dark:text-slate-100">
          {status === 'loading' ? '…' : company.name}
        </span>
      )}
      {status === 'fallback' && (
        <span
          className="text-[11px] text-amber-700 dark:text-amber-400 whitespace-nowrap"
          title="社員台帳（/staff-directory/）に接続できないため、アプリ内の控えの事務所情報を使っています"
        >
          台帳に未接続
        </span>
      )}
    </div>
  );
};
