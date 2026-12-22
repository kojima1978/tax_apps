import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  MATTER_PRESETS,
  PURPOSES,
  PURPOSE_LABELS,
  type MatterMaster,
  type MatterPresetId,
  type Purpose,
} from '@/constants/powerOfAttorneyMatters';
import { MatterMasterError, fetchMatterMaster, saveMatterMaster } from '@/utils/powerOfAttorney/matterMasterApi';
import { duplicateMatters, mergeMatterMaster, removedMatters, restoreMatter } from '@/utils/powerOfAttorney/matterMasterEdit';
import { inputClass } from '@/components/powerOfAttorney/FormFields';

const createId = (): string => {
  if (typeof crypto.randomUUID === 'function') return `matter-${crypto.randomUUID()}`;
  return `matter-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const move = <T,>(items: T[], index: number, offset: number): T[] => {
  const destination = index + offset;
  if (destination < 0 || destination >= items.length) return items;
  const next = [...items];
  [next[index], next[destination]] = [next[destination], next[index]];
  return next;
};

const PURPOSE_NOTES: Record<Purpose, string> = {
  inheritance: '被相続人の名前を見出しに刷る委任状で使います。提出先ボタンを押したときに印が付く事項を選べます。',
  personal: '委任者本人の手続きの委任状で使います（被相続人は刷りません）。',
};

/**
 * マスタ管理の「委任事項」タブ。委任状の画面で選べる定型文（全社共通）を直す。
 * 提出先のボタン4つは固定で、どの事項に印を付けるかだけをここで変える。
 */
export const PoaMatterMasterPage = ({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) => {
  const [master, setMaster] = useState<MatterMaster | null>(null);
  const [savedJson, setSavedJson] = useState('');
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<'loading' | 'idle' | 'saving'>('loading');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  // ほかの画面の変更を取り込んだ後、確かめてほしいこと（取り込んでいなければ null）
  const [mergeNotes, setMergeNotes] = useState<string[] | null>(null);
  // 提出先ボタンで絞った表示。ids は絞ったときに印が付いていた事項（印を外した行がその場で消えないように残す）
  const [presetView, setPresetView] = useState<{ id: MatterPresetId; ids: string[] } | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [alertSeq, setAlertSeq] = useState(0);
  // 足した事項の欄へカーソルを移す（一覧の下に足されるので、見えないまま空の欄が増えていた）
  const [focusId, setFocusId] = useState<string | null>(null);
  // 上下で動かした事項のボタンへフォーカスを戻す。並べ替えで DOM が動くとフォーカスが外れ、
  // マウスの下には入れ替わった別の事項が来るので、続けて押すと別の事項を動かしていた
  const [moved, setMoved] = useState<{ id: string; direction: 'up' | 'down'; note: string } | null>(null);
  const [moveNote, setMoveNote] = useState('');
  const saveRef = useRef<() => void>(() => {});

  const saved = useMemo(() => (savedJson ? JSON.parse(savedJson) as MatterMaster : null), [savedJson]);
  const dirty = master !== null && JSON.stringify(master) !== savedJson;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const accept = useCallback((loaded: MatterMaster & { version: number }) => {
    const next = { matters: loaded.matters, presets: loaded.presets };
    setMaster(next);
    setSavedJson(JSON.stringify(next));
    setVersion(loaded.version);
    setMoveNote('');
    setMergeNotes(null);
  }, []);

  const load = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      accept(await fetchMatterMaster());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '委任事項を読み込めませんでした');
    } finally {
      setStatus('idle');
    }
  }, [accept]);

  useEffect(() => { void load(); }, [load]);

  const update = (updater: (current: MatterMaster) => MatterMaster) => {
    setMaster((current) => (current ? updater(current) : current));
    setMessage('');
    // 空の事項の注意などは直したら消す（取り込んだ変更の知らせは、確かめて保存するまで残す）
    setError('');
  };

  const setMatters = (purpose: Purpose, updater: (list: MatterMaster['matters'][Purpose]) => MatterMaster['matters'][Purpose]) =>
    update((current) => ({ ...current, matters: { ...current.matters, [purpose]: updater(current.matters[purpose]) } }));

  const addMatter = (purpose: Purpose) => {
    const id = createId();
    setMatters(purpose, (list) => [...list, { id, text: '' }]);
    setPresetView(null);
    setFocusId(id);
  };

  useEffect(() => {
    if (!focusId) return;
    const field = document.getElementById(`poa-matter-${focusId}`);
    field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    field?.focus({ preventScroll: true });
    setFocusId(null);
  }, [focusId]);

  const moveMatter = (purpose: Purpose, index: number, offset: -1 | 1) => {
    const list = master?.matters[purpose] ?? [];
    const target = list[index];
    const destination = index + offset;
    if (!target || destination < 0 || destination >= list.length) return;
    setMatters(purpose, (current) => move(current, index, offset));
    const head = target.text.trim().slice(0, 20) || '空の事項';
    setMoved({ id: target.id, direction: offset < 0 ? 'up' : 'down', note: `「${head}…」を${destination + 1}番目へ移しました` });
  };

  useEffect(() => {
    if (!moved) return;
    const button = (direction: 'up' | 'down') =>
      document.querySelector<HTMLButtonElement>(`[data-move="${moved.id}:${direction}"]`);
    // 端まで来てその向きのボタンが押せなくなったら、反対向きのボタンへ
    const preferred = button(moved.direction);
    const target = preferred && !preferred.disabled ? preferred : button(moved.direction === 'up' ? 'down' : 'up');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
    setMoveNote(moved.note);
    setMoved(null);
  }, [moved]);

  const removeMatter = (purpose: Purpose, matterId: string, text: string) => {
    // 保存済みの事項は一覧の下から戻せるので聞かない。足したばかりの文面だけは戻せないので聞く
    const restorable = saved?.matters[purpose].some((matter) => matter.id === matterId);
    if (!restorable && text.trim() && !window.confirm(`まだ保存していない事項です。削除すると戻せません。削除しますか？\n\n${text}`)) return;
    update((current) => ({
      matters: { ...current.matters, [purpose]: current.matters[purpose].filter((matter) => matter.id !== matterId) },
      presets: Object.fromEntries(
        MATTER_PRESETS.map(({ id }) => [id, current.presets[id].filter((presetMatterId) => presetMatterId !== matterId)]),
      ) as MatterMaster['presets'],
    }));
  };

  const togglePreset = (presetId: MatterPresetId, matterId: string) => update((current) => {
    const ids = current.presets[presetId];
    const nextIds = ids.includes(matterId) ? ids.filter((id) => id !== matterId) : [...ids, matterId];
    // 並びはマスタの並びに揃えておく（サーバも揃えるので、揃えないと保存直後に「未保存」に見える）
    const ordered = current.matters.inheritance.filter((matter) => nextIds.includes(matter.id)).map((matter) => matter.id);
    return { ...current, presets: { ...current.presets, [presetId]: ordered } };
  });

  const emptyCount = useMemo(
    () => (master ? PURPOSES.reduce((sum, purpose) => sum + master.matters[purpose].filter((matter) => !matter.text.trim()).length, 0) : 0),
    [master],
  );

  /** ほかの画面が先に保存していたとき。入力を残して相手の変更を取り込み、保存は人が確かめてから */
  const takeLatest = async (before: MatterMaster, mine: MatterMaster) => {
    try {
      const latest = await fetchMatterMaster();
      const merged = mergeMatterMaster(before, mine, latest);
      accept(latest);
      setMaster(merged.master);
      setMergeNotes(merged.notes);
    } catch {
      setError('ほかの画面で委任事項が変わっていたため、保存していません。最新の内容を読み込めなかったので、もう一度「保存」を押してください（入力は残っています）');
    }
  };

  // 保存ボタンは上に留めてあり、一覧の途中でも押せる。知らせは一覧の頭に出るので、見える所まで動かす
  useEffect(() => {
    if (alertSeq > 0) alertRef.current?.scrollIntoView({ block: 'center' });
  }, [alertSeq]);

  const save = async () => {
    if (!master) return;
    if (emptyCount > 0) {
      // 上に文を出すだけだと、どの欄か一覧をスクロールして探すことになる。最初の空の欄へ移る
      const purpose = PURPOSES.find((p) => master.matters[p].some((matter) => !matter.text.trim()));
      if (purpose) {
        const index = master.matters[purpose].findIndex((matter) => !matter.text.trim());
        setPresetView(null);
        setFocusId(master.matters[purpose][index].id);
        const more = emptyCount > 1 ? `ほか${emptyCount - 1}件` : '';
        setError(`文面が空の事項があります（${PURPOSE_LABELS[purpose]}の${index + 1}番目${more ? `、${more}` : ''}）。文面を入れるか、削除してください`);
      }
      return;
    }
    setStatus('saving');
    setError('');
    try {
      const result = await saveMatterMaster(master, version);
      accept(result);
      setMessage(result.unchanged ? '変更はありませんでした' : '保存しました');
    } catch (reason) {
      if (reason instanceof MatterMasterError && reason.status === 409 && saved) await takeLatest(saved, master);
      else setError(reason instanceof Error ? reason.message : '委任事項を保存できませんでした');
      setAlertSeq((current) => current + 1);
    } finally {
      setStatus('idle');
    }
  };

  saveRef.current = () => { if (dirty && status === 'idle') void save(); };
  // Ctrl+S（Mac は ⌘S）で保存。ブラウザの「ページを保存」は出さない
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const discard = () => {
    if (!window.confirm('保存していない変更を取り消しますか？')) return;
    setMaster(saved);
    setMergeNotes(null);
    setError('');
    setMessage('');
  };

  const disabled = status !== 'idle' || master === null;
  const filterButtonClass = 'poa-choice inline-flex min-h-10 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 font-medium';
  const iconButtonClass = 'poa-quiet inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-9 sm:min-w-9';
  const secondaryButtonClass = 'poa-secondary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <section aria-labelledby="poa-matter-list-heading" className="poa-card">
      {/* 事項が多いと保存ボタンが画面の外へ出るので、見出しの帯ごと上に留める */}
      {/* 留める帯は見出しとボタンだけ（説明まで入れると 375px で3段になり、画面の2割を帯が占めていた） */}
      <div className="poa-matter-toolbar flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* 未保存の印は見出しの下へ（ボタンと同じ行だと 375px で折れて帯が3段・161px になっていた） */}
        <div>
          <h2 id="poa-matter-list-heading" className="text-base font-bold">定型文一覧</h2>
          {dirty ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              {/* 狭い画面は短く（長い文だとボタンが次の行へ落ちる）。読み上げは常に全文 */}
              <span className="sm:hidden" aria-hidden="true">未保存</span>
              <span className="max-sm:sr-only">未保存の変更があります</span>
            </span>
          ) : message ? (
            // 一覧の途中で保存しても見えるよう、結果は上に留めた帯に出す
            <span role="status" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />{message}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={discard} disabled={disabled || !dirty} className={secondaryButtonClass}><RotateCcw className="h-4 w-4" />取り消す</button>
          <button type="button" onClick={() => void save()} disabled={disabled || !dirty} className="poa-primary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50" title="保存（Ctrl+S）"><Save className="h-4 w-4" />保存</button>
        </div>
      </div>

      {/* 区分への近道。相続手続き用が長いと、その下の区分は10件ぶんスクロールしないと見えない */}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">一覧の上から順に印刷します。</p>
        {master ? (
          <nav aria-label="区分へ移動" className="flex flex-wrap gap-1.5">
            {PURPOSES.map((purpose) => (
              <button
                key={purpose}
                type="button"
                onClick={() => document.getElementById(`poa-matter-section-${purpose}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
                className="poa-choice inline-flex min-h-10 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-sm font-medium"
              >
                {PURPOSE_LABELS[purpose]}
                <span className="text-xs text-slate-500 dark:text-slate-400">{master.matters[purpose].length}件</span>
              </button>
            ))}
          </nav>
        ) : null}
      </div>

      <p className="sr-only" role="status">{moveNote}</p>
      {error ? (
        <div ref={alertRef} role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          <span>{error}</span>
          {master === null ? <button type="button" onClick={() => void load()} className="min-h-11 cursor-pointer px-1 underline">読み直す</button> : null}
        </div>
      ) : null}

      {mergeNotes ? (
        <div ref={error ? undefined : alertRef} role="alert" className="mt-4 space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
          <p className="font-bold">
            ほかの画面で先に委任事項が変わっていたため、まだ保存していません。入力を残したまま、ほかの画面の変更を取り込みました。
            {dirty ? '一覧を確かめて、もう一度「保存」を押してください。' : '入力した内容はすでに保存されているので、このままで大丈夫です。'}
          </p>
          {mergeNotes.map((note) => <p key={note} className="break-words">{note}</p>)}
        </div>
      ) : null}

      {status === 'loading' ? <p className="py-12 text-center text-sm text-slate-500">読み込み中…</p> : master ? (
        <div className="mt-5 space-y-6">
          {PURPOSES.map((purpose) => {
            const list = master.matters[purpose];
            const view = purpose === 'inheritance' ? presetView : null;
            const duplicates = duplicateMatters(list);
            const removed = saved ? removedMatters(saved, master, purpose) : [];
            return (
              <div key={purpose} id={`poa-matter-section-${purpose}`} className="poa-matter-section">
                <h3 className="text-base font-bold">{PURPOSE_LABELS[purpose]}<span className="ml-2 text-sm font-normal text-slate-500">{list.length}件</span></h3>
                <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{PURPOSE_NOTES[purpose]}</p>
                {purpose === 'inheritance' ? (
                  <div role="group" aria-label="提出先ボタンで絞り込み" className="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
                    <button type="button" aria-pressed={!view} onClick={() => setPresetView(null)} className={filterButtonClass}>すべて</button>
                    {MATTER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={view?.id === preset.id}
                        onClick={() => setPresetView({ id: preset.id, ids: master.presets[preset.id] })}
                        className={filterButtonClass}
                      >
                        {preset.label}
                        <span className="text-xs opacity-80">{master.presets[preset.id].length}件</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {view ? <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">この提出先で印が付く事項だけを出しています。並べ替えと印の追加は「すべて」に戻して行います。</p> : null}
                <ol className="poa-matter-list mt-3">
                  {list.map((matter, index) => {
                    if (view && !view.ids.includes(matter.id) && !master.presets[view.id].includes(matter.id)) return null;
                    const savedText = saved?.matters[purpose].find(({ id }) => id === matter.id)?.text;
                    const textChanged = savedText !== undefined && savedText !== matter.text;
                    const sameAs = duplicates.get(matter.id);
                    return (
                    <li key={matter.id} className="py-3">
                      {/* 狭い画面では番号と上下・削除を文面の上の1行にまとめ、文面と提出先ボタンは全幅で使う
                          （右に並べると文面の欄が 217px まで細り、下の行へ回すと番号の列の分だけ欄が狭く1件 319px あった） */}
                      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto]">
                        <span className="col-start-1 row-start-1 self-center text-xs font-semibold sm:self-start sm:pt-2 sm:text-right tabular-nums text-slate-500 dark:text-slate-400">{index + 1}.</span>
                        <div className="col-span-2 row-start-2 min-w-0 space-y-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                          <label className="sr-only" htmlFor={`poa-matter-${matter.id}`}>{PURPOSE_LABELS[purpose]}の{index + 1}番目の文面</label>
                          <textarea
                            id={`poa-matter-${matter.id}`}
                            rows={2}
                            value={matter.text}
                            onChange={(event) => setMatters(purpose, (current) => current.map((item) => item.id === matter.id ? { ...item, text: event.target.value } : item))}
                            disabled={disabled}
                            aria-invalid={!matter.text.trim()}
                            className={`${inputClass} poa-matter-text leading-6 ${matter.text.trim() ? '' : 'border-red-500 dark:border-red-500'}`}
                          />
                          {matter.text.trim() ? null : <p className="text-xs text-red-600 dark:text-red-400">文面を入れるか、削除（ごみ箱の印）で消してください。空のままでは保存できません。</p>}
                          {sameAs ? <p className="text-xs text-amber-700 dark:text-amber-300">{sameAs}番目と同じ文面です。両方に印を付けると、同じ文が2回刷られます。</p> : null}
                          {savedText === undefined || textChanged ? (
                            <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                              {textChanged ? '文面を変更（未保存）' : '追加（未保存）'}
                              {textChanged ? (
                                <button
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => setMatters(purpose, (current) => current.map((item) => item.id === matter.id ? { ...item, text: savedText } : item))}
                                  className="poa-quiet min-h-9 cursor-pointer rounded-lg px-1.5 underline"
                                >
                                  元の文面に戻す
                                </button>
                              ) : null}
                            </p>
                          ) : null}
                          {purpose === 'inheritance' ? (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="text-slate-500">提出先ボタン:</span>
                              {MATTER_PRESETS.map((preset) => {
                                const active = master.presets[preset.id].includes(matter.id);
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={disabled}
                                    onClick={() => togglePreset(preset.id, matter.id)}
                                    className="poa-choice inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 font-medium disabled:cursor-not-allowed"
                                  >
                                    {/* 色だけに頼らず、印が付いている提出先にはチェックを出す */}
                                    {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                                    {preset.label}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                        <div className="col-start-2 row-start-1 flex justify-end gap-1 sm:col-start-3">
                          {view ? null : <>
                          <button type="button" data-move={`${matter.id}:up`} onClick={() => moveMatter(purpose, index, -1)} disabled={index === 0 || disabled} className={iconButtonClass} aria-label={`${index + 1}番目の事項を上へ`} title="上へ"><ArrowUp className="h-4 w-4" /></button>
                          <button type="button" data-move={`${matter.id}:down`} onClick={() => moveMatter(purpose, index, 1)} disabled={index === list.length - 1 || disabled} className={iconButtonClass} aria-label={`${index + 1}番目の事項を下へ`} title="下へ"><ArrowDown className="h-4 w-4" /></button>
                          </>}
                          <button type="button" onClick={() => removeMatter(purpose, matter.id, matter.text)} disabled={disabled} className={`${iconButtonClass} text-red-600 dark:text-red-400`} aria-label={`${index + 1}番目の事項を削除`} title="削除"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ol>
                {removed.length > 0 ? (
                  <div className="mb-3 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm dark:border-slate-600">
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">削除した事項（未保存。保存すると戻せません）</p>
                    <ul>
                      {removed.map((matter) => (
                        <li key={matter.id} className="flex items-center gap-3">
                          <span className="min-w-0 flex-1 truncate text-slate-500 line-through dark:text-slate-400" title={matter.text}>{matter.text}</span>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => { update((current) => (saved ? restoreMatter(saved, current, purpose, matter.id) : current)); setPresetView(null); setFocusId(matter.id); }}
                            className="poa-quiet min-h-11 shrink-0 cursor-pointer rounded-lg px-2 font-semibold underline"
                          >
                            元に戻す
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <button type="button" onClick={() => addMatter(purpose)} disabled={disabled} className={`${secondaryButtonClass} mt-2`}><Plus className="h-4 w-4" />{PURPOSE_LABELS[purpose]}の事項を足す</button>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
