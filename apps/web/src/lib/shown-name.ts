/**
 * The accessible name of a control that shows a shorter word than its full name (the theme's
 * "Qurilma", the home's "Sabab"): the full words where they hold the shown word, or else the shown
 * word first and the full words after it, so a person who says what they see reaches the control
 * (WCAG 2.1, 2.5.3 Label in Name; found by the spec review of the code of task 11.54: Russian
 * "Система" for "Как на устройстве").
 */
export function shownName(full: string, shown: string): string {
  return full.toLocaleLowerCase().includes(shown.toLocaleLowerCase()) ? full : `${shown} (${full})`;
}
