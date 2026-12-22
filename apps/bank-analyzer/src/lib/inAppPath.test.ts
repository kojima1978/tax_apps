import { describe, expect, it } from 'vitest';
import { inAppPath } from './inAppPath';

const at = (href: string) => inAppPath(href, 'http://localhost', '/bank-analyzer/');

describe('inAppPath', () => {
  it('アプリ内のリンクはルーターのパスにする', () => {
    expect(at('http://localhost/bank-analyzer/cases/1?tab=all#top')).toBe('/cases/1?tab=all#top');
    expect(at('http://localhost/bank-analyzer/')).toBe('/');
    expect(at('http://localhost/bank-analyzer')).toBe('/');
  });
  it('ポータル・別アプリ・よそのサイト・blob は対象外', () => {
    expect(at('http://localhost/')).toBeNull();
    expect(at('http://localhost/bank-analyzer-old/cases/1')).toBeNull();
    expect(at('https://example.com/bank-analyzer/cases/1')).toBeNull();
    expect(at('mailto:a@example.com')).toBeNull();
  });
});
