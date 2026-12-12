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
        // Lưu tên đăng nhập vào phiên — mọi trang sẽ hiển thị theo session này.
        setTeacherSession(username.trim());
        toast.success('Đăng nhập thành công', 'Chào mừng thầy quay lại không gian giáo viên.');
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
    'w-full rounded-2xl border border-slate-200 bg-slate-50 py-3.5 pl-11 pr-4 text-sm font-semibold text-slate-900 outline-none transition placeholder:font-medium placeholder:text-slate-500 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-emerald-400 dark:focus:bg-slate-800';

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 font-sans">
      <GalaxyBackground />

      <div className="absolute right-5 top-5 z-20 sm:right-8 sm:top-8">
        <ThemeToggle className="border-white/15 bg-slate-900/70 text-slate-200 backdrop-blur-md hover:bg-slate-800/80 hover:text-white" />
      </div>

      <div className="relative z-10 mx-auto grid min-h-screen max-w-6xl lg:grid-cols-[1.05fr_0.95fr]">
        {/* Marketing panel */}
        <section className="hidden flex-col justify-between p-10 lg:flex xl:p-14">
          <BrandLogo light subtitle="Sư phạm Tin học · THTEDUexam" />

          <div className="max-w-lg animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-300 shadow-[0_0_24px_-4px_rgba(52,211,153,0.4)]">
              <Sparkles className="size-3.5" />
              Nền tảng kiểm tra trực tuyến thế hệ mới
            </div>
            <h1 className="mt-5 text-4xl font-bold leading-[1.15] tracking-tight text-white xl:text-[2.9rem]">
              Tạo đề nhanh, chấm điểm tự động,{' '}
              <span className="bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                quản lý kết quả dễ dàng.
              </span>
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              THTEDUexam giúp giáo viên công bố đề trắc nghiệm dạng ảnh, thu bài tự luận và theo dõi tiến độ học sinh
              chỉ trong vài phút.
            </p>

            <ul className="mt-8 space-y-3.5">
              {[
                { icon: FileText, title: 'Đề trắc nghiệm dạng ảnh', desc: 'Tải ảnh hoặc dán trực tiếp bằng Ctrl + V, tự động nén dung lượng.' },
                { icon: Clock3, title: 'Chấm trắc nghiệm tức thì', desc: 'Học sinh nhận kết quả ngay sau khi nộp, giáo viên chỉ chấm phần tự luận.' },
                { icon: ShieldCheck, title: 'Dữ liệu lưu trên thiết bị', desc: 'Không cần máy chủ phức tạp, bài làm được lưu nháp và bảo toàn khi tải lại.' },
              ].map((feature) => {
                const Icon = feature.icon;
                return (
                  <li key={feature.title} className="flex gap-3.5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-white/5 text-emerald-300 ring-1 ring-white/10 shadow-[0_0_24px_-8px_rgba(52,211,153,0.4)]">
                      <Icon className="size-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-white">{feature.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{feature.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex items-center gap-6 text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-400" /> Miễn phí
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-400" /> Không cần cài đặt
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-400" /> Hỗ trợ tiếng Việt
            </span>
          </div>
        </section>

        {/* Login panel */}
        <section className="flex items-center justify-center p-4 py-8 sm:p-6 lg:p-10">
          <div className="w-full max-w-md animate-pop-in rounded-[2rem] border border-white/25 bg-white/95 p-6 shadow-[0_30px_90px_-30px_rgba(13,148,136,0.55)] backdrop-blur-2xl sm:p-8 dark:border-slate-700/80 dark:bg-slate-900/90">
            <div className="flex items-center justify-between lg:hidden">
              <BrandLogo compact />
            </div>

            <div className="mt-6 space-y-1.5 lg:mt-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">Chào mừng trở lại</p>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Đăng nhập hệ thống</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chọn vai trò của bạn để tiếp tục.</p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => switchRole('TEACHER')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                  role === 'TEACHER'
                    ? 'bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-700 shadow-sm ring-1 ring-emerald-200 dark:from-emerald-500/20 dark:to-teal-500/20 dark:text-emerald-300 dark:ring-emerald-500/40'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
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
                    ? 'bg-gradient-to-r from-teal-50 to-emerald-50 text-teal-700 shadow-sm ring-1 ring-teal-200 dark:from-teal-500/20 dark:to-emerald-500/20 dark:text-teal-300 dark:ring-teal-500/40'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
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
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Tên đăng nhập
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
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
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:-translate-y-0.5 hover:from-emerald-700 hover:to-teal-700 hover:shadow-xl active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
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
                <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50 p-3.5 dark:border-teal-500/30 dark:bg-teal-500/10">
                  <UserCheck className="mt-0.5 size-4 shrink-0 text-teal-600 dark:text-teal-400" />
                  <p className="text-xs leading-relaxed text-teal-800 dark:text-teal-200">
                    Nhập đúng họ tên và lớp để giáo viên có thể đối chiếu kết quả bài làm của bạn.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Họ và tên
                  </label>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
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
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Lớp <span className="font-medium normal-case text-slate-400">(không bắt buộc)</span>
                  </label>
                  <div className="relative">
                    <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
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
                  className="btn-sheen flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-teal-600/25 transition hover:-translate-y-0.5 hover:from-teal-700 hover:to-emerald-700 hover:shadow-xl active:scale-[0.98]"
                >
                  <UserCheck className="size-4" />
                  Vào phòng thi ngay
                </button>
              </form>
            )}

            <div className="mt-7 flex items-center justify-center gap-1.5 border-t border-slate-100 pt-5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <Award className="size-3.5 text-emerald-500" />
              Sư phạm Tin học © 2026 · THTEDUexam
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
