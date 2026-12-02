import type { Locator } from '@playwright/test';

/**
 * Chooses the lesson slot of a soat in a select of the move or the exam form (task 11.41): the
 * options are "soat@start" ("3@10:40"), so the soat is chosen whatever its start.
 */
export async function soatOption(select: Locator, soat: number): Promise<void> {
  const option = select.locator(`option[value^="${String(soat)}@"]`).first();
  const value = await option.getAttribute('value');
  if (value === null) throw new Error(`No option for soat ${String(soat)}.`);
  await select.selectOption(value);
}
