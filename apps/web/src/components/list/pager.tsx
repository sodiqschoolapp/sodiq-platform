import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';

/**
 * The page sizes a person may choose. A list starts on 100: its first page holds the rows the list
 * drew before pages came; "All" puts every row on one page (owner, 4 December 2026).
 */
export const PAGE_SIZES = [25, 50, 100, 'all'] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE = 100 satisfies PageSize;

const pageSizeKey = (listId: string): string => `sodiq.list.${listId}.pageSize`;

/** The page size chosen for a list, kept in the browser like its columns. */
export function readPageSize(listId: string): PageSize {
  try {
    const stored = window.localStorage.getItem(pageSizeKey(listId));
    return PAGE_SIZES.find((size) => String(size) === stored) ?? DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

export function storePageSize(listId: string, size: PageSize): void {
  try {
    window.localStorage.setItem(pageSizeKey(listId), String(size));
  } catch {
    // A browser that refuses storage keeps the choice for the visit.
  }
}

/**
 * The page numbers shown: the first, the last, and the pages around the one shown; `null` stands
 * for the pages left out between them ("…"). Never more than seven places.
 */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  return [
    1,
    ...(from > 2 ? [null] : []),
    ...Array.from({ length: to - from + 1 }, (_, index) => from + index),
    ...(to < pages - 1 ? [null] : []),
    pages,
  ];
}

/**
 * The foot of a list (owner, 4 December 2026, in place of "Show more": "find a professional
 * solution that is commonly used"): which rows are shown of how many, the rows per page, and the
 * pages with Previous and Next. Below 640 px only the page shown stands between the arrows.
 */
export function Pager({
  page,
  pages,
  size,
  range,
  onPage,
  onSize,
}: {
  /** The page shown, from 1. */
  page: number;
  pages: number;
  size: PageSize;
  /** "1–50 of 663", read out as the search narrows the list. */
  range: string;
  onPage: (page: number) => void;
  onSize: (size: PageSize) => void;
}) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const sizeId = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-pager="">
      <p aria-live="polite" className="text-sm text-muted-foreground" data-pager-range="">
        {range}
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <label htmlFor={sizeId}>{t('list.pageSize')}</label>
          <Select
            id={sizeId}
            className="w-auto"
            value={String(size)}
            onChange={(event) => {
              const chosen = PAGE_SIZES.find((one) => String(one) === event.target.value);
              if (chosen !== undefined) onSize(chosen);
            }}
          >
            {PAGE_SIZES.map((one) => (
              <option key={one} value={one}>
                {one === 'all' ? t('list.allRows') : number.format(one)}
              </option>
            ))}
          </Select>
        </div>
        {pages > 1 && (
          <nav aria-label={t('list.pages')} className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('list.previousPage')}
              disabled={page <= 1}
              onClick={() => {
                onPage(page - 1);
              }}
            >
              <ChevronLeftIcon />
            </Button>
            {pageNumbers(page, pages).map((one, index) =>
              one === null ? (
                <span
                  // Two gaps at most: before and after the pages around the one shown.
                  key={`gap-${String(index)}`}
                  aria-hidden="true"
                  className="w-6 text-center text-muted-foreground max-sm:hidden"
                >
                  …
                </span>
              ) : (
                <Button
                  key={one}
                  variant={one === page ? 'secondary' : 'ghost'}
                  size="icon"
                  className={cn('w-auto min-w-10 px-2', one !== page && 'max-sm:hidden')}
                  aria-label={t('list.page', { n: number.format(one) })}
                  aria-current={one === page ? 'page' : undefined}
                  onClick={() => {
                    if (one !== page) onPage(one);
                  }}
                >
                  {number.format(one)}
                </Button>
              ),
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('list.nextPage')}
              disabled={page >= pages}
              onClick={() => {
                onPage(page + 1);
              }}
            >
              <ChevronRightIcon />
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}
