'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

type ThemeToggleProps = {
  className?: string;
  /** `cosmic` dùng trên nền vũ trụ tối cố định (trang đăng nhập, sidebar giáo viên) để icon luôn nổi bật ở cả Light & Dark mode. */
  variant?: 'default' | 'cosmic';
};

/** Nút chuyển đổi giao diện sáng/tối (đặt ở header/banner để học sinh & giáo viên tránh xa form nhập). */
export function ThemeToggle({ className, variant = 'default' }: ThemeToggleProps) {
  const { resolved, toggle } = useTheme();

  const isDark = resolved === 'dark';
  const label = `Chuyển sang giao diện ${isDark ? 'sáng' : 'tối'}`;

  const variantClass =
    variant === 'cosmic'
      ? isDark
        ? 'border-indigo-300/30 bg-[#0d1438]/85 text-amber-300 shadow-[0_0_20px_-6px_rgba(99,102,241,0.55)] backdrop-blur-xl hover:border-cyan-300/50 hover:bg-[#172055] hover:text-amber-200'
        : 'border-indigo-300/35 bg-[#0d1438]/85 text-cyan-200 shadow-[0_0_20px_-6px_rgba(56,189,248,0.55)] backdrop-blur-xl hover:border-cyan-300/60 hover:bg-[#172055] hover:text-white'
      : isDark
        ? 'border-indigo-400/25 bg-[#0e1538] text-amber-300 hover:border-cyan-400/40 hover:bg-[#162052]'
        : 'border-indigo-200/80 bg-white/90 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-900';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-xl border transition',
        variantClass,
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
