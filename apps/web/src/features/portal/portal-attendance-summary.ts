import { attendanceSummaryKind, type PortalAttendanceSummary } from '@sodiq/shared';
import type { TFunction } from 'i18next';

/**
 * The summary line of the parent's Attendance page in words, as the digest writes it (task 11.46;
 * `10`, the digest: "Attended all 20 lessons on time", or "Attended 18 of 20 lessons"): the
 * sentence is chosen by `attendanceSummaryKind` of `packages/shared`, the digest's own choice, and
 * each text is held equal to `attendanceSummaryLine` by `portal-attendance-summary.test.ts`. A
 * count, nothing calculated. `null` when the week has no held platform lesson.
 */
export function attendanceSummaryText(
  t: TFunction,
  summary: PortalAttendanceSummary,
): string | null {
  const held = summary.marked + summary.unmarked;
  const lessons = summary.marked;
  switch (attendanceSummaryKind(summary)) {
    case 'no_lessons':
      return null;
    case 'not_entered':
      return t('portal.attendance.summary.notEntered', { count: held });
    case 'all_on_time':
      return lessons === 1
        ? t('portal.attendance.summary.allOnTimeSingle')
        : t('portal.attendance.summary.allOnTime', { count: lessons });
    case 'all_late':
      return lessons === 1
        ? t('portal.attendance.summary.allLateSingle')
        : t('portal.attendance.summary.allLate', { count: lessons, late: summary.late });
    case 'some':
      if (summary.attended === 0) {
        return lessons === 1
          ? t('portal.attendance.summary.noneSingle')
          : t('portal.attendance.summary.none', { count: lessons });
      }
      return t('portal.attendance.summary.some', { count: lessons, attended: summary.attended });
  }
}
