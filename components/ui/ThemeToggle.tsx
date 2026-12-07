'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

type ThemeToggleProps = {
  className?: string;
};

/** Nút chuyển đổi giao diện sáng/tối (đặt ở header/banner để học sinh & giáo viên tránh xa form nhập). */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolved, toggle } = useTheme();

  const isDark = resolved === 'dark';
  const label = `Chuyển sang giao diện ${isDark ? 'sáng' : 'tối'}`;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-xl border transition',
        isDark
          ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-800',
        className,
      )}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

/** Chọn trực tiếp 1 trong 2 giao diện — dùng trong Settings nếu có. */
export function ThemeSelector({ className }: ThemeSelectorProps) {
  const { theme, setTheme } = useTheme();
  return (
    <div className={cn('inline-flex gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1', className)}>
      {(['light', 'dark'] as const).map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => setTheme(option)}
          aria-pressed={theme === option}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition',
            theme === option
              ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200'
              : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {option === 'light' ? 'Sáng' : 'Tối'}
        </button>
      ))}
    </div>
  );
}

type ThemeSelectorProps = { className?: string };
