/**
 * The passwords `GeneratedPassword` draws inside a part, as copying them gives them: the
 * text of each, one word (owner, 28 November 2026).
 */
export function generatedPasswordsIn(root: ParentNode): string[] {
  return Array.from(
    root.querySelectorAll('[data-generated-password]'),
    (element) => element.textContent ?? '',
  );
}
