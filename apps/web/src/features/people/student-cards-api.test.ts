import type { CardQrRow } from '@sodiq/shared';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { qrFileNames, qrZip } from './student-cards-api';

const row = (fields: Partial<CardQrRow>): CardQrRow => ({
  studentId: '0199f000-0000-7000-8000-000000000001',
  className: '9 Oxford',
  lastName: 'Rahimova',
  firstName: 'Malika',
  url: 'https://app-test.example/card/Ab3dEf6hIj9kLm2nOp5qRs',
  ...fields,
});

// Task 11.64: docs/spec/04-people.md, Downloads: "the QR codes as images, one PNG file per
// student named by class, surname and name, in one zip file".
describe('the QR codes zip', () => {
  it('names each file by class, surname and name, cleans refused characters and numbers repeats', () => {
    expect(
      qrFileNames([
        row({}),
        row({ lastName: 'Rahimova' }),
        row({ className: null, lastName: 'Ali/Vali', firstName: 'Oʻtkir:' }),
      ]),
    ).toEqual([
      '9 Oxford Rahimova Malika.png',
      '9 Oxford Rahimova Malika (2).png',
      'Ali_Vali Oʻtkir_.png',
    ]);
  });

  it('puts one file per row into the zip, each drawn from its link', async () => {
    const rows = [row({}), row({ lastName: 'Saidova', url: 'https://app-test.example/card/Zz' })];
    const zip = await qrZip(rows, (url) => Promise.resolve(new TextEncoder().encode(url)));
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual([
      '9 Oxford Rahimova Malika.png',
      '9 Oxford Saidova Malika.png',
    ]);
    expect(strFromU8(files['9 Oxford Saidova Malika.png'] ?? new Uint8Array())).toBe(
      'https://app-test.example/card/Zz',
    );
  });
});
