'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileText,
  GraduationCap,
  Inbox,
  LogOut,
  Search,
  Sparkles,
  Timer,
  Trophy,
  UserRound,
  X,
} from 'lucide-react';
import type { Exam, Grade, Submission } from '@/lib/types';
import { GRADES, gradeLabel, subjectStyle } from '@/lib/types';
import { cn, formatNumber, initials, isPending } from '@/lib/utils';
import {
  clearSession,
  getStudentProfile,
  loadExams,
  loadSubmissionTombstones,
  loadSubmissions,
  loadSyncedSubmissionIds,
  markSubmissionsSynced,
  saveExams,
  saveStudentProfile,
  setStudentSession,
} from '@/lib/storage';
import { fetchExamsFromCloud, fetchStudentSubmissionsFromCloud } from '@/lib/supabase';
import { mergeSubmissions, syncLocalSubmissionsToCloud } from '@/lib/submission-sync';
import { BrandLogo } from '@/components/ui/Brand';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { GalaxyBackground } from '@/components/ui/GalaxyBackground';
import { useToast } from '@/components/ui/FeedbackProvider';
import { ExamRoom } from '@/components/student/ExamRoom';
import { ExamResult, buildPracticeExamFromQuestions } from '@/components/student/ExamResult';
import { aiGeneratePracticeExam } from '@/lib/ai';
import { useIsClient } from '@/lib/hooks';

