import { createBrowserClient } from '@supabase/ssr'
import type { Exam, Submission, TeacherClass, TeacherDocument } from './types'
import { normalizeExam, normalizeSubmission } from './storage'
import { parseDocumentContent } from './documents'

export function createClient() {
  if (typeof window === 'undefined') return null

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key || url.includes('your_supabase') || !url.startsWith('http')) {
    return null
  }

  return createBrowserClient(url, key)
}

const MISSING_DATA_COLUMN = /'data'|"data"|data.*does not exist|PGRST204/i

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function errorMessage(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return 'Lỗi không xác định.'
  return [error.code, error.message].filter(Boolean).join(' · ')
}

/** Chuyển thời gian ISO trong database sang chuỗi hiển thị kiểu Việt Nam. */
export function formatTimestamp(value?: string | null): string {
  if (!value) return new Date().toLocaleString('vi-VN')
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('vi-VN')
}

/** Database chỉ nhận ISO 8601, không nhận chuỗi toLocaleString của Việt Nam. */
function toIsoTimestamp(value?: string): string {
  if (value && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return new Date().toISOString()
}

/* ------------------------------ Đề thi (exams) ------------------------------ */

export type ExamRow = {
  id: string
  data?: Exam | null
  title?: string | null
  subject?: string | null
  duration_minutes?: number | null
  total_points?: number | null
  mcq_count?: number | null
  essay_questions?: number | null
  status?: string | null
  created_at?: string | null
}

/**
 * Lưu toàn bộ đề trong cột `data` (jsonb) để không mất ảnh, đáp án,
 * câu tự luận... Các cột tóm tắt bên ngoài chỉ dùng để lọc/thống kê.
 */
export function examToRow(exam: Exam) {
  return {
    id: exam.id,
    data: exam,
    title: exam.title,
    subject: exam.subject,
    duration_minutes: Math.round(exam.durationMinutes),
    total_points: Number(exam.totalPoints) || 0,
    mcq_count: exam.mcqCount,
    essay_questions: exam.essayQuestions.length,
    status: exam.status ?? 'Đã xuất bản',
  }
}

export function mapRowToExam(row: ExamRow & Record<string, unknown>): Exam {
  const payload = row.data
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return normalizeExam({ ...(payload as Partial<Exam>), id: String((payload as Exam).id ?? row.id) })
  }
  // Tương thích với các bản ghi cũ chỉ có cột tóm tắt.
  return normalizeExam({
    id: String(row.id),
    title: row.title ?? undefined,
    subject: row.subject ?? undefined,
    durationMinutes: row.duration_minutes ?? undefined,
    totalPoints: row.total_points ?? undefined,
    mcqCount: row.mcq_count ?? undefined,
    status: row.status ?? undefined,
    createdAt: row.created_at ?? undefined,
  })
}

export async function fetchExamsFromCloud(): Promise<Exam[] | null> {
  const supabase = createClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('exams')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Không thể tải đề thi từ Supabase:', errorMessage(error))
    return null
  }

  return (data ?? []).map((row) => mapRowToExam(row as ExamRow & Record<string, unknown>))
}

export async function fetchExamFromCloud(id: string): Promise<Exam | null> {
  const supabase = createClient()
  if (!supabase || !UUID_PATTERN.test(id)) return null

  const { data, error } = await supabase.from('exams').select('*').eq('id', id).maybeSingle()

  if (error) {
    console.error('Không thể tải đề thi từ Supabase:', errorMessage(error))
    return null
  }

  return data ? mapRowToExam(data as ExamRow & Record<string, unknown>) : null
}

export async function saveExamToCloud(exam: Exam): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('exams').upsert(examToRow(exam), { onConflict: 'id' })

  if (error) {
    console.error('Không thể lưu đề thi lên Supabase:', errorMessage(error))
    if (MISSING_DATA_COLUMN.test(`${error.code ?? ''} ${error.message ?? ''}`)) {
      return {
        ok: false,
        message: 'Bảng exams chưa có cột data (jsonb). Hãy chạy file supabase_schema.sql trong Supabase → SQL Editor.',
      }
    }
    return { ok: false, message: errorMessage(error) }
  }

  return { ok: true }
}

