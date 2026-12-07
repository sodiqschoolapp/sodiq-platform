import { useTranslation } from 'react-i18next';
import { DarkModeIcon, DevicesIcon, LightModeIcon } from '@/components/icons';
import { Segmented } from '@/components/ui/segmented';
import { THEMES, useTheme } from '@/theme/theme';

/** The icon of each choice. */
const ICONS = { device: DevicesIcon, light: LightModeIcon, dark: DarkModeIcon } as const;

/**
 * docs/spec/12-ux-standards.md, Look and feel: "Light and dark themes". On
 * every page, before and after sign-in, beside the language chooser: light,
 * dark, or as the device prefers; the choice is kept in the browser (decided
 * by the owner, task 0.8b-3). Three choices: the segmented control of
 * docs/design-system.md (pull request #60, decision 7), in equal thirds with an icon and a short
 * word each, so it stays on one line at phone width (the owner, 7 December 2026, frame
 * "Theme A" of the design "Mobile fixes"); the full word stays the choice's name.
 */
export function ThemeSwitch() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();

  return (
    <Segmented
      label={t('theme.label')}
      options={THEMES.map((option) => ({
        value: option,
        label: t(`theme.${option}`),
        short: t(`theme.short.${option}`),
        icon: ICONS[option],
      }))}
      equal
      value={theme}
      onChange={setTheme}
    />
  );
}
