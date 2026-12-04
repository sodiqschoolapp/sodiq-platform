import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronRightIcon } from '@/components/icons';
import { RelatedPages } from '@/components/page-links';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SM, useMinWidth } from '@/lib/use-min-width';

export interface Breadcrumb {
  label: string;
  to: LinkProps['to'];
}

interface PageHeaderProps {
  title: string;
  /** The pages above this one, from the top; the page itself is not among them. */
  breadcrumbs?: Breadcrumb[];
  /**
   * The name of the page in the breadcrumbs when its title names a record (the journal: title
   * "5 Oxford · Ingliz tili", breadcrumb "Sinf jurnali", `07`, Opening a journal). The title by default.
   */
  current?: string;
  /**
   * A short fact after the title on the same line, in muted text (`docs/design-system.md`, Page:
   * "Monday, 12 October"; the teaching home's quarter line, task 11.45).
   */
  fact?: string;
  /**
   * A short line under the title, in muted text: the teaching home's quarter line under its date
   * (design D, owner 4 December 2026).
   */
  under?: string;
  /**
   * A title shown in the place of the page's name, which stays the heading for a screen reader:
   * the teaching home's date (design D, owner 4 December 2026), its heading still "Home".
   */
  shown?: string;
  /** The buttons of the page, for example "Add". */
  actions?: ReactNode;
  /**
   * The pages that belong with this one, as `PageLink`s: a row under the title (`RelatedPages`;
   * owner, 27 November 2026). A link the role does not see is given as `false`.
   */
  related?: ReactNode;
}

/**
 * The head of a page inside the layout (docs/spec/12-ux-standards.md,
 * Navigation: breadcrumbs on inner pages).
 */
export function PageHeader({
  title,
  breadcrumbs = [],
  current,
  fact,
  under,
  shown,
  actions,
  related,
}: PageHeaderProps) {
  const { t } = useTranslation();
  // At phone width a page's buttons and its related pages share one row under the title (owner,
  // 3 December 2026: an action alone at the right of its own line and the links on another were
  // "very bad"); from 640 px the buttons stay at the right of the title.
  const phone = !useMinWidth(SM);
  const oneRow = phone && actions !== undefined && related !== undefined;
  return (
    <header className="mb-6 grid gap-1">
      {breadcrumbs.length > 0 && (
        <nav aria-label={t('layout.breadcrumbs')}>
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {breadcrumbs.map((crumb) => (
              <li key={crumb.label} className="flex items-center gap-1">
                {/* Exact: a page above this one is never marked as the current page. */}
                <Link
                  to={crumb.to}
                  activeOptions={{ exact: true }}
                  className="font-semibold text-link underline-offset-4 hover:underline"
                >
                  {crumb.label}
                </Link>
                <ChevronRightIcon className="size-4" />
              </li>
            ))}
            <li aria-current="page">{current ?? title}</li>
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {/* Page title 28 / 34, 700, -0.01em (docs/design-system.md, Type). */}
        <h1
          className={
            shown === undefined
              ? 'text-[1.75rem]/[2.125rem] font-bold tracking-[-0.01em]'
              : 'sr-only'
          }
        >
          {title}
        </h1>
        {shown !== undefined && (
          <p
            className="text-[1.75rem]/[2.125rem] font-bold tracking-[-0.01em]"
            data-page-shown="true"
          >
            {shown}
          </p>
        )}
        {fact !== undefined && (
          <p className="text-muted-foreground" data-page-fact="true">
            {fact}
          </p>
        )}
        {actions !== undefined && !oneRow && (
          <div className="ml-auto flex items-center gap-2" data-page-actions="">
            {actions}
          </div>
        )}
      </div>
      {under !== undefined && (
        <p className="text-sm text-muted-foreground" data-page-under="true">
          {under}
        </p>
      )}
      {related !== undefined && (
        <RelatedPages>
          {related}
          {oneRow ? actions : null}
        </RelatedPages>
      )}
    </header>
  );
}
