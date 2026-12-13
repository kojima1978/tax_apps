import { useApiData } from '../../hooks/useApiData';
import { api } from '../../lib/api';
import { QuestionTemplatesForm } from '../../components/QuestionTemplatesForm';
import type { QuestionTemplates } from '../../../server/lib/questions';

export function CaseQuestionTemplates({ caseId, onSaved }: { caseId: number; onSaved: () => void }) {
  const endpoint = `/cases/${caseId}/question-templates`;
  const { data, error, loading, reload, setData } = useApiData(endpoint, () =>
    api.get<{ questionTemplates: QuestionTemplates; baseTemplates: QuestionTemplates }>(endpoint));
  if (loading) return <p>質問文を読み込み中…</p>;
  if (error || !data) return <p role="alert">質問文を取得できませんでした。<button type="button" onClick={reload}>再試行</button></p>;
  return <div className="mb-4">
    <p className="mb-2 text-sm text-slate-600">この案件だけの下書きです。空欄で保存すると全案件共通の文に戻ります。保存済みの質問メモは変わりません。</p>
    <QuestionTemplatesForm templates={data.questionTemplates} base={data.baseTemplates} endpoint={endpoint} onSaved={questionTemplates => {
      setData({ ...data, questionTemplates });
      onSaved();
    }} />
  </div>;
}
