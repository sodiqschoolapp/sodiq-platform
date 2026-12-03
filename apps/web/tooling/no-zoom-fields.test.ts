// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIELD, FIELD_FRAME } from '../src/components/ui/control';

/**
 * Task 11.46, item 2 (no zoom on an iPhone): iOS Safari zooms the page when a field whose text is
 * below 16 px takes the focus. Every field, select, text area and search box writes at 16 px
 * below 640 px, and the page's zoom is never switched off. The browser test of the sign-in and
 * the portal reads the computed size at 375 px (`e2e/phone-fields.spec.ts`).
 */
const css = readFileSync(path.join(import.meta.dirname, '../src/index.css'), 'utf8');
const html = readFileSync(path.join(import.meta.dirname, '../index.html'), 'utf8');

/** The CSS outside every `@layer` block, as written (layers are skipped bracket by bracket). */
function unlayered(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const layer = text.indexOf('@layer', index);
    if (layer === -1) {
      out += text.slice(index);
      break;
    }
    out += text.slice(index, layer);
    const open = text.indexOf('{', layer);
    const semicolon = text.indexOf(';', layer);
    if (semicolon !== -1 && semicolon < open) {
      index = semicolon + 1;
      continue;
    }
    let depth = 0;
    let at = open;
    for (; at < text.length; at++) {
      if (text[at] === '{') depth++;
      if (text[at] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    index = at + 1;
  }
  return out;
}

/** The body of the first `@media` block whose condition is `condition`. */
function mediaBlock(text: string, condition: string): string | null {
  const start = text.indexOf(`@media ${condition}`);
  if (start === -1) return null;
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '{') depth++;
    if (text[at] === '}') {
      depth--;
      if (depth === 0) return text.slice(open + 1, at);
    }
  }
  return null;
}

describe('no zoom on an iPhone (task 11.46, item 2)', () => {
  const block = mediaBlock(unlayered(css), '(width < 40rem)');

  it('sets every text field, select and text area to 16 px below 640 px, outside the layers', () => {
    expect(block).not.toBeNull();
    const rule = (block ?? '').replace(/\s+/g, ' ');
    expect(rule).toMatch(/^ ?input:not\(/);
    for (const kind of ['checkbox', 'radio', 'range', 'file', 'hidden']) {
      expect(rule).toContain(`[type='${kind}']`);
    }
    // A search box, a number box and the text inputs are not left out.
    for (const kind of ['search', 'text', 'number', 'password', 'email', 'tel']) {
      expect(rule).not.toContain(`[type='${kind}']`);
    }
    expect(rule).toMatch(/\bselect\b/);
    expect(rule).toMatch(/\btextarea\b/);
    expect(rule).toMatch(/font-size: 16px !important;/);
  });

  it('is the only font size below 16 px a field could lose: no other unlayered rule sets a field smaller', () => {
    const outside = unlayered(css).replace(block ?? '', '');
    expect(outside).not.toMatch(/(input|select|textarea)[^{}]*\{[^}]*font-size/);
  });

  // The rule overrides every size a field sets (a utility, a library theme, an inline style), so
  // a field keeps its own size from 640 px (14 px, or the lesson-mode score box's 18 px) and no
  // field class needs a phone size of its own.
  it('leaves out only a field marked larger, and every such field is above 16 px', () => {
    expect(block?.replace(/\s+/g, ' ')).toContain('[data-large-text]');
    const sources = readdirSync(path.join(import.meta.dirname, '../src'), { recursive: true })
      .filter((name): name is string => typeof name === 'string' && name.endsWith('.tsx'))
      .filter((name) => !name.endsWith('.test.tsx'));
    let marked = 0;
    for (const name of sources) {
      const text = readFileSync(path.join(import.meta.dirname, '../src', name), 'utf8');
      for (const match of text.matchAll(/data-large-text/g)) {
        marked += 1;
        // The class list of the same element names a size above 16 px.
        const after = text.slice(match.index, match.index + 400);
        expect(after, name).toMatch(/text-(lg|xl|2xl|3xl)/);
      }
    }
    expect(marked).toBeGreaterThan(0);
  });

  it('overrides any size a field sets: the fields of the design system keep 14 px from 640 px', () => {
    expect(FIELD_FRAME.split(/\s+/)).toContain('text-sm');
    expect(FIELD.split(/\s+/)).toContain('text-sm');
  });

  it('never switches the page zoom off', () => {
    const viewport = /<meta\s+name="viewport"\s+content="([^"]*)"/.exec(html)?.[1];
    expect(viewport).toBeDefined();
    expect(viewport).not.toMatch(/maximum-scale|user-scalable|minimum-scale/i);
  });
});
