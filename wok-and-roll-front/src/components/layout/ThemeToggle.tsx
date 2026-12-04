import { useI18n } from '../../i18n';
import { setTheme, useTheme } from '../../theme';
import { Icon } from '../common/Icon';

/**
 * The dark theme on and off: a round button in the header, or a row of the mobile menu
 * (variant "menu"), where the header of a phone has no room. A toggle button: aria-pressed says
 * whether the dark theme is on.
 */
export function ThemeToggle({ variant = 'header' }: { variant?: 'header' | 'menu' }) {
  const { t } = useI18n();
  const dark = useTheme() === 'dark';
  const icon = <Icon name={dark ? 'sun' : 'moon'} />;

  return (
    <button
      type="button"
      className={variant === 'menu' ? 'main-nav__link theme-toggle--menu' : 'theme-toggle'}
      aria-pressed={dark}
      aria-label={variant === 'menu' ? undefined : t('nav.darkTheme')}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {icon}
      {variant === 'menu' && <span>{t('nav.darkTheme')}</span>}
    </button>
  );
}
