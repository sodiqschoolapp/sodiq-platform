import {
  studentCommentsClassSchema,
  studentCommentsSchema,
  studentNoteSchema,
  type StudentNote,
  type StudentNoteEdit,
  type StudentNoteRecord,
} from '@sodiq/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, branchHeader } from '@/api/client';
import { answerOf } from '@/api/failure';
import { PEOPLE_KEY } from './people-api';

/**
 * The comments on a student and the notes not tied to a lesson (task 11.53; `04`, Comments tab
 * and the Student comments page, Notes on a student). The server decides who reads which student
 * and who may write, edit, archive and restore.
 */

// A root of its own, the branch after it, so that a write reads again every list of comments.
const COMMENTS_KEY = [...PEOPLE_KEY, 'studentComments'] as const;

const commentsKey = (branchId?: string | null) =>
  branchId === undefined ? [...COMMENTS_KEY] : [...COMMENTS_KEY, branchId];

/** The Comments tab of a student: the notes and the journals' comments. */
export const studentCommentsQuery = (branchId: string | null, id: string) =>
  queryOptions({
    queryKey: [...commentsKey(branchId), 'student', id],
    queryFn: async () =>
      studentCommentsSchema.parse(
        await answerOf(
          api.GET('/api/people/students/{id}/comments', {
            params: { header: branchHeader(), path: { id } },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

/** The Student comments page: the reader's classes and one class's students with their counts. */
export const studentCommentsClassQuery = (branchId: string | null, classId: string | undefined) =>
  queryOptions({
    queryKey: [...commentsKey(branchId), 'class', classId ?? null],
    queryFn: async () =>
      studentCommentsClassSchema.parse(
        await answerOf(
          api.GET('/api/people/student-comments', {
            params: {
              header: branchHeader(),
              query: classId === undefined ? {} : { classId },
            },
          }),
        ),
      ),
    enabled: branchId !== null,
  });

/** A write changes the tab of the student and the counts of the page. */
export const invalidateStudentComments = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: commentsKey() });

export async function createNote(studentId: string, body: StudentNoteRecord): Promise<StudentNote> {
  return studentNoteSchema.parse(
    await answerOf(
      api.POST('/api/people/students/{id}/notes', {
        params: { header: branchHeader(), path: { id: studentId } },
        body,
      }),
    ),
  );
}

export async function editNote(
  studentId: string,
  noteId: string,
  body: StudentNoteEdit,
): Promise<StudentNote> {
  return studentNoteSchema.parse(
    await answerOf(
      api.POST('/api/people/students/{id}/notes/{noteId}', {
        params: { header: branchHeader(), path: { id: studentId, noteId } },
        body,
      }),
    ),
  );
}

/** Archives (`archive: true`) or restores a note, naming the version read. */
export async function archiveNote(
  studentId: string,
  noteId: string,
  version: number,
  archive: boolean,
): Promise<StudentNote> {
  const params = { header: branchHeader(), path: { id: studentId, noteId } };
  return studentNoteSchema.parse(
    await answerOf(
      archive
        ? api.POST('/api/people/students/{id}/notes/{noteId}/archive', {
            params,
            body: { version },
          })
        : api.POST('/api/people/students/{id}/notes/{noteId}/restore', {
            params,
            body: { version },
          }),
    ),
  );
}
