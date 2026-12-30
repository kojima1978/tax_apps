import { describe, expect, it } from 'vitest';
import { operatorRequestHeaders } from '@/shared/staff-directory/operator';
import { operatorNameFrom } from './operator-name';

const request = (headers: Record<string, string>) => ({ headers: new Headers(headers) });

describe('操作者の氏名の読み取り', () => {
  it('共通部品が送る形の氏名を元の文字に戻す', () => {
    expect(operatorNameFrom(request(operatorRequestHeaders('検証　花子')))).toBe('検証　花子');
  });

  it('未選択・空・読めない値は記録なしにする', () => {
    for (const headers of [{}, { 'x-operator-name': '' }, { 'x-operator-name': '%E3%80%80' }, { 'x-operator-name': '%E3%8' }]) {
      expect(operatorNameFrom(request(headers as Record<string, string>))).toBeNull();
    }
  });

  it('保存できない制御文字を落とし、長すぎる値は切る', () => {
    expect(operatorNameFrom(request({ 'x-operator-name': '%E8%8A%B1%00%0A%E5%AD%90' }))).toBe('花子');
    expect(operatorNameFrom(request({ 'x-operator-name': 'a'.repeat(500) }))).toHaveLength(100);
  });
});
