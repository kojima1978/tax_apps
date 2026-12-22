import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileSignature, Pencil, Plus, RotateCcw, Search, Trash2, UserPlus, X } from 'lucide-react';
import { useDeceasedSearch } from '@/hooks/useDeceasedSearch';
import { useFocusRow } from '@/hooks/useFocusRow';
import { usePrincipalSearch } from '@/hooks/usePrincipalSearch';
import { inputClass } from '@/components/powerOfAttorney/FormFields';
import { DeceasedEditDialog } from '@/components/powerOfAttorney/DeceasedEditDialog';
import { PrincipalEditDialog } from '@/components/powerOfAttorney/PrincipalEditDialog';
import { PrincipalPickerDialog } from '@/components/powerOfAttorney/PrincipalPickerDialog';
import { deleteDeceased, linkHeirs, restoreDeceased, unlinkHeir, type PoaDeceased } from '@/utils/powerOfAttorney/deceasedApi';
import { deletePrincipal, restorePrincipal, type PoaPrincipal } from '@/utils/powerOfAttorney/principalApi';
import { draftFromQuery } from '@/utils/powerOfAttorney/draftFromQuery';

// SQLite の datetime('now') は UTC の 'YYYY-MM-DD HH:MM:SS'。一覧には日付だけ出し、時刻はカーソルを当てたとき
const formatUpdatedAt = (value: string) => {
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return { date: value, full: value };
  return {
    date: date.toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' }),
    full: date.toLocaleString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
  };
};

const UpdatedAtCell = ({ value }: { value: string }) => {
  const { date, full } = formatUpdatedAt(value);
  return (
    <td data-cell="date" className="px-3 py-2 text-xs leading-5 text-slate-500 whitespace-nowrap" title={full}>
      {date}
    </td>
  );
};

// ゴミ箱の中では「いつ消したか」で見分ける（更新日は消す前の最後の編集で、探す手がかりにならない）
const dateHeading = (showDeleted: boolean) => (showDeleted ? '削除' : '更新');
const rowDate = (row: { updatedAt: string; deletedAt: string | null }, showDeleted: boolean) =>
  showDeleted ? (row.deletedAt ?? row.updatedAt) : row.updatedAt;

const KIND_LABELS: Record<PoaPrincipal['kind'], string> = { individual: '個人', corporate: '法人' };

type Tab = 'deceased' | 'people';
const TABS: { value: Tab; label: string }[] = [
  { value: 'deceased', label: '被相続人' },
  { value: 'people', label: '人・法人（委任者）' },
];

type KindFilter = 'all' | PoaPrincipal['kind'];
const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'individual', label: '個人' },
  { value: 'corporate', label: '法人' },
];

const rowButtonClass = 'poa-quiet inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium';
const toolbarButtonClass = 'poa-secondary poa-choice inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold';
const thClass = 'text-left font-medium px-3 py-2 whitespace-nowrap';
// 一覧の中の人の名前（相続人・被相続人）。2人並んだときに1人の名前に見えないよう、1人ずつ囲む
const chipClass =
  'inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-emerald-50 py-0.5 text-xs text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200';
const nameButtonClass = 'text-left font-medium hover:text-emerald-700 hover:underline dark:hover:text-emerald-400';
// 名前は1文字ずつ折り返すと読めないので折り返さない（狭い画面では行をカードに組み替える。powerOfAttorney.css）
const nameCellClass = 'px-3 py-2 whitespace-nowrap';
const memoCellClass = 'px-3 py-2 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap min-w-[10rem]';
// メモ欄は1件でも書いてあるときだけ出す（全部空の列が 160px 取って、表が横にはみ出していた）
const anyMemo = (rows: { memo: string }[]) => rows.some((row) => row.memo.trim() !== '');

type Undo = { action: () => Promise<unknown>; done: string };
type Message = { kind: 'ok' | 'error'; text: string; undo?: Undo } | null;

