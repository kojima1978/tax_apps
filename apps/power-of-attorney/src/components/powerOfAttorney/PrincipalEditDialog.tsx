import { MemoField, PersonEditForm } from '@/components/powerOfAttorney/PersonEditForm';
import { KIND_OPTIONS, RadioGroup, TextField, WarekiDateField } from '@/components/powerOfAttorney/FormFields';
import {
  EMPTY_PRINCIPAL_DRAFT,
  createPrincipal,
  draftOf,
  findSameNamePrincipals,
  updatePrincipal,
  type PoaPrincipal,
  type PrincipalDraft,
} from '@/utils/powerOfAttorney/principalApi';
import { usePersonEdit } from '@/hooks/usePersonEdit';
import { parseBirthDate } from '@/utils/powerOfAttorney/wareki';

type Props = {
  /** 直す相手。無ければ新しく登録する */
  principal?: PoaPrincipal;
  /** 新しく登録するときの初期値（検索して見つからなかった語を写す） */
  initialDraft?: Partial<PrincipalDraft>;
  onClose: () => void;
  onSaved: (saved: PoaPrincipal) => void;
};

const LABELS: Record<keyof PrincipalDraft, string> = {
  kind: '区分', name: '氏名・法人名', nameKana: 'フリガナ', address: '住所', birthDate: '生年月日', representative: '代表者', memo: 'メモ',
};
const displayValue = (value: string) => KIND_OPTIONS.find((option) => option.value === value)?.label ?? value;

const birthErrorOf = (draft: PrincipalDraft) => {
  if (draft.kind !== 'individual') return undefined;
  const birth = parseBirthDate(draft.birthDate);
  return birth.ok ? undefined : birth.error;
};

const hintOf = ({ kind, nameKana, deceased }: PoaPrincipal) =>
  [kind === 'corporate' && '法人', nameKana, deceased.length > 0 && `被相続人 ${deceased.map((d) => d.name).join('・')}`].filter(Boolean).join('、');

/** 委任者DBの1人ぶんを登録・編集する。必須は氏名だけ */
export const PrincipalEditDialog = ({ principal, initialDraft, onClose, onSaved }: Props) => {
  const { draft, set, formRef, save, close, saving, error, merged, nameMissing, sameName } = usePersonEdit<PrincipalDraft, PoaPrincipal>({
    record: principal,
    initial: principal ? draftOf(principal) : { ...EMPTY_PRINCIPAL_DRAFT, ...initialDraft },
    toDraft: draftOf,
    create: createPrincipal,
    update: updatePrincipal,
    findSameName: findSameNamePrincipals,
    hasError: (current) => Boolean(birthErrorOf(current)),
    onClose,
    onSaved,
  });
  const nameLabel = draft.kind === 'corporate' ? '法人名' : '氏名';

  return (
    <PersonEditForm
      titleId="principal-edit-title"
      title={principal ? '委任者を直す' : '委任者を登録'}
      formRef={formRef}
      saving={saving}
      error={error}
      sameName={sameName.map((row) => ({ id: row.id, name: row.name, hint: hintOf(row) }))}
      merged={merged && {
        taken: merged.taken.map((key) => LABELS[key]),
        conflicts: merged.conflicts.map(({ key, latest }) => ({ label: LABELS[key], latest: displayValue(latest) })),
      }}
      onSave={() => void save()}
      onClose={close}
    >
      <RadioGroup label="区分" name="principal-kind" options={KIND_OPTIONS} value={draft.kind} onChange={(kind) => set({ kind })} />
      <TextField
        label={`${nameLabel}（必須）`}
        value={draft.name}
        error={nameMissing ? `${nameLabel}を入力してください` : undefined}
        onChange={(name) => set({ name })}
        autoFocus
      />
      <TextField label="フリガナ（並び順に使います）" value={draft.nameKana} onChange={(nameKana) => set({ nameKana })} />
      <TextField label="住所" value={draft.address} onChange={(address) => set({ address })} />
      {draft.kind === 'corporate' ? (
        <TextField
          label="代表者（役職と氏名）"
          value={draft.representative}
          placeholder="代表取締役 山田太郎"
          onChange={(representative) => set({ representative })}
        />
      ) : (
        <WarekiDateField label="生年月日" value={draft.birthDate} error={birthErrorOf(draft)} onChange={(birthDate) => set({ birthDate })} />
      )}
      <MemoField value={draft.memo} onChange={(memo) => set({ memo })} />
    </PersonEditForm>
  );
};
