import { dailyAttendance, type AttendanceCell } from '@sodiq/calc';
import type { AttendanceSummaryCounts } from '@sodiq/shared';

/**
 * A family's lesson mark as `dailyAttendance` of `packages/calc` takes it: 0 to 3 as stored, 4
 * and 5 (an exemption in force, worked out on read) exempt, nothing typed unmarked. One mapping
 * for the parents' digest and the portal's Attendance page (task 11.46), so the two never count
 * the same lessons differently.
 */
export function attendanceCellOf(mark: number | null): AttendanceCell {
  const exempt = mark === 4 || mark === 5;
  const kept = mark === 0 || mark === 1 || mark === 2 || mark === 3 ? mark : null;
  return { mark: exempt ? null : kept, exempt };
}

/**
 * The counts of an attendance summary (`10`, the digest's "Attended 18 of 20 lessons"), counted
 * by `dailyAttendance`; exempt lessons are never counted.
 */
export function attendanceCounts(cells: readonly AttendanceCell[]): AttendanceSummaryCounts {
  const figure = dailyAttendance(cells);
  return {
    marked: figure.marked,
    attended: figure.attended,
    late: cells.filter((cell) => !cell.exempt && cell.mark === 2).length,
    unmarked: figure.unmarked,
  };
}