/**
 * 一覧の行の操作を実行して、結果を1行出してから読み直す（両方のタブで共用）。
 * 削除とつながりを外す操作は確認を挟まずに実行し、代わりに結果の行へ「元に戻す」を出す
 * （どちらもゴミ箱・つなぎ直しで戻せるので、毎回聞くより間違えたときにすぐ戻せるほうが速い）
 */
function useRowAction(reload: () => Promise<void>) {
  const [message, setMessage] = useState<Message>(null);
  const run = async (action: () => Promise<unknown>, done: string, undo?: Undo) => {
    try {
      await action();
      setMessage({ kind: 'ok', text: done, undo });
      await reload();
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '操作できませんでした' });
    }
  };
  return { message, setMessage, run };
}

/** 検索欄・新規・ゴミ箱の並び（両方のタブで共用） */
const Toolbar = ({
  query,
  onQuery,
  placeholder,
  showDeleted,
  onToggleDeleted,
  onCreate,
  empty = false,
  children,
}: {
  query: string;
  onQuery: (query: string) => void;
  placeholder: string;
  showDeleted: boolean;
  onToggleDeleted: () => void;
  onCreate: () => void;
  /** まだ1件も無い：探す相手も絞る相手も無いので検索・絞り込みを出さず、登録は下の空欄の案内1つに任せる（同じボタンが2つ並ばないように） */
  empty?: boolean;
  children?: ReactNode;
}) => (
  <div className={`flex flex-wrap items-center gap-2 ${empty ? 'justify-end' : ''}`}>
    {!empty && <label className="relative min-w-0 basis-full sm:max-w-md sm:flex-1">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
      <input className={`${inputClass} pl-8 pr-8`} value={query} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onQuery(e.target.value)} />
      {query && (
        <button
          type="button"
          onClick={() => onQuery('')}
          aria-label="検索語を消す"
          title="検索語を消す"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </label>}
    {!empty && children}
    {!showDeleted && !empty && (
      <button
        type="button"
        onClick={onCreate}
        className="poa-primary inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold"
      >
        <Plus className="w-4 h-4" /> 新しく登録
      </button>
    )}
    <button type="button" aria-pressed={showDeleted} onClick={onToggleDeleted} className={toolbarButtonClass}>
      {showDeleted ? <ArrowLeft className="w-4 h-4" aria-hidden="true" /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
      {showDeleted ? '一覧に戻る' : 'ゴミ箱'}
    </button>
  </div>
);

/** 結果の1行。取り消せる操作なら「元に戻す」を添える */
const MessageLine = ({ message, onUndo }: { message: Message; onUndo: (undo: Undo) => void }) =>
  message && (
    <p
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm ${
        message.kind === 'ok'
          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
          : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
      }`}
    >
      {message.text}
      {message.undo && (
        <button type="button" onClick={() => onUndo(message.undo!)} className="inline-flex items-center gap-1 font-bold underline">
          <RotateCcw className="w-3.5 h-3.5" /> 元に戻す
        </button>
      )}
    </p>
  );

/** 件数と、ゴミ箱を見ているときの目印（一覧と見た目が同じなので、ここで言わないと気づけない）。読み込み中は件数を出さない（「0件」に見える）。
 * 一覧へ戻る口はすぐ上のツールバーの「一覧に戻る」1つ（帯の中にも置くと同じボタンが2つ並んでいた） */
const ListSummary = ({ count, loaded, showDeleted, empty = false }: { count: number; loaded: boolean; showDeleted: boolean; empty?: boolean }) =>
  empty ? null : showDeleted ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
      <Trash2 className="w-4 h-4" aria-hidden="true" />
      <span>
        {/* 空のときは「戻す」の案内を出さない（下の「ゴミ箱は空です」と食い違う） */}
        ゴミ箱の中を見ています{loaded && `（${count}件）`}。{(!loaded || count > 0) && '「戻す」で一覧へ戻せます。'}
      </span>
    </div>
  ) : (
    <p className="min-h-4 text-xs text-slate-500 dark:text-slate-400">{loaded && `${count}件`}</p>
  );

/** 読み込み中・失敗・0件の1行。0件のときは次にできること（登録）を添える */
const ListState = ({
  status,
  error,
  empty,
  emptyText,
  action,
}: {
  status: 'loading' | 'ok' | 'error';
  error: string;
  empty: boolean;
  emptyText: string;
  action?: ReactNode;
}) => {
  if (status === 'error') return <p className="px-3 py-6 text-center text-sm text-red-600 dark:text-red-400">{error}</p>;
  if (!empty) return null;
  if (status === 'loading') return <p className="px-3 py-6 text-center text-sm text-slate-500">読み込み中…</p>;
  return (
    <div className="flex flex-col items-center gap-3 px-3 py-8 text-center text-sm text-slate-500">
      <p>{emptyText}</p>
      {action}
    </div>
  );
};

/** 0件の欄の「登録する」。検索語があればその語を入れた状態で開く */
const EmptyCreateButton = ({ query, onCreate, primary = false }: { query: string; onCreate: () => void; primary?: boolean }) => (
  <button
    type="button"
    onClick={onCreate}
    className={`${primary ? 'poa-primary font-bold' : 'poa-secondary poa-next font-semibold'} inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm`}
  >
    <Plus className="w-4 h-4" /> {query.trim() ? `「${query.trim()}」を新しく登録` : '新しく登録'}
  </button>
);

/** 行の右端の操作（両方のタブで共用） */
const RowActions = ({
  name,
  showDeleted,
  createHref,
  onRestore,
  onEdit,
  onDelete,
}: {
  name: string;
  showDeleted: boolean;
  createHref: string;
  onRestore: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) => (
  <td data-cell="actions" className="px-3 py-2">
    {/* ボタンは 32px あるので、上下を詰めて氏名の1行目と同じ高さに並べる */}
    <div className="-my-1.5 flex justify-end gap-1 whitespace-nowrap">
      {showDeleted ? (
        <button type="button" onClick={onRestore} className={`${rowButtonClass} text-emerald-700 dark:text-emerald-400`}>
          <RotateCcw className="w-3.5 h-3.5" /> 戻す
        </button>
      ) : (
        <>
          <Link to={createHref} className={`${rowButtonClass} text-emerald-700 dark:text-emerald-400`}>
            <FileSignature className="w-3.5 h-3.5" /> 委任状を作る
          </Link>
          <button type="button" onClick={onEdit} className={rowButtonClass}>
            <Pencil className="w-3.5 h-3.5" /> 編集
          </button>
          {/* 削除は字を出さずに印だけ（1024px で表が横にはみ出し、右端の削除が隠れていた）。読み上げには誰を消すかまで渡す */}
          <button
            type="button"
            onClick={onDelete}
            aria-label={`「${name}」を削除（ゴミ箱へ）`}
            title="削除（ゴミ箱へ）"
            className={`${rowButtonClass} min-w-8 justify-center text-slate-500 hover:text-red-600`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  </td>
);

/** 氏名とフリガナ。一覧に出ている間は氏名を押せば編集が開く */
const NameCell = ({ name, nameKana, onEdit }: { name: string; nameKana: string; onEdit?: () => void }) => (
  <td data-cell="name" className={nameCellClass}>
    {onEdit ? (
      <button type="button" onClick={onEdit} className={nameButtonClass}>
        {name}
      </button>
    ) : (
      <div className="font-medium">{name}</div>
    )}
    {nameKana && <div className="text-xs text-slate-500 dark:text-slate-400">{nameKana}</div>}
  </td>
);

type TabProps = {
  query: string;
  onQuery: (query: string) => void;
  /** 色で示す行 */
  focusId: number | null;
  /** 新しく登録した行を一覧に出す（検索語が残っていると、登録した人が一覧に出ないことがある） */
  onCreated: (id: number) => void;
};

// 委任者の行から開いた被相続人と、いま登録した人。検索は相続人の名前も拾うので、同じ名前で引くと別の人も並ぶ。どれのことかは色で示す
const focusRowClass = 'poa-focused-row';

const DeceasedTab = ({ query, onQuery, focusId, onCreated }: TabProps) => {
  const [showDeleted, setShowDeleted] = useState(false);
  const [editing, setEditing] = useState<PoaDeceased | 'new' | null>(null);
  const [editingHeir, setEditingHeir] = useState<PoaPrincipal | null>(null);
  const [addingHeirTo, setAddingHeirTo] = useState<PoaDeceased | null>(null);
  const [creatingHeirFor, setCreatingHeirFor] = useState<{ target: PoaDeceased; query: string } | null>(null);
  const { deceasedList, status, error, reload } = useDeceasedSearch(query, showDeleted);
  const focusRowRef = useFocusRow(focusId, deceasedList);
  const { message, setMessage, run } = useRowAction(reload);
  const dbEmpty = status === 'ok' && !query && !showDeleted && deceasedList.length === 0;
  const hasMemo = anyMemo(deceasedList);

  const toggleDeleted = () => {
    setShowDeleted((v) => !v);
    setMessage(null);
  };

  const handleDelete = (deceased: PoaDeceased) =>
    void run(() => deleteDeceased(deceased.id), `「${deceased.name}」をゴミ箱へ移しました（相続人の委任者は残っています）`, {
      action: () => restoreDeceased(deceased.id),
      done: `「${deceased.name}」を戻しました`,
    });

  const handleUnlink = (deceased: PoaDeceased, heir: PoaPrincipal) =>
    void run(() => unlinkHeir(deceased.id, heir.id), `「${heir.name}」を「${deceased.name}」の相続人から外しました（委任者DBには残っています）`, {
      action: () => linkHeirs(deceased.id, [heir.id]),
      done: `「${heir.name}」を「${deceased.name}」の相続人に戻しました`,
    });

  return (
    <>
      <Toolbar
        query={query}
        onQuery={onQuery}
        placeholder="氏名・フリガナ・相続人の名前で探す"
        showDeleted={showDeleted}
        onToggleDeleted={toggleDeleted}
        onCreate={() => setEditing('new')}
        empty={dbEmpty}
      />
      <MessageLine message={message} onUndo={(undo) => void run(undo.action, undo.done)} />
      <ListSummary count={deceasedList.length} loaded={status === 'ok' || deceasedList.length > 0} showDeleted={showDeleted} empty={dbEmpty} />

      <div className="poa-list-table overflow-x-auto rounded-lg">
        {deceasedList.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-xs">
            <tr>
              <th className={thClass}>被相続人</th>
              <th className={thClass}>相続人（委任者）</th>
              {hasMemo && <th className={thClass}>メモ</th>}
              <th className={thClass}>{dateHeading(showDeleted)}</th>
              <th className="px-3 py-2"><span className="sr-only">操作</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {deceasedList.map((deceased) => (
              <tr
                key={deceased.id}
                ref={deceased.id === focusId ? focusRowRef : undefined}
                className={`align-top ${deceased.id === focusId ? focusRowClass : ''}`}
              >
                <NameCell name={deceased.name} nameKana={deceased.nameKana} onEdit={showDeleted ? undefined : () => setEditing(deceased)} />
                <td className="px-3 py-2 min-w-[14rem]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {deceased.heirs.map((heir) => (
                      <span key={heir.id} className={`${chipClass} pl-2.5 pr-0.5`}>
                        {showDeleted ? (
                          heir.name
                        ) : (
                          <button type="button" onClick={() => setEditingHeir(heir)} title={`「${heir.name}」を編集`} className="hover:underline">
                            {heir.name}
                          </button>
                        )}
                        {heir.kind === 'corporate' && <span className="text-[10px] text-emerald-700 dark:text-emerald-400">（法人）</span>}
                        {!showDeleted && (
                          <button
                            type="button"
                            title={`「${heir.name}」とのつながりを外す`}
                            aria-label={`「${heir.name}」とのつながりを外す`}
                            onClick={() => handleUnlink(deceased, heir)}
                            // 押せる範囲は 24px（16px だと名前を押すつもりで外していた）。負の上下余白で名札の高さは変えない
                            className="-my-1 rounded-full p-1.5 text-emerald-700 hover:bg-emerald-100 hover:text-red-600 dark:text-emerald-400 dark:hover:bg-emerald-900/50"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))}
                    {!showDeleted && (
                      <button type="button" onClick={() => setAddingHeirTo(deceased)} className={`${rowButtonClass} text-slate-600 dark:text-slate-300`}>
                        <UserPlus className="w-3.5 h-3.5" /> 相続人を足す
                      </button>
                    )}
                  </div>
                </td>
                {hasMemo && <td className={memoCellClass}>{deceased.memo}</td>}
                <UpdatedAtCell value={rowDate(deceased, showDeleted)} />
                <RowActions
                  name={deceased.name}
                  showDeleted={showDeleted}
                  createHref={`/?deceased=${deceased.id}`}
                  onRestore={() => void run(() => restoreDeceased(deceased.id), `「${deceased.name}」を戻しました`)}
                  onEdit={() => setEditing(deceased)}
                  onDelete={() => handleDelete(deceased)}
                />
              </tr>
            ))}
          </tbody>
        </table>
        )}
        <ListState
          status={status}
          error={error}
          empty={deceasedList.length === 0}
          emptyText={
            query ? '当てはまる被相続人がいません。' : showDeleted ? 'ゴミ箱は空です。' : 'まだ登録がありません。委任状の画面の「被相続人DBに登録」からも登録できます。'
          }
          action={!showDeleted && <EmptyCreateButton query={query} primary={dbEmpty} onCreate={() => setEditing('new')} />}
        />
      </div>

      {editing && (
        <DeceasedEditDialog
          deceased={editing === 'new' ? undefined : editing}
          initialDraft={editing === 'new' ? draftFromQuery(query) : undefined}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            setMessage({ kind: 'ok', text: `「${saved.name}」を${editing === 'new' ? '登録' : '保存'}しました` });
            void reload();
            if (editing !== 'new') return;
            onCreated(saved.id);
          }}
        />
      )}
      {editingHeir && (
        <PrincipalEditDialog
          principal={editingHeir}
          onClose={() => setEditingHeir(null)}
          onSaved={(saved) => {
            setEditingHeir(null);
            setMessage({ kind: 'ok', text: `「${saved.name}」を保存しました` });
            void reload();
          }}
        />
      )}
      {addingHeirTo && (
        <PrincipalPickerDialog
          title={`「${addingHeirTo.name}」の相続人を足す`}
          linkedIds={addingHeirTo.heirs.map((heir) => heir.id)}
          onClose={() => setAddingHeirTo(null)}
          onCreate={(searched) => {
            setCreatingHeirFor({ target: addingHeirTo, query: searched });
            setAddingHeirTo(null);
          }}
          onPick={(principal) => {
            const target = addingHeirTo;
            setAddingHeirTo(null);
            void run(() => linkHeirs(target.id, [principal.id]), `「${principal.name}」を「${target.name}」の相続人としてつなぎました`);
          }}
        />
      )}
      {creatingHeirFor && (
        <PrincipalEditDialog
          initialDraft={draftFromQuery(creatingHeirFor.query)}
          onClose={() => setCreatingHeirFor(null)}
          onSaved={(saved) => {
            const { target } = creatingHeirFor;
            setCreatingHeirFor(null);
            void run(() => linkHeirs(target.id, [saved.id]), `「${saved.name}」を登録して「${target.name}」の相続人としてつなぎました`);
          }}
        />
      )}
    </>
  );
};

const PeopleTab = ({ query, onQuery, focusId, onCreated, onOpenDeceased }: TabProps & { onOpenDeceased: (deceased: { id: number; name: string }) => void }) => {
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [showDeleted, setShowDeleted] = useState(false);
  const [editing, setEditing] = useState<PoaPrincipal | 'new' | null>(null);
  const { principals, status, error, reload } = usePrincipalSearch(query, showDeleted);
  const { message, setMessage, run } = useRowAction(reload);
  const dbEmpty = status === 'ok' && !query && !showDeleted && principals.length === 0;
  const shown = kindFilter === 'all' ? principals : principals.filter((principal) => principal.kind === kindFilter);
  // 検索し直している間は前の結果のまま数える（最初の読み込みだけ「0」に見えないよう出さない）
  const loaded = status === 'ok' || principals.length > 0;
  const focusRowRef = useFocusRow(focusId, shown);
  const hasMemo = anyMemo(shown);
  const kindCount = (value: KindFilter) => (value === 'all' ? principals.length : principals.filter((principal) => principal.kind === value).length);

  const toggleDeleted = () => {
    setShowDeleted((v) => !v);
    setMessage(null);
  };

  const handleDelete = (principal: PoaPrincipal) =>
    void run(() => deletePrincipal(principal.id), `「${principal.name}」をゴミ箱へ移しました`, {
      action: () => restorePrincipal(principal.id),
      done: `「${principal.name}」を戻しました`,
    });

  return (
    <>
      <Toolbar
        query={query}
        onQuery={onQuery}
        placeholder="氏名・フリガナ・被相続人で探す"
        showDeleted={showDeleted}
        onToggleDeleted={toggleDeleted}
        onCreate={() => setEditing('new')}
        empty={dbEmpty}
      >
        <div role="radiogroup" aria-label="区分で絞る" className="flex flex-wrap gap-1 text-sm">
          {KIND_FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kindFilter === value}
              onClick={() => setKindFilter(value)}
              className="poa-choice min-h-10 cursor-pointer whitespace-nowrap rounded-lg px-2.5 font-medium"
            >
              {label}
              {loaded && <span className="ml-1 text-xs">{kindCount(value)}</span>}
            </button>
          ))}
        </div>
      </Toolbar>
      <MessageLine message={message} onUndo={(undo) => void run(undo.action, undo.done)} />
      <ListSummary count={shown.length} loaded={loaded} showDeleted={showDeleted} empty={dbEmpty} />

      <div className="poa-list-table overflow-x-auto rounded-lg">
        {shown.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-xs">
            <tr>
              <th className={thClass}>氏名・法人名</th>
              <th className={thClass}>区分</th>
              <th className={thClass}>被相続人</th>
              {hasMemo && <th className={thClass}>メモ</th>}
              <th className={thClass}>{dateHeading(showDeleted)}</th>
              <th className="px-3 py-2"><span className="sr-only">操作</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {shown.map((principal) => (
              <tr
                key={principal.id}
                ref={principal.id === focusId ? focusRowRef : undefined}
                className={`align-top ${principal.id === focusId ? focusRowClass : ''}`}
              >
                <NameCell name={principal.name} nameKana={principal.nameKana} onEdit={showDeleted ? undefined : () => setEditing(principal)} />
                <td data-cell="kind" className="px-3 py-2 whitespace-nowrap">{KIND_LABELS[principal.kind]}</td>
                <td className="px-3 py-2">
                  {/* 押すと被相続人のタブでその人を探す（相続人の顔ぶれを見に行く近道） */}
                  <div className="flex flex-wrap gap-1.5">
                    {principal.deceased.map((deceased) => (
                      <button
                        key={deceased.id}
                        type="button"
                        onClick={() => onOpenDeceased(deceased)}
                        title={`被相続人「${deceased.name}」を見る`}
                        className={`${chipClass} px-2.5 hover:underline`}
                      >
                        {deceased.name}
                      </button>
                    ))}
                  </div>
                </td>
                {hasMemo && <td className={memoCellClass}>{principal.memo}</td>}
                <UpdatedAtCell value={rowDate(principal, showDeleted)} />
                <RowActions
                  name={principal.name}
                  showDeleted={showDeleted}
                  createHref={`/?principal=${principal.id}`}
                  onRestore={() => void run(() => restorePrincipal(principal.id), `「${principal.name}」を戻しました`)}
                  onEdit={() => setEditing(principal)}
                  onDelete={() => handleDelete(principal)}
                />
              </tr>
            ))}
          </tbody>
        </table>
        )}
        <ListState
          status={status}
          error={error}
          empty={shown.length === 0}
          emptyText={
            query || principals.length > 0
              ? '当てはまる委任者がいません。'
              : showDeleted
                ? 'ゴミ箱は空です。'
                : 'まだ登録がありません。委任状の画面の「委任者DBに登録」からも登録できます。'
          }
          action={!showDeleted && principals.length === 0 && <EmptyCreateButton query={query} primary={dbEmpty} onCreate={() => setEditing('new')} />}
        />
      </div>

      {editing && (
        <PrincipalEditDialog
          principal={editing === 'new' ? undefined : editing}
          initialDraft={editing === 'new' ? { ...draftFromQuery(query), ...(kindFilter !== 'all' && { kind: kindFilter }) } : undefined}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            setMessage({ kind: 'ok', text: `「${saved.name}」を${editing === 'new' ? '登録' : '保存'}しました` });
            void reload();
            if (editing !== 'new') return;
            if (kindFilter !== saved.kind) setKindFilter('all');
            onCreated(saved.id);
          }}
        />
      )}
    </>
  );
};

/**
 * 委任状のDB（被相続人・委任者）。委任状を作るたびに打ち直さないための控えで、相続税案件管理とは連動しない
 * （あちらは厳重に運用しているので、ここから書き換えない・引っ張られない）。
 * 被相続人と委任者は多対多（二次相続では同じ相続人が2人の被相続人につながる）。
 * 住所・生年月日は一覧に出さず、編集のときだけ見せる。
 * タブと検索語は URL に持つ（読み直しや戻るで消えないように。委任者の行から被相続人を開く近道もこれで渡す）。
 */
export const PoaPrincipalsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'people' ? 'people' : 'deceased';
  const query = searchParams.get('q') ?? '';
  const focusId = Number(searchParams.get('focus')) || null;

  // 打つたびに履歴を積まない（replace）。タブを移る近道だけは「戻る」で元の一覧へ帰れるように積む
  const show = (next: Tab, q = '', replace = true, focus?: number) => {
    const params: Record<string, string> = {};
    if (next !== 'deceased') params.tab = next;
    if (q) params.q = q;
    if (focus) params.focus = String(focus);
    setSearchParams(params, { replace });
  };

  return (
    <div className="poa-card space-y-4">
        <div role="tablist" aria-label="DBの種類" className="poa-tabs flex">
          {TABS.map(({ value, label }) => {
            const active = tab === value;
            return (
              <button
                key={value}
                id={`poa-db-tab-${value}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="poa-db-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => show(value)}
                onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === 'Home' || (event.key !== 'End' && value === 'people') ? 'deceased' : 'people';
                  show(next);
                  document.getElementById(`poa-db-tab-${next}`)?.focus();
                }}
                className="min-h-12 cursor-pointer px-4 text-sm font-semibold"
              >
                {label}
              </button>
            );
          })}
        </div>

        <div id="poa-db-panel" role="tabpanel" aria-labelledby={`poa-db-tab-${tab}`} className="space-y-4">
          {tab === 'deceased' ? (
            <DeceasedTab query={query} focusId={focusId} onQuery={(q) => show('deceased', q)} onCreated={(id) => show('deceased', '', true, id)} />
          ) : (
            <PeopleTab
              query={query}
              focusId={focusId}
              onQuery={(q) => show('people', q)}
              onCreated={(id) => show('people', '', true, id)}
              onOpenDeceased={(deceased) => show('deceased', deceased.name, false, deceased.id)}
            />
          )}
        </div>
    </div>
  );
};