export async function deleteExamFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('exams').delete().eq('id', id)
  if (error) {
    console.error('Không thể xóa đề thi trên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }
  return { ok: true }
}

/* ------------------------------ Tài liệu (documents) ------------------------------ */

export type DocumentRow = {
  id: string
  title?: string | null
  file_name?: string | null
  file_type?: string | null
  file_size?: number | null
  content?: string | null
  image_data?: string | null
  pdf_data?: string | null
  summary?: string | null
  created_at?: string | null
}

export function mapRowToDocument(row: DocumentRow): TeacherDocument {
  const rawType = row.file_type
  const fileType =
    rawType === 'pdf' || rawType === 'docx' || rawType === 'pptx' || rawType === 'image' ? rawType : 'text'
  const content = row.content ?? ''
  const analyzed = parseDocumentContent(content)
  return {
    id: String(row.id),
    title: row.title || 'Tài liệu chưa đặt tên',
    fileName: row.file_name ?? '',
    fileType,
    fileSize: row.file_size ?? 0,
    content,
    imageData: row.image_data ?? undefined,
    pdfData: row.pdf_data ?? undefined,
    pageCount: analyzed.pages.length > 0 ? analyzed.pages.length : undefined,
    pages: analyzed.pages.length > 0 ? analyzed.pages : undefined,
    detected: analyzed.detected,
    warnings: analyzed.warnings,
    summary: row.summary ?? undefined,
    createdAt: row.created_at ?? undefined,
  }
}

function documentToRow(document: TeacherDocument) {
  return {
    id: document.id,
    title: document.title,
    file_name: document.fileName,
    file_type: document.fileType,
    file_size: document.fileSize,
    content: document.content,
    image_data: document.imageData ?? null,
    pdf_data: document.pdfData ?? null,
    summary: document.summary ?? null,
    created_at: document.createdAt ?? new Date().toISOString(),
  }
}

export async function fetchDocumentsFromCloud(): Promise<TeacherDocument[] | null> {
  const supabase = createClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Không thể tải tài liệu từ Supabase:', errorMessage(error))
    return null
  }

  return (data ?? []).map((row) => mapRowToDocument(row as DocumentRow))
}

