import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withFixedZipTimes } from './fixed-zip-times.js';

/** A workbook of one cell written at `moment`, its own dates fixed as the kits fix them. */
async function writtenAt(moment: string): Promise<Buffer> {
  vi.setSystemTime(new Date(moment));
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Sheet').getCell('A1').value = 'Essay';
  workbook.created = new Date('2026-09-01T00:00:00Z');
  workbook.modified = new Date('2026-09-01T00:00:00Z');
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

describe('the same file for the same content', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the same bytes to files of the same rows written seconds apart, and they still open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const first = await writtenAt('2026-10-10T09:00:00Z');
    const second = await writtenAt('2026-10-10T09:00:02Z');
    // Without the fix the two differ: the entries carry the moment of writing.
    expect(sha(first)).not.toBe(sha(second));
    expect(sha(withFixedZipTimes(first))).toBe(sha(withFixedZipTimes(second)));

    const read = new ExcelJS.Workbook();
    await read.xlsx.load(withFixedZipTimes(second) as unknown as ExcelJS.Buffer);
    expect(read.getWorksheet('Sheet')?.getCell('A1').value).toBe('Essay');
  });

  it('refuses bytes that are not a zip', () => {
    expect(() => withFixedZipTimes(Buffer.from('not a zip'))).toThrow('Not a zip');
  });
});
