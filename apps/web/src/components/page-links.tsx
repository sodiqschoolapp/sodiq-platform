import { createLink } from '@tanstack/react-router';
import { cn } from 'cn';
import {
  Children,
  Fragment,
  isValidElement,
  useRef,
  type AnchorHTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, type IconProps } from '@/components/icons';
import { useScrollRow } from '@/components/scroll-row';
import { buttonVariants } from '@/components/ui/button';
import { PANEL } from '@/components/ui/control';

/** An icon of `components/icons.tsx`. */
export type PageIcon = (props: IconProps) => React.JSX.Element;

interface PageLinkAnchorProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** What the page is: the icon before the word (`menu_book` for a journal). */
  icon: PageIcon;
  /** A link of a menu page: the width of its column, the word at the left, the chevron at the right. */
  wide?: boolean;
  ref?: Ref<HTMLAnchorElement>;
}

function PageLinkAnchor({
  icon: Icon,
  wide = false,
  className,
  children,
  ...props
}: PageLinkAnchorProps) {
  return (
    <a
      data-page-link=""
      className={cn(
        buttonVariants({ variant: 'secondary' }),
        // As wide as its word in a grid of a panel, not the width of the column; never wider
        // than the room it has: at phone width a long word (Russian, in a side panel) wraps
        // inside the button, at least 44 high, rather than reach past the window.
        'max-w-full justify-self-start max-sm:h-auto max-sm:min-h-11 max-sm:py-2.5 max-sm:text-left max-sm:whitespace-normal',
        // A long word of a menu page wraps inside its button rather than out of it.
        wide && 'h-auto min-h-10 w-full justify-start py-2 text-left whitespace-normal',
        className,
      )}
      {...props}
    >
      <Icon />
      {children}
      {/* "Goes to another page": the chevron after the word, quieter than the word. */}
      <ChevronRightIcon data-chevron="" className="-mr-1 ml-auto text-muted-foreground" />
    </a>
  );
}

/**
 * A link to another page of the app that stands alone, not inside a sentence, a table cell, a
 * breadcrumb or a record's name (owner, 27 November 2026: "users didn't even know these lead to
 * separate pages"; docs/design-system.md, This app, Links to other pages): the secondary button,
 * a fill, with the icon of the page before its word and a chevron after it. It takes every
 * property of the router's `Link`.
 */
export const PageLink = createLink(PageLinkAnchor);

/**
 * The links that are drawn, each in its own item: a `false` or `null` of a link the role does
 * not see is not one, and the links of a fragment are counted one by one.
 */
function shown(children: ReactNode, prefix = ''): Array<{ key: string; node: ReactNode }> {
  return Children.toArray(children).flatMap((node, index) => {
    const key = `${prefix}${isValidElement(node) && node.key !== null ? node.key : String(index)}`;
    if (isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment) {
      return shown(node.props.children, `${key}/`);
    }
    return [{ key, node }];
  });
}

/**
 * The pages that belong with this one, under its title (`PageHeader`'s `related`): a named
 * navigation region of `PageLink`s of one size. From 640 px the row wraps; at phone width it is
 * one row that scrolls sideways, with a faded edge where it is cut (as the tabs of People), so
 * the links take no more than one row above the work. Nothing is drawn when the role sees none.
 */
export function RelatedPages({ label, children }: { label?: string; children: ReactNode }) {
  const { t } = useTranslation();
  const row = useRef<HTMLElement>(null);
  useScrollRow(row);
  const links = shown(children);
  if (links.length === 0) {
    return null;
  }
  return (
    // The padding keeps the focus ring (2 px out, 2 px wide) inside the box that scrolls.
    <nav
      ref={row}
      aria-label={label ?? t('layout.relatedPages')}
      className="scroll-row -mx-1 -mb-1 mt-1 p-1"
      data-related-pages=""
    >
      <ul className="flex gap-2 max-sm:w-max sm:flex-wrap">
        {links.map((link) => (
          <li key={link.key} className="shrink-0">
            {link.node}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The links of a menu page (`.claude/rules/web.md`: "A menu page is a title and its links"):
 * `PageLink`s with `wide`, in one panel, two columns from 640 px.
 */
export function PageMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className={cn(PANEL, 'grid max-w-3xl gap-2 sm:grid-cols-2')}>
      {shown(children).map((link) => (
        <li key={link.key} className="flex">
          {link.node}
        </li>
      ))}
    </ul>
  );
}