export async function saveDocumentToCloud(
  document: TeacherDocument,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('documents').upsert(documentToRow(document), { onConflict: 'id' })
  if (error) {
    console.error('Không thể lưu tài liệu lên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }
  return { ok: true }
}

export async function deleteDocumentFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('documents').delete().eq('id', id)
  if (error) {
    console.error('Không thể xóa tài liệu trên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }
  return { ok: true }
}

/* ------------------------------ Bài nộp (submissions) ------------------------------ */

export type SubmissionRow = {
  id: string
  exam_id: string
  student_id: string
  student_name: string
  student_class: string | null
  exam_title: string
  auto_score: number
  score: number
  mcq_count: number
  mcq_correct_count: number
  student_mcq_answers: Record<number, number> | number[]
  correct_mcq_answers: number[]
  mcq_images: string[] | null
  mcq_questions?: unknown[] | null
  mcq_explanation_enabled?: boolean | null
  mcq_explanations?: unknown[] | null
  short_answer_details?: unknown[] | null
  /** Câu hỏi mở rộng (TN nhiều đáp án, Đúng/Sai) — cột thêm sau, có thể chưa tồn tại trên schema cũ. */
  extra_details?: unknown[] | null
  essay_details: unknown[] | null
  status: string
  submitted_at: string
  time_spent_seconds: number | null
  /** Thời gian (giây) dành cho từng câu — cột mới có thể chưa tồn tại trên schema cũ. */
  question_timings?: Record<string, number> | null
}

export function mapSubmissionToRow(submission: Submission) {
  return {
    exam_id: submission.examId,
    student_id: submission.studentName,
    student_name: submission.studentName,
    student_class: submission.studentClass || null,
    exam_title: submission.examTitle,
    auto_score: submission.autoScore,
    score: submission.score,
    mcq_count: submission.mcqCount,
    mcq_correct_count: submission.mcqCorrectCount,
    student_mcq_answers: submission.studentMcqAnswers,
    correct_mcq_answers: submission.correctMcqAnswers,
    mcq_images: submission.mcqImages,
    mcq_questions: submission.mcqQuestions ?? [],
    mcq_explanation_enabled: submission.mcqExplanationEnabled === true,
    mcq_explanations: submission.mcqExplanations ?? [],
    short_answer_details: submission.shortAnswerDetails,
    extra_details: submission.extraDetails ?? [],
    essay_details: submission.essayDetails,
    status: submission.status,
    submitted_at: toIsoTimestamp(submission.submittedAt),
    time_spent_seconds: submission.timeSpentSeconds ?? 0,
    question_timings: submission.questionTimings ?? null,
  }
}

export function mapRowToSubmission(row: SubmissionRow): Submission {
  return normalizeSubmission({
    id: row.id,
    examId: row.exam_id,
    examTitle: row.exam_title,
    studentName: row.student_name,
    studentClass: row.student_class ?? '',
    autoScore: row.auto_score,
    score: row.score,
    mcqCount: row.mcq_count,
    mcqCorrectCount: row.mcq_correct_count,
    studentMcqAnswers: row.student_mcq_answers as Record<number, number>,
    correctMcqAnswers: row.correct_mcq_answers,
    mcqImages: row.mcq_images ?? [],
    mcqQuestions: (row.mcq_questions ?? []) as Submission['mcqQuestions'],
    mcqExplanationEnabled: row.mcq_explanation_enabled === true,
    mcqExplanations: (row.mcq_explanations ?? []) as Submission['mcqExplanations'],
    shortAnswerDetails: (row.short_answer_details ?? []) as Submission['shortAnswerDetails'],
    extraDetails: (row.extra_details ?? []) as Submission['extraDetails'],
    essayDetails: (row.essay_details ?? []) as Submission['essayDetails'],
    status: row.status,
    submittedAt: formatTimestamp(row.submitted_at),
    timeSpentSeconds: row.time_spent_seconds ?? 0,
    questionTimings: row.question_timings ?? undefined,
  })
}

export async function fetchSubmissionsFromCloud(): Promise<Submission[] | null> {
  const supabase = createClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('submissions')
    .select('*')
    .order('submitted_at', { ascending: false })

  if (error) {
    console.error('Không thể tải bài nộp từ Supabase:', errorMessage(error))
    return null
  }

  return (data ?? []).map((row) => mapRowToSubmission(row as SubmissionRow))
}

export async function fetchStudentSubmissionsFromCloud(studentName: string): Promise<Submission[] | null> {
  const supabase = createClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('submissions')
    .select('*')
    .eq('student_name', studentName)
    .order('submitted_at', { ascending: false })

  if (error) {
    console.error('Không thể tải bài nộp của học sinh:', errorMessage(error))
    return null
  }

  return (data ?? []).map((row) => mapRowToSubmission(row as SubmissionRow))
}

export async function insertSubmissionToCloud(
  submission: Submission,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const row = mapSubmissionToRow(submission)
  let currentRow: Record<string, unknown> = { ...(row as Record<string, unknown>) }
  // Bảng cũ có thể chưa có các cột mới (short_answer_details / mcq_explanation_* / extra_details).
  // Thử bỏ dần từng cột bị thiếu trong thông báo lỗi cho tới khi insert thành công.
  const optionalColumns = ['extra_details', 'short_answer_details', 'mcq_questions', 'mcq_explanation_enabled', 'mcq_explanations', 'question_timings'] as const
  const first = await supabase.from('submissions').insert(currentRow)
  let error = first.error
  let guard = 0
  while (error && guard < optionalColumns.length) {
    const message = `${error.code ?? ''} ${error.message ?? ''}`
    const missing = optionalColumns.find((column) => new RegExp(column, 'i').test(message) && column in currentRow)
    if (!missing) break
    const nextRow = { ...currentRow }
    delete nextRow[missing]
    currentRow = nextRow
    const retry = await supabase.from('submissions').insert(currentRow)
    error = retry.error
    guard += 1
  }

  if (error) {
    console.error('Không thể nộp bài lên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }

  return { ok: true }
}

/**
 * Cập nhật một bài nộp lên Supabase (dùng khi giáo viên chấm điểm).
 * Dùng upsert để hỗ trợ cả bài local chưa từng đẩy lên máy chủ.
 * Bỏ qua các cột mới chưa tồn tại trên schema cũ.
 */
export async function updateSubmissionInCloud(
  submission: Submission,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  // Bài chỉ tồn tại ở local (bị mất mạng lúc nộp) không có id uuid — chỉ lưu local là đủ.
  if (!UUID_PATTERN.test(submission.id)) {
    return { ok: true }
  }

  let currentRow: Record<string, unknown> = {
    id: submission.id,
    ...(mapSubmissionToRow(submission) as Record<string, unknown>),
  }
  const optionalColumns = ['extra_details', 'short_answer_details', 'mcq_questions', 'mcq_explanation_enabled', 'mcq_explanations', 'question_timings'] as const

  const first = await supabase.from('submissions').upsert(currentRow, { onConflict: 'id' })
  let error = first.error
  let guard = 0
  while (error && guard < optionalColumns.length) {
    const message = `${error.code ?? ''} ${error.message ?? ''}`
    const missing = optionalColumns.find((column) => new RegExp(column, 'i').test(message) && column in currentRow)
    if (!missing) break
    const nextRow = { ...currentRow }
    delete nextRow[missing]
    currentRow = nextRow
    const retry = await supabase.from('submissions').upsert(currentRow, { onConflict: 'id' })
    error = retry.error
    guard += 1
  }

  if (error) {
    console.error('Không thể lưu chấm điểm lên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }

  return { ok: true }
}

/* ------------------------------ Lớp học (classes) ------------------------------ */

export type ClassRow = {
  id: string
  name?: string | null
  code?: string | null
  subject?: string | null
  student_count?: number | null
  created_at?: string | null
}

function mapRowToClass(row: ClassRow): TeacherClass {
  return {
    id: String(row.id),
    name: row.name || 'Lớp chưa đặt tên',
    code: row.code ?? '',
    subject: row.subject || 'Chưa phân loại',
    studentCount: Math.max(0, Math.round(Number(row.student_count ?? 0))),
    createdAt: row.created_at ?? undefined,
  }
}

function classToRow(cls: TeacherClass) {
  return {
    id: cls.id,
    name: cls.name,
    code: cls.code,
    subject: cls.subject,
    student_count: Math.max(0, Math.round(cls.studentCount || 0)),
    created_at: cls.createdAt ?? new Date().toISOString(),
  }
}

export async function fetchClassesFromCloud(): Promise<TeacherClass[] | null> {
  const supabase = createClient()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('classes')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Không thể tải lớp học từ Supabase:', errorMessage(error))
    return null
  }

  return (data ?? []).map((row) => mapRowToClass(row as ClassRow))
}

export async function saveClassToCloud(cls: TeacherClass): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('classes').upsert(classToRow(cls), { onConflict: 'id' })
  if (error) {
    console.error('Không thể lưu lớp học lên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }
  return { ok: true }
}

export async function deleteClassFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  const supabase = createClient()
  if (!supabase) {
    return { ok: false, message: 'Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY.' }
  }

  const { error } = await supabase.from('classes').delete().eq('id', id)
  if (error) {
    console.error('Không thể xóa lớp học trên Supabase:', errorMessage(error))
    return { ok: false, message: errorMessage(error) }
  }
  return { ok: true }
}
