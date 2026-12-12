import { GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';

export function BrandMark({
  className,
  iconClassName,
}: {
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 via-indigo-500 to-violet-600 text-white shadow-[0_0_24px_-4px_rgba(99,102,241,0.7)] ring-1 ring-white/25 animate-gradient',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1 rounded-[1.15rem] border border-cyan-300/35 opacity-70"
      />
      <GraduationCap className={cn('relative z-10 size-6 drop-shadow', iconClassName)} />
    </span>
  );
}

export function BrandLogo({
  light = false,
  compact = false,
  subtitle = 'Hệ thống kiểm tra trực tuyến',
  className,
}: {
  light?: boolean;
  compact?: boolean;
  subtitle?: string;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <BrandMark className="size-11" iconClassName="size-6" />
      <div className="min-w-0">
        <p className={cn('text-lg font-bold leading-tight tracking-tight', light ? 'text-white' : 'text-slate-900 dark:text-slate-100')}>
          THT
          <span className="bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
            EDU
          </span>
          exam
        </p>
        {!compact ? (
          <p className={cn('truncate text-xs font-semibold', light ? 'text-indigo-200/75' : 'text-slate-500 dark:text-indigo-200/70')}>
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}
