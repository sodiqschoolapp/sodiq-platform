import {
  phoneText,
  RELATIVE_FIND_MIN_LETTERS,
  type RelativeMatch,
  type RelativeMatchChild,
} from '@sodiq/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '@/components/field';
import { FailureAlert } from '@/components/failure-alert';
import { Button } from '@/components/ui/button';
import { useView } from '@/features/access/use-view';
import { relativeFindQuery } from './people-api';

/** The pause after typing before the search asks (as Ctrl+K waits). */
const PAUSE_MS = 250;

/** The typed text once typing has paused. */
function useRested(typed: string): string {
  const [rested, setRested] = useState(typed.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRested(typed.trim());
    }, PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [typed]);
  return rested;
}

/** A child of a relative found: "Zarina, 7 Oxford, North branch" (decision 2: nothing more). */
export function childText(child: Omit<RelativeMatchChild, 'responsible'>, noClass: string): string {
  const klass = child.class === null ? noClass : `${String(child.class.grade)} ${child.class.name}`;
  return `${child.firstName}, ${klass}, ${child.branchName}`;
}

/** One relative found: the name, the full phone and each linked child. */
function MatchLines({ match }: { match: RelativeMatch }) {
  const { t } = useTranslation();
  return (
    <span className="grid gap-0.5 text-left">
      <span className="font-semibold">{match.fullName}</span>
      <span className="text-sm">
        {match.phone === null ? t('people.relatives.noPhone') : phoneText(match.phone)}
      </span>
      {match.children.length === 0 ? (
        <span className="text-sm text-muted-foreground">{t('people.relatives.noChildren')}</span>
      ) : (
        match.children.map((child, index) => (
          <span key={index} className="text-sm text-muted-foreground">
            {childText(child, t('people.relatives.noClass'))}
          </span>
        ))
      )}
    </span>
  );
}

/** What was typed, split for a new relative: digits go to the phone, words to the name. */
export interface Typed {
  fullName: string;
  phone: string;
}

export function typedParts(text: string): Typed {
  const trimmed = text.trim();
  return /^\+?[0-9\s()-]+$/.test(trimmed)
    ? { fullName: '', phone: trimmed }
    : { fullName: trimmed, phone: '' };
}

/**
 * The one search for relatives (task 11.32; `04`, Close relatives, Adding a
 * relative: "One search field finds an existing relative of the whole school,
 * by any words of the name (in Latin or Cyrillic letters) or by the phone
 * from 4 digits. Each result shows the name, the full phone, and each linked
 * child's first name, class and branch. Picking one links that relative to
 * the student ... Otherwise 'Create a new relative' takes what was typed").
 */
export function RelativeFinder({
  onPick,
  onCreate,
  exclude = [],
}: {
  onPick: (match: RelativeMatch) => void;
  onCreate: (typed: Typed) => void;
  /** Relatives already linked to the student: not offered again. */
  exclude?: readonly string[];
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const [typed, setTyped] = useState('');
  const rested = useRested(typed);
  const found = useQuery(relativeFindQuery(branchId, rested));
  const listId = useId();
  const asked = rested.length >= RELATIVE_FIND_MIN_LETTERS;
  // "Nothing found" only once the answer is for the text typed now (`.claude/rules/web.md`).
  const current = asked && rested === typed.trim() && found.data !== undefined;
  const items = (found.data?.items ?? []).filter((one) => !exclude.includes(one.id));
  return (
    <div className="grid gap-3">
      <Field
        label={t('people.relatives.find')}
        autoComplete="off"
        value={typed}
        aria-controls={listId}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
      />
      <div id={listId} aria-live="polite" className="grid gap-2">
        {found.isError && <FailureAlert error={found.error} />}
        {current && items.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('people.relatives.noneFound')}</p>
        )}
        {current &&
          items.map((match) => (
            <button
              key={match.id}
              type="button"
              className="rounded-lg border p-3 hover:bg-muted"
              aria-label={t('people.relatives.pick', { name: match.fullName })}
              onClick={() => {
                onPick(match);
              }}
            >
              <MatchLines match={match} />
            </button>
          ))}
        {current && found.data?.more === true && (
          <p className="text-sm text-muted-foreground">{t('people.relatives.moreFound')}</p>
        )}
      </div>
      <div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            onCreate(typedParts(typed));
          }}
        >
          {t('people.relatives.createNew')}
        </Button>
      </div>
    </div>
  );
}

/**
 * "Is this the same person?" (`04`, Adding a relative: "A new relative with
 * the name of an existing one is shown with the question ... and the existing
 * ones listed; it is not refused, because names repeat"): the relatives the
 * search finds by the typed name, each with "Link this one".
 */
export function SameNameQuestion({
  fullName,
  onLink,
  exclude = [],
}: {
  fullName: string;
  onLink: (match: RelativeMatch) => void;
  exclude?: readonly string[];
}) {
  const { t } = useTranslation();
  const { branchId } = useView();
  const rested = useRested(fullName);
  const found = useQuery(relativeFindQuery(branchId, rested));
  const items = (found.data?.items ?? []).filter((one) => !exclude.includes(one.id));
  if (rested.length < RELATIVE_FIND_MIN_LETTERS || items.length === 0) {
    return null;
  }
  return (
    <section role="status" className="grid gap-2 rounded-lg border p-3">
      <p className="font-semibold">{t('people.relatives.samePersonQuestion')}</p>
      {items.map((match) => (
        <div key={match.id} className="flex flex-wrap items-start justify-between gap-2">
          <MatchLines match={match} />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              onLink(match);
            }}
          >
            {t('people.relatives.linkThisOne')}
          </Button>
        </div>
      ))}
    </section>
  );
}

/**
 * The warning on the student create form (task 11.32, review correction 3;
 * `04`, Change responsible): the new student's responsible relative is the
 * relative found, so each child of that relative with another responsible
 * relative is named, from what the search shows. A warning only.
 */
export function FoundSplitWarning({ match }: { match: RelativeMatch }) {
  const { t } = useTranslation();
  const others = match.children.filter((child) => !child.responsible);
  if (others.length === 0) {
    return null;
  }
  const noClass = t('people.relatives.noClass');
  return (
    <p role="status" className="text-sm">
      {t('people.relatives.splitWarning', {
        names: others.map((child) => childText(child, noClass)).join('; '),
      })}
    </p>
  );
}

/** The same warning for the relative a typed phone found: read by the search of that phone. */
export function HolderSplitWarning({ holderId, phone }: { holderId: string; phone: string }) {
  const { branchId } = useView();
  const found = useQuery(relativeFindQuery(branchId, phone.replace(/[^0-9]/g, '')));
  const match = found.data?.items.find((one) => one.id === holderId);
  if (found.isError) {
    return <FailureAlert error={found.error} />;
  }
  return match === undefined ? null : <FoundSplitWarning match={match} />;
}
