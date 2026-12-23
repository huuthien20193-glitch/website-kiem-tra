'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock3,
  Flag,
  ImagePlus,
  ListChecks,
  LoaderCircle,
  Send,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Exam, EssayQuestion, ExtraQuestion, ShortAnswerQuestion, Submission } from '@/lib/types';
import { EXTRA_KIND_LABELS, OPTION_LABELS, gradeLabel, subjectStyle } from '@/lib/types';
import { answerMatches, cn, formatClock, formatNumber, progressPercent, round1 } from '@/lib/utils';
import {
  addSubmission,
  buildSubmission,
  clearDraft,
  examDraftKey,
  gradeExtraQuestion,
  loadDraft,
  markSubmissionSynced,
  replaceSubmissionId,
  saveDraft,
} from '@/lib/storage';
import type { ExtraStudentAnswer } from '@/lib/storage';
import { imageFilesFromClipboard, optimizeImage } from '@/lib/image';
import { insertSubmissionToCloud } from '@/lib/supabase';
import { useConfirm, useToast } from '@/components/ui/FeedbackProvider';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

type ExamRoomProps = {
  exam: Exam;
  studentName: string;
  studentClass: string;
  onExit: () => void;
  onSubmitted: (submission: Submission) => void;
  practiceMode?: boolean;
  onPracticeFinish?: () => void;
  /** Tạo bài luyện tập bù lỗ hổng qua AI cho bài ôn tập vừa kết thúc. */
  onGeneratePractice?: (input: { exam: Exam; focusTopics: string[] }) => Promise<Exam | null>;
  /** Bài do AI tạo cho bài luyện tập bù — gọi để mở đề mới trong chế độ ôn tập. */
  onPracticeExam?: (exam: Exam) => void;
};

type ExamStep =
  | { key: string; kind: 'mcq'; index: number; label: string; points: number }
  | { key: string; kind: 'extra'; index: number; question: ExtraQuestion; label: string; points: number }
  | { key: string; kind: 'short'; index: number; question: ShortAnswerQuestion; label: string; points: number }
  | { key: string; kind: 'essay'; index: number; question: EssayQuestion; label: string; points: number };

function stepKeyOf(step: ExamStep) {
  if (step.kind === 'mcq') return `mcq:${step.index}`;
  if (step.kind === 'extra') return `extra:${String(step.question.id)}`;
  if (step.kind === 'short') return `short:${String(step.question.id)}`;
  return `essay:${String(step.question.id)}`;
}

function normalizeExtraAnswer(raw: unknown): ExtraStudentAnswer {
  const value = (raw ?? {}) as ExtraStudentAnswer;
  return {
    choices: Array.isArray(value.choices)
      ? value.choices
          .map((item) => Number(item))
          .filter((item) => Number.isInteger(item) && item >= 0 && item <= 3)
      : [],
    statements: Array.isArray(value.statements)
      ? value.statements.map((item) => (item === true || item === false ? item : null))
      : [],
  };
}

function isExtraAnswered(question: ExtraQuestion, answer?: ExtraStudentAnswer) {
  if (question.kind === 'multi-mcq') return (answer?.choices ?? []).length > 0;
  return (answer?.statements ?? []).some((value) => value === true || value === false);
}

function isStepAnswered(
  exam: Exam,
  step: ExamStep,
  answers: Record<number, number>,
  shortAnswers: Record<string, string>,
  essayImages: Record<string, string[]>,
  extraAnswers: Record<string, ExtraStudentAnswer>,
) {
  if (step.kind === 'mcq') {
    const value = answers[step.index];
    return value !== undefined && Number.isFinite(value);
  }
  if (step.kind === 'extra') {
    return isExtraAnswered(step.question, extraAnswers[String(step.question.id)]);
  }
  if (step.kind === 'short') {
    return (shortAnswers[String(step.question.id)] || '').trim().length > 0;
  }
  return (essayImages[String(step.question.id)] || []).length > 0;
}

type PracticeWrongItem = {
  key: string;
  label: string;
  kind: string;
  topic: string;
  level: string;
  studentAnswer: string;
  correctAnswer: string;
  topicKey: string;
};

type PracticeStats = {
  score: number;
  correct: { mcq: number; short: number; extra: number };
  wrong: PracticeWrongItem[];
};

const EMPTY_PRACTICE_STATS: PracticeStats = { score: 0, correct: { mcq: 0, short: 0, extra: 0 }, wrong: [] };

type QuestionPalettePanelProps = {
  steps: ExamStep[];
  flags: Record<string, boolean>;
  answeredKeys: Set<string>;
  currentKey: string;
  onSelect: (key: string) => void;
  /** Mở trình duyệt di động (mặc định: chỉ mở trên mobile). */
  onOpenMobile?: () => void;
};

function QuestionPalettePanel({
  steps,
  flags,
  answeredKeys,
  currentKey,
  onSelect,
  onOpenMobile,
}: QuestionPalettePanelProps) {
  const [filter, setFilter] = useState<'all' | 'unanswered' | 'flagged'>('all');

  const visibleSteps = useMemo(() => {
    const list = [...steps];
    if (filter === 'unanswered') return list.filter((step) => !answeredKeys.has(stepKeyOf(step)));
    if (filter === 'flagged') return list.filter((step) => Boolean(flags[stepKeyOf(step)]));
    return list;
  }, [steps, filter, answeredKeys, flags]);

  const flaggedCount = steps.filter((step) => Boolean(flags[stepKeyOf(step)])).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Bảng câu hỏi</h2>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-300">
            {answeredKeys.size}/{steps.length}
          </span>
          {onOpenMobile ? (
            <button
              type="button"
              onClick={onOpenMobile}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              aria-label="Mở bảng câu hỏi"
            >
              <ListChecks className="size-3.5" />
              Mở
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
        {(
          [
            { key: 'all', label: 'Tất cả' },
            { key: 'unanswered', label: 'Chưa làm' },
            { key: 'flagged', label: 'Cần xem lại' },
          ] as const
        ).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => setFilter(option.key)}
            className={cn(
              'flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition',
              filter === option.key
                ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-700 dark:text-emerald-300 dark:ring-slate-600'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="max-h-[46vh] space-y-1.5 overflow-auto pr-1 lg:max-h-none">
        {visibleSteps.map((step) => {
          const key = stepKeyOf(step);
          const answered = answeredKeys.has(key);
          const flagged = Boolean(flags[key]);
          const isCurrent = key === currentKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(key)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition',
                isCurrent
                  ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10'
                  : answered
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                    : 'border-slate-200 bg-white hover:border-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-600',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-black',
                  answered
                    ? 'bg-emerald-600 text-white'
                    : flagged
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
                )}
              >
                {answered ? <Check className="size-3.5" /> : step.kind === 'mcq' ? step.index + 1 : (step.label.replace('Câu ', '').split(' ')[0] || '')}
              </span>
              <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{step.label}</span>
              {flagged ? <span className="size-2 shrink-0 rounded-full bg-amber-500" /> : null}
            </button>
          );
        })}
        {visibleSteps.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">Không có câu nào trong mục này.</p>
        ) : null}
      </div>
      <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
        {flaggedCount > 0 ? `${flaggedCount} câu đang cần xem lại.` : 'Chạm vào câu để nhảy tới câu đó.'}
      </p>
    </div>
  );
}

