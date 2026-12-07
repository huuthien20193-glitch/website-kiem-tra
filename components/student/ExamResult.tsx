'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  CircleX,
  Clock3,
  KeyRound,
  Lightbulb,
  Printer,
  X,
} from 'lucide-react';import type { Exam, ExamAnswerKey, Submission } from '@/lib/types';
import { EXTRA_KIND_LABELS, OPTION_LABELS } from '@/lib/types';
import { loadExams } from '@/lib/storage';
import { fetchExamFromCloud } from '@/lib/supabase';
import { aiAnalyzeResult, aiGeneratePracticeExam } from '@/lib/ai';
import { analyzeDiagnostically, buildDiagnosticInput } from '@/lib/diagnostic';
import type { DiagnosticReport } from '@/lib/diagnostic';
import { cn, formatNumber, isPending, progressPercent } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { DiagnosticPanel } from '@/components/student/DiagnosticPanel';

type ExamResultProps = {
  submission: Submission;
  onBack: () => void;
  /** Mở bài luyện tập bù do AI tạo từ lỗ hổng của bài nộp này (chế độ ôn tập). */
  onPracticeExam?: (exam: Exam) => void;
};

export function buildPracticeExamFromQuestions(input: {
  examTitle: string;
  subject: string;
  grade?: number;
  topics: string[];
  questions: Array<Record<string, unknown>>;
}): Exam | null {
  const mcqQuestions: NonNullable<Exam['mcqQuestions']> = [];
  const mcqCorrectIndexes: number[] = [];
  const shortAnswerQuestions: Exam['shortAnswerQuestions'] = [];
  const essayQuestions: Exam['essayQuestions'] = [];

  for (const question of input.questions) {
    const kind = typeof question.kind === 'string' ? question.kind : '';
    const content = typeof question.content === 'string' ? question.content : '';
    const topic = typeof question.topic === 'string' && question.topic ? question.topic : input.topics[0] ?? 'Chung';
    const level = typeof question.level === 'string' && question.level ? question.level : 'thông hiểu';
    const points = Number(question.points) || 2;

    if (kind === 'mcq') {
      const options = Array.isArray(question.options) ? (question.options as unknown[]).map((option) => String(option)) : [];
      const correctIndex = Number(question.correctIndex ?? 0);
      const fallbackOptions = ['A. Chọn phương án đúng', 'B. Chọn phương án đúng', 'C. Chọn phương án đúng', 'D. Chọn phương án đúng'];
      mcqQuestions.push({
        content,
        options: options.length > 0 ? options : fallbackOptions,
        topic,
        level,
      });
      mcqCorrectIndexes.push(Number.isFinite(correctIndex) && correctIndex >= 0 ? correctIndex : 0);
      continue;
    }

    if (kind === 'short') {
      shortAnswerQuestions.push({
        id: `ai-${shortAnswerQuestions.length + 1}`,
        questionLabel: `Câu ${shortAnswerQuestions.length + 1}`,
        points,
        content,
        answer: typeof question.answer === 'string' ? question.answer : '',
      });
      continue;
    }

    if (kind === 'essay') {
      const subParts: Exam['essayQuestions'][number]['subParts'] = Array.isArray(question.subParts)
        ? (question.subParts as Array<{ label?: string; content?: string; points?: number }>).map((part, partIndex) => ({
            label: String(part?.label ?? `Ý ${partIndex + 1}`),
            content: String(part?.content ?? ''),
            points: Number(part?.points) || points,
          }))
        : [{ label: 'Trả lời', content, points }];
      essayQuestions.push({
        id: `ai-essay-${essayQuestions.length + 1}`,
        questionLabel: `Câu ${essayQuestions.length + 1}`,
        points,
        subParts,
        topic,
        level,
      });
    }
  }

  const mcqCount = mcqQuestions.length;
  if (mcqCount === 0 && shortAnswerQuestions.length === 0 && essayQuestions.length === 0) {
    return null;
  }

  return {
    id: `ai-practice-${Date.now()}`,
    title: input.examTitle,
    subject: input.subject,
    grade: input.grade as Exam['grade'],
    durationMinutes: 30,
    totalPoints: Math.max(2, mcqCount * 2 + shortAnswerQuestions.reduce((sum, question) => sum + question.points, 0) + essayQuestions.reduce((sum, question) => sum + question.points, 0)),
    type: 'practice',
    status: 'Đã xuất bản',
    mcqImages: [],
    mcqCount,
    mcqPointPerQ: 2,
    mcqAnswers: mcqCorrectIndexes,
    mcqQuestions: mcqQuestions.length > 0 ? mcqQuestions : [],
    shortAnswerQuestions,
    essayQuestions,
    extraQuestions: [],
    createdAt: new Date().toISOString(),
  };
}

