import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'emerald' | 'teal' | 'sky' | 'indigo' | 'violet' | 'amber' | 'rose' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/10 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/10 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-500/30',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/10 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/10 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/10 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/10 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
  rose: 'bg-rose-50 text-rose-700 ring-rose-600/10 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/10 dark:bg-slate-700 dark:text-slate-300 dark:ring-slate-600',
};

type BadgeProps = HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone };

/**
 * Nhãn nhỏ dạng "viên thuốc" (badge): tên môn, khối lớp, trạng thái...
 * Cỡ chữ tối thiểu 12px để đọc được trên điện thoại.
 */
export function Badge({ tone = 'slate', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide shadow-sm ring-1',
        TONE_CLASSES[tone],
        className,
      )}
      {...rest}
    />
  );
}
