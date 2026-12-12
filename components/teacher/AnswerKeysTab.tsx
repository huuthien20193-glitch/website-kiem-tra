'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { Exam } from '@/lib/types';
import { gradeLabel, subjectStyle } from '@/lib/types';
import { cn, formatDateTime } from '@/lib/utils';
import { Badge, Button, EmptyState, ListSkeleton, PageHeader } from '@/components/ui';

type AnswerFilter = 'all' | 'published' | 'hidden' | 'empty';

type AnswerKeysTabProps = {
  exams: Exam[];
  /** Đang tải danh sách đề từ máy chủ — tránh hiện nhầm trạng thái "chưa có đề". */
  isLoading?: boolean;
  onCreate: () => void;
  onEdit: (exam: Exam) => void;
};

function answerKeyStatus(exam: Exam) {
  if (exam.answerKey?.enabled) {
    return { label: 'Đang bật', tone: 'emerald' as const, icon: Eye };
  }
  if (exam.answerKey) {
    return { label: 'Đang ẩn', tone: 'amber' as const, icon: EyeOff };
  }
  return { label: 'Chưa có đáp án', tone: 'slate' as const, icon: KeyRound };
}

/**
 * Tab "Đáp án & lời giải" — nơi giáo viên soạn đáp án cho từng đề.
 * Tách riêng khỏi tab Quản lý đề thi để luôn tìm thấy, kể cả khi danh sách đề dài.
 */
