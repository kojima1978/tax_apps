import { useLocation } from 'react-router-dom';
import ShieldCheck from 'lucide-react/icons/shield-check';

/**
 * パスに応じた計算の前提。先に一致したものを使うので、贈与税用（match なし）は必ず末尾に置く。
 * 不動産のページを増やしてここに足し忘れると、贈与税の文言が黙って出てしまうので注意。
 */
const BASIS_BY_PATH = [
    {
        match: '/acquisition-tax',
        title: '税制基準',
        text: '2026年12月確認。取得日別の成立法、確認済み軽減条件、免税点・端数処理による概算です。',
    },
    {
        match: '/registration-tax',
        title: '税制基準',
        text: '2026年12月確認。土地売買・相続は登記予定日に応じた成立法で概算します。',
    },
    {
        match: '/real-estate-summary',
        title: '税制基準',
        text: '2026年12月確認。不動産取得税は取得日、土地売買・相続の登録免許税は登記予定日による成立法で概算します。',
    },
    {
        match: '',
        title: '計算前提',
        text: '暦年課税・年間基礎控除110万円・国税庁の贈与税速算表に基づく概算です。',
    },
] as const;

const TaxBasisNotice = () => {
    const { pathname } = useLocation();
    const basis = BASIS_BY_PATH.find(({ match }) => !match || pathname.includes(match))!;

    return (
        <aside className="tax-basis-notice" aria-label={basis.title}>
            <ShieldCheck aria-hidden="true" />
            <div>
                <strong>{basis.title}</strong>
                <span>{basis.text}</span>
            </div>
        </aside>
    );
};

export default TaxBasisNotice;