export function ExamRoom({
  exam,
  studentName,
  studentClass,
  onExit,
  onSubmitted,
  practiceMode = false,
  onPracticeFinish,
  onGeneratePractice,
  onPracticeExam,
}: ExamRoomProps) {
  const toast = useToast();
  const confirm = useConfirm();

  const draftKey = useMemo(() => examDraftKey(exam.id, studentName), [exam.id, studentName]);
  const totalSeconds = exam.durationMinutes * 60;

  const [restored] = useState(() => {
    const draft = loadDraft(draftKey);
    const now = Date.now();
    const deadline = draft?.deadline && draft.deadline > now ? draft.deadline : now + totalSeconds * 1000;
    const extraAnswers: Record<string, ExtraStudentAnswer> = {};
    Object.entries(draft?.extraAnswers || {}).forEach(([key, value]) => {
      extraAnswers[key] = normalizeExtraAnswer(value);
    });
    return {
      mcqAnswers: draft?.mcqAnswers || {},
      shortAnswers: draft?.shortAnswers || {},
      essayImages: draft?.essayImages || {},
      extraAnswers,
      flags: draft?.flags || {},
      timings: draft?.questionTimings || {},
      deadline,
      timeLeft: Math.max(0, Math.ceil((deadline - now) / 1000)),
      activeStep: draft?.activeStep && Number.isFinite(Number(draft.activeStep)) ? Number(draft.activeStep) : 0,
    };
  });

  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>(restored.mcqAnswers);
  const [shortAnswers, setShortAnswers] = useState<Record<string, string>>(restored.shortAnswers);
  const [essayImages, setEssayImages] = useState<Record<string, string[]>>(restored.essayImages);
  const [extraAnswers, setExtraAnswers] = useState<Record<string, ExtraStudentAnswer>>(restored.extraAnswers);
  const [flags, setFlags] = useState<Record<string, boolean>>(restored.flags);
  const [timings, setTimings] = useState<Record<string, number>>(restored.timings);
  const [timeLeft, setTimeLeft] = useState(restored.timeLeft);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [practiceFinished, setPracticeFinished] = useState(false);
  const [practiceStats, setPracticeStats] = useState<PracticeStats>(EMPTY_PRACTICE_STATS);
  const [generatingPractice, setGeneratingPractice] = useState(false);
  const [shortChecks, setShortChecks] = useState<Record<string, { correct: boolean; answer: string }>>({});
  const [activeIndex, setActiveIndex] = useState<number>(restored.activeStep);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const answersRef = useRef<Record<number, number>>(restored.mcqAnswers);
  const shortAnswersRef = useRef<Record<string, string>>(restored.shortAnswers);
  const imagesRef = useRef<Record<string, string[]>>(restored.essayImages);
  const extraAnswersRef = useRef<Record<string, ExtraStudentAnswer>>(restored.extraAnswers);
  const flagsRef = useRef<Record<string, boolean>>(restored.flags);
  const timingsRef = useRef<Record<string, number>>(restored.timings);
  const deadlineRef = useRef<number>(restored.deadline);
  const submittedRef = useRef(false);
  const submitRef = useRef<(auto?: boolean) => void>(() => {});
  const stepKeyRef = useRef<string>('');
  const lastTickRef = useRef<number>(0);

  const steps = useMemo<ExamStep[]>(() => {
    const list: ExamStep[] = [];
    for (let index = 0; index < exam.mcqCount; index += 1) {
      list.push({ key: `mcq:${index}`, kind: 'mcq', index, label: `Câu ${index + 1}`, points: exam.mcqPointPerQ });
    }
    const extras = exam.extraQuestions ?? [];
    for (let index = 0; index < extras.length; index += 1) {
      const question = extras[index];
      list.push({ key: `extra:${String(question.id)}`, kind: 'extra', index, question, label: question.questionLabel, points: question.points });
    }
    const shorts = exam.shortAnswerQuestions;
    for (let index = 0; index < shorts.length; index += 1) {
      const question = shorts[index];
      list.push({ key: `short:${String(question.id)}`, kind: 'short', index, question, label: question.questionLabel, points: question.points });
    }
    const essays = exam.essayQuestions;
    for (let index = 0; index < essays.length; index += 1) {
      const question = essays[index];
      list.push({ key: `essay:${String(question.id)}`, kind: 'essay', index, question, label: question.questionLabel, points: question.points });
    }
    return practiceMode ? list.filter((step) => step.kind !== 'essay') : list;
  }, [exam, practiceMode]);

  const totalSteps = steps.length;
  const safeActiveIndex = steps.length > 0 ? Math.max(0, Math.min(activeIndex, steps.length - 1)) : 0;
  const activeStep = steps[safeActiveIndex] ?? null;
  const activeStepKey = activeStep ? stepKeyOf(activeStep) : '';

  useEffect(() => {
    stepKeyRef.current = activeStepKey;
  }, [activeStepKey]);

  useEffect(() => {
    if (practiceMode || practiceFinished) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);
      const nowTs = Date.now();
      const last = lastTickRef.current;
      if (nowTs - last >= 1000) {
        lastTickRef.current = nowTs;
        const key = stepKeyRef.current;
        if (key) {
          setTimings((current) => ({ ...current, [key]: (current[key] || 0) + 1 }));
        }
      }
      if (remaining <= 0) {
        clearInterval(timer);
        submitRef.current(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [practiceMode, practiceFinished]);

  useEffect(() => {
    answersRef.current = mcqAnswers;
  }, [mcqAnswers]);

  useEffect(() => {
    shortAnswersRef.current = shortAnswers;
  }, [shortAnswers]);

  useEffect(() => {
    imagesRef.current = essayImages;
  }, [essayImages]);

  useEffect(() => {
    extraAnswersRef.current = extraAnswers;
  }, [extraAnswers]);

  useEffect(() => {
    flagsRef.current = flags;
  }, [flags]);

  useEffect(() => {
    timingsRef.current = timings;
  }, [timings]);

  useEffect(() => {
    if (practiceMode) return;
    saveDraft(draftKey, {
      mcqAnswers,
      shortAnswers,
      essayImages,
      extraAnswers,
      flags,
      questionTimings: timings,
      deadline: deadlineRef.current,
      activeStep: String(totalSteps > 0 ? safeActiveIndex : 0),
    });
  }, [draftKey, essayImages, flags, mcqAnswers, practiceMode, shortAnswers, timings, extraAnswers, totalSteps, safeActiveIndex]);

  const submit = async (auto = false) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const submission: Submission = {
      ...buildSubmission(
        exam,
        studentName,
        studentClass,
        answersRef.current,
        shortAnswersRef.current,
        imagesRef.current,
        extraAnswersRef.current,
        timingsRef.current,
      ),
      timeSpentSeconds: Math.max(0, totalSeconds - timeLeft),
    };
    clearDraft(draftKey);
    addSubmission(submission);
    if (auto) {
      toast.warning('Hết giờ làm bài', 'Hệ thống đã tự động nộp bài làm của bạn.');
    }
    let savedSubmission = submission;
    const result = await insertSubmissionToCloud(submission);
    if (result.ok) {
      const savedId = result.id && result.id !== submission.id ? result.id : submission.id;
      if (savedId !== submission.id) {
        replaceSubmissionId(submission.id, savedId);
        savedSubmission = { ...submission, id: savedId };
      }
      markSubmissionSynced(savedId);
    } else {
      toast.warning(
        'Chưa đồng bộ được lên máy chủ',
        `${result.message ?? 'Vui lòng kiểm tra kết nối mạng.'} Bài làm vẫn được lưu trên thiết bị này và sẽ tự đồng bộ lại khi có kết nối.`,
      );
    }
    onSubmitted(savedSubmission);
  };

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (safeActiveIndex < steps.length - 1) setActiveIndex(safeActiveIndex + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (safeActiveIndex > 0) setActiveIndex(safeActiveIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [safeActiveIndex, steps.length]);

  const mcqAnsweredCount = Object.keys(mcqAnswers).filter((key) => {
    const index = Number(key);
    return index >= 0 && index < exam.mcqCount && Number.isFinite(mcqAnswers[index]);
  }).length;

  const shortAnsweredCount = exam.shortAnswerQuestions.filter(
    (question) => (shortAnswers[String(question.id)] || '').trim().length > 0,
  ).length;

  const essayAnsweredCount = exam.essayQuestions.filter(
    (question) => (essayImages[String(question.id)] || []).length > 0,
  ).length;

  const extraQuestions = useMemo(() => exam.extraQuestions ?? [], [exam.extraQuestions]);
  const hasExtras = extraQuestions.length > 0;
  const extraAnsweredCount = extraQuestions.filter((question) =>
    isExtraAnswered(question, extraAnswers[String(question.id)]),
  ).length;

  const answeredSteps = useMemo(() => {
    let answered = 0;
    for (const step of steps) {
      if (isStepAnswered(exam, step, mcqAnswers, shortAnswers, essayImages, extraAnswers)) answered += 1;
    }
    return answered;
  }, [exam, steps, mcqAnswers, shortAnswers, essayImages, extraAnswers]);

  const percent = progressPercent(answeredSteps, totalSteps);
  const urgent = timeLeft <= 300;
  const warning = timeLeft <= 600 && !urgent;

  const chooseAnswer = (questionIndex: number, optionIndex: number) => {
    setMcqAnswers((current) => ({ ...current, [questionIndex]: optionIndex }));
  };

  const addEssayFiles = async (questionId: string | number, files: File[]) => {
    if (files.length === 0) return;
    const key = String(questionId);
    setUploadingKey(key);
    try {
      const optimized = await Promise.all(files.map((file) => optimizeImage(file)));
      setEssayImages((current) => ({
        ...current,
        [key]: [...(current[key] || []), ...optimized],
      }));
      toast.success('Đã thêm ảnh bài làm', `${optimized.length} ảnh cho ${exam.essayQuestions.find((question) => String(question.id) === key)?.questionLabel || 'câu tự luận'}.`);
    } catch {
      toast.error('Không thể đọc ảnh', 'Vui lòng chọn tệp ảnh hợp lệ.');
    } finally {
      setUploadingKey(null);
    }
  };

  const removeEssayImage = (questionId: string | number, imageIndex: number) => {
    const key = String(questionId);
    setEssayImages((current) => ({
      ...current,
      [key]: (current[key] || []).filter((_, index) => index !== imageIndex),
    }));
  };

  const toggleExtraChoice = (questionId: string, optionIndex: number) => {
    const key = String(questionId);
    setExtraAnswers((current) => {
      const answer = current[key] ?? { choices: [], statements: [] };
      const choices = answer.choices ?? [];
      const next = choices.includes(optionIndex)
        ? choices.filter((value) => value !== optionIndex)
        : [...choices, optionIndex].sort((a, b) => a - b);
      return { ...current, [key]: { ...answer, choices: next } };
    });
  };

  const setExtraStatement = (questionId: string, statementIndex: number, value: boolean) => {
    const key = String(questionId);
    setExtraAnswers((current) => {
      const answer = current[key] ?? { choices: [], statements: [] };
      const statements = [...(answer.statements ?? [])];
      statements[statementIndex] = statements[statementIndex] === value ? null : value;
      return { ...current, [key]: { ...answer, statements } };
    });
  };

  const checkShortAnswer = (questionId: string, question: ShortAnswerQuestion) => {
    const value = shortAnswers[questionId] || '';
    const correct = answerMatches(value, question.answer);
    setShortChecks((current) => ({ ...current, [questionId]: { correct, answer: value } }));
  };

  const handleSubmitClick = async () => {
    if (practiceMode) {
      handleFinishPractice();
      return;
    }
    if (submittedRef.current) return;
    const unansweredMcq = Math.max(0, exam.mcqCount - mcqAnsweredCount);
    const unansweredExtra = Math.max(0, extraQuestions.length - extraAnsweredCount);
    const unansweredShort = Math.max(0, exam.shortAnswerQuestions.length - shortAnsweredCount);
    const missingEssayImages = exam.essayQuestions.filter(
      (question) => (essayImages[String(question.id)] || []).length === 0,
    ).length;

    const warnings: string[] = [];
    if (unansweredMcq > 0) warnings.push(`${unansweredMcq} câu trắc nghiệm chưa trả lời`);
    if (unansweredExtra > 0) warnings.push(`${unansweredExtra} câu mở rộng chưa trả lời`);
    if (unansweredShort > 0) warnings.push(`${unansweredShort} câu trả lời ngắn chưa điền`);
    if (missingEssayImages > 0) warnings.push(`${missingEssayImages} câu tự luận chưa nộp ảnh`);

    const confirmed = await confirm({
      title: 'Nộp bài kiểm tra?',
      message:
        warnings.length > 0
          ? `Bạn còn ${warnings.join(' và ')}. Sau khi nộp, bài làm sẽ không thể chỉnh sửa.`
          : 'Bạn đã hoàn thành tất cả câu hỏi. Nộp bài và kết thúc bài thi?',
      confirmLabel: 'Nộp bài',
      cancelLabel: 'Làm tiếp',
      tone: warnings.length > 0 ? 'warning' : 'primary',
    });

    if (confirmed) submit(false);
  };

  const handleFinishPractice = () => {
    let correctMcq = 0;
    const wrong: PracticeWrongItem[] = [];
    for (let index = 0; index < exam.mcqCount; index += 1) {
      const isCorrect = mcqAnswers[index] === exam.mcqAnswers[index];
      if (isCorrect) correctMcq += 1;
      if (!isCorrect) {
        const provenance = exam.mcqQuestions?.[index];
        wrong.push({
          key: `mcq:${index}`,
          label: `Câu ${index + 1}`,
          kind: 'mcq',
          topic: provenance?.topic || 'Chưa phân loại',
          level: provenance?.level || 'thông hiểu',
          studentAnswer: mcqAnswers[index] === undefined ? 'Bỏ trống' : ['A', 'B', 'C', 'D'][mcqAnswers[index]] ?? '?',
          correctAnswer: ['A', 'B', 'C', 'D'][exam.mcqAnswers[index]] ?? '?',
          topicKey: provenance?.topic || `mcq:${index}`,
        });
      }
    }

    let correctShort = 0;
    const wrongShorts: PracticeWrongItem[] = [];
    const shortScore = exam.shortAnswerQuestions.reduce((sum, question) => {
      const studentAns = (shortAnswers[String(question.id)] || '').trim();
      const isCorrect = answerMatches(studentAns, question.answer);
      if (isCorrect) {
        correctShort += 1;
        return sum + question.points;
      }
      wrongShorts.push({
        key: `short:${String(question.id)}`,
        label: question.questionLabel,
        kind: question.kind ?? 'short',
        topic: question.topic || 'Chưa phân loại',
        level: question.level || 'thông hiểu',
        studentAnswer: studentAns || 'Bỏ trống',
        correctAnswer: question.answer,
        topicKey: question.topic || `short:${String(question.id)}`,
      });
      return sum;
    }, 0);

    const gradedExtras = extraQuestions.map((question) =>
      gradeExtraQuestion(question, extraAnswers[String(question.id)]),
    );
    const extraScore = round1(gradedExtras.reduce((sum, item) => sum + item.score, 0));
    const extraCorrect = gradedExtras.filter((item) => item.detail.correct).length;
    const wrongExtras: PracticeWrongItem[] = [];
    for (const item of gradedExtras) {
      if (item.detail.correct) continue;
      wrongExtras.push({
        key: `extra:${String(item.detail.questionId)}`,
        label: item.detail.questionLabel,
        kind: item.detail.kind,
        topic: item.detail.topic || 'Chưa phân loại',
        level: item.detail.level || 'thông hiểu',
        studentAnswer: item.detail.studentAnswer || 'Bỏ trống',
        correctAnswer: item.detail.correctAnswer,
        topicKey: item.detail.topic || `extra:${String(item.detail.questionId)}`,
      });
    }

    const practiceMaxPoints = round1(
      exam.mcqCount * (exam.mcqPointPerQ || 0) +
        extraQuestions.reduce((sum, q) => sum + (q.points || 0), 0) +
        exam.shortAnswerQuestions.reduce((sum, q) => sum + (q.points || 0), 0),
    );
    const finalScore = round1(correctMcq * (exam.mcqPointPerQ || 0) + extraScore + shortScore);
    const allWrong = [...wrong, ...wrongExtras, ...wrongShorts];
    setPracticeStats({ score: finalScore, correct: { mcq: correctMcq, short: correctShort, extra: extraCorrect }, wrong: allWrong });
    setPracticeFinished(true);
    sessionStorage.setItem(
      `tht_practice_result_${exam.id}`,
      JSON.stringify({
        examTitle: exam.title,
        subject: exam.subject,
        correctCount: correctMcq + extraCorrect + correctShort,
        mcqCount: exam.mcqCount,
        extraCount: extraQuestions.length,
        shortCount: exam.shortAnswerQuestions.length,
        score: finalScore,
        totalPoints: practiceMaxPoints || exam.totalPoints,
        percent: Math.round((finalScore / (practiceMaxPoints || exam.totalPoints || 1)) * 100),
        studentName,
        studentClass,
        finishedAt: new Date().toLocaleString('vi-VN'),
      }),
    );
  };

  const focusTopicsForPractice = useMemo(() => {
    const topics = new Map<string, string>();
    for (const wrong of practiceStats.wrong) {
      if (!topics.has(wrong.topicKey)) topics.set(wrong.topicKey, wrong.topic);
    }
    return [...topics.values()].filter(Boolean);
  }, [practiceStats.wrong]);

  const handleGeneratePractice = async () => {
    if (!onGeneratePractice) return;
    const sourceExam: Exam = { ...exam, type: 'practice', essayQuestions: [] };
    const generated = await onGeneratePractice({ exam: sourceExam, focusTopics: focusTopicsForPractice });
    return generated;
  };

  const handleExit = async () => {
    const confirmed = await confirm({
      title: 'Thoát phòng thi?',
      message: practiceMode
        ? 'Bài ôn tập hiện tại chưa được lưu điểm. Bạn có chắc muốn thoát?'
        : 'Bài làm hiện tại đã được lưu nháp trên thiết bị này. Bạn có chắc muốn thoát?',
      confirmLabel: 'Thoát phòng thi',
      cancelLabel: 'Ở lại',
      tone: 'warning',
    });
    if (confirmed) onExit();
  };

  const goPrev = () => {
    if (safeActiveIndex > 0) setActiveIndex(safeActiveIndex - 1);
  };

  const goNext = () => {
    if (safeActiveIndex < steps.length - 1) setActiveIndex(safeActiveIndex + 1);
  };

  const answeredKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const step of steps) {
      if (isStepAnswered(exam, step, mcqAnswers, shortAnswers, essayImages, extraAnswers)) set.add(stepKeyOf(step));
    }
    return set;
  }, [exam, steps, mcqAnswers, shortAnswers, essayImages, extraAnswers]);

  return (
    <div className="cosmic-page-bg min-h-screen font-sans dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-indigo-200/60 bg-white/80 backdrop-blur-xl dark:border-indigo-400/15 dark:bg-[#060a1f]/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={handleExit}
            aria-label="Thoát phòng thi"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">Thoát</span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={cn('hidden shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ring-1 md:inline-flex', subjectStyle(exam.subject))}>
                {exam.subject}
              </span>
              <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-600/10 md:inline-flex dark:bg-indigo-500/10 dark:text-indigo-300">
                {gradeLabel(exam.grade)}
              </span>
              {practiceMode ? (
                <span className="hidden shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide ring-1 sm:inline-flex bg-teal-50 text-teal-700 ring-teal-600/10 dark:bg-teal-500/10 dark:text-teal-300">
                  ÔN TẬP
                </span>
              ) : null}
              <h1 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">{exam.title}</h1>
            </div>
            <p className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
              {studentName} · {exam.mcqCount} câu TN{hasExtras ? ` · ${extraQuestions.length} câu mở rộng` : ''} · {exam.shortAnswerQuestions.length} câu TLN · {exam.essayQuestions.length} câu TL
            </p>
          </div>

          <ThemeToggle />

          {practiceMode ? (
            <div className="flex items-center gap-1.5 rounded-2xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-300">
              <Sparkles className="size-3.5" />
              Ôn tập tự do
            </div>
          ) : (
            <div
              className={cn(
                'flex items-center gap-2 rounded-2xl border px-3 py-2 font-mono text-sm font-bold tabular-nums sm:text-base',
                urgent
                  ? 'animate-pulse border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300'
                  : warning
                    ? 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
              )}
            >
              <Clock3 className={cn('size-4', urgent && 'animate-pulse')} />
              {formatClock(timeLeft)}
            </div>
          )}

          {practiceMode ? (
            <button
              type="button"
              onClick={handleSubmitClick}
              className="btn-sheen inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-cyan-500/25 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Send className="size-4" />
              Kết thúc ôn tập
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmitClick}
              className="btn-sheen inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-600/30 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Send className="size-4" />
              Nộp bài
            </button>
          )}
        </div>

        <div className="h-1.5 w-full bg-indigo-100/80 dark:bg-indigo-950/80">
          <div
            className={cn(
              'h-full transition-all duration-500',
              practiceMode
                ? 'bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500'
                : urgent
                  ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                  : 'bg-gradient-to-r from-cyan-400 via-indigo-500 to-violet-500',
            )}
            style={{
              width: `${practiceMode ? percent : progressPercent(totalSeconds - timeLeft, totalSeconds)}%`,
            }}
          />
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 p-4 pb-16 sm:p-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:p-8">
        <div className="min-w-0 space-y-6">
          <div className="flex items-center gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-xs font-semibold text-indigo-800 backdrop-blur-md dark:border-indigo-400/25 dark:bg-indigo-500/10 dark:text-cyan-200">
            <Sparkles className="size-4 shrink-0 text-indigo-500 dark:text-cyan-300" />
            Bài làm được tự động lưu nháp trên thiết bị này. Nếu lỡ tải lại trang, bạn có thể làm tiếp.
          </div>

          {activeStep ? (
            <section
              key={activeStepKey}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 animate-question-in dark:border-slate-800 dark:bg-slate-800"
            >
              {activeStep.kind === 'mcq' ? (
                <McqStepBody
                  step={activeStep}
                  exam={exam}
                  mcqAnswers={mcqAnswers}
                  practiceMode={practiceMode}
                  onChoose={chooseAnswer}
                  onFlag={(key) => setFlags((current) => ({ ...current, [key]: !current[key] }))}
                  flagged={Boolean(flags[activeStepKey])}
                  onPreview={setPreviewImage}
                />
              ) : null}

              {activeStep.kind === 'extra' ? (
                <ExtraStepBody
                  step={activeStep}
                  extraAnswers={extraAnswers}
                  onToggleChoice={toggleExtraChoice}
                  onSetStatement={setExtraStatement}
                  onFlag={(key) => setFlags((current) => ({ ...current, [key]: !current[key] }))}
                  flagged={Boolean(flags[activeStepKey])}
                  onPreview={setPreviewImage}
                />
              ) : null}

              {activeStep.kind === 'short' ? (
                <ShortStepBody
                  step={activeStep}
                  shortAnswers={shortAnswers}
                  shortChecks={shortChecks}
                  onChange={(value) =>
                    setShortAnswers((current) => ({ ...current, [String(activeStep.question.id)]: value }))
                  }
                  onCheck={() =>
                    checkShortAnswer(String(activeStep.question.id), activeStep.question)
                  }
                  practiceMode={practiceMode}
                />
              ) : null}

              {activeStep.kind === 'essay' ? (
                <EssayStepBody
                  step={activeStep}
                  essayImages={essayImages}
                  uploadingKey={uploadingKey}
                  onAddFiles={(files) => addEssayFiles(String(activeStep.question.id), files)}
                  onRemoveImage={(imageIndex) => removeEssayImage(String(activeStep.question.id), imageIndex)}
                  onPreview={setPreviewImage}
                />
              ) : null}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-700">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={safeActiveIndex === 0}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Quay lại
                </button>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Câu {safeActiveIndex + 1} / {totalSteps}
                </span>
                {safeActiveIndex < steps.length - 1 ? (
                  <button
                    type="button"
                    onClick={goNext}
                    className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                  >
                    Câu tiếp theo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmitClick}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] dark:from-emerald-500 dark:to-teal-500 dark:shadow-emerald-500/20"
                  >
                    <Send className="size-4" />
                    {practiceMode ? 'Kết thúc ôn tập' : 'Nộp bài'}
                  </button>
                )}
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-800">
              <CheckCircle2 className="mx-auto size-8 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">Đề này không có câu hỏi nào.</p>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-800">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tiến độ bài làm</h2>
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-300">{percent}%</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-700">
                <p className="text-base font-bold text-slate-800 dark:text-slate-100">{mcqAnsweredCount}/{exam.mcqCount}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Trắc nghiệm</p>
              </div>
              {hasExtras ? (
                <div className="rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-700">
                  <p className="text-base font-bold text-slate-800 dark:text-slate-100">{extraAnsweredCount}/{extraQuestions.length}</p>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Mở rộng</p>
                </div>
              ) : null}
              <div className="rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-700">
                <p className="text-base font-bold text-slate-800 dark:text-slate-100">{shortAnsweredCount}/{exam.shortAnswerQuestions.length}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">TL ngắn</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 text-center dark:bg-slate-700">
                <p className="text-base font-bold text-slate-800 dark:text-slate-100">{essayAnsweredCount}/{exam.essayQuestions.length}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tự luận</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-800">
            <QuestionPalettePanel
              steps={steps}
              flags={flags}
              answeredKeys={answeredKeySet}
              currentKey={activeStepKey}
              onSelect={(key) => {
                const index = steps.findIndex((step) => stepKeyOf(step) === key);
                if (index >= 0) setActiveIndex(index);
                setPaletteOpen(false);
              }}
              onOpenMobile={() => setPaletteOpen(true)}
            />
          </section>

          {practiceMode ? (
            <button
              type="button"
              onClick={handleSubmitClick}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-teal-600/25 transition hover:from-teal-700 hover:to-emerald-700 active:scale-[0.98] dark:from-teal-500 dark:to-emerald-500 dark:shadow-teal-500/20"
            >
              <Send className="size-4" />
              Kết thúc ôn tập
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmitClick}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:from-emerald-700 hover:to-teal-700 active:scale-[0.98] dark:from-emerald-500 dark:to-teal-500 dark:shadow-emerald-500/20"
            >
              <Send className="size-4" />
              Nộp bài hoàn tất
            </button>
          )}
          <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
            {practiceMode ? 'Chế độ ôn tập · Không giới hạn thời gian' : `Thời gian còn lại: ${formatClock(timeLeft)}`}
          </p>
        </aside>
      </main>

      {paletteOpen ? (
        <div className="fixed inset-0 z-60 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setPaletteOpen(false)} />
          <div className="animate-pop-in absolute inset-x-0 bottom-0 max-h-[75vh] overflow-auto rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-slate-800">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Bảng câu hỏi</h3>
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
                aria-label="Đóng bảng câu hỏi"
              >
                <X className="size-4" />
              </button>
            </div>
            <QuestionPalettePanel
              steps={steps}
              flags={flags}
              answeredKeys={answeredKeySet}
              currentKey={activeStepKey}
              onSelect={(key) => {
                const index = steps.findIndex((step) => stepKeyOf(step) === key);
                if (index >= 0) setActiveIndex(index);
                setPaletteOpen(false);
              }}
            />
          </div>
        </div>
      ) : null}

      {practiceFinished ? (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-slate-950/90 p-6 sm:p-12">
          <div className="max-w-md w-full rounded-2xl border border-white/10 bg-white p-8 text-center shadow-2xl animate-pop-in dark:bg-slate-800">
            <div className="flex size-20 items-center justify-center rounded-full bg-teal-50 text-teal-600 mx-auto mb-6 dark:bg-teal-500/10 dark:text-teal-300">
              <CheckCircle2 className="size-10" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2 dark:text-slate-100">Bài ôn tập hoàn tất</h2>
            <p className="text-sm text-slate-500 mb-6 dark:text-slate-400">{exam.title}</p>
            <div className="space-y-3 text-left mb-8">
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">Đúng trắc nghiệm</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-300">
                  {practiceStats.correct.mcq}/{exam.mcqCount}
                </span>
              </div>
              {hasExtras ? (
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Đúng câu mở rộng</span>
                  <span className="font-bold text-violet-600 dark:text-violet-300">
                    {practiceStats.correct.extra}/{extraQuestions.length}
                  </span>
                </div>
              ) : null}
              {exam.shortAnswerQuestions.length > 0 ? (
                <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Đúng trả lời ngắn</span>
                  <span className="font-bold text-sky-600 dark:text-sky-300">
                    {practiceStats.correct.short}/{exam.shortAnswerQuestions.length}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between border-b border-slate-100 pb-2 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">Điểm số</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {formatNumber(practiceStats.score)} /{' '}
                  {formatNumber(
                    round1(
                      exam.mcqCount * (exam.mcqPointPerQ || 0) +
                        extraQuestions.reduce((sum, q) => sum + (q.points || 0), 0) +
                        exam.shortAnswerQuestions.reduce((sum, q) => sum + (q.points || 0), 0),
                    ) || exam.totalPoints,
                  )}{' '}
                  điểm
                </span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-slate-500 dark:text-slate-400">Tỉ lệ chính xác</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {Math.round(
                    ((practiceStats.correct.mcq + practiceStats.correct.extra + practiceStats.correct.short) /
                      Math.max(exam.mcqCount + extraQuestions.length + exam.shortAnswerQuestions.length, 1)) *
                      100,
                  )}
                  %
                </span>
              </div>
            </div>

            {practiceStats.wrong.length > 0 ? (
              <div className="mb-8 max-h-40 overflow-auto rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left dark:border-slate-700 dark:bg-slate-700">
                <p className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-300">
                  Câu cần xem lại
                </p>
                <ul className="space-y-1.5">
                  {practiceStats.wrong.slice(0, 8).map((wrong) => (
                    <li key={wrong.key} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-200">
                      {wrong.label}: bạn chọn {wrong.studentAnswer}, đáp án đúng là {wrong.correctAnswer} · {wrong.topic}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setPracticeFinished(false);
                  onPracticeFinish?.();
                }}
                className="w-full rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-teal-600/25 transition hover:from-teal-700 hover:to-emerald-700 active:scale-[0.98] dark:from-teal-500 dark:to-emerald-500 dark:shadow-teal-500/20"
              >
                Về trang chủ
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (generatingPractice) return;
                  setGeneratingPractice(true);
                  try {
                    const generated = await handleGeneratePractice();
                    if (generated) {
                      setPracticeFinished(false);
                      onPracticeExam?.(generated);
                    } else {
                      toast.info('Chưa tạo được bài luyện tập', 'AI chưa trả về câu hỏi hợp lệ. Vui lòng thử lại.');
                    }
                  } catch (error) {
                    toast.error(
                      'Không tạo được bài luyện tập',
                      error instanceof Error ? error.message : 'Vui lòng kiểm tra cấu hình AI rồi thử lại.',
                    );
                  } finally {
                    setGeneratingPractice(false);
                  }
                }}
                disabled={!onGeneratePractice || generatingPractice}
                className="w-full rounded-2xl border border-dashed border-teal-300 px-4 py-3 text-sm font-bold text-teal-700 transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-teal-500/40 dark:text-teal-300 dark:hover:bg-teal-500/10"
              >
                <span className="inline-flex items-center gap-1.5">
                  {generatingPractice ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  {generatingPractice ? 'Đang tạo bài luyện tập bù...' : 'Tạo bài luyện tập bù lỗ hổng'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {previewImage ? (
        <button
          type="button"
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/85 p-4"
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

type McqStepBodyProps = {
  step: Extract<ExamStep, { kind: 'mcq' }>;
  exam: Exam;
  mcqAnswers: Record<number, number>;
  practiceMode: boolean;
  onChoose: (questionIndex: number, optionIndex: number) => void;
  onFlag: (key: string) => void;
  flagged: boolean;
  onPreview: (image: string) => void;
};

function McqStepBody({ step, exam, mcqAnswers, practiceMode, onChoose, onFlag, flagged, onPreview }: McqStepBodyProps) {
  const questionIndex = step.index;
  const textQuestion = exam.mcqQuestions?.[questionIndex];
  const selected = mcqAnswers[questionIndex];
  const answered = selected !== undefined && Number.isFinite(selected);
  const isCorrectSelection = answered && selected === exam.mcqAnswers[questionIndex];
  const explanation = exam.mcqExplanations?.[questionIndex];

  const feedbackOpen = practiceMode && answered;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-600 text-xs font-bold text-white">
            {step.index + 1}
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {step.label} · Phần trắc nghiệm
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {formatNumber(step.points)} điểm/câu · Chọn một đáp án đúng
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onFlag(step.key)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition',
            flagged
              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-amber-500/40 dark:hover:text-amber-300',
          )}
        >
          <Flag className={cn('size-3.5', flagged && 'fill-amber-400 text-amber-500')} />
          {flagged ? 'Cần xem lại' : 'Đánh dấu'}
        </button>
      </div>

      {exam.mcqImages.length > 0 ? (
        <details className="group mt-4 rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
          <summary className="cursor-pointer list-none px-4 py-3 text-xs font-bold text-slate-700 marker:hidden dark:text-slate-200">
            <span className="flex items-center justify-between gap-2">
              Ảnh đề trắc nghiệm ({exam.mcqImages.length} trang)
              <span className="text-xs font-bold text-emerald-600 group-open:hidden dark:text-emerald-300">Mở</span>
              <span className="hidden text-xs font-bold text-slate-500 group-open:inline dark:text-slate-400">Đóng</span>
            </span>
          </summary>
          <div className="space-y-3 border-t border-slate-100 p-4 dark:border-slate-700">
            {exam.mcqImages.map((image, index) => (
              <button
                key={index}
                type="button"
                onClick={() => onPreview(image)}
                className="group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-1 text-left dark:border-slate-600"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt={`Trang đề ${index + 1}`} className="max-h-[560px] w-full rounded-xl object-contain" />
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-slate-950/70 px-2 py-1 text-xs font-bold text-white opacity-0 transition group-hover:opacity-100">
                  <ZoomIn className="size-3" /> Phóng to
                </span>
              </button>
            ))}
          </div>
        </details>
      ) : null}

      <div className="mt-4 rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-100 dark:bg-slate-700/60 dark:ring-slate-700">
        <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed text-slate-800 dark:text-slate-100">
          {textQuestion?.content.trim() || `Câu ${questionIndex + 1}: Xem nội dung trong ảnh đề và chọn đáp án đúng bên dưới.`}
        </p>
      </div>

      {textQuestion?.image ? (
        <button
          type="button"
          onClick={() => onPreview(textQuestion.image || '')}
          className="group relative mt-3 block w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={textQuestion.image}
            alt={`Hình minh họa câu ${questionIndex + 1}`}
            className="max-h-72 w-full rounded-lg object-contain"
          />
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-slate-950/70 px-2 py-1 text-xs font-bold text-white opacity-0 transition group-hover:opacity-100">
            <ZoomIn className="size-3" /> Phóng to
          </span>
        </button>
      ) : null}

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {OPTION_LABELS.map((label, optionIndex) => {
          const optionText = textQuestion?.options?.[optionIndex]?.trim();
          const hasAnyOptionText = Boolean(textQuestion?.options?.some((opt) => opt?.trim()));
          // Nếu câu hỏi có phương án văn bản nhưng một phương án trống, vẫn giữ đủ 4 đáp án A/B/C/D để học sinh chọn được.
          const isCorrectOption = exam.mcqAnswers[questionIndex] === optionIndex;
          const isSelected = selected === optionIndex;
          const state = feedbackOpen
            ? isCorrectOption
              ? 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
              : isSelected
                ? 'bg-rose-100 text-rose-700 border-rose-200 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            : isSelected
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/25'
              : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300';
          return (
            <button
              key={label}
              type="button"
              onClick={() => onChoose(questionIndex, optionIndex)}
              className={cn(
                'flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-bold transition duration-200',
                !hasAnyOptionText && 'justify-center py-4 text-sm',
                state,
                !feedbackOpen && isSelected && 'hover:-translate-y-0.5 hover:shadow-md',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-lg text-xs font-black',
                  isSelected && !feedbackOpen
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                )}
              >
                {label}
              </span>
              {optionText ? <span className="min-w-0 flex-1 leading-relaxed">{optionText}</span> : !hasAnyOptionText ? <span>Đáp án {label}</span> : null}
              {feedbackOpen && isCorrectOption ? <Check className="ml-auto inline size-4 shrink-0" /> : null}
              {feedbackOpen && isSelected && !isCorrectOption ? <X className="ml-auto inline size-4 shrink-0" /> : null}
            </button>
          );
        })}
      </div>

      {feedbackOpen ? (
        <div
          className={cn(
            'mt-4 rounded-2xl border p-3 animate-pop-in',
            isCorrectSelection ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10' : 'border-rose-200 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/10',
          )}
        >
          <div className="flex items-center gap-2">
            {isCorrectSelection ? (
              <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-300" />
            ) : (
              <X className="size-5 text-rose-500" />
            )}
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{isCorrectSelection ? 'Chính xác!' : 'Chưa chính xác.'}</p>
          </div>
          <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
            {explanation?.text || 'Học sinh có thể xem lời giải chi tiết sau khi nộp bài.'}
          </p>
          {explanation?.images && explanation.images.length > 0 ? (
            <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
              {explanation.images.map((image, imageIndex) => (
                <button
                  key={imageIndex}
                  type="button"
                  onClick={() => onPreview(image)}
                  className="flex h-16 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-900 p-0.5 dark:border-slate-600"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt={`Lời giải câu ${questionIndex + 1} - ảnh ${imageIndex + 1}`} className="h-16 w-full cursor-zoom-in rounded-lg border border-slate-200 bg-slate-900 object-contain p-0.5 dark:border-slate-600" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type ExtraStepBodyProps = {
  step: Extract<ExamStep, { kind: 'extra' }>;
  extraAnswers: Record<string, ExtraStudentAnswer>;
  onToggleChoice: (questionId: string, optionIndex: number) => void;
  onSetStatement: (questionId: string, statementIndex: number, value: boolean) => void;
  onFlag: (key: string) => void;
  flagged: boolean;
  onPreview: (image: string) => void;
};

function ExtraStepBody({ step, extraAnswers, onToggleChoice, onSetStatement, onFlag, flagged, onPreview }: ExtraStepBodyProps) {
  const answer = extraAnswers[String(step.question.id)] ?? { choices: [], statements: [] };
  const statements = step.question.kind === 'true-false' ? step.question.statements ?? [] : [];
  const choices = step.question.kind === 'multi-mcq' ? step.question.options ?? [] : [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-violet-600 text-xs font-bold text-white">{step.index + 1}</span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần trắc nghiệm mở rộng</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {EXTRA_KIND_LABELS[step.question.kind]} · {formatNumber(step.points)} điểm
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onFlag(step.key)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition',
            flagged
              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-amber-500/40 dark:hover:text-amber-300',
          )}
        >
          <Flag className={cn('size-3.5', flagged && 'fill-amber-400 text-amber-500')} />
          {flagged ? 'Cần xem lại' : 'Đánh dấu'}
        </button>
      </div>

      {step.question.questionImage ? (
        <button type="button" onClick={() => onPreview(step.question.questionImage || '')} className="mt-3 block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-600">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.question.questionImage} alt={step.label} className="max-h-72 w-full rounded-lg object-contain" />
        </button>
      ) : null}

      {step.question.content ? (
        <p className="mt-3 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{step.question.content}</p>
      ) : null}

      {step.question.kind === 'multi-mcq' ? (
        <div className="mt-3 space-y-1.5">
          {choices.map((option, optionIndex) => {
            const checked = (answer.choices ?? []).includes(optionIndex);
            return (
              <button
                key={optionIndex}
                type="button"
                onClick={() => onToggleChoice(String(step.question.id), optionIndex)}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition',
                  checked ? 'border-violet-300 bg-violet-50 shadow-sm shadow-violet-600/10 dark:border-violet-500/50 dark:bg-violet-500/10' : 'border-slate-200 bg-white hover:border-violet-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-violet-500/50',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-md border-2 transition',
                    checked ? 'border-violet-600 bg-violet-600' : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900',
                  )}
                >
                  {checked ? <Check className="size-3 text-white" /> : null}
                </span>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{OPTION_LABELS[optionIndex]}.</span>
                <span className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{option}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 space-y-1.5">
          {statements.map((statement, statementIndex) => {
            const value = (answer.statements ?? [])[statementIndex] ?? null;
            return (
              <div key={statementIndex} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-violet-50 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">{String.fromCharCode(97 + statementIndex)}</span>
                <p className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{statement.text}</p>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSetStatement(String(step.question.id), statementIndex, true)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                      value === true
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-emerald-500/50',
                    )}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetStatement(String(step.question.id), statementIndex, false)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                      value === false
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-rose-500/50',
                    )}
                  >
                    Sai
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

type ShortStepBodyProps = {
  step: Extract<ExamStep, { kind: 'short' }>;
  shortAnswers: Record<string, string>;
  shortChecks: Record<string, { correct: boolean; answer: string }>;
  onChange: (value: string) => void;
  onCheck: () => void;
  practiceMode: boolean;
};

function ShortStepBody({ step, shortAnswers, shortChecks, onChange, onCheck, practiceMode }: ShortStepBodyProps) {
  const value = shortAnswers[String(step.question.id)] || '';
  const check = shortChecks[String(step.question.id)];
  const checked = Boolean(check);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-sky-600 text-xs font-bold text-white">{step.index + 1}</span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần trả lời ngắn</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Hệ thống tự chấm khi nộp bài</p>
          </div>
        </div>
        <span className={cn('rounded-full px-3 py-1 text-xs font-bold', value.trim() ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>
          {value.trim() ? 'Đã trả lời' : 'Chưa trả lời'}
        </span>
      </div>

      {step.question.questionImage ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-700">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.question.questionImage} alt={step.label} className="max-h-72 w-full rounded-lg object-contain" />
        </div>
      ) : null}

      {step.question.content ? (
        <p className="mt-3 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{step.question.content}</p>
      ) : null}

      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Nhập câu trả lời ngắn..."
        autoComplete="off"
        className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none transition placeholder:font-medium placeholder:text-slate-500 focus:border-sky-400 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
      />

      {practiceMode ? (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onCheck}
            className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-700 transition hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300"
          >
            Kiểm tra đáp án
          </button>
          {checked ? (
            <span className={cn('inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold', check?.correct ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>
              {check?.correct ? 'Đúng' : 'Chưa đúng'}
            </span>
          ) : null}
        </div>
      ) : null}

      {practiceMode && checked && step.question.explanation ? (
        <div className="mt-3 rounded-2xl border border-sky-200 bg-sky-50 p-3 animate-pop-in dark:border-sky-500/40 dark:bg-sky-500/10">
          <p className="text-[11px] font-black uppercase tracking-wide text-sky-700 dark:text-sky-300">Lời giải</p>
          <p className="mt-1 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{step.question.explanation.text}</p>
        </div>
      ) : null}
    </div>
  );
}

type EssayStepBodyProps = {
  step: Extract<ExamStep, { kind: 'essay' }>;
  essayImages: Record<string, string[]>;
  uploadingKey: string | null;
  onAddFiles: (files: File[]) => void;
  onRemoveImage: (imageIndex: number) => void;
  onPreview: (image: string) => void;
};

function EssayStepBody({ step, essayImages, uploadingKey, onAddFiles, onRemoveImage, onPreview }: EssayStepBodyProps) {
  const images = essayImages[String(step.question.id)] || [];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-teal-600 text-xs font-bold text-white">{step.index + 1}</span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Phần tự luận</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chụp ảnh bài làm và tải lên cho từng câu</p>
          </div>
        </div>
        <span className={cn('rounded-full px-3 py-1 text-xs font-bold', images.length > 0 ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300')}>
          {images.length > 0 ? `Đã nộp ${images.length} ảnh` : 'Chưa nộp ảnh'}
        </span>
      </div>

      {step.question.questionImage ? (
        <button type="button" onClick={() => onPreview(step.question.questionImage || '')} className="mt-3 block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-600">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={step.question.questionImage} alt={step.label} className="max-h-80 w-full rounded-lg object-contain" />
        </button>
      ) : null}

      <div className="mt-3 space-y-1.5">
        {step.question.subParts.map((part, partIndex) => (
          <div key={partIndex} className="flex items-start gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100 dark:bg-slate-700 dark:ring-slate-600">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-teal-50 text-xs font-bold uppercase text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">{part.label}</span>
            <p className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">{part.content || '—'}</p>
            <span className="shrink-0 text-xs font-bold text-slate-500 dark:text-slate-400">{formatNumber(part.points)}đ</span>
          </div>
        ))}
      </div>

      {images.length > 0 ? (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {images.map((image, imageIndex) => (
            <div key={imageIndex} className="group relative flex h-28 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-600">
              <button type="button" onClick={() => onPreview(image)} className="flex h-full w-full items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt={`Bài làm ${imageIndex + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
              </button>
              <button
                type="button"
                onClick={() => onRemoveImage(imageIndex)}
                className="absolute right-1 top-1 rounded-full bg-rose-600 p-1 text-white opacity-0 shadow transition group-hover:opacity-100"
                aria-label="Xóa ảnh"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div
        className="mt-3 rounded-2xl border-2 border-dashed border-teal-300 bg-white p-4 text-center transition hover:bg-teal-50/40 dark:border-teal-500/50 dark:bg-slate-900 dark:hover:bg-teal-500/10"
        onPaste={(event) => {
          const files = imageFilesFromClipboard(event);
          if (files.length > 0) {
            event.preventDefault();
            void onAddFiles(files);
          }
        }}
      >
        <label className="flex cursor-pointer flex-col items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              void onAddFiles(Array.from(event.target.files || []));
              event.target.value = '';
            }}
          />
          {uploadingKey === String(step.question.id) ? (
            <LoaderCircle className="size-6 animate-spin text-teal-600 dark:text-teal-300" />
          ) : (
            <ImagePlus className="size-6 text-teal-600 dark:text-teal-300" />
          )}
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{uploadingKey === String(step.question.id) ? 'Đang xử lý ảnh...' : 'Chọn ảnh bài làm hoặc dán Ctrl + V'}</span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Có thể tải nhiều ảnh · Ảnh được tự động nén</span>
        </label>
      </div>
    </div>
  );
}
