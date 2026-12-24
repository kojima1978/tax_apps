import { describe, expect, it } from 'vitest';
import { helpDocProblems } from '../shared/help-doc/helpDoc';
import { CASE_TABS } from './case-tabs';
import { HELP_SECTIONS } from './help-content';
import { PRINTS } from './prints';

describe('使い方の本文', () => {
  it('目次・見出し・表に崩れがない', () => expect(helpDocProblems(HELP_SECTIONS)).toEqual([]));
  it('すべての画面と印刷物を説明している', () => {
    const cells = HELP_SECTIONS.flatMap((section) => section.blocks).flatMap((block) => block.kind === 'table' ? block.rows.map((row) => row[0]) : []);
    expect(cells).toEqual(expect.arrayContaining([...CASE_TABS.map((entry) => entry.label), ...Object.values(PRINTS).map((entry) => entry.label)]));
  });
});
