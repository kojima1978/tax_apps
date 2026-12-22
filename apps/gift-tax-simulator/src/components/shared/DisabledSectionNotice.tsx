import Plus from 'lucide-react/icons/plus';

type Props = {
    target: '土地' | '建物';
    onEnable: () => void;
};

/**
 * 計算対象から外れている欄の案内。上の「計算対象」まで戻らせず、その場で有効にして
 * 最初の入力欄へ移る。
 */
const DisabledSectionNotice = ({ target, onEnable }: Props) => {
    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
        const column = e.currentTarget.closest('.re-column');
        onEnable();
        requestAnimationFrame(() => {
            column?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus();
        });
    };

    return (
        <button type="button" className="enable-section-btn no-print" onClick={handleClick}>
            <Plus aria-hidden="true" />
            {target}も計算する
        </button>
    );
};

export default DisabledSectionNotice;
