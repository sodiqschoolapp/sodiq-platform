/**
 * A student's short name at phone width ("A. Madina", `shortNames`), with the whole name for a
 * screen reader: the short one is hidden from it and the whole one hidden from the eye, since an
 * `aria-label` on a plain text is not read by every screen reader (found by the spec review of the
 * code of task 11.54). `name` is undefined where the short name is the whole one.
 */
export function ShortName({ shown, name }: { shown: string; name: string | undefined }) {
  if (name === undefined) return <>{shown}</>;
  return (
    <>
      <span aria-hidden="true" data-short-name="true">
        {shown}
      </span>
      <span className="sr-only">{name}</span>
    </>
  );
}
