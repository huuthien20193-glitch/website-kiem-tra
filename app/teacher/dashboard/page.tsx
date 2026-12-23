'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Award,
  BookOpen,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { Exam, ExamAnswerKey, Grade, Submission, TeacherDocument, TeacherTab } from '@/lib/types'
import { DEFAULT_TEACHER_NAME } from '@/lib/types'
import {
  addSubmissionTombstones,
  clearSession,
  getSession,
  loadDocuments,
  loadExams,
  loadSubmissionTombstones,
  loadSubmissions,
  loadSyncedSubmissionIds,
  markSubmissionSynced,
  markSubmissionsSynced,
  replaceSubmissionId,
  saveDocuments,
  saveExams,
  saveSubmissions,
} from '@/lib/storage'
import { cn, formatNumber, isPending } from '@/lib/utils'
import { downloadCsv } from '@/lib/export'
import { BrandLogo } from '@/components/ui/Brand'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { GalaxyBackground } from '@/components/ui/GalaxyBackground'
import { LoadingBlock } from '@/components/ui'
import {
  clearSubmissionsFromCloud,
  deleteExamFromCloud,
  deleteSubmissionFromCloud,
  fetchDocumentsFromCloud,
  fetchExamsFromCloud,
  fetchSubmissionsFromCloud,
  saveExamToCloud,
  updateSubmissionInCloud,
} from '@/lib/supabase'
import { mergeSubmissions, submissionFingerprint } from '@/lib/submission-sync'
import { useConfirm, useToast } from '@/components/ui/FeedbackProvider'
import { useIsClient } from '@/lib/hooks'
import { OverviewTab } from '@/components/teacher/OverviewTab'
import { ExamsTab } from '@/components/teacher/ExamsTab'
import { CreateExamTab } from '@/components/teacher/CreateExamTab'
import { DocumentsTab } from '@/components/teacher/DocumentsTab'
import { SubmissionsTab } from '@/components/teacher/SubmissionsTab'
import { GradingModal } from '@/components/teacher/GradingModal'
import { AnswerKeyModal } from '@/components/teacher/AnswerKeyModal'
import { AnswerKeysTab } from '@/components/teacher/AnswerKeysTab'

const NAV_ITEMS: Array<{ key: TeacherTab; label: string; icon: typeof LayoutDashboard; hint: string }> = [
  { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard, hint: 'Bảng điều khiển' },
  { key: 'documents', label: 'Tài liệu học tập', icon: BookOpen, hint: 'AI đọc & hỏi đáp' },
  { key: 'exams', label: 'Quản lý đề thi', icon: FileText, hint: 'Danh sách đề' },
  { key: 'answers', label: 'Đáp án & lời giải', icon: KeyRound, hint: 'Công bố cho học sinh' },
  { key: 'create-exam', label: 'Tạo đề kiểm tra', icon: Plus, hint: 'AI soạn đề từ tài liệu' },
  { key: 'submissions', label: 'Kết quả & Chấm bài', icon: Award, hint: 'Bài nộp học sinh' },
]

