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
} from 'lucide-react';
import type { Exam, ExamAnswerKey, ExtraQuestion, McqExplanation, Submission } from '@/lib/types';
import { EXTRA_KIND_LABELS, OPTION_LABELS } from '@/lib/types';
import { loadExams } from '@/lib/storage';
import { fetchExamFromCloud } from '@/lib/supabase';
import { aiAnalyzeResult, aiGeneratePracticeExam } from '@/lib/ai';
import { analyzeDiagnostically, buildDiagnosticInput } from '@/lib/diagnostic';
import type { DiagnosticReport } from '@/lib/diagnostic';
import { cn, formatNumber, isPending, progressPercent, round1 } from '@/lib/utils';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/FeedbackProvider';
import { DiagnosticPanel } from '@/components/student/DiagnosticPanel';

type ExamResultProps = {
  submission: Submission;
  onBack: () => void;
  /** Mở bài luyện tập bù do AI tạo từ lỗ hổng của bài nộp này (chế độ ôn tập). */
  onPracticeExam?: (exam: Exam) => void;
};

function normalizePracticeKind(rawKind: unknown, question: Record<string, unknown>): string {
  const value = typeof rawKind === 'string' ? rawKind.trim().toLowerCase() : '';
  if (value === 'mcq' || value.includes('trắc nghiệm 1') || value === 'trắc nghiệm' || value === 'trac nghiem') {
    return Array.isArray(question.correctIndexes) ? 'multi-mcq' : 'mcq';
  }
  if (value === 'multi-mcq' || value.includes('nhiều đáp án') || value.includes('nhieu dap an')) return 'multi-mcq';
  if (value === 'true-false' || value.includes('đúng/sai') || value.includes('dung/sai') || value.includes('đúng sai')) return 'true-false';
  if (value === 'fill-blank' || value.includes('điền khuyết') || value.includes('dien khuyet')) return 'fill-blank';
  if (value === 'calculation' || value.includes('tính toán') || value.includes('tinh toan')) return 'calculation';
  if (value === 'short' || value.includes('trả lời ngắn') || value.includes('tra loi ngan')) return 'short';
  if (value === 'essay' || value.includes('tự luận') || value.includes('tu luan')) return 'essay';
  // Tự suy luận theo cấu trúc trường nếu AI trả nhãn khác.
  if (Array.isArray(question.statements) && question.statements.length > 0) return 'true-false';
  if (Array.isArray(question.correctIndexes) && question.correctIndexes.length > 0) return 'multi-mcq';
  if (Array.isArray(question.options) && question.options.length > 0) return 'mcq';
  if (Array.isArray(question.subParts) && question.subParts.length > 0) return 'essay';
  if (typeof question.answer === 'string' || Array.isArray(question.blanks)) return 'short';
  return 'mcq';
}

