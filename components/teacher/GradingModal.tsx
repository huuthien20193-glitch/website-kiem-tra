'use client';

import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, CircleX, Save, ZoomIn } from 'lucide-react';
import type { Submission } from '@/lib/types';
import { EXTRA_KIND_LABELS, OPTION_LABELS } from '@/lib/types';
import { cn, formatNumber, initials, round1 } from '@/lib/utils';
// Modal + Button dùng chung: lo phần a11y (role dialog, aria-modal, Esc, focus trap) và khóa cuộn.
import { Button, Modal } from '@/components/ui';

type GradingModalProps = {
  submission: Submission;
  onClose: () => void;
  onSave: (updated: Submission) => void;
};

type EssayScoreState = Record<string, { subParts: Record<number, number>; score: number; comment: string }>;

const clampPoints = (max: number, value: number) => {
  const safeMax = Math.max(0, Number(max) || 0);
  return Math.min(safeMax, Math.max(0, Number.isFinite(value) ? value : 0));
};

const round1Safe = (value: number) => Math.round(value * 10) / 10;

/**
 * Khởi tạo điểm từng ý từ dữ liệu đã lưu.
 * - Nếu đã có subPartScores (chấm lại), lấy ra trực tiếp (kẹp trong 0..maxPoints).
 * - Nếu chưa có nhưng có điểm câu cũ, chia tỉ lệ theo điểm tối đa của từng ý rồi điều chỉnh để tổng khớp đúng điểm cũ.
 */
const distributeScore = (detail: import('@/lib/types').EssayDetail): Record<number, number> => {
  const parts = detail.subParts ?? [];
  const result: Record<number, number> = {};
  if (parts.length === 0) return result;
  parts.forEach((_, index) => (result[index] = 0));

  if (detail.subPartScores && Object.keys(detail.subPartScores).length > 0) {
    parts.forEach((part, index) => {
      result[index] = clampPoints(Number(part.points) || 0, Number(detail.subPartScores?.[index]) || 0);
    });
    return result;
  }

  const target = clampPoints(detail.maxPoints, detail.score || 0);
  const partPoints = parts.map((part) => Math.max(0, Number(part.points) || 0));
  const totalPartPoints = partPoints.reduce((sum, value) => sum + value, 0);
  if (target <= 0 || totalPartPoints <= 0) return result;

  let allocated = 0;
  parts.forEach((_, index) => {
    const raw = (target * partPoints[index]) / totalPartPoints;
    result[index] = clampPoints(partPoints[index], round1Safe(raw));
    allocated = round1Safe(allocated + result[index]);
  });

  let diff = round1Safe(target - allocated);
  for (let i = parts.length - 1; i >= 0 && Math.abs(diff) >= 0.01; i -= 1) {
    const max = partPoints[i];
    const room = round1Safe(max - result[i]);
    const apply = Math.sign(diff) * Math.min(Math.abs(diff), room);
    result[i] = clampPoints(max, round1Safe(result[i] + apply));
    diff = round1Safe(diff - apply);
  }
  return result;
};

