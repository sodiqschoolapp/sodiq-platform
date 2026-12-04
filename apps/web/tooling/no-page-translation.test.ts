// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A browser's own translation of the page (Chrome's "Translate this page", Safari's Translate)
 * puts its own nodes in place of React's text, and React's next change of that text fails with
 * "Failed to execute 'removeChild' on 'Node'": the page breaks and needs a reload (Sentry
 * SODIQ-PRODUCTION-WEB-3 and WEB-8, November and December 2026). The platform speaks Uzbek,
 * Russian and English itself, so the page is never handed to a browser's translation.
 */
const html = readFileSync(path.join(import.meta.dirname, '../index.html'), 'utf8');

describe('the page and the browser’s own translation', () => {
  it('tells every browser not to translate the page', () => {
    const tag = /<html\b[^>]*>/.exec(html)?.[0] ?? '';
    expect(tag).toMatch(/\stranslate="no"/);
  });

  it('tells Google Translate not to offer it', () => {
    expect(html).toMatch(/<meta\s+name="google"\s+content="notranslate"\s*\/?>/);
  });
});
