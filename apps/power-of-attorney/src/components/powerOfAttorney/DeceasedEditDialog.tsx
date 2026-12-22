import { MemoField, PersonEditForm } from '@/components/powerOfAttorney/PersonEditForm';
import { TextField, WarekiDateField } from '@/components/powerOfAttorney/FormFields';
import {
  EMPTY_DECEASED_DRAFT,
  createDeceased,
  deceasedDraftOf,
  findSameNameDeceased,
  updateDeceased,
  type DeceasedDraft,
  type PoaDeceased,
} from '@/utils/powerOfAttorney/deceasedApi';
import { usePersonEdit } from '@/hooks/usePersonEdit';
import { parseBirthDate } from '@/utils/powerOfAttorney/wareki';

type Props = {
  /** 直す相手。無ければ新しく登録する */
  deceased?: PoaDeceased;
  /** 新しく登録するときの初期値（検索して見つからなかった語を写す） */
  initialDraft?: Partial<DeceasedDraft>;
  onClose: () => void;
  onSaved: (saved: PoaDeceased) => void;
};

const LABELS: Record<keyof DeceasedDraft, string> = { name: '氏名', nameKana: 'フリガナ', birthDate: '生年月日', memo: 'メモ' };

const birthErrorOf = (draft: DeceasedDraft) => {
  const birth = parseBirthDate(draft.birthDate);
  return birth.ok ? undefined : birth.error;
};

const hintOf = ({ nameKana, heirs }: PoaDeceased) =>
  [nameKana, heirs.length > 0 && `相続人 ${heirs.map((heir) => heir.name).join('・')}`].filter(Boolean).join('、');

/** 被相続人DBの1人ぶんを登録・編集する。必須は氏名だけ。相続人のつなぎ替えは一覧の側で行う */
export const DeceasedEditDialog = ({ deceased, initialDraft, onClose, onSaved }: Props) => {
  const { draft, set, formRef, save, close, saving, error, merged, nameMissing, sameName } = usePersonEdit<DeceasedDraft, PoaDeceased>({
    record: deceased,
    initial: deceased ? deceasedDraftOf(deceased) : { ...EMPTY_DECEASED_DRAFT, ...initialDraft },
    toDraft: deceasedDraftOf,
    create: createDeceased,
    update: updateDeceased,
    findSameName: findSameNameDeceased,
    hasError: (current) => Boolean(birthErrorOf(current)),
    onClose,
    onSaved,
  });

  return (
    <PersonEditForm
      titleId="deceased-edit-title"
      title={deceased ? '被相続人を直す' : '被相続人を登録'}
      formRef={formRef}
      saving={saving}
      error={error}
      sameName={sameName.map((row) => ({ id: row.id, name: row.name, hint: hintOf(row) }))}
      merged={merged && {
        taken: merged.taken.map((key) => LABELS[key]),
        conflicts: merged.conflicts.map(({ key, latest }) => ({ label: LABELS[key], latest })),
      }}
      onSave={() => void save()}
      onClose={close}
    >
      <TextField label="氏名（必須）" value={draft.name} error={nameMissing ? '氏名を入力してください' : undefined} onChange={(name) => set({ name })} autoFocus />
      <TextField label="フリガナ（並び順に使います）" value={draft.nameKana} onChange={(nameKana) => set({ nameKana })} />
      <WarekiDateField label="生年月日" value={draft.birthDate} error={birthErrorOf(draft)} onChange={(birthDate) => set({ birthDate })} />
      <MemoField value={draft.memo} onChange={(memo) => set({ memo })} />
    </PersonEditForm>
  );
};
