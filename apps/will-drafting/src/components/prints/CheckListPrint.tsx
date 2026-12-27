import { CASE_TABS } from '@/src/lib/case-tabs';
import { LEVELS, type CheckLevel } from '@/src/lib/checks';
import { toWareki } from '@/src/lib/dates';
import { notarialMissingDetails } from '@/src/lib/print-content';
import { useCase } from '../case-context';

/** 事務所で修正・確認するための一覧。確認用の紙とは用途が異なる。 */
export function CheckListPrint() {
  const { body, heirs, checks, today } = useCase();
  const levels = Object.keys(LEVELS) as CheckLevel[];
  const missing = body.method === 'notarial' ? notarialMissingDetails(body, heirs) : [];
  return <div className="sheet check-list-sheet">
    <p className="flex justify-between text-[9pt]"><span>作成日 {toWareki(today)}</span><span>事務所確認用</span></p>
    <h1>修正・確認一覧</h1>
    <p className="text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
    <p className="mb-2">{levels.map((level) => `${LEVELS[level]} ${checks.filter((item) => item.level === level).length}件`).join('　')}</p>
    {checks.length === 0 && <p>確認事項はありません。</p>}
    {levels.map((level) => {
      const items = checks.filter((item) => item.level === level);
      return items.length > 0 && <section key={level}>
        <h2>{LEVELS[level]}（{items.length}件）</h2>
        <table><colgroup><col style={{width:'10mm'}} /><col style={{width:'37mm'}} /><col style={{width:'100mm'}} /><col style={{width:'31mm'}} /></colgroup>
          <thead><tr><th>済</th><th>{LEVELS[level]}</th><th>内容</th><th>修正・確認先</th></tr></thead>
          <tbody>{items.map((item) => <tr key={item.id}><td className="text-center">□</td><th scope="row">{item.title}</th><td>{item.detail}</td><td>{CASE_TABS.find((entry) => entry.tab === item.tab)?.label}</td></tr>)}</tbody>
        </table>
      </section>;
    })}
    {missing.length > 0 && <section><h2>関係者一覧の未入力情報（{missing.length}人）</h2><table><colgroup><col style={{width:'56mm'}} /><col style={{width:'91mm'}} /><col style={{width:'31mm'}} /></colgroup><thead><tr><th>氏名</th><th>未入力の項目</th><th>確認先</th></tr></thead><tbody>{missing.map((person) => <tr key={person.key}><td>{person.name}</td><td>{person.fields.join('・')}</td><td>{CASE_TABS.find((entry) => entry.tab === person.tab)?.label}</td></tr>)}</tbody></table></section>}
  </div>;
}