export function GradingModal({ submission, onClose, onSave }: GradingModalProps) {
  const [scores, setScores] = useState<EssayScoreState>(() => {
    const initial: EssayScoreState = {};
    submission.essayDetails.forEach((detail) => {
      initial[String(detail.questionId)] = {
        subParts: distributeScore(detail),
        score: Math.min(detail.maxPoints, Math.max(0, detail.score || 0)),
        comment: detail.comment || '',
      };
    });
    return initial;
  });
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Modal dùng chung đã lo: khóa cuộn trang, focus trap, Esc để đóng modal.
  // Riêng khi đang xem ảnh phóng to, Esc phải đóng TRƯỚC ảnh (modal vẫn mở) —
  // vì vậy Modal được truyền closeOnEscape={!previewImage} và lắng nghe Esc riêng ở đây.
  useEffect(() => {
    if (!previewImage) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [previewImage]);

  const questionScoreOf = (detail: Submission['essayDetails'][number]) => {
    const parts = detail.subParts ?? [];
    const state = scores[String(detail.questionId)];
    if (parts.length === 0) {
      return clampPoints(detail.maxPoints, state?.score ?? detail.score ?? 0);
    }
    const sum = parts.reduce((sum, part, index) => {
      const max = Math.max(0, Number(part.points) || 0);
      return sum + Math.min(max, Math.max(0, Number(state?.subParts?.[index]) || 0));
    }, 0);
    return Math.min(detail.maxPoints, round1Safe(sum));
  };

  const essayTotal = useMemo(
    () => round1Safe(submission.essayDetails.reduce((sum, detail) => sum + questionScoreOf(detail), 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scores, submission.essayDetails],
  );

  const shortAnswerDetails = submission.shortAnswerDetails || [];
  const shortAnswerTotal = round1(
    shortAnswerDetails.reduce((sum, detail) => sum + (detail.score || 0), 0),
  );
  // Câu hỏi mở rộng (TN nhiều đáp án, Đúng/Sai) đã nằm trong autoScore.
  const extraDetails = submission.extraDetails || [];
  const extraScore = round1(extraDetails.reduce((sum, detail) => sum + (detail.score || 0), 0));
  const mcqScore = Math.max(
    0,
    round1((submission.autoScore || 0) - shortAnswerTotal - extraScore),
  );
  const hasShortAnswers = shortAnswerDetails.length > 0;
  const hasExtras = extraDetails.length > 0;
  const finalTotal = round1((submission.autoScore || 0) + essayTotal);

  const updatePartScore = (questionId: string | number, partIndex: number, rawValue: string, partMax: number) => {
    const parsed = Number(rawValue);
    const value = Number.isFinite(parsed) ? clampPoints(partMax, parsed) : 0;
    setScores((current) => ({
      ...current,
      [String(questionId)]: {
        ...current[String(questionId)],
        subParts: {
          ...current[String(questionId)]?.subParts,
          [partIndex]: value,
        },
      },
    }));
  };

  const setPartMax = (questionId: string | number, partIndex: number, partMax: number) => {
    updatePartScore(questionId, partIndex, String(partMax), partMax);
  };

  const clearPartScore = (questionId: string | number, partIndex: number) => {
    updatePartScore(questionId, partIndex, '0', 999999);
  };

  const updateFlatScore = (questionId: string | number, rawValue: string, maxPoints: number) => {
    const parsed = Number(rawValue);
    const value = Number.isFinite(parsed) ? clampPoints(maxPoints, parsed) : 0;
    setScores((current) => ({
      ...current,
      [String(questionId)]: { ...current[String(questionId)], score: value },
    }));
  };

  const updateComment = (questionId: string | number, comment: string) => {
    setScores((current) => ({
      ...current,
      [String(questionId)]: { ...current[String(questionId)], comment },
    }));
  };

  const handleSave = () => {
    const essayDetails = submission.essayDetails.map((detail) => {
      const parts = detail.subParts ?? [];
      const state = scores[String(detail.questionId)];
      const subPartScores: Record<number, number> = {};
      if (parts.length > 0) {
        parts.forEach((part, index) => {
          const max = Math.max(0, Number(part.points) || 0);
          subPartScores[index] = clampPoints(max, Number(state?.subParts?.[index]) || 0);
        });
      }
      const questionScore = questionScoreOf(detail);
      return {
        ...detail,
        score: questionScore,
        comment: state?.comment ?? detail.comment,
        subPartScores,
        graded: true,
      };
    });
    const total = round1((submission.autoScore || 0) + essayDetails.reduce((sum, detail) => sum + detail.score, 0));
    onSave({
      ...submission,
      essayDetails,
      score: total,
      status: 'Đã chấm điểm hoàn tất',
    });
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        // Đang xem ảnh phóng to thì Esc chỉ đóng ảnh, chưa đóng modal.
        closeOnEscape={!previewImage}
        size="full"
        ariaLabel="Chấm bài"
        header={
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 text-xs font-bold text-white">
              {initials(submission.studentName)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
                {submission.studentName}{' '}
                <span className="font-semibold text-slate-500 dark:text-slate-400">({submission.studentClass})</span>
              </h2>
              <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{submission.examTitle}</p>
            </div>
          </div>
        }
        footer={
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Trắc nghiệm</p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{formatNumber(mcqScore)}đ</p>
              </div>
              {hasExtras ? (
                <>
                  <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Mở rộng</p>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{formatNumber(extraScore)}đ</p>
                  </div>
                </>
              ) : null}
              {hasShortAnswers ? (
                <>
                  <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">TL ngắn</p>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{formatNumber(shortAnswerTotal)}đ</p>
                  </div>
                </>
              ) : null}
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tự luận</p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{formatNumber(essayTotal)}đ</p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Tổng điểm</p>
                <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatNumber(finalTotal)}đ</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose} className="flex-1 sm:flex-none">
                Hủy
              </Button>
              <Button onClick={handleSave} className="flex-1 sm:flex-none">
                <Save className="size-4" aria-hidden="true" />
                Hoàn tất chấm bài
              </Button>
            </div>
          </div>
        }
      >
        <div className="min-h-full space-y-5 bg-slate-50/60 p-4 sm:p-6 dark:bg-slate-950/50">
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 sm:p-5 dark:border-emerald-500/30 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                Phần 1 · Trắc nghiệm
              </h3>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                {submission.mcqCorrectCount}/{submission.mcqCount} câu đúng · {formatNumber(mcqScore)}đ
              </span>
            </div>

            {submission.correctMcqAnswers.length > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {submission.correctMcqAnswers.map((correctOption, index) => {
                  const studentOption = submission.studentMcqAnswers[index];
                  const isCorrect = studentOption === correctOption;
                  return (
                    <div
                      key={index}
                      className={cn(
                        'rounded-xl border p-2.5 text-center',
                        isCorrect
                          ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                          : 'border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10',
                      )}
                    >
                      <p className={cn('text-xs font-bold uppercase', isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>
                        Câu {index + 1}
                      </p>
                      <p className="mt-1 flex items-center justify-center gap-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                        {isCorrect ? (
                          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <CircleX className="size-3.5 text-rose-500 dark:text-rose-400" />
                        )}
                        {studentOption !== undefined ? OPTION_LABELS[studentOption] : '—'}
                      </p>
                      {!isCorrect ? (
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Đúng: <span className="font-bold text-emerald-700 dark:text-emerald-300">{OPTION_LABELS[correctOption]}</span>
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">Bài thi không có phần trắc nghiệm.</p>
            )}
          </div>

          {hasExtras ? (
            <div className="rounded-2xl border border-violet-200 bg-white p-4 sm:p-5 dark:border-violet-500/30 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-violet-800 dark:text-violet-300">
                  Phần 2 · Trắc nghiệm mở rộng
                </h3>
                <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                  {extraDetails.filter((detail) => detail.correct).length}/
                  {extraDetails.length} câu đúng · {formatNumber(extraScore)}đ
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {extraDetails.map((detail, index) => (
                  <div
                    key={`${detail.questionId}-${index}`}
                    className={cn(
                      'rounded-xl border p-3',
                      detail.correct
                        ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/10',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {detail.correct ? (
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <CircleX className="size-4 text-rose-500 dark:text-rose-400" />
                        )}
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{detail.questionLabel}</span>
                        <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          {EXTRA_KIND_LABELS[detail.kind] ?? detail.kind}
                        </span>
                      </div>
                      <span className={cn('text-xs font-bold', detail.correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>
                    {detail.questionContent ? (
                      <p className="mt-1.5 whitespace-pre-line text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {detail.questionContent}
                      </p>
                    ) : null}
                    <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                      <p className="rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:text-slate-300 dark:ring-slate-700">
                        Học sinh:{' '}
                        <span className={cn('font-bold', detail.correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400')}>
                          {detail.studentAnswer || 'Bỏ trống'}
                        </span>
                      </p>
                      {!detail.correct ? (
                        <p className="rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:text-slate-300 dark:ring-slate-700">
                          Đáp án:{' '}
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">{detail.correctAnswer}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {hasShortAnswers ? (
            <div className="rounded-2xl border border-sky-200 bg-white p-4 sm:p-5 dark:border-sky-500/30 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                  Phần {hasExtras ? 3 : 2} · Trả lời ngắn
                </h3>
                <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  {shortAnswerDetails.filter((detail) => detail.correct).length}/
                  {shortAnswerDetails.length} câu đúng · {formatNumber(shortAnswerTotal)}đ
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {shortAnswerDetails.map((detail, index) => (
                  <div
                    key={`${detail.questionId}-${index}`}
                    className={cn(
                      'rounded-xl border p-3',
                      detail.correct
                        ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                        : 'border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/10',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {detail.correct ? (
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
                          detail.correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400',
                        )}
                      >
                        {formatNumber(detail.score)}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>
                    {detail.questionContent ? (
                      <p className="mt-1.5 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {detail.questionContent}
                      </p>
                    ) : null}
                    <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                      <p className="rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:text-slate-300 dark:ring-slate-700">
                        Học sinh:{' '}
                        <span
                          className={cn(
                            'font-bold',
                            detail.correct ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400',
                          )}
                        >
                          {detail.studentAnswer || 'Bỏ trống'}
                        </span>
                      </p>
                      {!detail.correct ? (
                        <p className="rounded-lg bg-white/70 px-2.5 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-100 dark:bg-slate-900/80 dark:text-slate-300 dark:ring-slate-700">
                          Đáp án:{' '}
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            {detail.correctAnswer}
                          </span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {submission.essayDetails.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
              <Award className="mx-auto size-8 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">Bài thi không có phần tự luận</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Nhấn &quot;Hoàn tất chấm bài&quot; để xác nhận kết quả.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Phần {2 + (hasShortAnswers ? 1 : 0) + (hasExtras ? 1 : 0)} · Tự luận ({submission.essayDetails.length} câu)
              </h3>

              {submission.essayDetails.map((detail, index) => (
                <div key={`${detail.questionId}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-100 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {index + 1}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{detail.questionLabel}</h4>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        Tối đa {formatNumber(detail.maxPoints)}đ
                      </span>
                    </div>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      Điểm câu:{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {formatNumber(questionScoreOf(detail))}/{formatNumber(detail.maxPoints)}đ
                      </span>
                    </span>
                  </div>

                  {detail.studentImages.length > 0 ? (
                    <div className="mt-3">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                        Ảnh bài làm ({detail.studentImages.length})
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {detail.studentImages.map((image, imageIndex) => (
                          <button
                            key={imageIndex}
                            type="button"
                            onClick={() => setPreviewImage(image)}
                            className="group relative flex h-24 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1 dark:border-slate-700"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={image} alt={`Bài làm ${imageIndex + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
                            <span className="absolute inset-0 flex items-center justify-center bg-slate-950/0 text-white opacity-0 transition group-hover:bg-slate-950/40 group-hover:opacity-100">
                              <ZoomIn className="size-5" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-500 dark:bg-rose-500/15 dark:text-rose-400">
                      Học sinh chưa nộp ảnh cho câu này.
                    </p>
                  )}

                  {(detail.subParts && detail.subParts.length > 0) ? (
                    <div className="mt-3 space-y-2">
                      {detail.subParts.map((part, partIndex) => {
                        const max = Math.max(0, Number(part.points) || 0);
                        const value = scores[String(detail.questionId)]?.subParts?.[partIndex] ?? 0;
                        return (
                          <div
                            key={partIndex}
                            className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-700 dark:bg-slate-800/70"
                          >
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-xs font-bold uppercase text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              {part.label}
                            </span>
                            <div className="min-w-40 flex-1">
                              <p className="text-xs font-medium leading-snug text-slate-700 dark:text-slate-200">
                                {part.content || '—'}
                              </p>
                              <p className="mt-0.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                                Tối đa {formatNumber(max)}đ
                              </p>
                            </div>
                            <div className="w-24 shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={max}
                                step={0.25}
                                value={value}
                                onChange={(event) =>
                                  updatePartScore(detail.questionId, partIndex, event.target.value, max)
                                }
                                aria-label={`Điểm ý ${part.label}`}
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-emerald-700 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-600 dark:bg-slate-900 dark:text-emerald-300"
                              />
                            </div>
                            <div className="flex shrink-0 gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPartMax(detail.questionId, partIndex, max)}
                                className="rounded-lg bg-emerald-50 px-2 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                              >
                                Tối đa
                              </button>
                              <button
                                type="button"
                                onClick={() => clearPartScore(detail.questionId, partIndex)}
                                className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-bold text-slate-500 transition hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
                              >
                                0đ
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <span>
                          Tổng điểm ý tối đa:{' '}
                          {formatNumber(
                            detail.subParts.reduce((sum, part) => sum + Math.max(0, Number(part.points) || 0), 0),
                          )}
                          đ
                        </span>
                        <span>
                          Câu này:{' '}
                          <span className="text-emerald-700 dark:text-emerald-200">
                            {formatNumber(questionScoreOf(detail))} / {formatNumber(detail.maxPoints)}đ
                          </span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3">
                      <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Điểm câu (0 – {formatNumber(detail.maxPoints)})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={detail.maxPoints}
                        step={0.25}
                        value={scores[String(detail.questionId)]?.score ?? 0}
                        onChange={(event) => updateFlatScore(detail.questionId, event.target.value, detail.maxPoints)}
                        className="w-40 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-emerald-700 outline-none transition focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-300"
                      />
                    </div>
                  )}

                  <div className="mt-3">
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Nhận xét
                    </label>
                    <input
                      type="text"
                      value={scores[String(detail.questionId)]?.comment ?? ''}
                      onChange={(event) => updateComment(detail.questionId, event.target.value)}
                      placeholder="Nhận xét bài làm của học sinh..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none transition placeholder:text-slate-500 focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {previewImage ? (
        <button
          type="button"
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/85 p-4"
          aria-label="Đóng ảnh xem trước"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewImage} alt="Ảnh bài làm phóng to" className="max-h-[90vh] max-w-full rounded-2xl object-contain shadow-2xl" />
        </button>
      ) : null}
    </>
  );
}
