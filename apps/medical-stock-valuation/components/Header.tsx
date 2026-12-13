'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Home, Trash2 } from 'lucide-react';
import { BTN } from '@/lib/button-styles';
import { useToast } from '@/components/Toast';
import ConfirmDialog from '@/components/ConfirmDialog';

type HeaderProps = {
  showClearButton?: boolean;
  onOpenHelp?: () => void;
};

export default function Header({ showClearButton = false, onOpenHelp }: HeaderProps) {
  const router = useRouter();
  const toast = useToast();
  const [showConfirm, setShowConfirm] = useState(false);

  const handleGoHome = () => {
    router.push('/');
  };

  const handleClearData = () => {
    setShowConfirm(true);
  };

  const executeClearData = () => {
    setShowConfirm(false);
    localStorage.removeItem('formData');
    toast.success('データをクリアしました。');
    window.location.reload();
  };

  return (
    <>
      <header className="bg-white shadow-sm rounded-lg p-6 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <a href="/" title="ポータルに戻る" aria-label="ポータルに戻る" className="text-gray-400 hover:text-emerald-600 transition-colors">
              <Home size={24} aria-hidden="true" />
            </a>
            <img
              src="/medical/calculator.svg"
              alt="計算機"
              width="60"
              height="60"
            />
            <h1 className="text-2xl font-bold m-0">
              出資持分の評価額試算ツール
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/help" onClick={onOpenHelp} className={BTN}>
              <BookOpen size={20} aria-hidden="true" />
              使い方
            </Link>
            {showClearButton ? (
              <button type="button" onClick={handleClearData} className={BTN}>
                <Trash2 size={20} />
                データクリア
              </button>
            ) : (
              <button type="button" onClick={handleGoHome} className={BTN}>
                <Home size={20} />
                ホームに戻る
              </button>
            )}
          </div>
        </div>
      </header>
      <ConfirmDialog
        isOpen={showConfirm}
        onConfirm={executeClearData}
        onCancel={() => setShowConfirm(false)}
        title="データクリア"
        message="すべてのデータをクリアしますか？&#10;この操作は取り消せません。"
      />
    </>
  );
}