export function buildPracticeExamFromQuestions(input: {
  examTitle: string;
  subject: string;
  grade?: number;
  topics: string[];
  questions: Array<Record<string, unknown>>;
}): Exam | null {
  const mcqQuestions: NonNullable<Exam['mcqQuestions']> = [];
  const mcqCorrectIndexes: number[] = [];
  const mcqExplanations: McqExplanation[] = [];
  const extraQuestions: ExtraQuestion[] = [];
  const shortAnswerQuestions: Exam['shortAnswerQuestions'] = [];
  const essayQuestions: Exam['essayQuestions'] = [];

  for (const question of input.questions) {
    const kind = normalizePracticeKind(question.kind, question);
    const content = typeof question.content === 'string' ? question.content.trim() : '';
    const topic = typeof question.topic === 'string' && question.topic ? question.topic : input.topics[0] ?? 'Chung';
    const level = typeof question.level === 'string' && question.level ? question.level : 'thông hiểu';
    const points = Math.max(0.25, Number(question.points) || 1);
    const explanationText = typeof question.explanation === 'string' ? question.explanation.trim() : '';

    if (kind === 'mcq') {
      const options = Array.isArray(question.options)
        ? (question.options as unknown[]).slice(0, 4).map((option) => String(option ?? '').trim())
        : [];
      while (options.length < 4) options.push('');
      const correctIndex = Math.min(3, Math.max(0, Math.round(Number(question.correctIndex ?? 0) || 0)));
      mcqQuestions.push({
        content,
        options,
        topic,
        level,
      });
      mcqCorrectIndexes.push(correctIndex);
      mcqExplanations.push({ text: explanationText, images: [] });
      continue;
    }

    if (kind === 'multi-mcq') {
      const options = Array.isArray(question.options)
        ? (question.options as unknown[]).slice(0, 4).map((option) => String(option ?? '').trim())
        : [];
      while (options.length < 4) options.push('');
      const correctIndexes = Array.isArray(question.correctIndexes)
        ? [...new Set((question.correctIndexes as unknown[]).map((v) => Math.min(3, Math.max(0, Math.round(Number(v) || 0)))))]
        : [0];
      extraQuestions.push({
        id: `ai-extra-${extraQuestions.length + 1}`,
        kind: 'multi-mcq',
        questionLabel: `Câu ${mcqQuestions.length + extraQuestions.length + 1}`,
        points,
        content,
        options,
        correctIndexes,
        explanation: explanationText ? { text: explanationText, images: [] } : undefined,
        topic,
        level,
      });
      continue;
    }

    if (kind === 'true-false') {
      const statements = Array.isArray(question.statements)
        ? (question.statements as Array<{ text?: unknown; answer?: unknown }>).slice(0, 4).map((s) => ({
            text: String(s?.text ?? '').trim(),
            answer: s?.answer === true || s?.answer === 'true' || s?.answer === 'Đúng' || s?.answer === 'đúng',
          }))
        : [];
      if (statements.length > 0) {
        extraQuestions.push({
          id: `ai-extra-${extraQuestions.length + 1}`,
          kind: 'true-false',
          questionLabel: `Câu ${mcqQuestions.length + extraQuestions.length + 1}`,
          points,
          content,
          statements,
          explanation: explanationText ? { text: explanationText, images: [] } : undefined,
          topic,
          level,
        });
      }
      continue;
    }

    if (kind === 'short' || kind === 'fill-blank' || kind === 'calculation') {
      let answer = typeof question.answer === 'string' ? question.answer.trim() : String(question.answer ?? '').trim();
      if (kind === 'fill-blank' && !answer && Array.isArray(question.blanks)) {
        answer = (question.blanks as Array<{ answer?: unknown }>)
          .map((b) => String(b?.answer ?? '').trim())
          .filter(Boolean)
          .join(' | ');
      }
      shortAnswerQuestions.push({
        id: `ai-short-${shortAnswerQuestions.length + 1}`,
        questionLabel: `Câu ${mcqQuestions.length + extraQuestions.length + shortAnswerQuestions.length + 1}`,
        points,
        content,
        answer,
        kind: kind === 'fill-blank' ? 'fill-blank' : kind === 'calculation' ? 'calculation' : 'text',
        explanation: explanationText ? { text: explanationText, images: [] } : undefined,
        topic,
        level,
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
        : [{ label: 'a', content, points }];
      essayQuestions.push({
        id: `ai-essay-${essayQuestions.length + 1}`,
        questionLabel: `Câu ${mcqQuestions.length + extraQuestions.length + shortAnswerQuestions.length + essayQuestions.length + 1}`,
        points,
        subParts,
        topic,
        level,
      });
    }
  }

  const mcqCount = mcqQuestions.length;
  if (mcqCount === 0 && extraQuestions.length === 0 && shortAnswerQuestions.length === 0 && essayQuestions.length === 0) {
    return null;
  }

  const mcqPointPerQ = 1;
  const totalPoints = round1(
    mcqCount * mcqPointPerQ +
      extraQuestions.reduce((sum, q) => sum + q.points, 0) +
      shortAnswerQuestions.reduce((sum, q) => sum + q.points, 0) +
      essayQuestions.reduce((sum, q) => sum + q.points, 0),
  );

  return {
    id: `ai-practice-${Date.now()}`,
    title: input.examTitle,
    subject: input.subject,
    grade: input.grade as Exam['grade'],
    durationMinutes: 30,
    totalPoints: Math.max(1, totalPoints),
    type: 'practice',
    status: 'Đã xuất bản',
    mcqImages: [],
    mcqCount,
    mcqPointPerQ,
    mcqAnswers: mcqCorrectIndexes,
    mcqQuestions: mcqQuestions.length > 0 ? mcqQuestions : [],
    mcqExplanationEnabled: true,
    mcqExplanations,
    extraQuestions,
    shortAnswerQuestions,
    essayQuestions,
    createdAt: new Date().toISOString(),
  };
}

export function ExamResult({ submission, onBack, onPracticeExam }: ExamResultProps) {
  const toast = useToast();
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
  const inferredMaxPoints =
    exam && exam.totalPoints > 0
      ? exam.totalPoints
      : Math.max(
          10,
          submission.score,
          extraDetails.reduce((sum, d) => sum + d.maxPoints, 0) +
            shortAnswerDetails.reduce((sum, d) => sum + d.maxPoints, 0) +
            submission.essayDetails.reduce((sum, d) => sum + d.maxPoints, 0),
        );
  const scorePercent =
    inferredMaxPoints > 0 ? Math.min(100, Math.max(0, Math.round((submission.score / inferredMaxPoints) * 100))) : 0;

  const diagnosticAnswers = useMemo(() => {
    try {
      return buildDiagnosticInput(submission, exam).answers;
    } catch {
      return [];
    }
  }, [exam, submission]);

  const localDiagnostic = useMemo<DiagnosticReport | null>(() => {
    if (diagnosticAnswers.length === 0) return null;
    try {
      return analyzeDiagnostically(buildDiagnosticInput(submission, exam));
    } catch {
      return null;
    }
  }, [diagnosticAnswers.length, exam, submission]);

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
    if (aiLoading || diagnosticAnswers.length === 0) return;
    setAiLoading(true);
    try {
      const response = await aiAnalyzeResult({
        examTitle: submission.examTitle,
        subject: exam?.subject || 'Chung',
        grade: exam?.grade,
        totalPoints: inferredMaxPoints,
        durationMinutes: exam?.durationMinutes || 45,
        studentScore: submission.score,
        mcqCorrectCount: submission.mcqCorrectCount,
        mcqCount: submission.mcqCount,
        timeSpentSeconds: submission.timeSpentSeconds,
        answers: diagnosticAnswers,
      });
      if (response.report) {
        setAiReport(response.report as unknown as DiagnosticReport);
        toast.success('Đã hoàn tất phân tích sâu AI', 'Báo cáo đã được cập nhật chi tiết bên dưới.');
      }
    } catch (error) {
      toast.error(
        'Không thể phân tích bằng AI',
        error instanceof Error ? error.message : 'Vui lòng kiểm tra kết nối hoặc API key Gemini.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleGeneratePractice = async () => {
    if (generatingPractice || !onPracticeExam) return;
    setGeneratingPractice(true);
    try {
      const subject = exam?.subject || 'Chung';
      const title = exam?.title || submission.examTitle;
      const response = await aiGeneratePracticeExam({
        subject,
        grade: exam?.grade ?? 9,
        topics: focusTopics,
        count: 6,
        difficulty: 'trung bình',
        examTitle: `Bài luyện tập bù - ${title}`,
      });
      const questions = Array.isArray(response.questions) ? response.questions : [];
      const generated = buildPracticeExamFromQuestions({
        examTitle: typeof response.examTitle === 'string' && response.examTitle ? response.examTitle : `Bài luyện tập bù - ${title}`,
        subject,
        grade: exam?.grade,
        topics: focusTopics,
        questions,
      });
      if (generated) {
        toast.success('Đã tạo bài luyện tập bù', `${questions.length} câu hỏi xoáy vào các chủ đề cần ôn.`);
        onPracticeExam(generated);
      } else {
        toast.info('Chưa tạo được bài luyện tập', 'AI chưa trả về câu hỏi hợp lệ. Vui lòng thử lại.');
      }
    } catch (error) {
      toast.error(
        'Không thể tạo bài luyện tập',
        error instanceof Error ? error.message : 'Vui lòng kiểm tra kết nối hoặc API key Gemini.',
      );
    } finally {
      setGeneratingPractice(false);
    }
  };

  return (
    <div className="cosmic-page-bg min-h-screen font-sans dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-indigo-200/60 bg-white/80 backdrop-blur-xl no-print dark:border-indigo-400/15 dark:bg-[#060a1f]/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-white/70 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700 dark:border-indigo-400/20 dark:bg-white/5 dark:text-indigo-200 dark:hover:bg-white/10"
          >
            <ArrowLeft className="size-4" />
            Về danh sách đề
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-600/25 transition hover:brightness-110"
            >
              <Printer className="size-4" />
              In kết quả
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 p-4 pb-16 sm:p-6 lg:p-8">
        <section className="cosmic-starfield relative overflow-hidden rounded-[2rem] border border-indigo-400/30 bg-gradient-to-br from-[#070b26] via-[#171c54] to-[#0b2a47] p-6 text-white shadow-[0_24px_70px_-20px_rgba(79,70,229,0.6)] sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-16 size-56 rounded-full bg-cyan-400/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/4 size-64 rounded-full bg-fuchsia-500/20 blur-3xl" />

          <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/15 px-3 py-1 text-xs font-bold text-cyan-200">
                <CheckCircle2 className="size-3.5 text-emerald-300" />
                Đã nộp bài thành công
              </div>
              <h1 className="mt-3 text-xl font-bold sm:text-2xl">{submission.examTitle}</h1>
              <p className="mt-1 text-xs font-medium text-indigo-100/80">
                {submission.studentName} · {submission.studentClass} · {submission.submittedAt}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.08] p-4 backdrop-blur-md">
              <svg viewBox="0 0 128 128" className="size-24 shrink-0 -rotate-90" role="img" aria-label={`Tỷ lệ phần trăm ${scorePercent}%`}>
                <defs>
                  <linearGradient id="cosmicScoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="55%" stopColor="#818cf8" />
                    <stop offset="100%" stopColor="#34d399" />
                  </linearGradient>
                </defs>
                <circle cx="64" cy="64" r={scoreRingRadius} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="10" />
                <circle
                  cx="64"
                  cy="64"
                  r={scoreRingRadius}
                  fill="none"
                  stroke="url(#cosmicScoreGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={scoreRingCircumference}
                  strokeDashoffset={scoreRingCircumference * (1 - scorePercent / 100)}
                  className="transition-all duration-700"
                />
              </svg>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-200/80">
                  {pending ? 'Điểm tạm tính' : 'Tổng điểm'}
                </p>
                <p className="bg-gradient-to-r from-cyan-200 via-white to-emerald-200 bg-clip-text text-3xl font-bold leading-none text-transparent">
                  {formatNumber(submission.score)}
                  <span className="ml-1 text-sm font-bold text-indigo-200/80">điểm</span>
                </p>
                <p className="mt-1 text-xs font-bold text-cyan-200">{scorePercent}% thang điểm</p>
              </div>
            </div>
          </div>

          <div className={cn('relative z-10 mt-6 grid grid-cols-2 gap-3', hasExtras ? 'sm:grid-cols-6' : 'sm:grid-cols-5')}>
            {[
              { label: 'Trắc nghiệm', value: `${formatNumber(mcqScore)}đ` },
              ...(hasExtras ? [{ label: 'Mở rộng', value: `${formatNumber(extraScore)}đ` }] : []),
              { label: 'TL ngắn', value: `${formatNumber(shortAnswerScore)}đ` },
              { label: 'Tự luận', value: `${formatNumber(essayScore)}đ` },
              { label: 'Câu đúng TN', value: `${submission.mcqCorrectCount}/${submission.mcqCount}` },
              { label: 'Trạng thái', value: pending ? 'Chờ chấm' : 'Hoàn tất' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.08] px-3 py-2.5 backdrop-blur-md">
                <p className="text-xs font-bold uppercase tracking-wide text-indigo-200/75">{item.label}</p>
                <p className="mt-0.5 text-sm font-bold text-white">{item.value}</p>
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

        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Award className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Chi tiết trắc nghiệm</h2>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Đáp án đúng màu xanh, câu sai màu đỏ</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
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
                      ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/40'
                      : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-800 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-amber-500/15 dark:hover:text-amber-300',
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
                      isCorrect
                        ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/10',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isCorrect ? (
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <CircleX className="size-4 text-rose-500 dark:text-rose-400" />
                        )}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Câu {index + 1}</span>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                          Bạn chọn:{' '}
                          <span className={isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'}>
                            {studentOption !== undefined ? OPTION_LABELS[studentOption] : 'Bỏ trống'}
                          </span>
                        </p>
                        {!isCorrect ? (
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Đáp án: <span className="font-bold text-emerald-700 dark:text-emerald-300">{OPTION_LABELS[correctOption]}</span>
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {submission.mcqQuestions?.[index] ? (
                      <div className="mt-1.5">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug text-slate-500 dark:text-slate-400">
                          {submission.mcqQuestions[index]!.content}
                        </p>
                      </div>
                    ) : null}

                    {showExplanation && explanationEnabled ? (
                      <div className="mt-2 border-t border-slate-200/70 pt-2 dark:border-slate-700">
                        {getExplanation(index)?.text ? (
                          <p className="whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                            {getExplanation(index)?.text}
                          </p>
                        ) : (
                          <p className="text-xs font-medium italic text-slate-500 dark:text-slate-400">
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
                                className="h-16 w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-900 object-contain p-0.5 dark:border-slate-700"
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
            <p className="mt-4 text-xs font-medium text-slate-500 dark:text-slate-400">Bài thi không có phần trắc nghiệm.</p>
          )}
        </section>

        {hasExtras ? (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                  <Award className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần trắc nghiệm mở rộng</h2>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    TN nhiều đáp án và Đúng/Sai — hệ thống tự động chấm
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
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
                      correct
                        ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/10',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {correct ? (
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <CircleX className="size-4 text-rose-500 dark:text-rose-400" />
                        )}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{detail.questionLabel}</span>
                        <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {EXTRA_KIND_LABELS[detail.kind] ?? detail.kind}
                        </span>
                      </div>
                      <span className={cn('text-xs font-bold', correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>

                    {detail.questionContent ? (
                      <p className="mt-2 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {detail.questionContent}
                      </p>
                    ) : null}

                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:ring-slate-700">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Bạn chọn
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 text-xs font-bold',
                            correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400',
                          )}
                        >
                          {detail.studentAnswer || 'Bỏ trống'}
                        </p>
                      </div>
                      {!correct ? (
                        <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:ring-slate-700">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Đáp án đúng
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">{detail.correctAnswer}</p>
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
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  <Award className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần trả lời ngắn</h2>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Hệ thống tự động chấm theo đáp án của giáo viên
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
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
                        ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/10',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {correct ? (
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <CircleX className="size-4 text-rose-500 dark:text-rose-400" />
                        )}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {detail.questionLabel}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-bold',
                          correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>

                    {detail.questionContent ? (
                      <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {detail.questionContent}
                      </p>
                    ) : null}

                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:ring-slate-700">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Bạn trả lời
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 text-xs font-bold',
                            correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400',
                          )}
                        >
                          {detail.studentAnswer || 'Bỏ trống'}
                        </p>
                      </div>
                      {!correct ? (
                        <div className="rounded-xl bg-white/70 px-2.5 py-1.5 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:ring-slate-700">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Đáp án đúng
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            {detail.correctAnswer}
                          </p>
                        </div>
                      ) : null}
                    </div>

                    {showExplanation && explanationEnabled ? (
                      <div className="mt-2 border-t border-slate-200/70 pt-2 dark:border-slate-700">
                        {detail.explanation?.text ? (
                          <p className="whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                            {detail.explanation.text}
                          </p>
                        ) : (
                          <p className="text-xs font-medium italic text-slate-500 dark:text-slate-400">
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
                                className="h-16 w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-900 object-contain p-0.5 dark:border-slate-700"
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
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần tự luận</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {pending ? 'Bài làm đã được gửi tới giáo viên để chấm điểm.' : 'Điểm và nhận xét từ giáo viên.'}
              </p>
            </div>

            <div className="mt-4 space-y-3">
              {submission.essayDetails.map((detail, index) => (
                <div key={`${detail.questionId}-${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-white text-xs font-bold text-teal-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-teal-300 dark:ring-slate-700">
                        {index + 1}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{detail.questionLabel}</h3>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-slate-900 dark:text-emerald-300 dark:ring-emerald-500/30">
                      {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)} điểm
                    </span>
                  </div>

                  {detail.questionContent ? (
                    <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">{detail.questionContent}</p>
                  ) : null}

                  {detail.studentImages.length > 0 ? (
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {detail.studentImages.map((image, imageIndex) => (
                        <button
                          key={imageIndex}
                          type="button"
                          onClick={() => setPreviewImage(image)}
                          className="flex h-24 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-700"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image} alt={`Bài làm ${imageIndex + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs font-semibold text-rose-500 dark:text-rose-400">Không có ảnh bài làm cho câu này.</p>
                  )}

                  {detail.comment ? (
                    <div className="mt-3 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Nhận xét của giáo viên</p>
                      <p className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-200">{detail.comment}</p>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {answerKey?.enabled && (answerKey.text.trim() || answerKey.images.length > 0) ? (
          <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm dark:border-emerald-500/30 dark:bg-slate-900">
            <div className="flex items-center gap-2 border-b border-emerald-100 bg-emerald-50/70 p-4 sm:p-6 dark:border-emerald-500/20 dark:bg-emerald-500/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <KeyRound className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Đáp án của đề</h2>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Đáp án đầy đủ do giáo viên công bố sau khi học sinh nộp bài.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-6">
              {answerKey.text.trim() ? (
                <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200/70 dark:bg-slate-800 dark:ring-slate-700">
                  <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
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
                      className="flex h-40 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-700"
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
          <details className="group rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <summary className="cursor-pointer list-none px-5 py-4 text-sm font-bold text-slate-700 marker:hidden dark:text-slate-200">
              <span className="flex items-center justify-between gap-2">
                Xem lại ảnh đề trắc nghiệm
                <span className="text-xs font-bold text-emerald-600 group-open:hidden dark:text-emerald-400">Mở</span>
                <span className="hidden text-xs font-bold text-slate-500 group-open:inline dark:text-slate-400">Đóng</span>
              </span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 p-4 dark:border-slate-800">
              {submission.mcqImages.map((image, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setPreviewImage(image)}
                  className="block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-700"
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
            className="rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
