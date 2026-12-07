import { cn } from 'cn';
import { useId } from 'react';
import { CheckIcon, type IconProps } from '@/components/icons';
import { shownName } from '@/lib/shown-name';
import { QUICK } from './control';

interface SegmentedProps<Value extends string> {
  /** The name of the group, read with it. */
  label: string;
  options: readonly {
    value: Value;
    label: string;
    /** A shorter word shown in place of the label; the label stays the choice's name. */
    short?: string;
    icon?: (props: IconProps) => React.JSX.Element;
  }[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string;
  /**
   * The choices in equal parts of the whole width, each with its icon and its short word, on one
   * line (the theme in "More", the owner, 7 December 2026: "Qurilma boʻyicha" wrapped the track
   * onto two lines). The chosen part is white and bold, its icon in place of the check mark.
   */
  equal?: boolean;
}

/**
 * docs/design-system.md, Fields and switches: a choice of two to four values
 * as a segmented control. An `--accent` track with 4 px padding; the chosen
 * item white (the card) with the normal text and a check mark, so the choice
 * is not shown by colour alone; the others in muted text; 32 high, 44 at
 * phone width; inner corners 6. Native radio buttons underneath, so the
 * arrows move the choice and a screen reader hears a radio group.
 */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
  equal = false,
}: SegmentedProps<Value>) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      // Wraps where its choices do not fit (the tabs of a record in a side
      // panel) rather than reaching past the panel (task 2.7c-1).
      className={cn(
        equal
          ? 'grid w-full auto-cols-fr grid-flow-col gap-1 rounded-lg bg-accent p-1'
          : 'inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-accent p-1',
        className,
      )}
    >
      {options.map((option) => (
        <label key={option.value} className={cn('relative', equal && 'min-w-0')}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            className="peer sr-only"
            aria-label={
              option.short === undefined ? undefined : shownName(option.label, option.short)
            }
            onChange={() => {
              onChange(option.value);
            }}
          />
          <span
            className={cn(
              'flex h-8 cursor-pointer items-center gap-1 rounded-sm px-3 text-sm font-medium whitespace-nowrap text-muted-foreground max-sm:h-11',
              equal && 'min-w-0 justify-center gap-1.5 px-1.5',
              'peer-checked:bg-card peer-checked:font-semibold peer-checked:text-foreground',
              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
              QUICK,
            )}
          >
            {option.icon !== undefined ? (
              <option.icon className="size-4 shrink-0" />
            ) : (
              option.value === value && <CheckIcon className="size-4" />
            )}
            <span className={equal ? 'truncate' : undefined}>{option.short ?? option.label}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
