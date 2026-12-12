import Link from 'next/link';
import { Home, Orbit } from 'lucide-react';

/**
 * not-found.tsx: trang hiện khi người dùng gõ một địa chỉ không tồn tại (lỗi 404).
 * Đây là trang tĩnh (không cần 'use client').
 */
export default function NotFound() {
  return (
    <main className="cosmic-page-bg relative flex min-h-screen items-center justify-center overflow-hidden p-6 font-sans">
      <div
        aria-hidden="true"
        className="cosmic-starfield pointer-events-none absolute inset-0 opacity-70"
      />
      <div className="cosmic-glass relative z-10 w-full max-w-md rounded-3xl border border-indigo-200/70 p-8 text-center dark:border-indigo-400/25">
        <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-violet-500/20 text-indigo-600 ring-1 ring-indigo-400/30 dark:text-cyan-300">
          <Orbit className="size-8 animate-orbit-slow" aria-hidden="true" />
        </span>
        <p className="mt-5 bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-500 bg-clip-text text-5xl font-extrabold tracking-tight text-transparent">
          404
        </p>
        <h1 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">Lạc khỏi quỹ đạo</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-indigo-200/75">
          Trang bạn tìm không tồn tại trong không gian này hoặc đã được di chuyển. Hãy quay về trạm chính để tiếp tục.
        </p>
        <Link
          href="/"
          className="btn-sheen mt-6 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition hover:-translate-y-0.5"
        >
          <Home className="size-4" aria-hidden="true" />
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}
