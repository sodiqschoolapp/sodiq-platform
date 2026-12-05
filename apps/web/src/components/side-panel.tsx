import { CloseIcon } from '@/components/icons';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { SECTION_TITLE } from '@/components/ui/control';

interface SidePanelProps {
  title: string;
  /** Which record is open: the heading takes the focus when it changes. */
  recordKey: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Where a record's actions go: the header of its side panel, under the title, so they are in
 * view without scrolling (docs/design-system.md, Layout shell, Lists; owner, 17 November 2026).
 * `null` outside a panel, or before the header is drawn.
 */
const ActionsSlot = createContext<HTMLElement | null>(null);

export function usePanelActionsSlot(): HTMLElement | null {
  return useContext(ActionsSlot);
}

/** A field a person types or chooses in: Escape there belongs to the field. */
const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement;

/**
 * A record opened beside its list, without leaving the list
 * (docs/spec/12-ux-standards.md, Lists). Beside the list on a wide screen; on
 * a narrow one the list makes room for it (the list hides itself, so nothing
 * that cannot be seen takes the focus). Escape closes it, and in one of its
 * fields first leaves the field for the heading; the heading takes
 * the focus when it opens, so a keyboard and a screen reader are where the
 * record is.
 */
export function SidePanel({ title, recordKey, onClose, children }: SidePanelProps) {
  const { t } = useTranslation();
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  // Once per record: a title that changes under an open record (its name was
  // edited and saved) does not take the focus out of the field.
  useEffect(() => {
    heading.current?.focus();
  }, [recordKey]);

  // The newest function, so the listener is set once.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // A menu or a dialog that is open takes its own Escape, and so does a
      // field outside the panel: Escape in the search box clears the search.
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return;
      }
      // Escape in a menu (the record's "More") closes the menu only: the menu does not mark the
      // key as handled, and the panel closed with it (found by the browser tests, 18 November 2026).
      if (event.target instanceof Element && event.target.closest('[role="menu"]') !== null) {
        return;
      }
      const outside =
        event.target instanceof Node && panel.current?.contains(event.target) !== true;
      if (isField(event.target)) {
        // Escape in a field of the panel leaves the field for the panel's heading, and a second
        // Escape closes the panel: one Escape while typing closed the whole record (design
        // review of 17 November 2026, R3; owner, 17 November 2026).
        if (!outside) {
          heading.current?.focus();
        }
        return;
      }
      close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <aside
      ref={panel}
      data-slot="side-panel"
      aria-label={title}
      // A white panel on the canvas with a 1 px left border in --border
      // (docs/design-system.md, Patterns, Lists), padding 24. Beside the list (from 1024 px) it
      // stays in view under the top bar (64) and the page's padding (32) while the list scrolls,
      // and scrolls in itself when it is taller than the window: a row opened far down the list
      // opens its record where the person is looking (the owner, 5 December 2026).
      className="w-full min-w-0 rounded-xl border-l bg-card p-6 lg:sticky lg:top-24 lg:max-h-[calc(100svh-8rem)] lg:w-96 lg:shrink-0 lg:overflow-y-auto"
    >
      <div className="mb-3 flex items-start gap-2">
        <h2
          ref={heading}
          tabIndex={-1}
          className={`min-w-0 flex-1 break-words outline-none ${SECTION_TITLE}`}
        >
          {title}
        </h2>
        <Button variant="ghost" size="icon" aria-label={t('list.closePanel')} onClick={onClose}>
          <CloseIcon aria-hidden />
        </Button>
      </div>
      <div ref={setSlot} data-slot="panel-header-actions" className="empty:hidden mb-4" />
      <ActionsSlot.Provider value={slot}>{children}</ActionsSlot.Provider>
    </aside>
  );
}