export default function TeacherDashboard() {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const isClient = useIsClient()

  const session = isClient ? getSession() : { role: null as string | null, username: '' }
  const [activeTab, setActiveTab] = useState<TeacherTab>('overview')
  const [exams, setExams] = useState<Exam[]>([])
  const [examsLoading, setExamsLoading] = useState(true)
  const [documents, setDocuments] = useState<TeacherDocument[]>([])
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [submissionsLoading, setSubmissionsLoading] = useState(true)
  const [submissionsError, setSubmissionsError] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [gradingSubmission, setGradingSubmission] = useState<Submission | null>(null)
  const [answerKeyExam, setAnswerKeyExam] = useState<Exam | null>(null)
  /** ID các bài nộp đã biết — dùng để phát hiện bài mới khi tự động tải lại. */
  const knownSubmissionIds = useRef<Set<string> | null>(null)

  // Tên giáo viên lấy từ phiên đăng nhập; chỉ dự phòng bằng hằng số chung khi session rỗng.
  const teacherName = session.username || DEFAULT_TEACHER_NAME

  // Tải danh sách đề thi: ưu tiên Supabase, dự phòng localStorage khi mất mạng.
  // Không bao giờ ghi đè danh sách đang có bằng dữ liệu local rỗng.
  const fetchExams = async (silent = false) => {
    if (!silent) setExamsLoading(true)
    try {
      const cloud = await fetchExamsFromCloud()
      if (cloud) {
        setExams(cloud)
        saveExams(cloud)
        return
      }
    } catch (error) {
      console.error('Lỗi khi tải đề thi:', error)
    } finally {
      if (!silent) setExamsLoading(false)
    }
    setExams((current) => {
      if (current.length > 0) return current
      return typeof window !== 'undefined' ? loadExams() : []
    })
  }

  // Tải tài liệu học tập: ưu tiên Supabase, dự phòng localStorage.
  const fetchDocuments = async () => {
    try {
      const cloud = await fetchDocumentsFromCloud()
      if (cloud) {
        setDocuments(cloud)
        return
      }
    } catch (error) {
      console.error('Lỗi khi tải tài liệu:', error)
    }
    setDocuments((current) => {
      if (current.length > 0) return current
      return typeof window !== 'undefined' ? loadDocuments() : []
    })
  }

  // Tải danh sách bài nộp từ máy chủ (Supabase + kho dự phòng) và gộp với bài local.
  // Hàm này được gọi lặp lại mỗi 15 giây nên học sinh nộp bài là giáo viên thấy ngay.
  const fetchSubmissions = useCallback(async (silent = false) => {
    if (!silent) setSubmissionsLoading(true)
    try {
      const cloud = await fetchSubmissionsFromCloud()
      if (cloud) markSubmissionsSynced(cloud.map((submission) => submission.id))

      const local = typeof window !== 'undefined' ? loadSubmissions() : []
      const tombstones =
        typeof window !== 'undefined' ? loadSubmissionTombstones() : new Set<string>()
      if (typeof window !== 'undefined' && local.some((submission) => tombstones.has(submission.id))) {
        saveSubmissions(local.filter((submission) => !tombstones.has(submission.id)))
      }

      const merged = mergeSubmissions(local, cloud, {
        tombstones,
        syncedIds: typeof window !== 'undefined' ? loadSyncedSubmissionIds() : undefined,
      })

      const previous = knownSubmissionIds.current
      if (previous) {
        const fresh = merged.filter((submission) => !previous.has(submission.id))
        if (fresh.length > 0) {
          toast.info(
            fresh.length === 1 ? 'Có bài nộp mới' : `Có ${fresh.length} bài nộp mới`,
            fresh.length === 1
              ? `${fresh[0].studentName} vừa nộp "${fresh[0].examTitle}".`
              : 'Danh sách bài nộp vừa được cập nhật.',
          )
        }
      }
      knownSubmissionIds.current = new Set(merged.map((submission) => submission.id))
      setSubmissions(merged)
      setSubmissionsError(cloud ? null : 'Máy chủ không phản hồi hoặc chưa được cấu hình.')
    } catch (error) {
      console.error('Lỗi khi tải bài nộp:', error)
      setSubmissionsError(error instanceof Error ? error.message : 'Lỗi kết nối máy chủ.')
      const tombstones =
        typeof window !== 'undefined' ? loadSubmissionTombstones() : new Set<string>()
      const local = typeof window !== 'undefined' ? loadSubmissions() : []
      setSubmissions(mergeSubmissions(local, null, { tombstones }))
    } finally {
      if (!silent) setSubmissionsLoading(false)
    }
  }, [toast])

  // Tải dữ liệu khi mở trang
  useEffect(() => {
    // Trì hoãn tải dữ liệu ra sau khi mount để không setState đồng bộ trong effect.
    const timer = setTimeout(() => {
      void fetchExams()
      void fetchSubmissions()
      void fetchDocuments()
    }, 0)
    return () => clearTimeout(timer)
     
  }, [fetchSubmissions])

  // Tự động làm mới bài nộp mỗi 15 giây — không cần giáo viên bấm tải lại.
  useEffect(() => {
    const timer = setInterval(() => {
      void fetchSubmissions(true)
    }, 15_000)
    return () => clearInterval(timer)
     
  }, [fetchSubmissions])

  // Tải lại dữ liệu khi quay lại tab trình duyệt
  useEffect(() => {
    const handleFocus = () => {
      void fetchExams(true)
      void fetchSubmissions(true)
      void fetchDocuments()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') handleFocus()
    }
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
     
  }, [fetchSubmissions])

  useEffect(() => {
    if (isClient && session.role !== 'TEACHER') {
      router.replace('/')
    }
  }, [isClient, router, session.role])

  const pendingCount = submissions.filter((submission) => isPending(submission.status)).length

  const navigate = (tab: TeacherTab) => {
    setActiveTab(tab)
    setSidebarOpen(false)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleCreateExam = async (exam: Exam): Promise<boolean> => {
    const result = await saveExamToCloud(exam)
    if (!result.ok) {
      toast.error('Không thể công bố đề', result.message ?? 'Vui lòng thử lại.')
      return false
    }

    const next = [exam, ...exams.filter((item) => item.id !== exam.id)]
    setExams(next)
    saveExams(next)
    toast.success('Đã công bố đề kiểm tra', exam.title)
    navigate('exams')
    return true
  }

  const handleDeleteExam = async (exam: Exam) => {
    const confirmed = await confirm({
      title: 'Xóa đề kiểm tra?',
      message: `Đề "${exam.title}" sẽ bị xóa khỏi danh sách. Học sinh sẽ không thể làm đề này nữa.`,
      confirmLabel: 'Xóa đề',
      tone: 'danger',
    })
    if (!confirmed) return

    const result = await deleteExamFromCloud(exam.id)
    if (!result.ok) {
      toast.error('Lỗi', result.message ?? 'Không thể xóa đề kiểm tra.')
      return
    }

    const next = exams.filter((item) => item.id !== exam.id)
    setExams(next)
    saveExams(next)
    toast.success('Đã xóa đề kiểm tra')
  }

  const handleUpdateExamGrade = async (exam: Exam, grade: Grade) => {
    const updated: Exam = { ...exam, grade }
    const next = exams.map((item) => (item.id === exam.id ? updated : item))
    setExams(next)
    saveExams(next)

    const result = await saveExamToCloud(updated)
    if (!result.ok) {
      toast.error('Không thể đổi khối lớp', result.message ?? 'Vui lòng thử lại.')
      void fetchExams()
      return
    }

    toast.success('Đã đổi khối lớp', `${exam.title} → Lớp ${grade}`)
  }

  // Lưu đáp án công bố của đề. Nội dung rỗng thì xóa hẳn để dữ liệu gọn nhẹ.
  const handleSaveAnswerKey = async (answerKey: ExamAnswerKey): Promise<boolean> => {
    if (!answerKeyExam) return false

    const hasContent = answerKey.text.trim().length > 0 || answerKey.images.length > 0
    const currentExam = exams.find((item) => item.id === answerKeyExam.id) ?? answerKeyExam
    const updated: Exam = {
      ...currentExam,
      answerKey: hasContent ? answerKey : undefined,
    }

    const result = await saveExamToCloud(updated)
    if (!result.ok) {
      toast.error('Không thể lưu đáp án', result.message ?? 'Vui lòng thử lại.')
      return false
    }

    const next = exams.map((item) => (item.id === updated.id ? updated : item))
    setExams(next)
    saveExams(next)
    toast.success(
      'Đã lưu đáp án',
      answerKey.enabled
        ? 'Học sinh sẽ xem được đáp án sau khi nộp bài.'
        : 'Đáp án đã lưu nhưng đang tạm ẩn với học sinh.',
    )
    return true
  }

  // Nhân bản đề: tạo một bản sao với id mới và tên thêm "(bản sao)".
  // Copy sâu (deep copy) các mảng lồng nhau — nếu chỉ copy tham chiếu thì sửa
  // câu hỏi của bản sao sẽ làm thay đổi cả đề gốc.
  const handleDuplicateExam = async (exam: Exam) => {
    const nextId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
            const random = (Math.random() * 16) | 0
            const value = char === 'x' ? random : (random & 0x3) | 0x8
            return value.toString(16)
          })

    const copy: Exam = {
      ...exam,
      id: nextId,
      title: `${exam.title} (bản sao)`,
      createdAt: new Date().toISOString(),
      mcqImages: [...exam.mcqImages],
      mcqQuestions: exam.mcqQuestions?.map((question) =>
        question ? { ...question, options: [...question.options] } : null,
      ),
      mcqExplanations: exam.mcqExplanations?.map((explanation) => ({
        ...explanation,
        images: [...explanation.images],
      })),
      extraQuestions: exam.extraQuestions?.map((question) => ({
        ...question,
        options: question.options ? [...question.options] : undefined,
        correctIndexes: question.correctIndexes ? [...question.correctIndexes] : undefined,
        statements: question.statements?.map((statement) => ({ ...statement })),
        explanation: question.explanation
          ? { ...question.explanation, images: [...question.explanation.images] }
          : undefined,
      })),
      shortAnswerQuestions: exam.shortAnswerQuestions.map((question) => ({
        ...question,
        explanation: question.explanation
          ? { ...question.explanation, images: [...question.explanation.images] }
          : undefined,
      })),
      essayQuestions: exam.essayQuestions.map((question) => ({
        ...question,
        subParts: question.subParts.map((part) => ({ ...part })),
      })),
      answerKey: exam.answerKey
        ? { ...exam.answerKey, images: [...exam.answerKey.images] }
        : undefined,
    }

    const result = await saveExamToCloud(copy)
    if (!result.ok) {
      toast.error('Không thể nhân bản đề', result.message ?? 'Vui lòng thử lại.')
      return
    }

    const next = [copy, ...exams]
    setExams(next)
    saveExams(next)
    toast.success('Đã nhân bản đề', `Bản sao: ${copy.title}`)
  }

  const handleDeleteSubmission = async (id: string) => {
    const submission = submissions.find((item) => item.id === id)
    const confirmed = await confirm({
      title: 'Xóa bài nộp này?',
      message: submission
        ? `Bài làm của ${submission.studentName} (${submission.studentClass}) sẽ bị xóa vĩnh viễn.`
        : 'Bài nộp sẽ bị xóa vĩnh viễn.',
      confirmLabel: 'Xóa bài nộp',
      tone: 'danger',
    })
    if (!confirmed) return

    const result = await deleteSubmissionFromCloud(id)
    if (!result.ok) {
      toast.error('Lỗi', result.message ?? 'Không thể xóa bài nộp.')
      return
    }

    const fingerprint = submission ? submissionFingerprint(submission) : null
    const removedIds = new Set<string>([id])
    for (const item of submissions) {
      if (item.id === id || (fingerprint && submissionFingerprint(item) === fingerprint)) {
        removedIds.add(item.id)
      }
    }
    addSubmissionTombstones(removedIds)

    const matchesRemoved = (item: Submission) =>
      removedIds.has(item.id) || (fingerprint !== null && submissionFingerprint(item) === fingerprint)

    saveSubmissions(loadSubmissions().filter((item) => !matchesRemoved(item)))
    const next = submissions.filter((item) => !matchesRemoved(item))
    setSubmissions(next)
    knownSubmissionIds.current = new Set(next.map((item) => item.id))
    toast.success('Đã xóa bài nộp')
  }

  const handleClearAllSubmissions = async () => {
    if (submissions.length === 0) {
      toast.info('Danh sách đang trống', 'Chưa có bài nộp nào để xóa.')
      return
    }

    const confirmed = await confirm({
      title: 'Xóa toàn bộ kết quả?',
      message: `Toàn bộ ${submissions.length} bài nộp sẽ bị xóa khỏi cơ sở dữ liệu. Hành động không thể hoàn tác.`,
      confirmLabel: 'Xóa tất cả',
      tone: 'danger',
    })
    if (!confirmed) return

    const result = await clearSubmissionsFromCloud()
    if (!result.ok) {
      toast.error('Lỗi', result.message ?? 'Không thể xóa toàn bộ bài nộp.')
      return
    }

    const local = loadSubmissions()
    addSubmissionTombstones([
      ...submissions.map((item) => item.id),
      ...local.map((item) => item.id),
    ])

    setSubmissions([])
    saveSubmissions([])
    knownSubmissionIds.current = new Set()
    setGradingSubmission(null)
    toast.success('Đã xóa toàn bộ kết quả', 'Bộ nhớ đã được giải phóng.')
  }

  const handleExportCsv = () => {
    if (submissions.length === 0) {
      toast.info('Chưa có dữ liệu để xuất', 'Hãy chờ học sinh nộp bài trước khi xuất bảng điểm.')
      return
    }
    downloadCsv(submissions)
    toast.success('Đã xuất bảng điểm', `Tệp CSV gồm ${submissions.length} bài nộp.`)
  }

  const handleSaveGrading = async (updated: Submission) => {
    // Lưu lên máy chủ trước (không để lỗi mạng chặn việc chấm bài).
    const result = await updateSubmissionInCloud(updated)

    let saved = updated
    if (result.ok) {
      const savedId = result.id && result.id !== updated.id ? result.id : updated.id
      if (savedId !== updated.id) {
        replaceSubmissionId(updated.id, savedId)
        saved = { ...updated, id: savedId }
      }
      markSubmissionSynced(savedId)
    }

    // Luôn cập nhật danh sách trên máy hiện tại (dù có mạng hay mất mạng).
    const next = submissions.map((item) =>
      item.id === updated.id || item.id === saved.id ? saved : item,
    )
    saveSubmissions(next)
    setSubmissions(next)
    if (saved.id !== updated.id) {
      knownSubmissionIds.current = new Set(next.map((item) => item.id))
    }
    setGradingSubmission(null)

    if (!result.ok) {
      toast.warning(
        'Chưa đồng bộ lên máy chủ',
        'Điểm đã được lưu trên thiết bị này nhưng chưa đẩy lên máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
      )
      return
    }
    toast.success('Đã lưu điểm', `${saved.studentName}: ${formatNumber(saved.score)} điểm.`)
  }

  const handleLogout = () => {
    clearSession()
    router.push('/')
  }

  if (!isClient || session.role !== 'TEACHER') {
    return <LoadingBlock label="Đang tải không gian giáo viên..." />
  }

  return (
    <div className="cosmic-page-bg relative min-h-screen font-sans text-slate-700 dark:text-slate-200">
      <GalaxyBackground variant="ambient" />

      {sidebarOpen ? (
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-[#020412]/65 backdrop-blur-sm lg:hidden"
          aria-label="Đóng menu"
        />
      ) : null}

      <aside
        className={cn(
          'cosmic-starfield fixed inset-y-0 left-0 z-50 flex w-72 transform flex-col border-r border-indigo-400/20 bg-gradient-to-b from-[#05081d] via-[#070d2a] to-[#040717] p-4 shadow-[8px_0_40px_-15px_rgba(3,6,22,0.85)] transition-transform duration-300 ease-out lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-indigo-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-12 size-48 rounded-full bg-cyan-500/15 blur-3xl"
        />

        <div className="relative z-10 shrink-0">
          <div className="flex items-start justify-between">
            <BrandLogo light subtitle="Trạm điều khiển giáo viên" />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-xl p-2 text-indigo-300/75 transition hover:bg-white/10 hover:text-white lg:hidden"
              aria-label="Đóng menu"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-indigo-400/20 bg-white/[0.06] p-2.5 backdrop-blur-md">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 via-indigo-500 to-violet-600 text-xs font-bold text-white shadow-md shadow-indigo-500/40">
              GV
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{teacherName}</p>
              <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Giáo viên</p>
            </div>
            <Sparkles className="ml-auto size-4 shrink-0 text-cyan-300" />
          </div>
        </div>

        <nav className="relative z-10 mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={cn(
                  'group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition',
                  active
                    ? 'bg-gradient-to-r from-cyan-500 via-indigo-600 to-violet-600 text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.7)] ring-1 ring-white/20'
                    : 'text-indigo-200/70 hover:bg-white/[0.07] hover:text-white',
                )}
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-xl transition',
                    active ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-indigo-300/80 group-hover:text-cyan-300',
                  )}
                >
                  <Icon className="size-[17px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{item.label}</span>
                  <span className={cn('block text-xs font-medium', active ? 'text-cyan-100/90' : 'text-indigo-300/50')}>
                    {item.hint}
                  </span>
                </span>
                {item.key === 'submissions' && pendingCount > 0 ? (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-amber-950 shadow">
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                ) : null}
              </button>
            )
          })}
        </nav>

        <div className="relative z-10 mt-3 shrink-0 space-y-1.5 border-t border-indigo-400/15 pt-3">
          <div className="flex items-center justify-between rounded-xl border border-indigo-400/15 bg-white/[0.05] px-3 py-2">
            <span className="text-xs font-bold uppercase tracking-wide text-indigo-200/75">Giao diện</span>
            <ThemeToggle variant="cosmic" />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => router.push('/teacher/classes')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 py-2 text-xs font-bold text-indigo-200 transition hover:bg-white/15 hover:text-white"
            >
              <Users className="size-3.5 shrink-0" />
              Lớp học
            </button>
            <button
              type="button"
              onClick={() => router.push('/student/dashboard')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 py-2 text-xs font-bold text-indigo-200 transition hover:bg-white/15 hover:text-white"
            >
              <GraduationCap className="size-3.5 shrink-0" />
              Học sinh
            </button>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/25"
          >
            <LogOut className="size-4" />
            Đăng xuất
          </button>
        </div>
      </aside>

      <div className="relative z-10 flex min-h-screen flex-col lg:pl-72">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-indigo-200/60 bg-white/80 px-4 py-3 backdrop-blur-xl dark:border-indigo-400/15 dark:bg-[#060a1f]/85 lg:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Mở menu"
            >
              <Menu className="size-5" />
            </button>
            <BrandLogo compact />
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => navigate('submissions')}
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
              aria-label="Kết quả thi"
            >
              <Users className="size-5" />
              {pendingCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-amber-950">
                  {pendingCount}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 pb-14 sm:p-6 lg:p-8">
          {activeTab === 'overview' ? (
            <OverviewTab
              exams={exams}
              submissions={submissions}
              teacherName={teacherName}
              onNavigate={navigate}
              onGrade={(submission) => setGradingSubmission(submission)}
            />
          ) : null}

          {activeTab === 'documents' ? (
            <DocumentsTab
              documents={documents}
              onDocumentsChange={(next) => {
                setDocuments(next)
                saveDocuments(next)
              }}
            />
          ) : null}

          {activeTab === 'exams' ? (
            <ExamsTab
              exams={exams}
              onCreate={() => navigate('create-exam')}
              onDelete={handleDeleteExam}
              onDuplicate={handleDuplicateExam}
              onUpdateGrade={handleUpdateExamGrade}
              onEditAnswerKey={(exam) => setAnswerKeyExam(exam)}
            />
          ) : null}

          {activeTab === 'answers' ? (
            <AnswerKeysTab
              exams={exams}
              isLoading={examsLoading}
              onCreate={() => navigate('create-exam')}
              onEdit={(exam) => setAnswerKeyExam(exam)}
            />
          ) : null}

          {activeTab === 'create-exam' ? (
            <CreateExamTab
              onCreate={handleCreateExam}
              onCancel={() => navigate('exams')}
              documents={documents}
            />
          ) : null}

          {activeTab === 'submissions' ? (
            <SubmissionsTab
              submissions={submissions}
              isLoading={submissionsLoading}
              error={submissionsError}
              onRefresh={() => void fetchSubmissions()}
              onGrade={(submission) => setGradingSubmission(submission)}
              onDelete={handleDeleteSubmission}
              onClearAll={handleClearAllSubmissions}
              onExport={handleExportCsv}
              onEditAnswerKey={(submission) => {
                const exam = exams.find((item) => item.id === submission.examId)
                if (!exam) {
                  toast.info('Không tìm thấy đề', 'Đề của bài nộp này có thể đã bị xóa khỏi hệ thống.')
                  return
                }
                setAnswerKeyExam(exam)
              }}
            />
          ) : null}
        </main>
      </div>

      {gradingSubmission ? (
        <GradingModal
          submission={gradingSubmission}
          onClose={() => setGradingSubmission(null)}
          onSave={handleSaveGrading}
        />
      ) : null}

      {answerKeyExam ? (
        <AnswerKeyModal
          exam={answerKeyExam}
          onClose={() => setAnswerKeyExam(null)}
          onSave={handleSaveAnswerKey}
        />
      ) : null}
    </div>
  )
}