export function AnswerKeysTab({ exams, isLoading = false, onCreate, onEdit }: AnswerKeysTabProps) {
  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = useState<AnswerFilter>('all');

  const publishedCount = exams.filter((exam) => exam.answerKey?.enabled).length;
  const hiddenCount = exams.filter((exam) => exam.answerKey && !exam.answerKey.enabled).length;
  const emptyCount = exams.length - publishedCount - hiddenCount;

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return exams.filter((exam) => {
      const matchesKeyword =
        !query ||
        exam.title.toLowerCase().includes(query) ||
        exam.subject.toLowerCase().includes(query) ||
        (exam.grade ? `lớp ${exam.grade}`.includes(query) : false);
      const matchesFilter =
        filter === 'all' ||
        (filter === 'published' && exam.answerKey?.enabled) ||
        (filter === 'hidden' && exam.answerKey && !exam.answerKey.enabled) ||
        (filter === 'empty' && !exam.answerKey);
      return matchesKeyword && matchesFilter;
    });
  }, [exams, keyword, filter]);

  const filterButtons: Array<{ key: AnswerFilter; label: string; count: number }> = [
    { key: 'all', label: 'Tất cả', count: exams.length },
    { key: 'published', label: 'Đang bật', count: publishedCount },
    { key: 'hidden', label: 'Đang ẩn', count: hiddenCount },
    { key: 'empty', label: 'Chưa có đáp án', count: emptyCount },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <PageHeader
        title="Đáp án & lời giải"
        description="Soạn đáp án đầy đủ cho từng đề. Học sinh chỉ xem được sau khi đã nộp bài."
        actions={
          <Button variant="secondary" onClick={onCreate}>
            <Plus className="size-4" />
            Tạo đề kiểm tra
          </Button>
        }
      />

      <section className="rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-teal-50 to-white p-4 shadow-sm sm:p-5 dark:border-emerald-500/30 dark:from-emerald-500/10 dark:via-teal-500/10 dark:to-slate-900">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
            <Sparkles className="size-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-emerald-950 dark:text-emerald-200">Cách công bố đáp án</p>
            <p className="mt-0.5 text-xs font-medium leading-relaxed text-emerald-900/80 dark:text-slate-300">
              Chọn đề → nhập đáp án (hoặc bấm “Điền từ đề”) → bật “Cho học sinh xem đáp án sau khi nộp bài” rồi lưu.
              Học sinh sẽ thấy mục “Đáp án của đề” ngay trong trang kết quả.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Tổng số đề', value: exams.length, icon: FileText, tone: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
          { label: 'Đang bật', value: publishedCount, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
          { label: 'Đang ẩn', value: hiddenCount, icon: EyeOff, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300' },
          { label: 'Chưa có đáp án', value: emptyCount, icon: KeyRound, tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="size-5" />
              </span>
              <div>
                <p className="text-xl font-bold leading-none text-slate-900 dark:text-slate-100">{stat.value}</p>
                <p className="mt-1 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{stat.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div className="flex flex-wrap gap-1.5">
            {filterButtons.map((button) => (
              <button
                key={button.key}
                type="button"
                onClick={() => setFilter(button.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition',
                  filter === button.key
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-emerald-600'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                )}
              >
                {button.label}
                <span
                  className={cn(
                    'rounded-md px-1.5 py-0.5 text-xs',
                    filter === button.key ? 'bg-white/15 text-white' : 'bg-white text-slate-500 dark:bg-slate-700 dark:text-slate-300',
                  )}
                >
                  {button.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
            <input
              type="search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="Tìm đề, môn, lớp..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-xs font-medium text-slate-800 outline-none transition placeholder:text-slate-500 focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-800"
            />
            {keyword ? (
              <button
                type="button"
                onClick={() => setKeyword('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
                aria-label="Xóa tìm kiếm"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {isLoading && exams.length === 0 ? (
          <div className="space-y-3 p-4">
            <ListSkeleton count={4} />
          </div>
        ) : exams.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={KeyRound}
              title="Chưa có đề nào để soạn đáp án"
              description="Tạo đề kiểm tra trước, sau đó quay lại đây để nhập đáp án cho học sinh."
              action={
                <Button onClick={onCreate}>
                  <Plus className="size-4" />
                  Tạo đề kiểm tra
                </Button>
              }
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Search className="size-6" />
            </span>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Không tìm thấy đề phù hợp</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Thử đổi từ khóa hoặc bộ lọc trạng thái.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((exam) => {
              const status = answerKeyStatus(exam);
              const StatusIcon = status.icon;
              const preview = exam.answerKey?.text.trim() ?? '';
              const imageCount = exam.answerKey?.images.length ?? 0;

              return (
                <li key={exam.id} className="p-4 transition hover:bg-slate-50/60 dark:hover:bg-slate-800/60 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={status.tone}>
                          <StatusIcon className="size-3.5" />
                          {status.label}
                        </Badge>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-1 text-xs font-bold ring-1',
                            subjectStyle(exam.subject),
                          )}
                        >
                          {exam.subject}
                        </span>
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {gradeLabel(exam.grade)} · {exam.durationMinutes} phút
                        </span>
                      </div>

                      <h2 className="mt-2 text-base font-bold text-slate-900 dark:text-slate-100">{exam.title}</h2>

                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>
                          {exam.answerKey?.updatedAt
                            ? `Cập nhật ${formatDateTime(exam.answerKey.updatedAt)}`
                            : 'Chưa công bố lần nào'}
                        </span>
                        {imageCount > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="size-3.5" />
                            {imageCount} ảnh
                          </span>
                        ) : null}
                      </p>

                      {preview ? (
                        <p className="mt-2 line-clamp-3 whitespace-pre-line rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium leading-relaxed text-slate-600 ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                          {preview}
                        </p>
                      ) : (
                        <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          Chưa có nội dung đáp án. Bấm “Soạn đáp án” để nhập hoặc dùng nút “Điền từ đề”.
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row lg:w-44 lg:flex-col">
                      <Button
                        onClick={() => onEdit(exam)}
                        variant={exam.answerKey ? 'secondary' : 'primary'}
                        className="w-full"
                      >
                        <KeyRound className="size-4" />
                        {exam.answerKey ? 'Sửa đáp án' : 'Soạn đáp án'}
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