export function ExamResult({ submission, onBack, onPracticeExam }: ExamResultProps) {
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [answerKey, setAnswerKey] = useState<ExamAnswerKey | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [aiReport, setAiReport] = useState<DiagnosticReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [generatingPractice, setGeneratingPractice] = useState(false);

  // Đáp án có thể được giáo viên công bố sau khi học sinh đã nộp bài,
  // nên phải tải đề mới nhất từ máy chủ (dự phòng dữ liệu local).
  useEffect(() => {
    let cancelled = false;

    const loadAnswerKey = async () => {
      let cloudExam: Exam | null = null;
      try {
        cloudExam = await fetchExamFromCloud(submission.examId);
      } catch (error) {
        console.error('Không thể tải đáp án từ máy chủ:', error);
      }
      if (cancelled) return;
      if (cloudExam) {
        setExam(cloudExam);
        if (cloudExam.answerKey) setAnswerKey(cloudExam.answerKey);
        return;
      }

      const localExam =
        typeof window !== 'undefined'
          ? loadExams().find((item) => item.id === submission.examId)
          : undefined;
      if (!cancelled && localExam) setExam(localExam);
      if (!cancelled && localExam?.answerKey) setAnswerKey(localExam.answerKey);
    };

    void loadAnswerKey();
    return () => {
      cancelled = true;
    };
  }, [submission.examId]);

  const pending = isPending(submission.status);
  const shortAnswerDetails = submission.shortAnswerDetails || [];
  const shortAnswerScore = shortAnswerDetails.reduce((sum, detail) => sum + detail.score, 0);
  // Câu hỏi mở rộng (TN nhiều đáp án, Đúng/Sai) đã nằm trong autoScore.
  const extraDetails = submission.extraDetails || [];
  const extraScore = extraDetails.reduce((sum, detail) => sum + detail.score, 0);
  const mcqScore = Math.max(
    0,
    Number((submission.autoScore - shortAnswerScore - extraScore).toFixed(1)),
  );
  const essayScore = Math.max(0, Number((submission.score - submission.autoScore).toFixed(1)));
  const correctPercent = progressPercent(submission.mcqCorrectCount, submission.mcqCount);
  const explanationEnabled = submission.mcqExplanationEnabled === true;
  const getExplanation = (index: number) => submission.mcqExplanations?.[index];
  const hasExtras = extraDetails.length > 0;

  const scoreRingRadius = 52;
  const scoreRingCircumference = 2 * Math.PI * scoreRingRadius;
  const scorePercent = exam && exam.totalPoints > 0 ? Math.round((submission.score / exam.totalPoints) * 100) : 0;

  const diagnosticAnswers = useMemo(() => {
    if (!exam) return [];
    try {
      return buildDiagnosticInput(submission, exam).answers;
    } catch {
      return [];
    }
  }, [exam, submission]);

  const localDiagnostic = useMemo<DiagnosticReport | null>(() => {
    if (!exam) return null;
    try {
      return analyzeDiagnostically(buildDiagnosticInput(submission, exam));
    } catch {
      return null;
    }
  }, [exam, submission]);

  const diagnosticReport = aiReport ?? localDiagnostic;

  const focusTopics = useMemo(() => {
    const topics = new Set<string>();
    localDiagnostic?.studyPlan?.nextPracticeFocus?.forEach((topic) => topics.add(topic));
    localDiagnostic?.skillBreakdown?.forEach((stat) => {
      if (stat.accuracy < 70) topics.add(stat.topic);
    });
    return [...topics];
  }, [localDiagnostic]);

  const handleRunAiAnalysis = async () => {
    if (aiLoading || !exam) return;
    setAiLoading(true);
    try {
      const response = await aiAnalyzeResult({
        examTitle: submission.examTitle,
        subject: exam.subject,
        grade: exam.grade,
        totalPoints: exam.totalPoints,
        durationMinutes: exam.durationMinutes,
        studentScore: submission.score,
        mcqCorrectCount: submission.mcqCorrectCount,
        mcqCount: submission.mcqCount,
        timeSpentSeconds: submission.timeSpentSeconds,
        answers: diagnosticAnswers,
      });
      if (response.report) {
        setAiReport(response.report as unknown as DiagnosticReport);
      }
    } catch {
      // Bỏ qua — vẫn hiển thị báo cáo phân tích local.
    } finally {
      setAiLoading(false);
    }
  };

  const handleGeneratePractice = async () => {
    if (generatingPractice || !exam || !onPracticeExam) return;
    setGeneratingPractice(true);
    try {
      const response = await aiGeneratePracticeExam({
        subject: exam.subject,
        grade: exam.grade ?? 0,
        topics: focusTopics,
        count: 8,
        difficulty: 'trung bình',
        examTitle: `Bài luyện tập bù - ${exam.title}`,
      });
      const questions = Array.isArray(response.questions) ? response.questions : [];
      const generated = buildPracticeExamFromQuestions({
        examTitle: typeof response.examTitle === 'string' && response.examTitle ? response.examTitle : `Bài luyện tập bù - ${exam.title}`,
        subject: exam.subject,
        grade: exam.grade,
        topics: focusTopics,
        questions,
      });
      if (generated) onPracticeExam(generated);
    } catch {
      // Bỏ qua lỗi AI — không chặn kết quả.
    } finally {
      setGeneratingPractice(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 font-sans dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur no-print dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-500 transition hover:bg-slate-50"
          >
            <ArrowLeft className="size-4" />
            Về danh sách đề
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            <Printer className="size-4" />
            In kết quả
          </button>
            <ThemeToggle />
          </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 p-4 pb-16 sm:p-6 lg:p-8">
        <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 p-6 text-white shadow-xl shadow-emerald-900/20 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-50 ring-1 ring-white/20">
                <CheckCircle2 className="size-3.5" />
                Đã nộp bài thành công
              </div>
              <h1 className="mt-3 text-xl font-bold sm:text-2xl">{submission.examTitle}</h1>
              <p className="mt-1 text-xs font-medium text-emerald-100/90">
                {submission.studentName} · {submission.studentClass} · {submission.submittedAt}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4 ring-1 ring-white/20">
              <svg viewBox="0 0 128 128" className="size-24 shrink-0 -rotate-90" role="img" aria-label={`Tỷ lệ phần trăm ${scorePercent}%`}>
                <circle cx="64" cy="64" r={scoreRingRadius} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="10" />
                <circle
                  cx="64"
                  cy="64"
                  r={scoreRingRadius}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={scoreRingCircumference}
                  strokeDashoffset={scoreRingCircumference * (1 - scorePercent / 100)}
                  transform="rotate(-90 64 64)"
                />
              </svg>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-100/80">
                  {pending ? 'Điểm tạm tính' : 'Tổng điểm'}
                </p>
                <p className="text-3xl font-bold leading-none">
                  {formatNumber(submission.score)}
                  <span className="ml-1 text-sm font-bold text-emerald-100/80">điểm</span>
                </p>
                <p className="mt-1 text-xs font-bold text-emerald-50">{scorePercent}% thang điểm</p>
              </div>
            </div>
          </div>

          <div className={cn('mt-6 grid grid-cols-2 gap-3', hasExtras ? 'sm:grid-cols-6' : 'sm:grid-cols-5')}>
            {[
              { label: 'Trắc nghiệm', value: `${formatNumber(mcqScore)}đ` },
              ...(hasExtras ? [{ label: 'Mở rộng', value: `${formatNumber(extraScore)}đ` }] : []),
              { label: 'TL ngắn', value: `${formatNumber(shortAnswerScore)}đ` },
              { label: 'Tự luận', value: `${formatNumber(essayScore)}đ` },
              { label: 'Câu đúng TN', value: `${submission.mcqCorrectCount}/${submission.mcqCount}` },
              { label: 'Trạng thái', value: pending ? 'Chờ chấm' : 'Hoàn tất' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-white/10 px-3 py-2.5 ring-1 ring-white/10">
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-100/70">{item.label}</p>
                <p className="mt-0.5 text-sm font-bold">{item.value}</p>
              </div>
            ))}
          </div>

          {pending ? (
            <div className="mt-4 flex items-start gap-2 rounded-2xl bg-white/10 px-4 py-3 text-xs font-medium text-emerald-50 ring-1 ring-white/10">
              <Clock3 className="mt-0.5 size-4 shrink-0" />
              Phần tự luận đang chờ giáo viên chấm. Điểm tổng sẽ được cập nhật sau khi giáo viên hoàn tất.
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Award className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Chi tiết trắc nghiệm</h2>
                <p className="text-xs font-medium text-slate-500">Đáp án đúng màu xanh, câu sai màu đỏ</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                {correctPercent}% chính xác
              </span>
              {explanationEnabled &&
              (submission.correctMcqAnswers.length > 0 || shortAnswerDetails.length > 0) ? (
                <button
                  type="button"
                  onClick={() => setShowExplanation((current) => !current)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition',
                    showExplanation
                      ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                      : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-800',
                  )}
                  aria-pressed={showExplanation}
                >
                  <Lightbulb className="size-3.5" />
                  {showExplanation ? 'Ẩn lời giải' : 'Xem lời giải'}
                </button>
              ) : null}
            </div>
          </div>

          {submission.correctMcqAnswers.length > 0 ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {submission.correctMcqAnswers.map((correctOption, index) => {
                const studentOption = submission.studentMcqAnswers[index];
                const isCorrect = studentOption === correctOption;
                return (
                  <div
                    key={index}
                    className={cn(
                      'rounded-2xl border px-3 py-2.5',
                      isCorrect ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/60',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isCorrect ? (
                          <CheckCircle2 className="size-4 text-emerald-600" />
                        ) : (
                          <CircleX className="size-4 text-rose-500" />
                        )}
                        <span className="text-xs font-bold text-slate-800">Câu {index + 1}</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-slate-600">
                          Bạn chọn:{' '}
                          <span className={isCorrect ? 'text-emerald-700' : 'text-rose-600'}>
                            {studentOption !== undefined ? OPTION_LABELS[studentOption] : 'Bỏ trống'}
                          </span>
                        </p>
                        {!isCorrect ? (
                          <p className="text-xs font-semibold text-slate-500">
                            Đáp án: <span className="font-bold text-emerald-700">{OPTION_LABELS[correctOption]}</span>
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {submission.mcqQuestions?.[index] ? (
                      <div className="mt-1.5">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug text-slate-500">
                          {submission.mcqQuestions[index]!.content}
                        </p>
                      </div>
                    ) : null}

                    {showExplanation && explanationEnabled ? (
                      <div className="mt-2 border-t border-slate-200/70 pt-2">
                        {getExplanation(index)?.text ? (
                          <p className="whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600">
                            {getExplanation(index)?.text}
                          </p>
                        ) : (
                          <p className="text-xs font-medium italic text-slate-500">
                            Không có lời giải cho câu này.
                          </p>
                        )}
                        {getExplanation(index)?.images && getExplanation(index)!.images.length > 0 ? (
                          <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                            {getExplanation(index)!.images.map((image, imageIndex) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={imageIndex}
                                src={image}
                                alt={`Lời giải câu ${index + 1} - ảnh ${imageIndex + 1}`}
                                onClick={() => setPreviewImage(image)}
                                className="h-16 w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-900 object-contain p-0.5"
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 text-xs font-medium text-slate-500">Bài thi không có phần trắc nghiệm.</p>
          )}
        </section>

        {hasExtras ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                  <Award className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Phần trắc nghiệm mở rộng</h2>
                  <p className="text-xs font-medium text-slate-500">
                    TN nhiều đáp án và Đúng/Sai — hệ thống tự động chấm
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
                {formatNumber(extraScore)}đ
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {extraDetails.map((detail, index) => {
                const correct = detail.correct;
                return (
                  <div
                    key={`${detail.questionId}-${index}`}
                    className={cn(
                      'rounded-2xl border p-3',
                      correct ? 'border-emerald-200 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/50',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {correct ? (
                          <CheckCircle2 className="size-4 text-emerald-600" />
                        ) : (
                          <CircleX className="size-4 text-rose-500" />
                        )}
                        <span className="text-xs font-bold text-slate-800">{detail.questionLabel}</span>
                        <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {EXTRA_KIND_LABELS[detail.kind] ?? detail.kind}
                        </span>
                      </div>
                      <span className={cn('text-xs font-bold', correct ? 'text-emerald-700' : 'text-rose-600')}>
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>

                    {detail.questionContent ? (
                      <p className="mt-2 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600">
                        {detail.questionContent}
                      </p>
                    ) : null}

                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Bạn chọn
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 text-xs font-bold',
                            correct ? 'text-emerald-700' : 'text-rose-600',
                          )}
                        >
                          {detail.studentAnswer || 'Bỏ trống'}
                        </p>
                      </div>
                      {!correct ? (
                        <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Đáp án đúng
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-emerald-700">{detail.correctAnswer}</p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {shortAnswerDetails.length > 0 ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Award className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Phần trả lời ngắn</h2>
                  <p className="text-xs font-medium text-slate-500">
                    Hệ thống tự động chấm theo đáp án của giáo viên
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700">
                {formatNumber(shortAnswerScore)}đ
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {shortAnswerDetails.map((detail, index) => {
                const correct = detail.correct;
                return (
                  <div
                    key={`${detail.questionId}-${index}`}
                    className={cn(
                      'rounded-2xl border p-3',
                      correct
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-rose-200 bg-rose-50/50',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {correct ? (
                          <CheckCircle2 className="size-4 text-emerald-600" />
                        ) : (
                          <CircleX className="size-4 text-rose-500" />
                        )}
                        <span className="text-xs font-bold text-slate-800">
                          {detail.questionLabel}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-bold',
                          correct ? 'text-emerald-700' : 'text-rose-600',
                        )}
                      >
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>

                    {detail.questionContent ? (
                      <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600">
                        {detail.questionContent}
                      </p>
                    ) : null}

                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Bạn trả lời
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 text-xs font-bold',
                            correct ? 'text-emerald-700' : 'text-rose-600',
                          )}
                        >
                          {detail.studentAnswer || 'Bỏ trống'}
                        </p>
                      </div>
                      {!correct ? (
                        <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Đáp án đúng
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-emerald-700">
                            {detail.correctAnswer}
                          </p>
                        </div>
                      ) : null}
                    </div>

                    {showExplanation && explanationEnabled ? (
                      <div className="mt-2 border-t border-slate-200/70 pt-2">
                        {detail.explanation?.text ? (
                          <p className="whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600">
                            {detail.explanation.text}
                          </p>
                        ) : (
                          <p className="text-xs font-medium italic text-slate-500">
                            Không có lời giải cho câu này.
                          </p>
                        )}
                        {detail.explanation?.images && detail.explanation.images.length > 0 ? (
                          <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                            {detail.explanation.images.map((image, imageIndex) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={imageIndex}
                                src={image}
                                alt={`Lời giải ${detail.questionLabel} - ảnh ${imageIndex + 1}`}
                                onClick={() => setPreviewImage(image)}
                                className="h-16 w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-900 object-contain p-0.5"
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {submission.essayDetails.length > 0 ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-sm font-bold text-slate-900">Phần tự luận</h2>
              <p className="text-xs font-medium text-slate-500">
                {pending ? 'Bài làm đã được gửi tới giáo viên để chấm điểm.' : 'Điểm và nhận xét từ giáo viên.'}
              </p>
            </div>

            <div className="mt-4 space-y-3">
              {submission.essayDetails.map((detail, index) => (
                <div key={`${detail.questionId}-${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-white text-xs font-bold text-teal-700 shadow-sm ring-1 ring-slate-200">
                        {index + 1}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">{detail.questionLabel}</h3>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                      {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)} điểm
                    </span>
                  </div>

                  {detail.questionContent ? (
                    <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600">{detail.questionContent}</p>
                  ) : null}

                  {detail.studentImages.length > 0 ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {detail.studentImages.map((image, imageIndex) => (
                        <button
                          key={imageIndex}
                          type="button"
                          onClick={() => setPreviewImage(image)}
                          className="flex h-24 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image} alt={`Bài làm ${imageIndex + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs font-semibold text-rose-500">Không có ảnh bài làm cho câu này.</p>
                  )}

                  {detail.comment ? (
                    <div className="mt-3 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Nhận xét của giáo viên</p>
                      <p className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700">{detail.comment}</p>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {answerKey?.enabled && (answerKey.text.trim() || answerKey.images.length > 0) ? (
          <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-emerald-100 bg-emerald-50/70 p-4 sm:p-6">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <KeyRound className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Đáp án của đề</h2>
                <p className="text-xs font-medium text-slate-500">
                  Đáp án đầy đủ do giáo viên công bố sau khi học sinh nộp bài.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-6">
              {answerKey.text.trim() ? (
                <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70">
                  <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-slate-700">
                    {answerKey.text}
                  </p>
                </div>
              ) : null}

              {answerKey.images.length > 0 ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {answerKey.images.map((image, index) => (
                    <button
                      key={`${index}-${image.slice(-24)}`}
                      type="button"
                      onClick={() => setPreviewImage(image)}
                      className="flex h-40 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image}
                        alt={`Ảnh đáp án ${index + 1}`}
                        className="max-h-full max-w-full rounded-lg object-contain"
                      />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {diagnosticReport ? (
          <DiagnosticPanel
            report={diagnosticReport}
            exam={exam}
            submission={submission}
            aiReport={aiReport}
            onRunAi={handleRunAiAnalysis}
            aiLoading={aiLoading}
            onGeneratePractice={handleGeneratePractice}
            generatingPractice={generatingPractice}
          />
        ) : null}

        {submission.mcqImages.length > 0 ? (
          <details className="group rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <summary className="cursor-pointer list-none px-5 py-4 text-sm font-bold text-slate-700 marker:hidden">
              <span className="flex items-center justify-between gap-2">
                Xem lại ảnh đề trắc nghiệm
                <span className="text-xs font-bold text-emerald-600 group-open:hidden">Mở</span>
                <span className="hidden text-xs font-bold text-slate-500 group-open:inline">Đóng</span>
              </span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 p-4">
              {submission.mcqImages.map((image, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setPreviewImage(image)}
                  className="block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-1"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt={`Trang đề ${index + 1}`} className="w-full rounded-xl object-contain" />
                </button>
              ))}
            </div>
          </details>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row no-print">
          <button
            type="button"
            onClick={onBack}
            className="flex-1 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:from-emerald-700 hover:to-teal-700"
          >
            Về danh sách đề thi
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
          >
            In kết quả
          </button>
        </div>
      </main>

      {previewImage ? (
        <button
          type="button"
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/85 p-4"
          aria-label="Đóng ảnh"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewImage} alt="Ảnh phóng to" className="max-h-[90vh] max-w-full rounded-2xl object-contain shadow-2xl" />
          <span className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white">
            <X className="size-5" />
          </span>
        </button>
      ) : null}
    </div>
  );
}