export default function StudentDashboard() {
  const router = useRouter();
  const toast = useToast();
  const isClient = useIsClient();

  const [exams, setExams] = useState<Exam[]>(() =>
    typeof window === 'undefined' ? [] : loadExams(),
  );
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [studentName, setStudentName] = useState(() =>
    typeof window === 'undefined' ? '' : getStudentProfile().name,
  );
  const [studentClass, setStudentClass] = useState(() =>
    typeof window === 'undefined' ? '' : getStudentProfile().className,
  );
  const [keyword, setKeyword] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | 'none' | Grade>('all');
  const [selectedExam, setSelectedExam] = useState<Exam | null>(null);
  const [result, setResult] = useState<Submission | null>(null);
  const [practiceMode, setPracticeMode] = useState(false);

  useEffect(() => {
    if (!isClient) return;
    const timer = setTimeout(() => saveStudentProfile(studentName, studentClass), 350);
    return () => clearTimeout(timer);
  }, [isClient, studentName, studentClass]);

  // Tải đề thi từ Supabase để học sinh thấy đề giáo viên tạo trên máy khác.
  const refreshExams = async () => {
    const cloud = await fetchExamsFromCloud();
    if (cloud) {
      setExams(cloud);
      saveExams(cloud);
      return;
    }
    setExams(loadExams());
  };

  // Tải bài nộp của chính học sinh từ máy chủ, đồng thời đẩy các bài local chưa đồng bộ.
  const refreshMySubmissions = async () => {
    const name = studentName.trim();
    if (!name) {
      setSubmissions([]);
      return;
    }

    await syncLocalSubmissionsToCloud(name);

    const cloud = await fetchStudentSubmissionsFromCloud(name);
    if (cloud) {
      markSubmissionsSynced(cloud.map((submission) => submission.id));
    }

    const needle = name.toLowerCase();
    const local = loadSubmissions().filter(
      (submission) => submission.studentName.trim().toLowerCase() === needle,
    );
    setSubmissions(
      mergeSubmissions(local, cloud, {
        tombstones: loadSubmissionTombstones(),
        syncedIds: loadSyncedSubmissionIds(),
      }),
    );
  };

  useEffect(() => {
    // Trì hoãn tải dữ liệu ra sau khi mount để không setState đồng bộ trong effect.
    const refresh = () => {
      void refreshExams();
    };
    const timer = setTimeout(refresh, 0);
    const interval = setInterval(refresh, 20_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshMySubmissions();
    }, 400);
    const refresh = () => {
      void refreshMySubmissions();
    };
    const interval = setInterval(refresh, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentName]);

  const mySubmissions = useMemo(() => {
    const name = studentName.trim().toLowerCase();
    if (!name) return [];
    return submissions.filter(
      (submission) => submission.studentName.trim().toLowerCase() === name,
    );
  }, [studentName, submissions]);

  const pendingCount = mySubmissions.filter((submission) => isPending(submission.status)).length;

  const gradeCounts = useMemo(() => {
    const counts = Object.fromEntries(GRADES.map((item) => [item, 0])) as Record<Grade, number>;
    let unassigned = 0;
    exams.forEach((exam) => {
      if (exam.grade) counts[exam.grade] += 1;
      else unassigned += 1;
    });
    return { counts, unassigned };
  }, [exams]);

  const filteredExams = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return exams.filter((exam) => {
      const matchesKeyword =
        !query ||
        exam.title.toLowerCase().includes(query) ||
        exam.subject.toLowerCase().includes(query) ||
        (exam.grade ? `lớp ${exam.grade}`.includes(query) : false);
      const matchesGrade =
        gradeFilter === 'all' ||
        (gradeFilter === 'none' ? !exam.grade : exam.grade === gradeFilter);
      return matchesKeyword && matchesGrade;
    });
  }, [exams, keyword, gradeFilter]);

  const handleStartExam = (exam: Exam, mode: 'official' | 'practice' = 'official') => {
    if (!studentName.trim()) {
      toast.error('Thiếu họ tên', 'Vui lòng nhập họ và tên trước khi bắt đầu làm bài.');
      document.getElementById('student-name')?.focus();
      return;
    }

    const name = studentName.trim();
    const cls = studentClass.trim();
    setStudentName(name);
    setStudentClass(cls);
    setStudentSession(name, cls);
    setSelectedExam(exam);
    setResult(null);
    setPracticeMode(mode === 'practice');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const handleSubmitted = async (submission: Submission) => {
    setResult(submission);
    setSelectedExam(null);
    toast.success('Đã nộp bài thành công', 'Kết quả trắc nghiệm đã được cập nhật ngay bên dưới.');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });

    // ExamRoom đã ghi bài nộp lên Supabase; tại đây chỉ cần tải lại danh sách.
    await refreshMySubmissions();
    void refreshExams();
  };

  const handleBack = () => {
    setResult(null);
    setSelectedExam(null);
    void refreshMySubmissions();
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const handlePracticeExamFromResult = (generated: Exam) => {
    // Mở đề AI vừa tạo cho bài luyện tập bù trong chế độ ôn tập.
    setSelectedExam(generated);
    setResult(null);
    setPracticeMode(true);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const handleGeneratePracticeFromRoom = async (input: { exam: Exam; focusTopics: string[] }): Promise<Exam | null> => {
    const sourceExam: Exam = { ...input.exam, type: 'practice', essayQuestions: [] };
    const response = await aiGeneratePracticeExam({
      subject: sourceExam.subject,
      grade: sourceExam.grade ?? 9,
      topics: input.focusTopics,
      count: 6,
      difficulty: 'trung bình',
      examTitle: `Bài luyện tập bù - ${sourceExam.title}`,
    });
    const questions = Array.isArray(response.questions) ? response.questions : [];
    return buildPracticeExamFromQuestions({
      examTitle: typeof response.examTitle === 'string' && response.examTitle ? response.examTitle : `Bài luyện tập bù - ${sourceExam.title}`,
      subject: sourceExam.subject,
      grade: sourceExam.grade,
      topics: input.focusTopics,
      questions,
    });
  };

  const handleLogout = () => {
    clearSession();
    router.push('/');
  };

  if (!isClient) {
    return (
      <div className="cosmic-page-bg flex min-h-screen items-center justify-center">
        <div className="cosmic-glass flex items-center gap-3 rounded-2xl border border-indigo-200/70 px-5 py-4 dark:border-indigo-400/20">
          <span className="size-2.5 animate-pulse rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
          <span className="text-sm font-semibold text-slate-600 dark:text-indigo-200">Đang mở trạm phòng thi...</span>
        </div>
      </div>
    );
  }

  if (selectedExam) {
    return (
      <ExamRoom
        key={`${selectedExam.id}-${studentName}`}
        exam={selectedExam}
        studentName={studentName}
        studentClass={studentClass}
        onExit={handleBack}
        onSubmitted={handleSubmitted}
        practiceMode={practiceMode}
        onPracticeFinish={handleBack}
        onGeneratePractice={handleGeneratePracticeFromRoom}
        onPracticeExam={handlePracticeExamFromResult}
      />
    );
  }

  if (result) {
    return <ExamResult submission={result} onBack={handleBack} onPracticeExam={handlePracticeExamFromResult} />;
  }

  return (
    <div className="cosmic-page-bg relative min-h-screen font-sans dark:text-slate-100">
      <GalaxyBackground variant="ambient" />

      <header className="sticky top-0 z-40 border-b border-indigo-200/60 bg-white/80 backdrop-blur-xl dark:border-indigo-400/15 dark:bg-[#060a1f]/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <BrandLogo subtitle="Không gian học sinh" />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="hidden items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 ring-1 ring-indigo-500/20 sm:inline-flex dark:bg-indigo-500/15 dark:text-cyan-300 dark:ring-cyan-400/30">
              <GraduationCap className="size-3.5" />
              Học sinh
            </span>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Đăng xuất"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200/70 bg-white/70 px-3 py-2 text-xs font-bold text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-indigo-400/20 dark:bg-white/5 dark:text-indigo-200 dark:hover:border-rose-400/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-6 p-4 pb-16 sm:p-6 lg:p-8">
        <section className="cosmic-starfield relative overflow-hidden rounded-[2rem] border border-indigo-400/25 bg-gradient-to-br from-[#070b26] via-[#13184a] to-[#0a2540] p-6 text-white shadow-[0_24px_70px_-20px_rgba(79,70,229,0.55)] sm:p-8">
          <div className="pointer-events-none absolute -right-14 -top-16 size-64 rounded-full bg-cyan-400/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/4 size-72 rounded-full bg-violet-500/25 blur-3xl" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full border border-cyan-300/15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full border border-indigo-300/20"
          />

          <div className="relative z-10 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-bold text-cyan-200 shadow-[0_0_20px_-4px_rgba(34,211,238,0.5)]">
                <Sparkles className="size-3.5 text-cyan-300" />
                Trạm phóng tri thức · Phòng thi trực tuyến
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                {studentName.trim() ? `Chào ${studentName.trim()},` : 'Chào bạn,'}{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-indigo-200 to-fuchsia-300 bg-clip-text text-transparent">
                  sẵn sàng chinh phục kỳ thi?
                </span>
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-indigo-100/75">
                Chọn đề thi, hoàn thành câu hỏi trắc nghiệm và tải ảnh tự luận. Hệ thống chấm tự động, phân tích lỗ hổng
                kiến thức và gửi kết quả tới giáo viên ngay khi bạn nộp.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { label: 'Đề đang mở', value: exams.length, icon: FileText, color: 'text-cyan-300' },
                { label: 'Đã nộp', value: mySubmissions.length, icon: CheckCircle2, color: 'text-emerald-300' },
                { label: 'Chờ chấm', value: pendingCount, icon: Clock3, color: 'text-violet-300' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="rounded-2xl border border-white/15 bg-white/[0.08] px-3 py-3 backdrop-blur-md transition hover:border-cyan-300/35 hover:bg-white/[0.12] sm:px-4"
                  >
                    <Icon className={cn('size-4', item.color)} />
                    <p className="mt-2 text-xl font-bold leading-none sm:text-2xl">{item.value}</p>
                    <p className="mt-1 text-xs font-bold uppercase tracking-wide text-indigo-200/75">{item.label}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="cosmic-glass rounded-2xl border border-indigo-200/70 p-5 sm:p-6 dark:border-indigo-400/20">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Thông tin thí sinh</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/70">
                Thông tin được lưu trên thiết bị này để bạn không phải nhập lại.
              </p>
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-cyan-50 px-3 py-1 text-xs font-bold text-cyan-700 ring-1 ring-cyan-500/20 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/30">
              <BadgeCheck className="size-3.5" /> Lưu tự động
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-400" />
              <input
                id="student-name"
                type="text"
                value={studentName}
                onChange={(event) => setStudentName(event.target.value)}
                placeholder="Họ và tên của bạn..."
                className="w-full rounded-2xl border border-indigo-200/80 bg-white/80 py-3 pl-10 pr-4 text-sm font-semibold text-slate-800 outline-none transition placeholder:font-medium placeholder:text-slate-500 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-indigo-400/20 dark:bg-[#0d1433]/80 dark:text-slate-100 dark:placeholder:text-indigo-200/45 dark:focus:border-cyan-400/70"
              />
            </div>
            <div className="relative">
              <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-400" />
              <input
                id="student-class"
                type="text"
                value={studentClass}
                onChange={(event) => setStudentClass(event.target.value)}
                placeholder="Lớp (ví dụ: 9A, 10A1) — không bắt buộc"
                className="w-full rounded-2xl border border-indigo-200/80 bg-white/80 py-3 pl-10 pr-4 text-sm font-semibold text-slate-800 outline-none transition placeholder:font-medium placeholder:text-slate-500 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-indigo-400/20 dark:bg-[#0d1433]/80 dark:text-slate-100 dark:placeholder:text-indigo-200/45 dark:focus:border-cyan-400/70"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Đề thi đang mở</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/70">
                {exams.length > 0 ? `${exams.length} đề sẵn sàng cho bạn lựa chọn` : 'Chưa có đề thi nào được công bố'}
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-indigo-400" />
              <input
                type="search"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="Tìm đề thi hoặc môn học..."
                className="w-full rounded-xl border border-indigo-200/80 bg-white/85 py-2.5 pl-10 pr-10 text-xs font-medium text-slate-800 shadow-sm backdrop-blur-md outline-none transition placeholder:text-slate-500 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-indigo-400/20 dark:bg-[#0b1028]/80 dark:text-slate-100 dark:placeholder:text-indigo-200/45"
              />
              {keyword ? (
                <button
                  type="button"
                  onClick={() => setKeyword('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-white/10"
                  aria-label="Xóa tìm kiếm"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="cosmic-glass mt-6 flex items-center gap-2 rounded-2xl border border-indigo-200/70 p-1.5 dark:border-indigo-400/20">
            <button
              type="button"
              onClick={() => setPracticeMode(false)}
              className={cn(
                'flex-1 rounded-xl py-2.5 text-xs font-bold transition',
                practiceMode
                  ? 'text-slate-500 hover:text-indigo-700 dark:text-indigo-200/70 dark:hover:text-white'
                  : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25',
              )}
            >
              Làm bài thi tính giờ
            </button>
            <button
              type="button"
              onClick={() => setPracticeMode(true)}
              className={cn(
                'flex-1 rounded-xl py-2.5 text-xs font-bold transition',
                practiceMode
                  ? 'bg-gradient-to-r from-cyan-500 to-teal-500 text-white shadow-md shadow-cyan-500/25'
                  : 'text-slate-500 hover:text-indigo-700 dark:text-indigo-200/70 dark:hover:text-white',
              )}
            >
              Ôn tập (xem đáp án ngay)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {([
              { key: 'all' as const, label: 'Tất cả', count: exams.length },
              ...GRADES.map((item) => ({ key: item, label: gradeLabel(item), count: gradeCounts.counts[item] })),
              ...(gradeCounts.unassigned > 0
                ? [{ key: 'none' as const, label: 'Chưa phân khối', count: gradeCounts.unassigned }]
                : []),
            ]).map((tab) => {
              const active = gradeFilter === tab.key;
              return (
                <button
                  key={String(tab.key)}
                  type="button"
                  onClick={() => setGradeFilter(tab.key)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition',
                    active
                      ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-md shadow-indigo-500/25'
                      : 'bg-white/80 text-slate-600 ring-1 ring-indigo-200/80 backdrop-blur-md hover:bg-indigo-50 hover:text-indigo-700 dark:bg-[#0b1028]/75 dark:text-indigo-200/80 dark:ring-indigo-400/20 dark:hover:bg-indigo-500/20 dark:hover:text-white',
                  )}
                >
                  {tab.label}
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-xs font-bold',
                      active ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-600 dark:bg-white/10 dark:text-indigo-200',
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredExams.length === 0 ? (
            <div className="cosmic-glass flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-indigo-300/80 px-6 py-16 text-center dark:border-indigo-400/25">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 dark:bg-indigo-500/15 dark:text-cyan-300">
                <BookOpen className="size-7" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-100">
                  {exams.length === 0 ? 'Chưa có đề thi nào' : 'Không tìm thấy đề phù hợp'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-indigo-200/70">
                  {exams.length === 0
                    ? 'Vui lòng chờ giáo viên công bố đề kiểm tra.'
                    : 'Thử từ khóa khác hoặc chọn khối lớp khác.'}
                </p>
              </div>
              {exams.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setKeyword('');
                    setGradeFilter('all');
                  }}
                  className="text-xs font-bold text-indigo-600 hover:underline dark:text-cyan-300"
                >
                  Xóa bộ lọc
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredExams.map((exam) => (
                <article
                  key={exam.id}
                  className="cosmic-glass card-hover group relative overflow-hidden rounded-2xl border border-indigo-200/70 p-5 dark:border-indigo-400/20"
                >
                  <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-cyan-400 via-indigo-500 to-fuchsia-500 opacity-70 transition group-hover:opacity-100" />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide ring-1', subjectStyle(exam.subject))}>
                        {exam.subject}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-600/15 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30">
                        <GraduationCap className="size-3" />
                        {gradeLabel(exam.grade)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-500/20 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30">
                      <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                      Đang mở
                    </span>
                  </div>

                  <h3 className="mt-3 line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-slate-900 dark:text-white">
                    {exam.title}
                  </h3>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                      <Timer className="size-3.5 text-cyan-500 dark:text-cyan-400" />
                      <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{exam.durationMinutes} phút</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                      <Trophy className="size-3.5 text-amber-500 dark:text-amber-400" />
                      <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{formatNumber(exam.totalPoints)} điểm</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                      <FileText className="size-3.5 text-indigo-500 dark:text-indigo-400" />
                      <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{exam.mcqCount} câu TN</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                      <FileText className="size-3.5 text-teal-500 dark:text-teal-400" />
                      <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{exam.shortAnswerQuestions.length} câu TLN</span>
                    </div>
                    {(exam.extraQuestions?.length ?? 0) > 0 ? (
                      <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                        <Sparkles className="size-3.5 text-fuchsia-500 dark:text-fuchsia-400" />
                        <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{exam.extraQuestions!.length} câu mở rộng</span>
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50/70 px-2.5 py-2 dark:bg-white/[0.06]">
                      <BookOpen className="size-3.5 text-violet-500 dark:text-violet-400" />
                      <span className="text-xs font-bold text-slate-700 dark:text-indigo-100">{exam.essayQuestions.length} câu TL</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStartExam(exam, practiceMode ? 'practice' : 'official')}
                    className={cn(
                      'btn-sheen mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold text-white shadow-lg transition active:scale-[0.98]',
                      practiceMode
                        ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 shadow-cyan-500/25 hover:brightness-110'
                        : 'bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 shadow-indigo-600/30 hover:brightness-110',
                    )}
                  >
                    {practiceMode ? 'Bắt đầu ôn tập' : 'Bắt đầu làm bài'}
                    <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        {mySubmissions.length > 0 ? (
          <section className="cosmic-glass rounded-2xl border border-indigo-200/70 dark:border-indigo-400/20">
            <div className="flex items-center justify-between border-b border-indigo-100 px-5 py-4 dark:border-indigo-400/15">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Kết quả của bạn</h2>
                <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/70">
                  {studentName}{studentClass.trim() ? ` · ${studentClass.trim()}` : ''}
                </p>
              </div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-cyan-300">
                {mySubmissions.length} bài nộp
              </span>
            </div>

            <ul className="divide-y divide-indigo-100/80 dark:divide-indigo-400/10">
              {mySubmissions.slice(0, 6).map((submission) => {
                const pending = isPending(submission.status);
                return (
                  <li key={submission.id} className="flex items-center gap-3 px-5 py-4 transition hover:bg-indigo-50/50 dark:hover:bg-white/[0.04]">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-violet-600 text-xs font-bold text-white shadow-md shadow-indigo-600/25">
                      {initials(submission.examTitle)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{submission.examTitle}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-indigo-200/65">
                        <span>{submission.submittedAt}</span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold',
                            pending
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                          )}
                        >
                          {pending ? <Clock3 className="size-2.5" /> : <CheckCircle2 className="size-2.5" />}
                          {pending ? 'Chờ chấm tự luận' : 'Đã hoàn tất'}
                        </span>
                      </p>
                    </div>
                    <p className="hidden text-base font-bold text-indigo-600 dark:text-cyan-300 sm:block">
                      {formatNumber(submission.score)}đ
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setResult(submission);
                        if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
                      }}
                      className="shrink-0 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-cyan-200 dark:hover:bg-indigo-500/25"
                    >
                      Xem kết quả
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs font-medium text-slate-500 dark:text-indigo-200/60">
          <Inbox className="size-3.5" />
          Bài làm được đồng bộ lên máy chủ và gửi tới giáo viên quản lý lớp.
        </p>
      </main>
    </div>
  );
}
