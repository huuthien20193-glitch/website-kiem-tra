import { createBrowserClient } from '@supabase/ssr'
import type { Exam, Submission, TeacherClass, TeacherDocument } from './types'
import { normalizeExam, normalizeSubmission, parseSubmissionTimestamp } from './storage'
import { parseDocumentContent } from './documents'
import { createUuid, isUuid } from './ids'

const SUPABASE_TIMEOUT_MS = 12_000
const SUPABASE_COOLDOWN_MS = 5 * 60_000

type StoreCollection = 'exams' | 'submissions' | 'documents' | 'classes'
type BrowserSupabaseClient = ReturnType<typeof createBrowserClient>

function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key || url.includes('your_supabase') || !url.startsWith('http')) return null
  return { url, key }
}

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS)
  const externalSignal = init?.signal
  const handleAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', handleAbort, { once: true })
  }
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
    externalSignal?.removeEventListener('abort', handleAbort)
  }
}

let cachedClient: { url: string; key: string; client: BrowserSupabaseClient } | null = null

export function createClient() {
  if (typeof window === 'undefined') return null

  const config = supabaseConfig()
  if (!config) return null

  if (cachedClient && cachedClient.url === config.url && cachedClient.key === config.key) {
    return cachedClient.client
  }

  const client = createBrowserClient(config.url, config.key, {
    global: { fetch: fetchWithTimeout },
  })
  cachedClient = { ...config, client }
  return client
}

function errorMessage(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return 'Lỗi không xác định.'
  return [error.code, error.message].filter(Boolean).join(' · ')
}

function describeError(error: unknown): string {
  if (!error) return 'Lỗi không xác định.'
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message || error.name
  return errorMessage(error as { message?: string; code?: string })
}

/* --------------------------- Supabase + fallback store --------------------------- */

let supabaseUnavailableUntil = 0
const warned = new Set<string>()

function warnOnce(key: string, message: string) {
  if (warned.has(key)) return
  warned.add(key)
  console.warn(message)
}

function isTransportError(error: unknown): boolean {
  if (!error) return false
  if (error instanceof TypeError) return true
  const err = error as { code?: string; message?: string }
  const message = `${err.message ?? String(error)}`.toLowerCase()
  if (/failed to fetch|fetch failed|network|timeout|timed out|abort|enotfound|econn|load failed|err_tunnel/.test(message)) {
    return true
  }
  // Lỗi PostgREST/Postgres luôn có mã (PGRST*, 42*, 22*, 23*...). Không có mã thường là lỗi mạng.
  return !err.code
}

function markSupabaseFailure(scope: string, error: unknown) {
  const detail = describeError(error)
  warnOnce(
    `${scope}:${detail}`,
    `[sync] Supabase không khả dụng (${detail}). Đang đồng bộ qua kho dự phòng phía máy chủ.`,
  )
  if (isTransportError(error)) supabaseUnavailableUntil = Date.now() + SUPABASE_COOLDOWN_MS
}

function markSupabaseSuccess() {
  supabaseUnavailableUntil = 0
}

function getSupabase(): BrowserSupabaseClient | null {
  if (Date.now() < supabaseUnavailableUntil) return null
  return createClient()
}

