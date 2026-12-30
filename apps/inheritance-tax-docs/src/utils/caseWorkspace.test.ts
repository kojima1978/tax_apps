import { describe, expect, it } from 'vitest';
import { applyCaseTemplate, updateSelectedDocuments } from './caseWorkspace';
import type { EditableDocumentList } from '../constants';

const list: EditableDocumentList = ['土地', '預金'].map((name, index) => ({
  id: String(index), name, isExpanded: true, isDisabled: false,
  documents: [{ id: 'shared-id', name, description: '', howToGet: '', canDelegate: false, checked: false, excluded: false, urgent: false, specificNames: [], isCustom: false, memo: '確認中' }],
}));

describe('案件の操作', () => {
  it('カテゴリと書類IDの組み合わせで対象を識別し、提出日を記録する', () => {
    const selected = new Set(['1:shared-id']);
    const submitted = updateSelectedDocuments(list, selected, 'submitted');
    expect(submitted[0].documents[0].checked).toBe(false);
    expect(submitted[1].documents[0]).toMatchObject({ checked: true, memo: '確認中' });
    expect(submitted[1].documents[0].checkedDate).toBeTruthy();
    expect(updateSelectedDocuments(submitted, selected, 'pending')[1].documents[0].checkedDate).toBeUndefined();
    expect(updateSelectedDocuments(list, selected, 'exclude')[1].documents[0].excluded).toBe(true);
    expect(list[1].documents[0].excluded).toBe(false);
  });

  it('テンプレートでカテゴリを無効にし、書類そのものは保持する', () => {
    const template = applyCaseTemplate(list, ['預金']);
    expect(template.map(category => category.isDisabled)).toEqual([true, false]);
    expect(template[0].documents).toEqual(list[0].documents);
    expect(list[0].isDisabled).toBe(false);
  });
});
