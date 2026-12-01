// 口座の名義（被相続人／相続人と氏名）を直すダイアログ。相続人の通帳も預かったときに、
// 資金移動を「被相続人 → 相続人」などの向きで分けるために使う（server/lib/holder.ts）。
//
// - 相続人は複数ありうる。人は氏名で分けるので、同じ人は既に入れた氏名から選べるようにする
// - 氏名の空白は保存のときにサーバーが揃える（姓と名の間は全角スペース1つ）

import { useEffect, useMemo, useState } from 'react';
import { HOLDER_ROLES, HOLDER_ROLE_LABEL, normalizeHolderName, type HolderRole } from '../../../server/lib/holder';
import { accountLabel } from '../../../server/lib/accountIdentity';
import { Dialog } from '../../components/Dialog';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api } from '../../lib/api';
import type { OverviewData } from './types';

type Account = OverviewData['accountSummary'][number];

const ROLE_HELP: Record<HolderRole, string> = {
  decedent: '亡くなった方の口座（区分を入れていない口座もこの扱い）',
  heir: '相続人の方の口座。被相続人の口座との間の移動を相続人ごとに集計します',
};

type Props = { caseId: number; account: Account | null; accounts: readonly Account[]; onClose: () => void; onSaved: () => void };

export function AccountHolderDialog({ caseId, account, accounts, onClose, onSaved }: Props) {
  const notice = useNotice();
  const { busy, run } = useAction();
  const [role, setRole] = useState<HolderRole>('decedent');
  const [holder, setHolder] = useState('');

  useEffect(() => {
    if (!account) return;
    setRole(account.holderRole);
    setHolder(account.holder ?? '');
  }, [account]);

  // 既に入っている相続人の氏名（同じ人の2つ目の口座で打ち間違えないように）
  const heirNames = useMemo(
    () => [...new Set(accounts.filter((a) => a.holderRole === 'heir' && a.holder).map((a) => a.holder!))].sort((a, b) => a.localeCompare(b, 'ja')),
    [accounts],
  );

  const missingName = role === 'heir' && normalizeHolderName(holder) === '';

  const save = async () => {
    if (!account || missingName) return;
    const res = await run('holder', () =>
      api.put<{ message: string }>(`/cases/${caseId}/accounts/${account.id}/holder`, { holderRole: role, holder }),
    );
    if (!res) return;
    notice.success(res.message);
    onSaved();
    onClose();
  };

  return (
    <Dialog
      open={account !== null}
      onClose={onClose}
      title="口座の名義"
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" form="account-holder-form" className="btn btn-primary" disabled={busy !== null || missingName}>
            保存する
          </button>
        </>
      }
    >
      <form
        id="account-holder-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="text-sm text-slate-600">{account ? accountLabel(account) : ''}</p>
        <fieldset>
          <legend className="label">区分</legend>
          <div className="space-y-2">
            {HOLDER_ROLES.map((r) => (
              <label key={r} className="flex items-start gap-2 text-sm">
                <input type="radio" name="holderRole" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-1" />
                <span>
                  <span className="font-medium">{HOLDER_ROLE_LABEL[r]}</span>
                  <span className="block text-xs text-slate-500">{ROLE_HELP[r]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="account-holder-name">
            名義人の氏名{role === 'heir' && <span className="ml-1 text-xs text-red-600">必須</span>}
          </label>
          <input
            id="account-holder-name"
            className="input"
            list="account-holder-names"
            value={holder}
            maxLength={255}
            onChange={(e) => setHolder(e.target.value)}
            aria-invalid={missingName}
            aria-describedby="account-holder-help"
            data-autofocus
          />
          <datalist id="account-holder-names">
            {heirNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <p id="account-holder-help" className="mt-1 text-xs text-slate-500">
            {role === 'heir'
              ? '相続人ごとの集計は氏名で分けます。同じ方の口座は同じ氏名にしてください（候補から選べます）。'
              : '空欄でもかまいません。'}
          </p>
        </div>
      </form>
    </Dialog>
  );
}
