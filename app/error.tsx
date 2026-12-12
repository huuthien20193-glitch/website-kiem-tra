'use client';

import { useEffect } from 'react';
import { CircleAlert, RotateCcw } from 'lucide-react';

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    typeof error === 'object' && error !== null && 'digest' in error
      ? String((error as { digest?: unknown }).digest ?? '')
      : '';

  return (
    <main className="cosmic-page-bg relative flex min-h-screen items-center justify-center overflow-hidden p-6 font-sans">
      <div aria-hidden="true" className="cosmic-starfield pointer-events-none absolute inset-0 opacity-70" />
      <div className="cosmic-glass relative z-10 w-full max-w-md rounded-3xl border border-rose-200/80 p-8 text-center dark:border-rose-400/30">
        <span className="mx-auto flex size-15 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 ring-1 ring-rose-400/30 dark:text-rose-300">
          <CircleAlert className="size-7" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">Tín hiệu bị gián đoạn</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-indigo-200/75">
          Hệ thống gặp sự cố khi hiển thị trang này. Bạn có thể thử tải lại — bài làm nháp trên thiết bị vẫn được giữ
          nguyên.
        </p>
        {digest ? (
          <p className="mt-3 rounded-xl bg-slate-100/80 px-3 py-2 font-mono text-xs text-slate-600 dark:bg-white/5 dark:text-indigo-200/70">
            Mã lỗi: {digest}
          </p>
        ) : null}
        <button
          type="button"
          onClick={retry}
          className="btn-sheen mt-6 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition hover:-translate-y-0.5"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Thử lại
        </button>
      </div>
    </main>
  );
}
