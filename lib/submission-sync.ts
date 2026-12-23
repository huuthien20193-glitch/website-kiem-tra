import type { Submission } from './types'
import {
  loadSubmissions,
  loadSyncedSubmissionIds,
  markSubmissionSynced,
  parseSubmissionTimestamp,
  replaceSubmissionId,
} from './storage'
import { fetchStudentSubmissionsFromCloud, insertSubmissionToCloud } from './supabase'

/**
 * Dấu vân tay ổn định để nhận diện cùng một bài nộp giữa bản local (id cũ dạng
 * `submission-...`) và bản trên máy chủ (id UUID). Mốc thời gian làm tròn tới phút
 * để chịu được sai lệch vài giây khi bản cũ ghi giờ nộp lúc upload.
 */
export function submissionFingerprint(submission: Submission): string {
  const timestamp = parseSubmissionTimestamp(submission.submittedAt)
  const timeKey = timestamp > 0 ? Math.floor(timestamp / 60_000) : submission.submittedAt
  const answers = Object.entries(submission.studentMcqAnswers ?? {})
    .map(([key, value]) => [Number(key), Number(value)] as const)
    .filter(([index, value]) => Number.isFinite(index) && Number.isFinite(value))
    .sort((a, b) => a[0] - b[0])
    .map(([index, value]) => `${index}:${value}`)
    .join(',')

  return [
    submission.examId,
    submission.studentName.trim().toLowerCase(),
    submission.studentClass.trim().toLowerCase(),
    timeKey,
    submission.autoScore,
    submission.mcqCorrectCount,
    answers,
  ].join('|')
}

function sortSubmissions(list: Submission[]): Submission[] {
  return [...list].sort((a, b) => {
    const diff = parseSubmissionTimestamp(b.submittedAt) - parseSubmissionTimestamp(a.submittedAt)
    if (diff !== 0) return diff
    return b.id.localeCompare(a.id)
  })
}

function dedupeById(list: Submission[]): Submission[] {
  const map = new Map<string, Submission>()
  for (const item of list) {
    if (!map.has(item.id)) map.set(item.id, item)
  }
  return [...map.values()]
}

type MergeOptions = {
  tombstones?: Iterable<string>
  syncedIds?: Iterable<string>
}

/**
 * Gộp bài nộp local với bài nộp máy chủ.
 * - `cloud === null`: máy chủ không phản hồi → hiển thị toàn bộ bản local (trừ bài đã xóa).
 * - `cloud` là mảng: máy chủ là nguồn chính; chỉ thêm các bài local chưa từng đồng bộ
 *   (hoặc chưa có trên máy chủ) để không làm "sống lại" bài đã bị xóa ở nơi khác.
 */
export function mergeSubmissions(
  local: Submission[],
  cloud: Submission[] | null,
  options: MergeOptions = {},
): Submission[] {
  const tombstones = new Set(options.tombstones ?? [])
  const syncedIds = new Set(options.syncedIds ?? [])

  const cleanLocal = local.filter((item) => !tombstones.has(item.id))

  if (cloud === null) {
    return sortSubmissions(dedupeById(cleanLocal))
  }

  const cleanCloud = cloud.filter((item) => !tombstones.has(item.id))
  const cloudIds = new Set(cleanCloud.map((item) => item.id))
  const cloudFingerprints = new Set(cleanCloud.map(submissionFingerprint))

  const localOnly = cleanLocal.filter((item) => {
    if (cloudIds.has(item.id)) return false
    if (syncedIds.has(item.id)) return false
    if (cloudFingerprints.has(submissionFingerprint(item))) return false
    return true
  })

  return sortSubmissions(dedupeById([...cleanCloud, ...localOnly]))
}

let syncInFlight = false

/**
 * Đẩy các bài nộp local chưa từng đồng bộ của học sinh lên máy chủ.
 * Trả về số bài đã tải lên thực sự (không tính bài đã có sẵn trên máy chủ).
 */
export async function syncLocalSubmissionsToCloud(studentName: string): Promise<number> {
  const name = studentName.trim().toLowerCase()
  if (!name || typeof window === 'undefined' || syncInFlight) return 0

  const synced = loadSyncedSubmissionIds()
  const pending = loadSubmissions().filter(
    (item) => item.studentName.trim().toLowerCase() === name && !synced.has(item.id),
  )
  if (pending.length === 0) return 0

  syncInFlight = true
  try {
    const cloud = await fetchStudentSubmissionsFromCloud(studentName)
    if (cloud === null) return 0

    const cloudById = new Map(cloud.map((item) => [item.id, item]))
    const cloudByFingerprint = new Map(cloud.map((item) => [submissionFingerprint(item), item]))
    let uploaded = 0

    for (const entry of pending) {
      const existing =
        cloudById.get(entry.id) ?? cloudByFingerprint.get(submissionFingerprint(entry))

      if (existing) {
        if (existing.id !== entry.id) replaceSubmissionId(entry.id, existing.id)
        markSubmissionSynced(existing.id)
        cloudById.set(existing.id, existing)
        continue
      }

      const result = await insertSubmissionToCloud(entry)
      if (!result.ok) break

      const savedId = result.id ?? entry.id
      if (savedId !== entry.id) replaceSubmissionId(entry.id, savedId)
      markSubmissionSynced(savedId)
      uploaded += 1

      const saved: Submission = { ...entry, id: savedId }
      cloudById.set(savedId, saved)
      cloudByFingerprint.set(submissionFingerprint(saved), saved)
    }

    return uploaded
  } finally {
    syncInFlight = false
  }
}
