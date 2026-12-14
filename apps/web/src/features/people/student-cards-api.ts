import {
  cardLinkSchema,
  cardLinksMadeSchema,
  cardQrCodesSchema,
  EXPORT_ROWS_LEFT_OUT_HEADER,
  studentCardLinkSchema,
  studentCardSchema,
  type CardQrRow,
} from '@sodiq/shared';
import { queryOptions } from '@tanstack/react-query';
import { zipSync } from 'fflate';
import { api, branchHeader } from '@/api/client';
import { answerOf, ApiFailure } from '@/api/failure';
import { fileNameOf, save } from '@/components/list/use-export';
import { dataUrlOf, PEOPLE_KEY } from './people-api';

/**
 * Student cards (docs/spec/04-people.md, Student cards; task 11.64): the card page without
 * sign-in, and the card links of the Super Admin and the Academic Vice Principal.
 */

/** The card page's read: no branch, no session. The key stays in this query's key only. */
export const studentCardQuery = (key: string) =>
  queryOptions({
    queryKey: ['student-card', key],
    queryFn: async () =>
      studentCardSchema.parse(
        await answerOf(api.GET('/api/student-cards/{key}', { params: { path: { key } } })),
      ),
    retry: false,
    // `04`: "a change of class, photo or exemption shows at the next opening"; nothing kept.
    gcTime: 0,
    staleTime: 0,
  });

/** The photo of the card, only through its key; `enabled` with a photo only. */
export const studentCardPhotoQuery = (key: string, hasPhoto: boolean) =>
  queryOptions({
    queryKey: ['student-card', key, 'photo'],
    queryFn: async () => {
      // The document calls the photo a binary string; with `parseAs: 'blob'` it is a Blob.
      const file: unknown = await answerOf(
        api.GET('/api/student-cards/{key}/photo', {
          params: { path: { key } },
          parseAs: 'blob',
        }),
      );
      if (!(file instanceof Blob)) throw new ApiFailure('no_answer');
      return dataUrlOf(file);
    },
    enabled: hasPhoto,
    retry: false,
    gcTime: 0,
  });

export const cardLinkKey = (id: string) => [...PEOPLE_KEY, 'card-link', id] as const;

/** A student's live card link, for the profile's Overview. */
export const studentCardLinkQuery = (branchId: string | null, id: string) =>
  queryOptions({
    queryKey: [...cardLinkKey(id), branchId],
    queryFn: async () =>
      studentCardLinkSchema.parse(
        await answerOf(
          api.GET('/api/people/students/{id}/card-link', {
            params: { header: branchHeader(), path: { id } },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

/** "Card links" for the ticked students. */
export const makeCardLinks = (studentIds: readonly string[]) =>
  answerOf(
    api.POST('/api/people/student-cards', {
      params: { header: branchHeader() },
      body: { studentIds: [...studentIds] },
    }),
  ).then((answer) => cardLinksMadeSchema.parse(answer));

export const replaceCardLink = (id: string, linkId: string) =>
  answerOf(
    api.POST('/api/people/students/{id}/card-link/replace', {
      params: { header: branchHeader(), path: { id } },
      body: { linkId },
    }),
  ).then((answer) => cardLinkSchema.parse(answer));

export const switchOffCardLink = (id: string, linkId: string) =>
  answerOf(
    api.POST('/api/people/students/{id}/card-link/switch-off', {
      params: { header: branchHeader(), path: { id } },
      body: { linkId },
    }),
  );

/** Characters a file system refuses in a name, and control characters. */
// eslint-disable-next-line no-control-regex -- control characters are refused in file names
const REFUSED = /[\u0000-\u001f\\/:*?"<>|]+/g;

/**
 * The PNG file names of the zip (`04`: "one PNG file per student named by class, surname and
 * name"): refused characters replaced, a repeated name numbered.
 */
export function qrFileNames(rows: readonly CardQrRow[]): string[] {
  const used = new Map<string, number>();
  return rows.map((row) => {
    const base =
      [row.className ?? '', row.lastName, row.firstName]
        .filter((part) => part !== '')
        .join(' ')
        .replace(REFUSED, '_')
        .trim()
        .slice(0, 120) || 'card';
    const seen = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), seen);
    return seen === 1 ? `${base}.png` : `${base} (${String(seen)}).png`;
  });
}

/** One zip of the PNG files, each drawn by `draw` from its row's link. */
export async function qrZip(
  rows: readonly CardQrRow[],
  draw: (url: string) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const names = qrFileNames(rows);
  const files: Record<string, Uint8Array> = {};
  for (const [index, row] of rows.entries()) {
    files[names[index] ?? `${String(index)}.png`] = await draw(row.url);
  }
  // PNG files are compressed already.
  return zipSync(files, { level: 0 });
}

/** The QR codes' rows of the ticked students (the download is logged by the server). */
export const cardQrCodes = (studentIds: readonly string[]) =>
  answerOf(
    api.POST('/api/people/student-cards/qr-codes', {
      params: { header: branchHeader() },
      body: { studentIds: [...studentIds] },
    }),
  ).then((answer) => cardQrCodesSchema.parse(answer));

/** The Excel list of the ticked students' links; answers how many were left out. */
export async function downloadCardList(studentIds: readonly string[]): Promise<number> {
  const result = await api.POST('/api/people/student-cards/list', {
    params: { header: branchHeader() },
    body: { studentIds: [...studentIds] },
    parseAs: 'blob',
  });
  const file: unknown = await answerOf(Promise.resolve(result));
  if (!(file instanceof Blob)) throw new ApiFailure('no_answer');
  save(file, fileNameOf(result.response.headers.get('Content-Disposition'), 'card-links.xlsx'));
  return Number(result.response.headers.get(EXPORT_ROWS_LEFT_OUT_HEADER) ?? '0');
}
