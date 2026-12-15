import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { File, Building2, CalendarDays, UserPen } from 'lucide-react';
import { toWareki, generateYearRange } from '@/lib/date-utils';
import { BTN } from '@/lib/button-styles';
import { UserOption, CompanyOption } from '@/lib/types';
import { fetchList } from '@/lib/utils';
import { BenchmarkError, loadBenchmark } from '@/lib/similar-industry';

type Props = {
    fiscalYear: string;
    setFiscalYear: (value: string) => void;
    companyName: string;
    setCompanyName: (value: string) => void;
    personInCharge: string;
    setPersonInCharge: (value: string) => void;
    onBeforeNavigate?: () => void;
};

export default function Step0BasicInfo({
    fiscalYear,
    setFiscalYear,
    companyName,
    setCompanyName,
    personInCharge,
    setPersonInCharge,
    onBeforeNavigate,
}: Props) {
    const router = useRouter();
    const [users, setUsers] = useState<UserOption[]>([]);
    const [companies, setCompanies] = useState<CompanyOption[]>([]);
    const [registeredYears, setRegisteredYears] = useState<string[]>([]);
    const [yearCheck, setYearCheck] = useState<{ year: string; status: 'ready' | 'missing' | 'unknown' } | null>(null);

    const handleNavigation = (path: string) => {
        if (onBeforeNavigate) {
            onBeforeNavigate();
        }
        router.push(path);
    };

    const yearOptions = generateYearRange();

    useEffect(() => {
        fetchList<UserOption[]>('/medical/api/users', setUsers);
        fetchList<CompanyOption[]>('/medical/api/companies', setCompanies);
        fetchList('/medical/api/similar-industry', (data: { fiscal_year: string }[]) => {
            const years = data.map((item) => item.fiscal_year);
            setRegisteredYears(years);
            // 年度が未選択の場合、登録済み最新年度をデフォルト選択
            if (!fiscalYear && years.length > 0) {
                const latest = years.sort((a, b) => Number(b) - Number(a))[0];
                setFiscalYear(latest);
            }
        });
    }, []);

    useEffect(() => {
        if (!fiscalYear) return;
        const controller = new AbortController();
        void loadBenchmark(fiscalYear, controller.signal).then(() => {
            if (!controller.signal.aborted) setYearCheck({ year: fiscalYear, status: 'ready' });
        }, (error: unknown) => {
            if (!controller.signal.aborted) {
                setYearCheck({ year: fiscalYear, status: error instanceof BenchmarkError && error.kind === 'missing' ? 'missing' : 'unknown' });
            }
        });
        return () => controller.abort();
    }, [fiscalYear]);

    return (
        <div className="card">
            <div className="flex items-center justify-between mb-4">
                <h2 className="mt-0 mb-0">STEP０．基本情報を入力する</h2>
                <button
                    onClick={() => router.push('/saved-data')}
                    className={BTN}
                >
                    <File size={20} />
                    読み込み
                </button>
            </div>
            <table>
                <tbody>
                    <tr>
                        <th className="text-left w-1/4">項目</th>
                        <th className="text-left">入力</th>
                    </tr>
                    <tr>
                        <td>医療法人名</td>
                        <td>
                            <div className="flex gap-2 items-center justify-between">
                                <select
                                    value={companyName}
                                    onChange={(e) => setCompanyName(e.target.value)}
                                    className="w-[200px]"
                                >
                                    <option value="">選択してください</option>
                                    {companies.map((company) => (
                                        <option key={company.id} value={company.company_name}>
                                            {company.company_name}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    onClick={() => handleNavigation('/company-settings')}
                                    className={BTN}
                                >
                                    <Building2 size={20} />
                                    会社マスタ設定
                                </button>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td>年度</td>
                        <td>
                            <div className="flex gap-2 items-center justify-between">
                                <div className="flex flex-col gap-1">
                                    <select
                                        value={fiscalYear}
                                        onChange={(e) => setFiscalYear(e.target.value)}
                                        className="w-[200px]"
                                    >
                                        <option value="">選択してください</option>
                                        {yearOptions.map((year) => {
                                            const isRegistered = registeredYears.includes(year.toString());
                                            return (
                                                <option key={year} value={year.toString()}>
                                                    {toWareki(year)}年度{isRegistered ? ' ✓' : ''}
                                                </option>
                                            );
                                        })}
                                    </select>
                                    {fiscalYear && (
                                        <div className="text-xs text-black font-bold" role="status">
                                            {yearCheck?.year !== fiscalYear ? '確認中…' :
                                                yearCheck.status === 'ready' ? '✓ データ登録済み' :
                                                yearCheck.status === 'missing' ? '⚠ データ未登録（試算不可）' :
                                                '⚠ データを確認できません（試算不可）'}
                                        </div>
                                    )}
                                </div>
                                <button
                                    onClick={() => handleNavigation(`/similar-industry-settings?year=${fiscalYear}`)}
                                    className={BTN}
                                >
                                    <CalendarDays size={20} />
                                    類似業種データ設定
                                </button>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td>担当者</td>
                        <td>
                            <div className="flex gap-2 items-center justify-between">
                                <select
                                    value={personInCharge}
                                    onChange={(e) => setPersonInCharge(e.target.value)}
                                    className="w-[200px]"
                                >
                                    <option value="">選択してください</option>
                                    {users.map((user) => (
                                        <option key={user.id} value={user.name}>
                                            {user.name}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    onClick={() => handleNavigation('/user-settings')}
                                    className={BTN}
                                >
                                    <UserPen size={20} />
                                    担当者マスタ設定
                                </button>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
}
