'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { isIncomeProtectionPolicyType } from '@/types';
import type { Policy, FamilyMember, ValuationSettings } from '@/types';
import { ArrowDown, ArrowUp, Edit2, FileSearch, GripVertical, Trash, Search, X } from 'lucide-react';
import { getIncomeProtectionDeathBenefitTotal, getMonthlyPremium, getPensionPayoutSummary, isLikelyIncomeProtectionGrossAmount, isPaidUp } from '@/utils/analysisUtils';
import { calculatePolicyTotals, getPolicyCurrentAge, isPolicyExpired } from '@/utils/policyTotals';
import { formatWholeManYen } from '@/utils/currencyUtils';
import { getBeneficiaryAllocations } from '@/utils/beneficiaryUtils';

type DropPosition = 'before' | 'after';

const formatDeathBenefitYen = (amount: number) => formatWholeManYen(amount, '-');

const formatUsdWhole = (amount: number) =>
  `$${Math.trunc(Math.max(0, amount)).toLocaleString('ja-JP')}`;

const formatYen = (amount: number) =>
  `${Math.round(amount).toLocaleString('ja-JP')}円`;

const formatMonthlyYen = (amount: number) =>
  `${formatYen(amount)}/月`;

interface PolicyTableProps {
  policies: Policy[];
  familyMembers: FamilyMember[];
  currentAge: number | null;
  valuationSettings: ValuationSettings;
  onDelete: (id: string) => void;
  onEdit: (policy: Policy) => void;
  onAddNew: () => void;
  /** 個別分析を印刷・表示できるときだけ渡す */
  onOpenAnalysis?: (policyId: string) => void;
  onReorder: (draggedId: string, targetId: string, position: DropPosition) => void;
}

