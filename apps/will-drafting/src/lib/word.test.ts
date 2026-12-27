import { inflateRawSync } from 'node:zlib';
import { Packer, type Document } from 'docx';
import { describe, expect, it } from 'vitest';
import { buildChecks } from './checks';
import { seedTemplates } from './clause-templates';
import { composeWill } from './compose';
import { determineHeirs } from './heirs';
import { PRINT_KINDS, PRINTS, type PrintKind } from './prints';
import { buildProposal, PROPOSAL_KEYS, PROPOSALS, proposalTable } from './proposals';
import { computeReserve } from './reserve';
import { exampleCase, relative } from './sample';
import { checkSheetWord, optionLines, printWord, proposalWord, worksheetWord } from './word';
import { worksheet } from './worksheet';

const TODAY = '2026-12-25';

/** docx（zip）の中のファイルを読む */
async function partsOf(word: Document): Promise<Record<string, string>> {
  const zip = Buffer.from(await Packer.toBuffer(word));
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06'));
  const parts: Record<string, string> = {};
  for (let at = zip.readUInt32LE(end + 16), left = zip.readUInt16LE(end + 10); left > 0; left -= 1) {
    const [method, size, nameSize, extraSize, commentSize, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
    const data = zip.subarray(from, from + size);
    parts[zip.subarray(at + 46, at + 46 + nameSize).toString()] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    at += 46 + nameSize + extraSize + commentSize;
  }
  return parts;
}
const textOf = (xml: string) => xml.replace(/<[^>]+>/g, '');
const joined = (parts: Record<string, string>, name: RegExp) => Object.entries(parts).filter(([key]) => name.test(key)).map(([, xml]) => textOf(xml)).join('|');
const input = (kind: PrintKind, bodyPages: number | null = null) => {
  const body = exampleCase();
  const templates = seedTemplates();
  const heirs = determineHeirs(body);
  const reserve = computeReserve(body, heirs, TODAY);
  return { body, heirs, reserve, checks: buildChecks({ body, heirs, reserve, templates, today: TODAY }), composition: composeWill(body, templates, PRINTS[kind].style), today: TODAY, bodyPages };
};

describe('Word の書き出し', () => {
  it.each(PRINT_KINDS)('%s: 文案の全文が入り、段落の中に改行を残さない', async (kind) => {
    const data = input(kind);
    const xml = (await partsOf(printWord(kind, data)))['word/document.xml']!;
    if (kind === 'holograph' || kind === 'notarial') data.composition.clauses.forEach((clause) => [clause.text, ...clause.items.flat()].flatMap((text) => text.split('\n')).forEach((line) => expect(textOf(xml)).toContain(line)));
    expect(xml).not.toMatch(/<w:t[^>]*>[^<]*\n/);
  });
  it('検討資料には印を入れ、財産目録には入れない', async () => {
    const draft = await partsOf(printWord('holograph', input('holograph')));
    expect(textOf(draft['word/document.xml']!)).toContain('この紙に署名・押印しても、遺言書にはなりません');
    expect(joined(draft, /footer/)).toContain('作成日 令和8年12月25日');
    const inventory = await partsOf(printWord('inventory', input('inventory', 2)));
    expect(joined(inventory, /document|footer/)).not.toMatch(/検討資料|下書き|未確認/);
    expect(joined(inventory, /footer/)).toContain('3/3署名㊞');
  });
  it('分け方の比較は A4 横で、画面の表と同じ中身', async () => {
    const body = exampleCase();
    const heirs = determineHeirs(body);
    let count = 0;
    const table = proposalTable(body, PROPOSAL_KEYS.map((key) => buildProposal(key, body, heirs, TODAY, { personId: 'ichiro', basis: 'legal' }, () => `p${count++}`)));
    const xml = (await partsOf(proposalWord('ご提案', body, table, TODAY)))['word/document.xml']!;
    expect(xml).toMatch(/w:orient="landscape"/);
    expect(textOf(xml)).toContain('財産ごとの受取人・割合の比較');
    for (const group of table.assets.groups) for (const row of group.rows) {
      expect(textOf(xml)).toContain(row.label);
      for (const cell of row.cells) expect(textOf(xml)).toContain(cell.join('、'));
    }
    [...PROPOSAL_KEYS.map((key) => PROPOSALS[key].title), ...table.rows.flatMap((row) => [row.label, ...row.cells.flat()]), ...table.notes].forEach((text) => expect(textOf(xml)).toContain(text));
  });
});

describe('見出しの行がある表', () => {
  it('相談シートと確認の紙で、見出しが端から端まで通る', async () => {
    const body = exampleCase();
    const heirs = determineHeirs(body);
    const reserve = computeReserve(body, heirs, TODAY);
    const checks = buildChecks({ body, heirs, reserve, templates: seedTemplates(), today: TODAY });
    const sheet = (await partsOf(worksheetWord(body, worksheet(body, reserve, false), TODAY)))['word/document.xml'];
    expect(sheet).toContain('<w:gridSpan w:val="5"/>');
    expect(textOf(sheet)).toContain('不動産　1件');
    const check = (await partsOf(checkSheetWord(body, heirs, checks, TODAY)))['word/document.xml'];
    expect(check).toContain('<w:gridSpan w:val="4"/>');
    expect(textOf(check)).toContain('お聞きしたいこと');
  });
});

describe('選択肢の並べ方', () => {
  it('1行に収まらない選択肢は、途中で切らずに次の行へ送る', () => {
    expect(optionLines(['□ 甲野　花子', '□ 甲野　一郎', '□ 乙山　幸子'], 18)).toBe('□ 甲野　花子　　□ 甲野　一郎\n□ 乙山　幸子');
  });
  it('1つで幅を超える選択肢も、そのまま1行に置く', () => {
    expect(optionLines(['□ とても長い名前の法人', '□ 甲野'], 5)).toBe('□ とても長い名前の法人\n□ 甲野');
    expect(optionLines([], 5)).toBe('');
  });
});

describe('相続人が多い Word 資料', () => {
  it('書き込み用の候補を編集可能な2列にし、科目と列見出しを繰り返す', async () => {
    const body = exampleCase();
    for (let i = 0; i < 5; i++) body.persons.push(relative(`child-${i}`, 'child', `追加相続人${i}`));
    const reserve = computeReserve(body, determineHeirs(body), TODAY);
    const parts = await partsOf(worksheetWord(body, worksheet(body, reserve, false), TODAY));
    const xml = parts['word/document.xml']!;
    expect(xml).toContain('<w:gridSpan w:val="2"/>');
    expect(xml).toContain('<w:gridSpan w:val="6"/>');
    expect(xml.match(/<w:tblHeader/g)?.length).toBeGreaterThan(2);
    expect(textOf(xml)).toContain('追加相続人4');
    expect(parts['word/footer1.xml']).toContain('NUMPAGES');
    expect(xml).not.toContain('<w:drawing>');
  });
});
