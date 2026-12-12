'use client';

import { useState, type ReactNode } from 'react';
import { AlertTriangle, BrainCircuit, CheckCircle2, ClipboardList, Flame, Lightbulb, Sparkles } from 'lucide-react';
import type { Exam, Submission } from '@/lib/types';
import type { DiagnosticReport } from '@/lib/diagnostic';
import { cn, formatNumber } from '@/lib/utils';

type DiagnosticPanelProps = {
  report: DiagnosticReport;
  exam?: Exam | null;
  submission?: Submission | null;
  /** Bật chế độ AI: hiển thị trạng thái "đang phân tích" cho đến khi có report AI. */
  aiReport?: DiagnosticReport | null;
  /** Chạy lại phân tích sâu bằng AI. */
  onRunAi?: () => void;
  /** Đang phân tích bằng AI. */
  aiLoading?: boolean;
  /** Bật nút tạo bài luyện tập bù. */
  onGeneratePractice?: () => void;
  /** Đang tạo bài luyện tập (loading). */
  generatingPractice?: boolean;
};

function SectionTitle({ icon, children }: { icon: ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
        {icon}
      </span>
      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{children}</h3>
    </div>
  );
}

function SkillBar({ topic, level, accuracy, total }: { topic: string; level: string; accuracy: number; total: number }) {
  const clamped = Math.max(0, Math.min(100, accuracy));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{topic}</p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
          {level}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
        <div
          className={cn(
            'h-full rounded-full transition-all duration-700',
            clamped >= 80 ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : clamped >= 60 ? 'bg-gradient-to-r from-amber-500 to-orange-500' : 'bg-gradient-to-r from-rose-500 to-red-500',
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {formatNumber(accuracy)}% chính xác · {total} câu hỏi
      </p>
    </div>
  );
}

export function DiagnosticPanel({ report, aiReport, onRunAi, aiLoading, onGeneratePractice, generatingPractice }: DiagnosticPanelProps) {
  const source = aiReport ?? report;
  const [showAllExplanations, setShowAllExplanations] = useState(false);

  const confidenceLabel = source.summary.confidence === 'cao' ? 'Cao' : source.summary.confidence === 'trung bình' ? 'Trung bình' : 'Thấp';
  const visibleExplanations = showAllExplanations ? source.questionExplanations : source.questionExplanations.slice(0, 4);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-700">
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white">
            <BrainCircuit className="size-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Deep Diagnostic</h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Phân tích chuyên sâu lỗ hổng kiến thức</p>
          </div>
        </div>
        {source.summary.confidence ? (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold',
              source.summary.confidence === 'cao'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                : source.summary.confidence === 'trung bình'
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
            )}
          >
            Độ tin cậy: {confidenceLabel}
          </span>
        ) : null}
        {onRunAi ? (
          <button
            type="button"
            onClick={onRunAi}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
          >
            <Sparkles className="size-3.5" />
            {aiLoading ? 'Đang phân tích sâu...' : 'Phân tích sâu AI'}
          </button>
        ) : null}
      </div>

      {source.summary ? (
        <div className="mt-4 rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 p-5 text-white shadow-lg shadow-emerald-900/20">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-emerald-100" />
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-100">Tóm tắt</p>
          </div>
          <p className="mt-2 text-xl font-bold">{source.summary.headline}</p>
          <p className="mt-2 text-sm font-medium text-emerald-50">{source.summary.overview}</p>
          <p className="mt-3 text-sm font-semibold">{source.summary.scoreComment}</p>
        </div>
      ) : null}

      {source.summary?.strengths?.length ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-200">Điểm mạnh</p>
          <ul className="mt-2 space-y-1.5">
            {source.summary?.strengths.map((strength, index) => (
              <li key={index} className="flex items-start gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                {strength}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {source.summary?.weaknesses?.length ? (
        <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
          <p className="text-xs font-bold uppercase tracking-wide text-rose-800 dark:text-rose-200">Điểm yếu cần cải thiện</p>
          <ul className="mt-2 space-y-1.5">
            {source.summary?.weaknesses.map((weakness, index) => (
              <li key={index} className="flex items-start gap-2 text-xs font-semibold text-rose-900 dark:text-rose-100">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-rose-500" />
                {weakness}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {source.skillBreakdown?.length ? (
        <div className="mt-5">
          <SectionTitle icon={<ClipboardList className="size-4" />}>Kỹ năng theo chủ đề</SectionTitle>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {source.skillBreakdown.map((stat, index) => (
              <SkillBar key={`${stat.topic}-${index}`} topic={stat.topic} level={stat.level} accuracy={stat.accuracy} total={stat.total} />
            ))}
          </div>
        </div>
      ) : null}

      {source.mistakePatterns?.length ? (
        <div className="mt-5">
          <SectionTitle icon={<AlertTriangle className="size-4" />}>Mô hình lỗi</SectionTitle>
          <div className="mt-3 space-y-2">
            {source.mistakePatterns.map((pattern, index) => (
              <div
                key={`${pattern.type}-${index}`}
                className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-100">{pattern.label}</p>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-300 dark:ring-slate-600">
                    {pattern.count} câu · {pattern.share}% lỗi
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-amber-900/90 dark:text-amber-100/90">{pattern.description}</p>
                {pattern.questionLabels?.length ? (
                  <p className="mt-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    Câu gặp lỗi: {pattern.questionLabels.join(', ')}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {source.questionExplanations?.length ? (
        <div className="mt-5">
          <SectionTitle icon={<Lightbulb className="size-4" />}>Giải thích từng câu</SectionTitle>
          <div className="mt-3 space-y-2">
            {visibleExplanations.map((explanation, index) => (
              <div
                key={`${explanation.questionLabel}-${index}`}
                className={cn(
                  'rounded-2xl border p-3',
                  explanation.isCorrect ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/10',
                )}
              >
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{explanation.questionLabel}</p>
                {!explanation.isCorrect ? (
                  <>
                    <p className="mt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      Bạn trả lời: <span className="font-bold">{explanation.studentAnswer || 'Bỏ trống'}</span> · Đáp án đúng:{' '}
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">{explanation.correctAnswer}</span>
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span className="font-bold text-rose-600">Tại sao sai:</span> {explanation.whyWrong}
                    </p>
                    {explanation.correctSteps?.length ? (
                      <div className="mt-1.5 rounded-xl bg-white/70 p-2.5 ring-1 ring-slate-100 dark:bg-slate-900 dark:ring-slate-700">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Các bước giải đúng</p>
                        <ul className="mt-1 space-y-1">
                          {explanation.correctSteps.map((step, stepIndex) => (
                            <li key={stepIndex} className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              {stepIndex + 1}. {step}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {explanation.memoryTip ? (
                      <p className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                        <Flame className="mt-0.5 size-3 shrink-0" />
                        Mẹo ghi nhớ: {explanation.memoryTip}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">Câu này bạn đã trả lời chính xác.</p>
                )}
              </div>
            ))}
          </div>
          {source.questionExplanations.length > 4 ? (
            <button
              type="button"
              onClick={() => setShowAllExplanations((current) => !current)}
              className="mt-3 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {showAllExplanations ? 'Thu gọn giải thích' : `Xem thêm ${source.questionExplanations.length - 4} câu giải thích`}
            </button>
          ) : null}
        </div>
      ) : null}

      {source.studyPlan ? (
        <div className="mt-5 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 dark:border-teal-500/30 dark:bg-teal-500/10">
          <div className="flex items-center gap-2">
            <BrainCircuit className="size-4 text-teal-600 dark:text-teal-300" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Kế hoạch học tập đề xuất</h3>
          </div>
          {source.studyPlan.priorityGaps?.length ? (
            <div className="mt-3 space-y-2">
              {source.studyPlan.priorityGaps.map((gap) => (
                <div key={gap.rank} className="rounded-xl bg-white/80 p-3 ring-1 ring-teal-100 dark:bg-slate-900 dark:ring-teal-500/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Ưu tiên #{gap.rank} · {gap.topic}
                    </p>
                    <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">{gap.expectedGain}</span>
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">{gap.reason}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">Hành động: {gap.action}</p>
                </div>
              ))}
            </div>
          ) : null}
          {source.studyPlan.schedule?.length ? (
            <div className="mt-3 space-y-2">
              {source.studyPlan.schedule.map((item) => (
                <div key={item.day} className="flex items-start gap-3 rounded-xl bg-white/80 p-3 ring-1 ring-teal-100 dark:bg-slate-900 dark:ring-teal-500/20">
                  <span className="flex shrink-0 items-center justify-center rounded-lg bg-teal-600 px-2.5 py-1.5 text-xs font-bold text-white whitespace-nowrap">{item.day}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{item.focus}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">{item.tasks.join(' · ')}</p>
                  </div>
                  <span className="ml-auto shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-400">{item.minutes} phút</span>
                </div>
              ))}
            </div>
          ) : null}
          {source.studyPlan.nextPracticeFocus?.length ? (
            <p className="mt-3 text-[11px] font-semibold text-teal-800 dark:text-teal-200">
              Chủ đề làm bài luyện tập tiếp theo: {source.studyPlan.nextPracticeFocus.join(', ')}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-700">
        {onGeneratePractice ? (
          <button
            type="button"
            onClick={onGeneratePractice}
            disabled={generatingPractice}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-teal-600/25 transition hover:from-teal-700 hover:to-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.98] dark:from-teal-500 dark:to-emerald-500 dark:shadow-teal-500/20"
          >
            <Sparkles className="size-4" />
            {generatingPractice ? 'Đang tạo bài luyện tập bù...' : 'Tạo bài luyện tập bù lỗ hổng'}
          </button>
        ) : null}
        <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <ClipboardList className="size-3.5" />
          Phân tích dựa trên đáp án tự động + AI {aiReport ? 'đã được nâng cấp' : 'sẽ được nâng cấp'}.
        </p>
      </div>
    </section>
  );
}
