/**
 * The same file for the same content: every entry of a zip (an `.xlsx`) given one fixed
 * modification time. ExcelJS stamps each entry with the moment of writing, in steps of two
 * seconds, so two files of the same rows written on either side of such a step had other bytes
 * and another SHA-256, and a test that uploads "the same file again" failed now and then
 * (CI on main, 28 November 2026). Only the time and date fields of the headers change; the
 * entries and their contents stay as written.
 */
export function withFixedZipTimes(zip: Buffer): Buffer {
  const out = Buffer.from(zip);
  const endAt = out.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endAt < 0) throw new Error('Not a zip: no end of the central directory.');
  const entries = out.readUInt16LE(endAt + 10);
  let at = out.readUInt32LE(endAt + 16);
  for (let entry = 0; entry < entries; entry += 1) {
    if (out.readUInt32LE(at) !== 0x02014b50) throw new Error('Not a zip: a broken central entry.');
    // 2026-09-01 00:00:00 in the MS-DOS format of zip headers: time, then date.
    out.writeUInt16LE(FIXED_TIME, at + 12);
    out.writeUInt16LE(FIXED_DATE, at + 14);
    const local = out.readUInt32LE(at + 42);
    if (out.readUInt32LE(local) !== 0x04034b50) throw new Error('Not a zip: a broken local entry.');
    out.writeUInt16LE(FIXED_TIME, local + 10);
    out.writeUInt16LE(FIXED_DATE, local + 12);
    at += 46 + out.readUInt16LE(at + 28) + out.readUInt16LE(at + 30) + out.readUInt16LE(at + 32);
  }
  return out;
}

const FIXED_TIME = 0;
const FIXED_DATE = ((2026 - 1980) << 9) | (9 << 5) | 1;
