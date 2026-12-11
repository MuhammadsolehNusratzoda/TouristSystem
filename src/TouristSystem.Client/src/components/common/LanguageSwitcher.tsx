import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { LANGUAGES, type Language, type LanguageMeta } from '../../app/locale/types';
import tjFlag from '../../assets/flags/tj.svg';
import ruFlag from '../../assets/flags/ru.svg';
import usFlag from '../../assets/flags/us.svg';
import saFlag from '../../assets/flags/sa.svg';

const FLAGS: Record<LanguageMeta['flagCountry'], string> = { tj: tjFlag, ru: ruFlag, us: usFlag, sa: saFlag };

interface FlagProps {
  country: LanguageMeta['flagCountry'];
  /** Width in px; height keeps the 4:3 flag ratio. */
  size?: number;
  animated?: boolean;
}

/** A national flag drawn from SVG (emoji flags do not render on Windows) with a gentle waving animation. */
export function WavingFlag({ country, size = 22, animated = true }: FlagProps) {
  return (
    <span
      className={`flag-wave ${animated ? '' : 'flag-wave--still'}`}
      style={{ width: size, height: Math.round((size * 3) / 4) }}
      aria-hidden="true"
    >
      <img src={FLAGS[country]} alt="" draggable={false} />
    </span>
  );
}

interface LanguageSwitcherProps {
  /** 'dropdown' for headers, 'list' for mobile menus and sidebars. */
  variant?: 'dropdown' | 'list';
  /** Show the language name next to the flag on the closed dropdown button. */
  showLabel?: boolean;
  /** Which side the dropdown opens to (logical: end = right in LTR, left in RTL). */
  align?: 'start' | 'end';
  /** Open upwards (for menus at the bottom of a sidebar). */
  dropUp?: boolean;
  onChange?: (lang: Language) => void;
  className?: string;
}

/**
 * Language selector used everywhere (public navbar, admin and partner layouts).
 * Keyboard: Enter/Space/ArrowDown opens, arrows move, Enter selects, Escape closes.
 */
export default function LanguageSwitcher({
  variant = 'dropdown',
  showLabel = false,
  align = 'end',
  dropUp = false,
  onChange,
  className = '',
}: LanguageSwitcherProps) {
  const { t, lang, setLang, languageMeta } = useTranslation();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const choose = (code: Language) => {
    setLang(code);
    setOpen(false);
    onChange?.(code);
  };

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const openMenu = () => {
    setActiveIndex(Math.max(0, LANGUAGES.findIndex((l) => l.code === lang)));
    setOpen(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % LANGUAGES.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => (i - 1 + LANGUAGES.length) % LANGUAGES.length);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(LANGUAGES[activeIndex].code);
    }
  };

  if (variant === 'list') {
    return (
      <div role="radiogroup" aria-label={t('common.changeLanguage')} className={`grid grid-cols-2 gap-2 ${className}`}>
        {LANGUAGES.map((l) => {
          const selected = l.code === lang;
          return (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={selected}
              lang={l.htmlLang}
              onClick={() => choose(l.code)}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all ${
                selected
                  ? 'border-blue-500 bg-blue-600/10 text-blue-500 shadow-sm'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-blue-500/50 hover:text-slate-100'
              }`}
            >
              <WavingFlag country={l.flagCountry} size={22} animated={selected} />
              <span className="truncate">{l.nativeName}</span>
              {selected && <Check className="ms-auto h-4 w-4 shrink-0" />}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={onKeyDown}>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openMenu())}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${t('common.changeLanguage')}: ${languageMeta.nativeName}`}
        title={t('common.changeLanguage')}
        className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-slate-300 transition-colors hover:border-blue-500/50 hover:text-slate-100"
      >
        <WavingFlag country={languageMeta.flagCountry} size={22} />
        {showLabel ? (
          <span className="text-xs font-bold" lang={languageMeta.htmlLang}>{languageMeta.nativeName}</span>
        ) : (
          <span className="text-xs font-bold">{languageMeta.shortLabel}</span>
        )}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('common.changeLanguage')}
          className={`absolute z-[60] w-48 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-1.5 shadow-2xl ${
            align === 'end' ? 'end-0' : 'start-0'
          } ${dropUp ? 'bottom-full mb-2' : 'top-full mt-2'}`}
        >
          {LANGUAGES.map((l, index) => {
            const selected = l.code === lang;
            return (
              <li
                key={l.code}
                role="option"
                aria-selected={selected}
                lang={l.htmlLang}
                onClick={() => choose(l.code)}
                onMouseEnter={() => setActiveIndex(index)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  selected ? 'bg-blue-600/10 font-bold text-blue-500' : 'text-slate-300'
                } ${index === activeIndex && !selected ? 'bg-slate-800/70 text-slate-100' : ''}`}
              >
                <WavingFlag country={l.flagCountry} size={26} />
                <span className="flex-1">{l.nativeName}</span>
                {selected && <Check className="h-4 w-4 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
