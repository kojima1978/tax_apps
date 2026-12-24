import { describe, expect, it } from 'vitest';
import { determineHeirs } from './heirs';
import { hasExample, MESSAGE_MAX, messageExamples, toggleExample } from './message-examples';
import { computeReserve } from './reserve';
import { exampleCase } from './sample';
import { emptyCaseBody } from './schema';
import { worksheet } from './worksheet';

describe('付言事項の例文', () => {
  it('配偶者は続柄と名前で呼び、亡くなっているときは出さない', () => {
    const body = exampleCase();
    expect(messageExamples(body)[0]!.text).toContain('妻花子には');
    body.persons[0]!.deceased = true;
    expect(JSON.stringify(messageExamples(body))).not.toContain('花子');
    expect(messageExamples(body).map((example) => example.label)).not.toContain('残される配偶者のこと');
  });
  it('家族が空でも、埋め残しや専門家の確認が要る言葉を含まない', () => {
    for (const body of [emptyCaseBody(), exampleCase()]) {
      const examples = messageExamples(body);
      expect(new Set(examples.map((example) => example.label)).size).toBe(examples.length);
      for (const { text } of examples) expect(text).not.toMatch(/[〇○{}\n]|undefined|認知|廃除|後見人|信託|財団|海外|外国/);
    }
  });
  it('足しても外しても、自分で書いた文は残る', () => {
    const own = '自分で書いた文。';
    const added = toggleExample(own, '例文。');
    expect(added).toBe('自分で書いた文。\n例文。');
    expect(hasExample(added, '例文。')).toBe(true);
    expect(toggleExample(added, '例文。')).toBe(own);
    expect(toggleExample('', '例文。')).toBe('例文。');
  });
  it('上限を超えるときは足さない', () => {
    const full = 'あ'.repeat(MESSAGE_MAX);
    expect(toggleExample(full, '例文。')).toBe(full);
  });
  it('相談シートは、決めた内容にだけ付言を出す', () => {
    const body = exampleCase();
    body.provisions.message.text = 'ありがとう。';
    const reserve = computeReserve(body, determineHeirs(body), '2026-12-25');
    expect(worksheet(body, reserve, true).others.at(-1)!.options).toEqual(['ありがとう。']);
    expect(worksheet(body, reserve, false).others.at(-1)!.options).toEqual([]);
  });
});