async function fallbackRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (typeof window === 'undefined') throw new Error('Không có trình duyệt để gọi kho dự phòng.')

  const headers: Record<string, string> = {
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  }
  if (init?.body) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`/api/store/${path}`, { cache: 'no-store', ...init, headers })
  } catch (error) {
    throw new Error(`Không kết nối được kho dự phòng: ${describeError(error)}`)
  }

  const text = await response.text()
  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Kho dự phòng phản hồi ${response.status}.`
    throw new Error(message)
  }

  return payload as T
}

async function fetchFallbackRows(
  collection: StoreCollection,
  query = '',
): Promise<Record<string, unknown>[] | null> {
  try {
    const rows = await fallbackRequest<unknown>(collection + (query ? `?${query}` : ''), {
      method: 'GET',
    })
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : []
  } catch (error) {
    warnOnce(
      `fallback-read:${collection}:${describeError(error)}`,
      `[sync] Không đọc được ${collection} từ kho dự phòng: ${describeError(error)}`,
    )
    return null
  }
}

async function upsertFallbackRow(
  collection: StoreCollection,
  row: Record<string, unknown>,
): Promise<{ ok: boolean; id?: string; message?: string }> {
  try {
    const payload = await fallbackRequest<{ ok?: boolean; id?: string }>(collection, {
      method: 'POST',
      body: JSON.stringify(row),
    })
    if (payload && payload.ok === false) {
      return { ok: false, message: 'Kho dự phòng từ chối lưu dữ liệu.' }
    }
    return { ok: true, id: typeof payload?.id === 'string' ? payload.id : undefined }
  } catch (error) {
    return { ok: false, message: describeError(error) }
  }
}

async function deleteFallbackRow(
  collection: StoreCollection,
  query: string,
): Promise<{ ok: boolean; message?: string }> {
  try {
    await fallbackRequest<unknown>(`${collection}?${query}`, { method: 'DELETE' })
    return { ok: true }
  } catch (error) {
    return { ok: false, message: describeError(error) }
  }
}

function missingColumnFromError(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null
  const err = error as { message?: string; details?: string }
  const text = `${err.message ?? ''} ${err.details ?? ''}`
  if (!text.trim()) return null
  const patterns = [
    /Could not find the ['"]([^'"]+)['"] column/i,
    /column ['"]([^'"]+)['"] of relation ['"][^'"]+['"] does not exist/i,
    /column ['"]([^'"]+)['"] does not exist/i,
    /column (?:\w+\.)?["']?([a-zA-Z0-9_]+)["']? does not exist/i,
    /['"]([^'"]+)['"] column of ['"][^'"]+['"] does not exist/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match?.[1]) return match[1]
  }
  return null
}

/**
 * Upsert một dòng lên Supabase, tự động bỏ các cột tùy chọn chưa tồn tại trên
 * lược đồ cũ khi PostgREST/Postgres báo thiếu cột.
 */
async function upsertSupabaseRow(
  supabase: BrowserSupabaseClient,
  table: StoreCollection,
  inputRow: Record<string, unknown>,
): Promise<{ ok: boolean; error?: unknown }> {
  let row = { ...inputRow }
  const maxAttempts = Object.keys(inputRow).length + 1

  for (let attempt = 0; attempt <= maxAttempts; attempt += 1) {
    try {
      const { error } = await supabase.from(table).upsert(row, { onConflict: 'id' })
      if (!error) return { ok: true }
      const missing = missingColumnFromError(error)
      if (missing && missing !== 'id' && missing in row) {
        const next = { ...row }
        delete next[missing]
        row = next
        continue
      }
      return { ok: false, error }
    } catch (error) {
      return { ok: false, error }
    }
  }

  return { ok: false, error: new Error('Có quá nhiều cột không tương thích với lược đồ Supabase.') }
}

async function saveDualRow(
  collection: StoreCollection,
  row: Record<string, unknown>,
  scope: string,
): Promise<{ ok: boolean; message?: string; id?: string }> {
  let supabaseOk = false
  let supabaseError: string | undefined
  const id = typeof row.id === 'string' ? row.id : undefined

  const supabase = getSupabase()
  if (supabase) {
    if ((collection === 'exams' || collection === 'submissions') && id && !isUuid(id)) {
      // Bảng exams/submissions dùng khóa chính uuid trên Supabase — bỏ qua, kho dự phòng vẫn nhận.
    } else {
      const result = await upsertSupabaseRow(supabase, collection, row)
      if (result.ok) {
        markSupabaseSuccess()
        supabaseOk = true
      } else {
        markSupabaseFailure(`${scope}:write`, result.error)
        supabaseError = describeError(result.error)
      }
    }
  }

  const fallback = await upsertFallbackRow(collection, row)
  if (supabaseOk || fallback.ok) {
    return { ok: true, id }
  }

  return {
    ok: false,
    message:
      [supabaseError, fallback.message].filter(Boolean).join(' · ') ||
      'Không thể lưu dữ liệu lên máy chủ.',
  }
}

async function deleteDualRow(
  collection: StoreCollection,
  id: string,
  scope: string,
): Promise<{ ok: boolean; message?: string }> {
  let supabaseError: string | undefined
  const supabase = getSupabase()
  if (supabase) {
    if ((collection === 'exams' || collection === 'submissions') && !isUuid(id)) {
      // Không thể có trên Supabase với khóa uuid — chỉ cần xóa ở kho dự phòng.
    } else {
      try {
        const { error } = await supabase.from(collection).delete().eq('id', id)
        if (error) {
          markSupabaseFailure(`${scope}:delete`, error)
          supabaseError = describeError(error)
        } else {
          markSupabaseSuccess()
        }
      } catch (error) {
        markSupabaseFailure(`${scope}:delete`, error)
        supabaseError = describeError(error)
      }
    }
  }

  const fallback = await deleteFallbackRow(collection, `id=${encodeURIComponent(id)}`)
  if (fallback.ok) return { ok: true }

  return {
    ok: false,
    message:
      [supabaseError, fallback.message].filter(Boolean).join(' · ') ||
      'Không thể xóa dữ liệu trên máy chủ.',
  }
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>()
  for (const row of primary) map.set(row.id, row)
  // Kho dự phòng được ưu tiên khi trùng id vì luôn được ghi mới nhất.
  for (const row of secondary) map.set(row.id, row)
  return [...map.values()]
}

function timeOf(value?: string | null): number {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function sortByCreatedDesc<T extends { createdAt?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt))
}

function sortSubmissionsDesc(rows: Submission[]): Submission[] {
  return [...rows].sort(
    (a, b) => parseSubmissionTimestamp(b.submittedAt) - parseSubmissionTimestamp(a.submittedAt),
  )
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
  const parsed = parseSubmissionTimestamp(value)
  if (parsed > 0) return new Date(parsed).toISOString()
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
    created_at: exam.createdAt ?? new Date().toISOString(),
  }
}

export function mapRowToExam(row: ExamRow & Record<string, unknown>): Exam {
  const payload = row.data
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return normalizeExam({
      ...(payload as Partial<Exam>),
      id: String((payload as Exam).id ?? row.id),
      createdAt: (payload as Partial<Exam>).createdAt ?? row.created_at ?? undefined,
    })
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
  let supabaseExams: Exam[] | null = null
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('exams')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) {
        markSupabaseFailure('exams:read', error)
      } else {
        markSupabaseSuccess()
        supabaseExams = (data ?? []).map((row: unknown) =>
          mapRowToExam(row as ExamRow & Record<string, unknown>),
        )
      }
    } catch (error) {
      markSupabaseFailure('exams:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows('exams')
  const fallbackExams = fallbackRows
    ? fallbackRows.map((row) => mapRowToExam(row as ExamRow & Record<string, unknown>))
    : null

  if (!supabaseExams && !fallbackExams) return null
  return sortByCreatedDesc(mergeById(supabaseExams ?? [], fallbackExams ?? []))
}

export async function fetchExamFromCloud(id: string): Promise<Exam | null> {
  let supabaseExam: Exam | null = null
  const supabase = getSupabase()
  if (supabase && isUuid(id)) {
    try {
      const { data, error } = await supabase.from('exams').select('*').eq('id', id).maybeSingle()
      if (error) {
        markSupabaseFailure('exam:read', error)
      } else {
        markSupabaseSuccess()
        supabaseExam = data ? mapRowToExam(data as ExamRow & Record<string, unknown>) : null
      }
    } catch (error) {
      markSupabaseFailure('exam:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows('exams', `id=${encodeURIComponent(id)}`)
  const fallbackExam =
    fallbackRows && fallbackRows[0]
      ? mapRowToExam(fallbackRows[0] as ExamRow & Record<string, unknown>)
      : null

  return fallbackExam ?? supabaseExam
}

export async function saveExamToCloud(exam: Exam): Promise<{ ok: boolean; message?: string }> {
  const result = await saveDualRow('exams', examToRow(exam), 'exams')
  if (result.ok) return { ok: true }
  if (result.message && /'data'|"data"|column.*data|PGRST204/i.test(result.message)) {
    return {
      ok: false,
      message: 'Bảng exams chưa có cột data (jsonb). Hãy chạy file supabase_schema.sql trong Supabase → SQL Editor.',
    }
  }
  return { ok: false, message: result.message }
}

export async function deleteExamFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  return deleteDualRow('exams', id, 'exams')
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
  let supabaseDocs: TeacherDocument[] | null = null
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('documents')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) {
        markSupabaseFailure('documents:read', error)
      } else {
        markSupabaseSuccess()
        supabaseDocs = (data ?? []).map((row: unknown) => mapRowToDocument(row as DocumentRow))
      }
    } catch (error) {
      markSupabaseFailure('documents:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows('documents')
  const fallbackDocs = fallbackRows
    ? fallbackRows.map((row) => mapRowToDocument(row as unknown as DocumentRow))
    : null

  if (!supabaseDocs && !fallbackDocs) return null
  return sortByCreatedDesc(mergeById(supabaseDocs ?? [], fallbackDocs ?? []))
}

export async function saveDocumentToCloud(
  document: TeacherDocument,
): Promise<{ ok: boolean; message?: string }> {
  return saveDualRow('documents', documentToRow(document), 'documents')
}

export async function deleteDocumentFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  return deleteDualRow('documents', id, 'documents')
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
    id: submission.id,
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
  let supabaseSubs: Submission[] | null = null
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('submissions')
        .select('*')
        .order('submitted_at', { ascending: false })
      if (error) {
        markSupabaseFailure('submissions:read', error)
      } else {
        markSupabaseSuccess()
        supabaseSubs = (data ?? []).map((row: unknown) => mapRowToSubmission(row as SubmissionRow))
      }
    } catch (error) {
      markSupabaseFailure('submissions:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows('submissions')
  const fallbackSubs = fallbackRows
    ? fallbackRows.map((row) => mapRowToSubmission(row as unknown as SubmissionRow))
    : null

  if (!supabaseSubs && !fallbackSubs) return null
  return sortSubmissionsDesc(mergeById(supabaseSubs ?? [], fallbackSubs ?? []))
}

export async function fetchStudentSubmissionsFromCloud(studentName: string): Promise<Submission[] | null> {
  let supabaseSubs: Submission[] | null = null
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('submissions')
        .select('*')
        .eq('student_name', studentName)
        .order('submitted_at', { ascending: false })
      if (error) {
        markSupabaseFailure('student-submissions:read', error)
      } else {
        markSupabaseSuccess()
        supabaseSubs = (data ?? []).map((row: unknown) => mapRowToSubmission(row as SubmissionRow))
      }
    } catch (error) {
      markSupabaseFailure('student-submissions:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows(
    'submissions',
    `student_name=${encodeURIComponent(studentName)}`,
  )
  const fallbackSubs = fallbackRows
    ? fallbackRows.map((row) => mapRowToSubmission(row as unknown as SubmissionRow))
    : null

  if (!supabaseSubs && !fallbackSubs) return null

  const needle = studentName.trim().toLowerCase()
  const matches = (submission: Submission) =>
    submission.studentName.trim().toLowerCase() === needle
  const merged = mergeById(supabaseSubs ?? [], fallbackSubs ?? []).filter(matches)
  return sortSubmissionsDesc(merged)
}

async function persistSubmission(
  submission: Submission,
): Promise<{ ok: boolean; message?: string; id?: string }> {
  // Bài local cũ có id dạng `submission-...` chưa phải UUID → cấp UUID mới và trả về
  // để phía trình duyệt thay id local, tránh trùng lặp giữa local và máy chủ.
  const targetId = isUuid(submission.id) ? submission.id : createUuid()
  const row = { ...mapSubmissionToRow(submission), id: targetId }
  const result = await saveDualRow('submissions', row, 'submissions')
  if (!result.ok) return { ok: false, message: result.message }
  return { ok: true, id: targetId }
}

export async function insertSubmissionToCloud(
  submission: Submission,
): Promise<{ ok: boolean; message?: string; id?: string }> {
  return persistSubmission(submission)
}

/**
 * Cập nhật một bài nộp lên máy chủ (dùng khi giáo viên chấm điểm).
 * Dùng upsert để hỗ trợ cả bài local chưa từng đẩy lên máy chủ.
 * Bỏ qua các cột mới chưa tồn tại trên schema cũ.
 */
export async function updateSubmissionInCloud(
  submission: Submission,
): Promise<{ ok: boolean; message?: string; id?: string }> {
  return persistSubmission(submission)
}

export async function deleteSubmissionFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  return deleteDualRow('submissions', id, 'submissions')
}

export async function clearSubmissionsFromCloud(): Promise<{ ok: boolean; message?: string }> {
  let supabaseError: string | undefined
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { error } = await supabase
        .from('submissions')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000')
      if (error) {
        markSupabaseFailure('submissions:clear', error)
        supabaseError = describeError(error)
      } else {
        markSupabaseSuccess()
      }
    } catch (error) {
      markSupabaseFailure('submissions:clear', error)
      supabaseError = describeError(error)
    }
  }

  const fallback = await deleteFallbackRow('submissions', 'all=1')
  if (fallback.ok) return { ok: true }

  return {
    ok: false,
    message:
      [supabaseError, fallback.message].filter(Boolean).join(' · ') ||
      'Không thể xóa toàn bộ bài nộp trên máy chủ.',
  }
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
  let supabaseClasses: TeacherClass[] | null = null
  const supabase = getSupabase()
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) {
        markSupabaseFailure('classes:read', error)
      } else {
        markSupabaseSuccess()
        supabaseClasses = (data ?? []).map((row: unknown) => mapRowToClass(row as ClassRow))
      }
    } catch (error) {
      markSupabaseFailure('classes:read', error)
    }
  }

  const fallbackRows = await fetchFallbackRows('classes')
  const fallbackClasses = fallbackRows
    ? fallbackRows.map((row) => mapRowToClass(row as unknown as ClassRow))
    : null

  if (!supabaseClasses && !fallbackClasses) return null
  return sortByCreatedDesc(mergeById(supabaseClasses ?? [], fallbackClasses ?? []))
}

export async function saveClassToCloud(cls: TeacherClass): Promise<{ ok: boolean; message?: string }> {
  return saveDualRow('classes', classToRow(cls), 'classes')
}

export async function deleteClassFromCloud(id: string): Promise<{ ok: boolean; message?: string }> {
  return deleteDualRow('classes', id, 'classes')
}
