'use client';

import {
  ArrowRight,
  Award,
  Clock3,
  FileText,
  Inbox,
  KeyRound,
  Plus,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Exam, Submission, TeacherTab } from '@/lib/types';
import { gradeLabel, subjectStyle } from '@/lib/types';
import { cn, formatNumber, initials, isPending, progressPercent, todayLabel } from '@/lib/utils';

type OverviewTabProps = {
  exams: Exam[];
  submissions: Submission[];
  teacherName: string;
  onNavigate: (tab: TeacherTab) => void;
  onGrade: (submission: Submission) => void;
};

export function OverviewTab({ exams, submissions, teacherName, onNavigate, onGrade }: OverviewTabProps) {
  const pending = submissions.filter((submission) => isPending(submission.status));
  const graded = submissions.length - pending.length;
  const averageScore =
    submissions.length > 0
      ? submissions.reduce((sum, submission) => sum + (submission.score || 0), 0) / submissions.length
      : 0;
  const uniqueStudents = new Set(submissions.map((submission) => `${submission.studentName}-${submission.studentClass}`)).size;
  const gradedPercent = progressPercent(graded, submissions.length);
  const publishedAnswerKeys = exams.filter((exam) => exam.answerKey?.enabled).length;

  const stats = [
    {
      label: 'Đề kiểm tra',
      value: String(exams.length),
      hint: `${exams.reduce((sum, exam) => sum + exam.mcqCount, 0)} câu TN · ${exams.reduce((sum, exam) => sum + exam.shortAnswerQuestions.length, 0)} câu TL ngắn`,
      icon: FileText,
      tone: 'from-emerald-500 to-teal-600',
      onClick: () => onNavigate('exams'),
    },
    {
      label: 'Bài đã nộp',
      value: String(submissions.length),
      hint: `${uniqueStudents} học sinh tham gia`,
      icon: Inbox,
      tone: 'from-sky-500 to-indigo-600',
      onClick: () => onNavigate('submissions'),
    },
    {
      label: 'Chờ chấm tự luận',
      value: String(pending.length),
      hint: pending.length > 0 ? 'Cần xử lý sớm' : 'Đã chấm xong',
      icon: Clock3,
      tone: 'from-amber-500 to-orange-600',
      onClick: () => onNavigate('submissions'),
    },
    {
      label: 'Điểm trung bình',
      value: formatNumber(averageScore),
      hint: submissions.length > 0 ? 'Tính trên toàn bộ bài nộp' : 'Chưa có dữ liệu',
      icon: TrendingUp,
      tone: 'from-violet-500 to-fuchsia-600',
      onClick: () => onNavigate('submissions'),
    },
  ];

  const recentSubmissions = submissions.slice(0, 5);
  const recentExams = exams.slice(0, 4);

  return (
    <div className="space-y-7 animate-fade-up">
      <header className="cosmic-starfield relative overflow-hidden rounded-[2rem] border border-indigo-400/25 bg-gradient-to-br from-[#070b26] via-[#141a4e] to-[#0a2540] p-6 text-white shadow-[0_24px_65px_-22px_rgba(79,70,229,0.55)] sm:p-7">
        <div className="pointer-events-none absolute -right-14 -top-16 size-56 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 size-60 rounded-full bg-violet-500/20 blur-3xl" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full border border-cyan-300/15"
        />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-bold text-cyan-200">
              <Sparkles className="size-3.5 text-cyan-300" />
              {todayLabel()}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Xin chào,{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-indigo-200 to-fuchsia-300 bg-clip-text text-transparent">
                {teacherName}
              </span>
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-indigo-100/75">
              Quản lý đề kiểm tra, AI soạn đề từ tài liệu, chấm trắc nghiệm tự động và theo dõi kết quả học sinh.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('create-exam')}
            className="btn-sheen inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-600 px-5 py-3 text-sm font-bold text-white shadow-[0_10px_28px_-6px_rgba(56,189,248,0.55)] transition hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.98]"
          >
            <Plus className="size-4" />
            Tạo đề kiểm tra
          </button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              className="cosmic-glass group card-hover rounded-2xl border border-indigo-200/70 p-5 text-left dark:border-indigo-400/20"
            >
              <div className="flex items-start justify-between gap-3">
                <span className={cn('flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md', stat.tone)}>
                  <Icon className="size-5" />
                </span>
                <ArrowRight className="size-4 text-indigo-300 transition group-hover:translate-x-0.5 group-hover:text-cyan-400" />
              </div>
              <p className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{stat.value}</p>
              <p className="text-sm font-semibold text-slate-700 dark:text-indigo-100">{stat.label}</p>
              <p className="mt-1 text-xs font-medium text-slate-500 dark:text-indigo-200/65">{stat.hint}</p>
            </button>
          );
        })}
      </div>

      <section className="cosmic-glass flex flex-col gap-4 rounded-2xl border border-indigo-300/60 bg-gradient-to-r from-indigo-50/80 via-cyan-50/70 to-violet-50/80 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-indigo-400/25 dark:from-indigo-500/15 dark:via-cyan-500/10 dark:to-violet-500/15">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 via-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/30">
            <KeyRound className="size-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Đáp án công bố cho học sinh</h2>
            <p className="mt-0.5 text-xs font-medium leading-relaxed text-slate-600 dark:text-indigo-100/80">
              {exams.length === 0
                ? 'Tạo đề kiểm tra trước, sau đó soạn đáp án để học sinh xem sau khi nộp bài.'
                : publishedAnswerKeys > 0
                  ? `${publishedAnswerKeys}/${exams.length} đề đã bật đáp án. Học sinh xem được ngay sau khi nộp bài.`
                  : 'Chưa bật đáp án cho đề nào. Soạn đáp án để học sinh xem sau khi nộp bài.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(exams.length === 0 ? 'create-exam' : 'answers')}
          className="btn-sheen inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110 active:scale-[0.98]"
        >
          {exams.length === 0 ? 'Tạo đề kiểm tra' : 'Soạn đáp án ngay'}
          <ArrowRight className="size-4" />
        </button>
      </section>

      <div className="grid gap-6 xl:grid-cols-5">
        <section className="cosmic-glass rounded-2xl border border-indigo-200/70 dark:border-indigo-400/20 xl:col-span-3">
          <div className="flex items-center justify-between border-b border-indigo-100 px-5 py-4 dark:border-indigo-400/15 sm:px-6">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Bài nộp gần đây</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/65">Danh sách học sinh vừa hoàn thành bài thi</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('submissions')}
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 dark:text-cyan-300 dark:hover:bg-white/10"
            >
              Xem tất cả
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          {recentSubmissions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                <Inbox className="size-6" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Chưa có bài nộp nào</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Khi học sinh nộp bài, kết quả sẽ xuất hiện tại đây.</p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {recentSubmissions.map((submission) => {
                const pendingSubmission = isPending(submission.status);
                return (
                  <li key={submission.id} className="flex items-center gap-3 px-5 py-4 transition hover:bg-slate-50/70 dark:hover:bg-slate-700/60 sm:px-6">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 text-xs font-bold text-white">
                      {initials(submission.studentName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{submission.studentName}</p>
                      <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                        {submission.studentClass} · {submission.examTitle}
                      </p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{formatNumber(submission.score)}đ</p>
                      <p className={cn('text-xs font-bold', pendingSubmission ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')}>
                        {pendingSubmission ? 'Chờ chấm' : 'Hoàn tất'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onGrade(submission)}
                      className={cn(
                        'shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition',
                        pendingSubmission
                          ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600',
                      )}
                    >
                      {pendingSubmission ? 'Chấm bài' : 'Xem'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="space-y-6 xl:col-span-2">
          <section className="cosmic-glass rounded-2xl border border-indigo-200/70 p-5 sm:p-6 dark:border-indigo-400/20">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Tiến độ chấm bài</h2>
                <p className="text-xs font-medium text-slate-500 dark:text-indigo-200/65">Tự luận cần giáo viên xử lý</p>
              </div>
              <span className="flex size-10 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                <Award className="size-5" />
              </span>
            </div>

            <div className="mt-5 flex items-end justify-between">
              <p className="text-3xl font-bold text-slate-900 dark:text-white">{gradedPercent}%</p>
              <p className="pb-1 text-xs font-semibold text-slate-500 dark:text-indigo-200/65">
                {graded}/{submissions.length || 0} bài
              </p>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-indigo-100 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-500 to-violet-500 transition-all duration-500"
                style={{ width: `${gradedPercent}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-500/15">
                <p className="text-lg font-bold text-amber-700 dark:text-amber-300">{pending.length}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">Chờ chấm</p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-500/15">
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{graded}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">Hoàn tất</p>
              </div>
            </div>
          </section>

          <section className="cosmic-glass overflow-hidden rounded-2xl border border-indigo-200/70 dark:border-indigo-400/20">
            <div className="flex items-center justify-between border-b border-indigo-100 px-5 py-4 dark:border-indigo-400/15">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Đề kiểm tra gần đây</h2>
              <Users className="size-4 text-indigo-300 dark:text-indigo-400/50" />
            </div>
            {recentExams.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Chưa có đề kiểm tra nào.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('create-exam')}
                  className="mt-3 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Tạo đề đầu tiên →
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-700">
                {recentExams.map((exam) => (
                  <li key={exam.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('exams')}
                      className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-700/60"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <FileText className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-slate-800 dark:text-slate-100">{exam.title}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <span className={cn('rounded-full px-1.5 py-0.5 ring-1', subjectStyle(exam.subject))}>{exam.subject}</span>
                          <span>· {gradeLabel(exam.grade)}</span>
                          <span>· {exam.durationMinutes} phút</span>
                        </span>
                      </span>
                      <ArrowRight className="size-3.5 text-slate-300 dark:text-slate-500" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
