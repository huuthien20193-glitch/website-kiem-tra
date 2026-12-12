'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  Orbit,
  Rocket,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  User,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/Brand';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { GalaxyBackground } from '@/components/ui/GalaxyBackground';
import { useToast } from '@/components/ui/FeedbackProvider';
import { setStudentSession, setTeacherSession } from '@/lib/storage';

export default function LoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [role, setRole] = useState<'TEACHER' | 'STUDENT'>('TEACHER');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleTeacherLogin = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);

    setTimeout(() => {
      setLoading(false);
      if (username.trim() === 'thien20193' && password === 'thien123') {
        setTeacherSession(username.trim());
        toast.success('Đăng nhập thành công', 'Chào mừng thầy quay lại trạm điều khiển giáo viên.');
        router.push('/teacher/dashboard');
      } else {
        setError('Sai tên đăng nhập hoặc mật khẩu giáo viên. Vui lòng kiểm tra lại.');
      }
    }, 500);
  };

  const handleStudentAccess = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!studentName.trim()) {
      setError('Vui lòng nhập họ tên trước khi vào phòng thi.');
      return;
    }

    setStudentSession(studentName.trim(), studentClass.trim());
    toast.success('Đã vào phòng thi', studentClass.trim() ? `${studentName.trim()} · ${studentClass.trim()}` : studentName.trim());
    router.push('/student/dashboard');
  };

  const switchRole = (nextRole: 'TEACHER' | 'STUDENT') => {
    setRole(nextRole);
    setError('');
  };

  const inputClass =
    'w-full rounded-2xl border border-indigo-200/80 bg-indigo-50/50 py-3.5 pl-11 pr-4 text-sm font-semibold text-slate-900 outline-none transition placeholder:font-medium placeholder:text-slate-500 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 dark:border-indigo-400/20 dark:bg-[#0d1433]/80 dark:text-slate-100 dark:placeholder:text-indigo-200/45 dark:focus:border-cyan-400/70 dark:focus:bg-[#111a42] dark:focus:ring-cyan-400/15';

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#020412] font-sans">
      <GalaxyBackground variant="hero" />

      {/* Quầng sáng cực quang mềm sau khu vực đăng nhập */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-1/4 z-0 size-[420px] rounded-full bg-indigo-600/20 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 bottom-10 z-0 size-[380px] rounded-full bg-cyan-500/15 blur-[120px]"
      />

      <div className="absolute right-5 top-5 z-20 sm:right-8 sm:top-8">
        <ThemeToggle variant="cosmic" />
      </div>

      <div className="relative z-10 mx-auto grid min-h-screen max-w-6xl lg:grid-cols-[1.08fr_0.92fr]">
        {/* Cột giới thiệu phong cách vũ trụ */}
        <section className="hidden flex-col justify-between p-10 lg:flex xl:p-14">
          <BrandLogo light subtitle="Sư phạm Tin học · Vũ trụ kiểm tra trực tuyến" />

          <div className="max-w-xl animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-gradient-to-r from-indigo-500/20 via-cyan-500/15 to-violet-500/20 px-3.5 py-1.5 text-xs font-bold text-cyan-200 shadow-[0_0_28px_-6px_rgba(56,189,248,0.55)] backdrop-blur-md">
              <Orbit className="size-3.5 text-cyan-300 animate-orbit-slow" />
              Không gian kiểm tra trực tuyến thế hệ mới
            </div>

            <h1 className="mt-5 text-4xl font-bold leading-[1.14] tracking-tight text-white xl:text-[3rem]">
              Tạo đề thông minh, chấm điểm tức thì,{' '}
              <span className="animate-gradient bg-gradient-to-r from-cyan-300 via-indigo-300 to-fuchsia-300 bg-clip-text text-transparent">
                chinh phục mọi kỳ thi.
              </span>
            </h1>

            <p className="mt-4 max-w-lg text-sm leading-relaxed text-indigo-100/75">
              THTEDUexam kết hợp AI soạn đề từ tài liệu, phòng thi trực quan và phân tích lỗ hổng kiến thức giúp giáo
              viên và học sinh làm chủ quá trình đánh giá chỉ trong vài phút.
            </p>

            <ul className="mt-7 space-y-3">
              {[
                {
                  icon: FileText,
                  title: 'Đề trắc nghiệm & AI soạn đề',
                  desc: 'Hỗ trợ đề ảnh dán Ctrl + V, nhận diện tài liệu PDF/Word/PPTX và sinh đề đa dạng.',
                  glow: 'from-cyan-400/20 to-indigo-500/20 text-cyan-300 ring-cyan-400/25',
                },
                {
                  icon: Clock3,
                  title: 'Chấm điểm & chẩn đoán tức thì',
                  desc: 'Học sinh xem điểm, lời giải chi tiết và bài luyện bù lỗ hổng ngay sau khi nộp.',
                  glow: 'from-violet-400/20 to-fuchsia-500/20 text-violet-300 ring-violet-400/25',
                },
                {
                  icon: ShieldCheck,
                  title: 'Đồng bộ đám mây & lưu nháp an toàn',
                  desc: 'Tự động lưu nháp trên thiết bị và đồng bộ kết quả trực tuyến về bảng điểm giáo viên.',
                  glow: 'from-emerald-400/20 to-teal-500/20 text-emerald-300 ring-emerald-400/25',
                },
              ].map((feature) => {
                const Icon = feature.icon;
                return (
                  <li
                    key={feature.title}
                    className="group flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-md transition duration-300 hover:border-cyan-400/30 hover:bg-white/[0.07]"
                  >
                    <span
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ring-1 transition group-hover:scale-105 ${feature.glow}`}
                    >
                      <Icon className="size-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-white">{feature.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-indigo-100/70">{feature.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-indigo-200/70">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-cyan-400" /> Miễn phí
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-violet-400" /> Trợ lý AI tích hợp
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-400" /> Giao diện Sáng & Tối
            </span>
          </div>
        </section>

        {/* Cột khung đăng nhập kính vũ trụ */}
        <section className="flex items-center justify-center p-4 py-8 sm:p-6 lg:p-10">
          <div className="w-full max-w-md animate-pop-in rounded-[2.1rem] bg-gradient-to-br from-cyan-400/50 via-indigo-500/40 to-fuchsia-500/45 p-[1.5px] shadow-[0_32px_100px_-24px_rgba(99,102,241,0.65)]">
            <div className="relative overflow-hidden rounded-[2rem] bg-white/95 p-6 backdrop-blur-2xl sm:p-8 dark:bg-[#070c22]/90">
              {/* Vệt sáng cực quang mảnh trên đỉnh thẻ */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-80"
              />

              <div className="flex items-center justify-between lg:hidden">
                <BrandLogo compact />
              </div>

              <div className="mt-6 space-y-1.5 lg:mt-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-indigo-600 dark:text-cyan-300">
                  <Sparkles className="size-3.5" />
                  Cổng kết nối vũ trụ
                </p>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Đăng nhập hệ thống
                </h2>
                <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/70">
                  Chọn vai trò của bạn để bước vào không gian học tập.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-indigo-200/70 bg-indigo-50/70 p-1.5 dark:border-indigo-400/20 dark:bg-[#0d1433]/90">
                <button
                  type="button"
                  onClick={() => switchRole('TEACHER')}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                    role === 'TEACHER'
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30'
                      : 'text-slate-600 hover:text-indigo-700 dark:text-indigo-200/70 dark:hover:text-white'
                  }`}
                >
                  <GraduationCap className="size-4" />
                  Giáo viên
                </button>
                <button
                  type="button"
                  onClick={() => switchRole('STUDENT')}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                    role === 'STUDENT'
                      ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-md shadow-cyan-500/30'
                      : 'text-slate-600 hover:text-indigo-700 dark:text-indigo-200/70 dark:hover:text-white'
                  }`}
                >
                  <UserRound className="size-4" />
                  Học sinh
                </button>
              </div>

              {error ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-rose-500 dark:text-rose-400" />
                  <span>{error}</span>
                </div>
              ) : null}

              {role === 'TEACHER' ? (
                <form onSubmit={handleTeacherLogin} autoComplete="off" className="mt-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-indigo-200/75">
                      Tên đăng nhập
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-400" />
                      <input
                        type="text"
                        required
                        autoComplete="off"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder="Nhập tên đăng nhập..."
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-indigo-200/75">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="••••••••"
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-indigo-100 hover:text-indigo-700 dark:text-indigo-300/70 dark:hover:bg-white/10 dark:hover:text-white"
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-4 py-3.5 text-sm font-bold text-white shadow-[0_10px_30px_-8px_rgba(99,102,241,0.7)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(56,189,248,0.65)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {loading ? (
                      <>
                        <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        Đang xác thực...
                      </>
                    ) : (
                      <>
                        Đăng nhập
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleStudentAccess} className="mt-5 space-y-4">
                  <div className="flex items-start gap-3 rounded-2xl border border-cyan-200/80 bg-cyan-50/70 p-3.5 dark:border-cyan-400/25 dark:bg-cyan-500/10">
                    <Rocket className="mt-0.5 size-4 shrink-0 text-cyan-600 dark:text-cyan-300" />
                    <p className="text-xs leading-relaxed text-cyan-900 dark:text-cyan-100/90">
                      Nhập đúng họ tên và lớp để giáo viên có thể đối chiếu kết quả bài làm của bạn.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-indigo-200/75">
                      Họ và tên
                    </label>
                    <div className="relative">
                      <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-cyan-500 dark:text-cyan-400" />
                      <input
                        type="text"
                        required
                        value={studentName}
                        onChange={(event) => setStudentName(event.target.value)}
                        placeholder="Nguyễn Văn A..."
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-indigo-200/75">
                      Lớp <span className="font-medium normal-case text-slate-400">(không bắt buộc)</span>
                    </label>
                    <div className="relative">
                      <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-cyan-500 dark:text-cyan-400" />
                      <input
                        type="text"
                        value={studentClass}
                        onChange={(event) => setStudentClass(event.target.value)}
                        placeholder="Ví dụ: 9A, 10A1..."
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 via-cyan-500 to-indigo-600 px-4 py-3.5 text-sm font-bold text-white shadow-[0_10px_30px_-8px_rgba(6,182,212,0.65)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-6px_rgba(99,102,241,0.65)] active:scale-[0.98]"
                  >
                    <UserCheck className="size-4" />
                    Vào phòng thi ngay
                  </button>
                </form>
              )}

              <div className="mt-7 flex items-center justify-center gap-1.5 border-t border-indigo-100 pt-5 text-xs font-semibold text-slate-500 dark:border-indigo-400/15 dark:text-indigo-200/60">
                <Award className="size-3.5 text-cyan-500 dark:text-cyan-400" />
                Sư phạm Tin học © 2026 · THTEDUexam
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