const PolicyTable: React.FC<PolicyTableProps> = ({
  policies,
  familyMembers,
  currentAge,
  valuationSettings,
  onDelete,
  onEdit,
  onAddNew,
  onOpenAnalysis,
  onReorder,
}) => {
  const [draggedPolicyId, setDraggedPolicyId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: DropPosition } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const getMemberName = useCallback((id: string) => {
    const member = familyMembers.find(m => m.id === id);
    return member ? `${member.relationship} (${member.name})` : '未設定';
  }, [familyMembers]);

  // 一覧は1人1行で表示するので続柄・氏名・割合を分けて返す（列幅が狭いため氏名は小さく添える）
  const getBeneficiaryEntries = useCallback((policy: Policy) => (
    getBeneficiaryAllocations(policy).map(allocation => {
      const member = familyMembers.find(m => m.id === allocation.beneficiaryId);
      return {
        id: allocation.beneficiaryId,
        relationship: member?.relationship ?? '未設定',
        name: member?.name ?? '',
        percentage: allocation.percentage,
      };
    })
  ), [familyMembers]);

  // 検索用の平文（表示は getBeneficiaryEntries 側）
  const getBeneficiaryLabel = useCallback((policy: Policy) => {
    const allocations = getBeneficiaryAllocations(policy);
    if (allocations.length === 0) return '未設定';
    return allocations
      .map(allocation => `${getMemberName(allocation.beneficiaryId)} ${allocation.percentage.toLocaleString('ja-JP')}%`)
      .join('、');
  }, [getMemberName]);

  // 上のカードと同じ計算。終わった証券は入れない
  const totals = useMemo(
    () => calculatePolicyTotals(policies, familyMembers, currentAge),
    [policies, familyMembers, currentAge],
  );
  const isPaidUpNow = (policy: Policy) => {
    const age = getPolicyCurrentAge(policy, familyMembers, currentAge);
    return Boolean(policy.premiumPaymentCompleted) || (age !== null && isPaidUp(policy, age));
  };
  const isIncomeProtection = (policy: Policy) => isIncomeProtectionPolicyType(policy.policyType);
  const getIncomeProtectionTotal = (policy: Policy) => {
    const insured = familyMembers.find(member => member.id === policy.insuredId);
    return getIncomeProtectionDeathBenefitTotal(policy, insured?.birthDate ?? '');
  };
  // 合計行を1行に収めるため、但し書きは表の下の脚注に出す（合計行に入れると幅が足りず折り返す）
  const monthlyBurdenTotalNote = currentAge === null
    ? '現在月額負担計は月払・年払のみが対象です（一時払は除外）。払込終了の判定には被保険者の生年月日が必要です。'
    : '現在月額負担計は月払・年払（払込中）のみが対象です（一時払は除外）。';
  const hasUsdPolicies = policies.some(policy => policy.currency === 'USD');

  const freqLabel = (f: string) => f === 'monthly' ? '月払' : f === 'annual' ? '年払' : '一時払';
  const formatPrimaryAmount = (policy: Policy, yenAmount: number, foreignAmount?: number) => {
    if (policy.currency === 'USD' && foreignAmount && foreignAmount > 0) {
      return formatUsdWhole(foreignAmount);
    }
    return formatYen(yenAmount);
  };

  const formatDeathBenefitCell = (policy: Policy) => {
    if (policy.deathBenefitDisease <= 0) return '-';
    if (isIncomeProtection(policy)) {
      if (isLikelyIncomeProtectionGrossAmount(policy)) {
        return (
          <div className="benefit-cell benefit-warning">
            <div className="benefit-main">金額要確認</div>
            <div className="benefit-meta">月額欄に総額らしい金額: {formatDeathBenefitYen(policy.deathBenefitDisease)}</div>
          </div>
        );
      }
      const currentTotal = getIncomeProtectionTotal(policy);
      return (
        <div className="benefit-cell benefit-income-protection">
          <div className="benefit-line">
            <span className="benefit-label">月額保障</span>
            <span className="benefit-value">{formatDeathBenefitYen(policy.deathBenefitDisease)}</span>
          </div>
          {policy.currency === 'USD' && policy.foreignDeathBenefitDisease ? (
            <div className="benefit-original">{formatUsdWhole(policy.foreignDeathBenefitDisease)}</div>
          ) : null}
          {currentTotal !== null && (
            <div className="benefit-line">
              <span className="benefit-label">累計保障</span>
              <span className="benefit-value">{formatDeathBenefitYen(currentTotal)}</span>
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="benefit-cell">
        <div className="benefit-main">{formatDeathBenefitYen(policy.deathBenefitDisease)}</div>
        {policy.currency === 'USD' && policy.foreignDeathBenefitDisease ? (
          <div className="benefit-original">元額 {formatUsdWhole(policy.foreignDeathBenefitDisease)}</div>
        ) : null}
      </div>
    );
  };

  const getPaymentEndLabel = (policy: Policy) =>
    policy.paymentEndAge === 999 ? '終身払い' : `${policy.paymentEndAge}歳まで`;

  // 狭い列では「／」「・」の後ろでだけ折り返す
  const renderMetaParts = (text: string) => text.split(/(?<=[／・])/).map((part, index) => (
    <span key={index} className="premium-meta-part">{part}</span>
  ));

  const getPremiumMeta = (policy: Policy) => {
    if (policy.paymentFrequency === 'single') {
      if (policy.paymentCurrency === 'JPY' && policy.actualPremiumPaidJpy) {
        // 一時払は桁が大きいので万円単位に丸める（正確な額は個別分析の左側に円単位で出る）
        return `一時払・実支払${formatWholeManYen(policy.actualPremiumPaidJpy)}`;
      }
      return '一時払・月額負担対象外';
    }
    if (policy.premiumPaymentCompleted) return '払込終了済み・月額負担対象外';
    if (policy.paymentFrequency === 'annual') {
      return `年払・月換算${formatYen(getMonthlyPremium(policy))}`;
    }
    return `月払・${getPaymentEndLabel(policy)}`;
  };

  const getPensionPremiumMeta = (policy: Policy) => {
    if (policy.policyType !== '個人年金保険' || policy.maturityBenefit <= 0) return null;
    const pension = getPensionPayoutSummary(policy);
    const paymentLabel = policy.paymentFrequency === 'single'
      ? '一時払済'
      : isPaidUpNow(policy)
        ? '払込済'
        : getPaymentEndLabel(policy);
    if (pension.periodYears <= 0) return `${paymentLabel}／受取年数を確認`;
    const startLabel = policy.pensionStartMode === 'fiscalYear' && policy.pensionStartFiscalYear
      ? `${policy.pensionStartFiscalYear}年度`
      : `${pension.startAge}歳`;
    return `${paymentLabel}／${startLabel}から${pension.periodYears}年受取`;
  };

  const getStatusBadges = (policy: Policy) => {
    const badges: Array<{ label: string; className: string }> = [
      { label: freqLabel(policy.paymentFrequency), className: `is-${policy.paymentFrequency}` },
    ];
    if (
      policy.paymentFrequency !== 'single'
      && isPaidUpNow(policy)
    ) {
      badges.push({ label: '払込済', className: 'is-paid-up' });
    }
    return badges;
  };

  const filteredPolicies = useMemo(() => {
    if (!searchQuery.trim()) return policies;
    const q = searchQuery.trim().toLowerCase();
    return policies.filter(p =>
      p.companyName.toLowerCase().includes(q) ||
      p.policyType.toLowerCase().includes(q) ||
      (p.policyNumber && p.policyNumber.toLowerCase().includes(q)) ||
      getMemberName(p.insuredId).toLowerCase().includes(q) ||
      getBeneficiaryLabel(p).toLowerCase().includes(q) ||
      getMemberName(p.pensionRecipientId || '').toLowerCase().includes(q) ||
      getMemberName(p.pensionSuccessorRecipientId || '').toLowerCase().includes(q)
    );
  }, [policies, searchQuery, getMemberName, getBeneficiaryLabel]);

  const handleDragStart = (event: React.DragEvent<HTMLButtonElement>, policyId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', policyId);
    setDraggedPolicyId(policyId);
  };

  const handleDragOver = (event: React.DragEvent<HTMLTableRowElement>, policyId: string) => {
    if (!draggedPolicyId || draggedPolicyId === policyId) {
      setDropTarget(null);
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';

    const { top, height } = event.currentTarget.getBoundingClientRect();
    const position: DropPosition = event.clientY < top + height / 2 ? 'before' : 'after';
    setDropTarget(current => (
      current?.id === policyId && current.position === position
        ? current
        : { id: policyId, position }
    ));
  };

  const handleDrop = (event: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    event.preventDefault();
    const draggedId = event.dataTransfer.getData('text/plain') || draggedPolicyId;

    if (draggedId && draggedId !== targetId && dropTarget?.id === targetId) {
      onReorder(draggedId, targetId, dropTarget.position);
    }

    setDraggedPolicyId(null);
    setDropTarget(null);
  };

  /** ドラッグできないとき（キーボード・スマホ）の並び替え。見えている隣の行と入れ替える。 */
  const movePolicy = (policyId: string, direction: -1 | 1) => {
    const index = filteredPolicies.findIndex(policy => policy.id === policyId);
    const neighbor = filteredPolicies[index + direction];
    if (neighbor) onReorder(policyId, neighbor.id, direction === -1 ? 'before' : 'after');
  };

  const handleDragHandleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, policyId: string) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const handle = event.currentTarget;
    movePolicy(policyId, event.key === 'ArrowUp' ? -1 : 1);
    // 行が動くとフォーカスが外れることがあるので戻す（続けて押せるように）
    window.requestAnimationFrame(() => handle.focus());
  };

  const handleDragEnd = () => {
    setDraggedPolicyId(null);
    setDropTarget(null);
  };

  return (
    <div className="table-container">
      <div className="table-header-row">
        <h3>証券一覧</h3>
        <div className="table-header-actions no-print">
          {policies.length > 3 && (
            <div className="policy-search">
              <Search size={14} />
              <input
                type="text"
                aria-label="証券を検索"
                placeholder="会社名・種類・番号で検索..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button type="button" className="policy-search-clear" aria-label="検索をクリア" onClick={() => setSearchQuery('')}>
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          <button type="button" onClick={onAddNew} className="add-button">+ 新しい保険証券を登録</button>
        </div>
      </div>
      {hasUsdPolicies && valuationSettings.usdJpyRate > 0 && (
        <div className="policy-exchange-summary">
          <span>現在評価用の共通レート{valuationSettings.fxRateDate ? `（${valuationSettings.fxRateDate}）` : ''}</span>
          <strong>
            1 USD = {valuationSettings.usdJpyRate.toLocaleString('ja-JP', { maximumFractionDigits: 2 })}円
          </strong>
        </div>
      )}
      <table className="policy-table">
        <thead>
          <tr>
            <th className="order-col">No.</th>
            <th className="drag-col"><span className="sr-only">並び替え</span></th>
            <th className="policy-info-col">証券</th>
            <th className="death-benefit-col policy-amount-col">死亡保障（円換算）<br /><span className="th-note">収入保障は月額</span></th>
            <th className="hospital-col policy-amount-col">入院日額</th>
            <th className="beneficiary-col">受取人</th>
            <th className="premium-col policy-amount-col">保険料</th>
            <th className="actions-col">操作</th>
          </tr>
        </thead>
        <tbody>
          {filteredPolicies.length === 0 && (
            <tr className="policy-empty-row">
              <td colSpan={8}>
                {policies.length === 0
                  ? 'まだ証券が登録されていません。「新しい保険証券を登録」から追加してください。'
                  : `「${searchQuery.trim()}」に一致する証券はありません。`}
              </td>
            </tr>
          )}
          {filteredPolicies.map((policy, visibleIndex) => {
            const originalIndex = policies.indexOf(policy);
            const pensionPremiumMeta = getPensionPremiumMeta(policy);
            const isPension = policy.policyType === '個人年金保険';
            const beneficiaryEntries = getBeneficiaryEntries(policy);
            // 受取人が1人で100%なら割合は自明。省いた分を氏名の表示幅に回す
            const showBeneficiaryShare = beneficiaryEntries.length > 1 || beneficiaryEntries.some(e => e.percentage !== 100);
            const policyLabel = `${policy.companyName} ${policy.policyType}`;
            const expired = isPolicyExpired(policy, familyMembers, currentAge);
            const statusBadges = getStatusBadges(policy);
            const [paymentFrequencyBadge, ...otherStatusBadges] = statusBadges;
            return (
            <tr
              key={policy.id}
              className={[
                'policy-row',
                expired ? 'is-expired-row' : '',
                draggedPolicyId === policy.id ? 'is-dragging' : '',
                dropTarget?.id === policy.id ? `is-drag-over-${dropTarget.position}` : '',
              ].filter(Boolean).join(' ')}
              onDragOver={(event) => handleDragOver(event, policy.id)}
              onDragLeave={() => {
                setDropTarget(current => current?.id === policy.id ? null : current);
              }}
              onDrop={(event) => handleDrop(event, policy.id)}
            >
              <td className="order-cell" data-label="No.">{originalIndex + 1}</td>
              <td className="drag-cell no-print">
                <button
                  type="button"
                  className="drag-handle"
                  draggable
                  aria-label={`${policyLabel}を並び替え（↑↓キーでも動かせます）`}
                  title="ドラッグ、または↑↓キーで並び替え"
                  onKeyDown={(event) => handleDragHandleKeyDown(event, policy.id)}
                  onDragStart={(event) => handleDragStart(event, policy.id)}
                  onDragEnd={handleDragEnd}
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
              </td>
              <td className="policy-info-cell" data-label="証券">
                <strong className="policy-title">{policy.policyType}</strong>
                {expired && <span className="policy-status-badge is-expired">保障終了</span>}
                <span className="policy-company">{policy.companyName}</span>
                <small className="policy-number">証券番号: {policy.policyNumber || '未登録'}</small>
              </td>
              <td className="policy-amount-cell" data-label="死亡保障">{formatDeathBenefitCell(policy)}</td>
              <td className="policy-amount-cell" data-label="入院日額">{policy.hospDayDisease > 0 ? formatPrimaryAmount(policy, policy.hospDayDisease, policy.foreignHospDayDisease) : '-'}</td>
              <td data-label="受取人">
                {isPension && getMemberName(policy.pensionRecipientId || policy.insuredId)}
                {!isPension && beneficiaryEntries.length === 0 && '未設定'}
                {!isPension && beneficiaryEntries.length > 0 && (
                  <div className="beneficiary-list">
                    {beneficiaryEntries.map((entry, index) => (
                      <div
                        key={`${policy.id}-beneficiary-${index}`}
                        className="beneficiary-line"
                        title={`${entry.relationship}${entry.name ? ` (${entry.name})` : ''} ${entry.percentage.toLocaleString('ja-JP')}%`}
                      >
                        <span className="beneficiary-who">
                          <span className="beneficiary-relationship">{entry.relationship}</span>
                          {entry.name && <span className="beneficiary-name">{entry.name}</span>}
                        </span>
                        {showBeneficiaryShare && (
                          <span className="beneficiary-share">{entry.percentage.toLocaleString('ja-JP')}%</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </td>
              <td className="policy-amount-cell" data-label="保険料">
                <div className={`premium-cell${isPension ? ' pension-premium-cell' : ''}`}>
                  <div className="premium-primary-row">
                    {paymentFrequencyBadge && (
                      <span className={`policy-status-badge premium-frequency-badge ${paymentFrequencyBadge.className}`}>
                        {paymentFrequencyBadge.label}
                      </span>
                    )}
                    <div className="premium-amount-stack">
                      <div className="premium-main">{formatPrimaryAmount(policy, policy.premiumAmount, policy.foreignPremiumAmount)}</div>
                    </div>
                  </div>
                  {isPension ? (
                    pensionPremiumMeta && (
                      <div className="premium-meta pension-meta" title={pensionPremiumMeta}>
                        {renderMetaParts(pensionPremiumMeta)}
                      </div>
                    )
                  ) : (
                    <div className="premium-meta">{renderMetaParts(getPremiumMeta(policy))}</div>
                  )}
                  {!isPension && otherStatusBadges.length > 0 && (
                    <div className="policy-status-badges">
                      {otherStatusBadges.map(badge => (
                        <span
                          key={`${policy.id}-${badge.className}`}
                          className={`policy-status-badge ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </td>
              <td className="actions-cell" data-label="操作">
                <div className="row-actions">
                  {filteredPolicies.length > 1 && (
                    <>
                      <button type="button" className="row-move-btn" onClick={() => movePolicy(policy.id, -1)} disabled={visibleIndex === 0} aria-label={`${policyLabel}を上へ`}><ArrowUp size={16} aria-hidden="true" /></button>
                      <button type="button" className="row-move-btn" onClick={() => movePolicy(policy.id, 1)} disabled={visibleIndex === filteredPolicies.length - 1} aria-label={`${policyLabel}を下へ`}><ArrowDown size={16} aria-hidden="true" /></button>
                    </>
                  )}
                  {onOpenAnalysis && (
                    <button type="button" onClick={() => onOpenAnalysis(policy.id)} className="edit-icon-btn" title="個別分析を見る" aria-label={`${policyLabel}の個別分析を見る`}><FileSearch size={16} aria-hidden="true" /></button>
                  )}
                  <button type="button" onClick={() => onEdit(policy)} className="edit-icon-btn" title="編集" aria-label={`${policyLabel}を編集`}><Edit2 size={16} aria-hidden="true" /></button>
                  <button type="button" onClick={() => onDelete(policy.id)} className="delete-icon-btn" title="削除" aria-label={`${policyLabel}を削除`}><Trash size={16} aria-hidden="true" /></button>
                </div>
              </td>
            </tr>
          );
          })}
        </tbody>
        <tfoot>
          <tr className="total-row">
            <td className="order-cell"></td>
            <td className="drag-cell"></td>
            <td className="total-caption">合計</td>
            <td className="policy-amount-cell" style={{ fontWeight: 700 }}>{currentAge === null ? '-' : formatDeathBenefitYen(totals.deathBenefit)}</td>
            <td className="policy-amount-cell" style={{ fontWeight: 700 }}>{totals.hospitalDaily > 0 ? formatYen(totals.hospitalDaily) : '-'}</td>
            <td className="total-burden-label">現在月額負担計</td>
            <td className="policy-amount-cell total-burden-value" style={{ fontWeight: 700 }}>
              <span className="print-only total-burden-print-label">現在月額負担計</span>
              <span>{totals.monthlyPremium > 0 ? formatMonthlyYen(totals.monthlyPremium) : '-'}</span>
            </td>
            <td className="actions-cell"></td>
          </tr>
        </tfoot>
      </table>
      <p className="policy-table-note">※ {monthlyBurdenTotalNote}
        {totals.expiredCount > 0 && `保障が終了した証券（${totals.expiredCount}件）は合計に含めていません。`}
        {searchQuery.trim() && <span className="no-print">検索中も合計は全{policies.length}件の合計です。</span>}
      </p>
    </div>
  );
};

export default PolicyTable;
