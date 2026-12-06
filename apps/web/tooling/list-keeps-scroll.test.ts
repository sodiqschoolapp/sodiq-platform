// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// The owner, 5 December 2026: a row opened in a list "opens not smoothly. It starts the
// page from top as if it is opening a new page". The router scrolls the window to the
// top on every change of the address, a change of the search alone included, unless the
// navigation says `resetScroll`. A list keeps its state in the address (a row opened, a
// search, a filter, an order, a view), so every page that hands a list `onSearchChange`
// says what each of its own changes of the address does with the scroll: `resetScroll`
// on every `navigate({ ..., replace })` it makes, the way a list changes its address.

const SRC = path.resolve(import.meta.dirname, '../src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return name.endsWith('.tsx') && !name.endsWith('.test.tsx') ? [full] : [];
  });
}

/** Whether the file draws a list that writes its state into the address. */
function handsSearchChange(file: ts.SourceFile): boolean {
  let found = false;
  const walk = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'onSearchChange') found = true;
    if (!found) ts.forEachChild(node, walk);
  };
  walk(file);
  return found;
}

/** Each `navigate({ ... })` that names `replace`, with whether it names `resetScroll`. */
function navigations(file: ts.SourceFile): { line: number; resetScroll: boolean }[] {
  const found: { line: number; resetScroll: boolean }[] = [];
  const walk = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(file) === 'navigate' &&
      node.arguments[0] !== undefined &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      const names = node.arguments[0].properties.map((property) => property.name?.getText(file));
      if (names.includes('replace')) {
        found.push({
          line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          resetScroll: names.includes('resetScroll'),
        });
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(file);
  return found;
}

/** Parts that hand on the `onSearchChange` of the page that draws them, which navigates. */
const HANDED_ON = new Map([
  ['features/classes/group-sets-list.tsx', 'features/classes/groups-page.tsx'],
  // Task 11.52: the Sabablar tab hands its address to Class attendance, which navigates.
  ['features/journal/class-attendance-reasons.tsx', 'features/journal/class-attendance-page.tsx'],
]);

const pages = sources(path.join(SRC, 'features'))
  .map((full) => ({
    name: path.relative(SRC, full),
    file: ts.createSourceFile(full, readFileSync(full, 'utf8'), ts.ScriptTarget.Latest, true),
  }))
  .filter(({ name, file }) => handsSearchChange(file) && !HANDED_ON.has(name));

describe('a list keeps the page where it is when its address changes', () => {
  it('finds the list pages', () => {
    // The walk must see the lists, or the check below passes over nothing.
    expect(pages.length).toBeGreaterThan(50);
    for (const page of HANDED_ON.values()) expect(pages.map(({ name }) => name)).toContain(page);
  });

  it.each(pages.map(({ name, file }) => [name, file] as const))(
    '%s says resetScroll on each change of the address',
    (_name, file) => {
      const calls = navigations(file);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.filter((call) => !call.resetScroll).map((call) => call.line)).toEqual([]);
    },
  );
});
