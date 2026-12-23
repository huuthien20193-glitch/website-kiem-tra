import type {
  DocumentPage,
  EssayDetail,
  EssayQuestion,
  Exam,
  ExamAnswerKey,
  ExtraDetail,
  ExtraQuestion,
  ExtraQuestionKind,
  Grade,
  McqExplanation,
  McqQuestion,
  QuestionProvenance,
  ShortAnswerDetail,
  ShortAnswerQuestion,
  Submission,
  SubPart,
  TeacherClass,
  TeacherDocument,
  TrueFalseStatement,
} from './types';
import { GRADES, OPTION_LABELS, SHORT_KIND_LABELS } from './types';
import { answerMatches, round1 } from './utils';
import { parseDocumentContent } from './documents';
import { createUuid } from './ids';

export const STORAGE_KEYS = {
  exams: 'tht_teacher_exams',
  availableExams: 'tht_available_exams',
  submissions: 'tht_student_submissions',
  documents: 'tht_teacher_documents',
  role: 'tht_user_role',
  username: 'tht_username',
  studentName: 'tht_student_name',
  studentClass: 'tht_student_class',
  /** Danh sách lớp học của giáo viên (trang /teacher/classes). */
  classes: 'tht_teacher_classes',
  /** Tên trường in đầu trang khi giáo viên xuất đề ra PDF. */
  schoolName: 'tht_school_name',
  /** ID các bài nộp đã từng đồng bộ lên máy chủ (tránh đẩy lại bài đã bị xóa). */
  submissionSync: 'tht_submission_sync_ids',
  /** Dấu xóa bài nộp trên thiết bị này — lọc khỏi dữ liệu máy chủ còn sót. */
  submissionTombstones: 'tht_submission_tombstones',
} as const;

export type ExamDraft = {
  mcqAnswers: Record<number, number>;
  shortAnswers?: Record<string, string>;
  /** Bài làm cho câu hỏi mở rộng: nhiều đáp án (choices) và đúng/sai (statements). */
  extraAnswers?: Record<string, ExtraStudentAnswer>;
  essayImages: Record<string, string[]>;
  deadline?: number;
  savedAt?: number;
  /** Câu cần xem lại (đánh dấu) trong bảng điều hướng câu hỏi. */
  flags?: Record<string, boolean>;
  /** Thời gian (giây) dành cho từng câu khi làm bài — giữ cùng nháp. */
  questionTimings?: Record<string, number>;
  /** Câu đang mở khi tải nháp lại. */
  activeStep?: string;
};

/** Bài làm học sinh cho một câu hỏi mở rộng. */
export type ExtraStudentAnswer = {
  /** 'multi-mcq': các index phương án học sinh chọn (0..3). */
  choices?: number[];
  /** 'true-false': true/false/null theo từng ý nhận định. */
  statements?: Array<boolean | null>;
};

const hasWindow = () => typeof window !== 'undefined';

export function readJSON<T>(key: string, fallback: T): T {
  if (!hasWindow()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): boolean {
  if (!hasWindow()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error('Không thể lưu dữ liệu vào bộ nhớ trình duyệt:', error);
    return false;
  }
}

/**
 * Đọc mốc thời gian bài nộp: hỗ trợ cả ISO 8601 lẫn chuỗi hiển thị kiểu Việt Nam
 * (`HH:mm:ss d/M/yyyy` do `toLocaleString('vi-VN')` sinh ra).
 */
export function parseSubmissionTimestamp(value?: string | null): number {
  if (!value) return 0;
  const text = String(value).trim();
  if (!text) return 0;

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const iso = Date.parse(text);
    if (!Number.isNaN(iso)) return iso;
  }

  const match = text.match(
    /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:[.,]\d{1,3})?\s*,?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/,
  );
  if (match) {
    const [, hour, minute, second, day, month, year] = match;
    const local = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second ?? 0),
    ).getTime();
    if (!Number.isNaN(local)) return local;
  }

  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function asNumber(value: unknown, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeSubPart(raw: Partial<SubPart>, index: number): SubPart {
  return {
    label: typeof raw?.label === 'string' && raw.label ? raw.label : String.fromCharCode(97 + index),
    content: typeof raw?.content === 'string' ? raw.content : '',
    points: Math.max(0, asNumber(raw?.points, 0)),
  };
}

/** Chuẩn hóa một ý nhận định Đúng/Sai. */
function normalizeTrueFalseStatement(raw: unknown): TrueFalseStatement {
  const item = (raw ?? {}) as { text?: unknown; answer?: unknown };
  return {
    text: typeof item.text === 'string' ? item.text : '',
    answer: item.answer === true || item.answer === 'true' || item.answer === 'Đúng' || item.answer === 'dung',
  };
}

export function normalizeExtraQuestion(raw: Partial<ExtraQuestion>, index: number): ExtraQuestion {
  const kind: ExtraQuestionKind = raw?.kind === 'true-false' ? 'true-false' : 'multi-mcq';
  const options = Array.isArray(raw?.options)
    ? raw.options.slice(0, 4).map((option) => (typeof option === 'string' ? option : ''))
    : [];
  while (options.length < 4) options.push('');
  const correctIndexes = Array.isArray(raw?.correctIndexes)
    ? raw.correctIndexes
        .map((value) => clamp(Math.round(asNumber(value, 0)), 0, 3))
        .filter((value, index, list) => list.indexOf(value) === index)
    : [];
  const statements = Array.isArray(raw?.statements)
    ? raw.statements.slice(0, 8).map((statement) => normalizeTrueFalseStatement(statement))
    : [];
  return {
    id: raw?.id ?? `extra-${index}-${Date.now()}`,
    kind,
    questionLabel:
      typeof raw?.questionLabel === 'string' && raw.questionLabel ? raw.questionLabel : `Câu ${index + 1}`,
    points: Math.max(0, asNumber(raw?.points, 0)),
    content: typeof raw?.content === 'string' ? raw.content : '',
    questionImage: typeof raw?.questionImage === 'string' ? raw.questionImage : '',
    options: kind === 'multi-mcq' ? options : undefined,
    correctIndexes: kind === 'multi-mcq' ? correctIndexes : undefined,
    statements: kind === 'true-false' ? statements : undefined,
    explanation: raw?.explanation ? normalizeMcqExplanation(raw.explanation as Partial<McqExplanation>) : undefined,
    ...normalizeProvenance(raw),
  };
}

export function normalizeEssayQuestion(raw: Partial<EssayQuestion>, index: number): EssayQuestion {
  return {
    id: raw?.id ?? `essay-${index}-${Date.now()}`,
    questionLabel: typeof raw?.questionLabel === 'string' && raw.questionLabel ? raw.questionLabel : `Câu ${index + 1}`,
    points: Math.max(0, asNumber(raw?.points, 0)),
    questionImage: typeof raw?.questionImage === 'string' ? raw.questionImage : '',
    subParts: Array.isArray(raw?.subParts)
      ? raw.subParts.map((part, partIndex) => normalizeSubPart(part, partIndex))
      : [],
    rubric: typeof raw?.rubric === 'string' ? raw.rubric : '',
    ...normalizeProvenance(raw),
  };
}

/** Chuẩn hóa nguồn gốc câu hỏi AI (chủ đề, mức độ, trang tham chiếu, cần xem xét). */
function normalizeProvenance(raw: Partial<QuestionProvenance> | undefined) {
  const sourcePages = Array.isArray(raw?.sourcePages)
    ? raw.sourcePages
        .map((page) => Math.round(Number(page)))
        .filter((page) => Number.isInteger(page) && page >= 1 && page <= 2000)
        .slice(0, 12)
    : [];
  return {
    topic: typeof raw?.topic === 'string' && raw.topic.trim() ? raw.topic.trim() : undefined,
    level: typeof raw?.level === 'string' && raw.level.trim() ? raw.level.trim() : undefined,
    sourcePages: sourcePages.length > 0 ? sourcePages : undefined,
    needsReview: raw?.needsReview === true ? true : undefined,
  };
}

/** Chuẩn hóa biểu thức kiểm chứng của câu tính toán (chỉ dùng cho ShortAnswerQuestion). */
function normalizeComputation(
  raw: { computation?: { expression?: unknown; expected?: unknown } } | undefined,
): { expression: string; expected: number } | undefined {
  const expression = typeof raw?.computation?.expression === 'string' ? raw.computation.expression.trim() : '';
  if (!expression) return undefined;
  const expected = Number(raw?.computation?.expected);
  return {
    expression: expression.slice(0, 200),
    expected: Number.isFinite(expected) ? expected : 0,
  };
}

function normalizeMcqExplanation(
  raw: Partial<McqExplanation> | undefined,
): McqExplanation {
  const imagesSource = raw?.images;
  return {
    text: typeof raw?.text === 'string' ? raw.text : '',
    images: Array.isArray(imagesSource)
      ? imagesSource.filter((image): image is string => typeof image === 'string')
      : [],
  };
}

export function normalizeMcqExplanations(raw: unknown, expectedCount: number): McqExplanation[] {
  const list = Array.isArray(raw) ? raw : [];
  const safeCount = Math.min(100, Math.max(0, expectedCount));
  return Array.from({ length: safeCount }, (_, index) =>
    normalizeMcqExplanation((list[index] ?? {}) as Partial<McqExplanation>),
  );
}

export function normalizeShortAnswerQuestion(
  raw: Partial<ShortAnswerQuestion>,
  index: number,
): ShortAnswerQuestion {
  const kind: ShortAnswerQuestion['kind'] =
    raw?.kind === 'fill-blank' || raw?.kind === 'calculation' ? raw.kind : 'text';
  return {
    id: raw?.id ?? `short-${index}-${Date.now()}`,
    questionLabel:
      typeof raw?.questionLabel === 'string' && raw.questionLabel
        ? raw.questionLabel
        : `Câu ${index + 1}`,
    points: Math.max(0, asNumber(raw?.points, 0)),
    questionImage: typeof raw?.questionImage === 'string' ? raw.questionImage : '',
    content: typeof raw?.content === 'string' ? raw.content : '',
    answer: typeof raw?.answer === 'string' ? raw.answer : '',
    rubric: typeof raw?.rubric === 'string' ? raw.rubric : '',
    kind,
    explanation: raw?.explanation
      ? normalizeMcqExplanation(raw.explanation as Partial<McqExplanation>)
      : undefined,
    computation: normalizeComputation(raw),
    ...normalizeProvenance(raw),
  };
}

/** Chuẩn hóa câu trắc nghiệm văn bản: giữ nguyên vị trí, chỉ nhận dữ liệu hợp lệ. */
function normalizeMcqQuestions(raw: unknown, mcqCount: number): (McqQuestion | null)[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: mcqCount }, (_, index) => {
    const item = list[index];
    if (!item || typeof item !== 'object') return null;
    const content = typeof (item as McqQuestion).content === 'string' ? (item as McqQuestion).content : '';
    const options = Array.isArray((item as McqQuestion).options)
      ? (item as McqQuestion).options
          .slice(0, 4)
          .map((option) => (typeof option === 'string' ? option : ''))
      : [];
    while (options.length < 4) options.push('');
    const image = typeof (item as McqQuestion).image === 'string' ? (item as McqQuestion).image : '';
    if (!content.trim() && !image) return null;
    return {
      content,
      options,
      image: image || undefined,
      ...normalizeProvenance(item as Partial<McqQuestion>),
    } satisfies McqQuestion;
  });
}

/** Chuẩn hóa đáp án công bố của đề (đề cũ chưa có trường này). */
export function normalizeAnswerKey(raw: Partial<ExamAnswerKey> | undefined): ExamAnswerKey | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const text = typeof raw.text === 'string' ? raw.text : '';
  const images = Array.isArray(raw.images)
    ? raw.images.filter((image): image is string => typeof image === 'string')
    : [];
  // Đề chưa từng đặt đáp án thì không tạo object rỗng để tránh phình dữ liệu.
  if (!raw.enabled && !text.trim() && images.length === 0) return undefined;
  return {
    enabled: raw.enabled === true,
    text,
    images,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export function normalizeExam(raw: Partial<Exam>): Exam {
  const mcqCount = clamp(Math.round(asNumber(raw?.mcqCount, 0)), 0, 100);
  const mcqAnswers = Array.from({ length: mcqCount }, (_, index) => {
    const value = Array.isArray(raw?.mcqAnswers) ? asNumber(raw.mcqAnswers[index], 0) : 0;
    return clamp(Math.round(value), 0, 3);
  });
  const gradeValue = Number(raw?.grade);
  const grade = GRADES.includes(gradeValue as Grade) ? (gradeValue as Grade) : undefined;

  return {
    id: String(raw?.id ?? `exam-${Date.now()}`),
    title: typeof raw?.title === 'string' && raw.title ? raw.title : 'Đề kiểm tra chưa đặt tên',
    subject: typeof raw?.subject === 'string' && raw.subject ? raw.subject : 'Toán học',
    grade,
    durationMinutes: clamp(Math.round(asNumber(raw?.durationMinutes, 45)), 1, 600),
    totalPoints: Math.max(0, asNumber(raw?.totalPoints, 10)),
    status: typeof raw?.status === 'string' ? raw.status : 'Đã xuất bản',
    type: raw?.type === 'practice' ? 'practice' : 'official',
    mcqImages: Array.isArray(raw?.mcqImages) ? raw.mcqImages.filter((image): image is string => typeof image === 'string') : [],
    mcqQuestions: normalizeMcqQuestions(raw?.mcqQuestions, mcqCount),
    mcqCount,
    mcqPointPerQ: Math.max(0, asNumber(raw?.mcqPointPerQ, 0.5)),
    mcqAnswers,
    mcqExplanationEnabled: raw?.mcqExplanationEnabled === true,
    mcqExplanations: normalizeMcqExplanations(raw?.mcqExplanations, mcqCount),
    extraQuestions: Array.isArray(raw?.extraQuestions)
      ? raw.extraQuestions.map((question, index) => normalizeExtraQuestion(question, index))
      : [],
    shortAnswerQuestions: Array.isArray(raw?.shortAnswerQuestions)
      ? raw.shortAnswerQuestions.map((question, index) =>
          normalizeShortAnswerQuestion(question, index),
        )
      : [],
    essayQuestions: Array.isArray(raw?.essayQuestions)
      ? raw.essayQuestions.map((question, index) => normalizeEssayQuestion(question, index))
      : [],
    answerKey: normalizeAnswerKey(raw?.answerKey),
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function normalizeSubmission(raw: Partial<Submission>): Submission {
  const answersSource = raw?.studentMcqAnswers as unknown;
  const studentMcqAnswers: Record<number, number> = {};

  if (Array.isArray(answersSource)) {
    answersSource.forEach((value, index) => {
      if (typeof value === 'number') studentMcqAnswers[index] = value;
    });
  } else if (answersSource && typeof answersSource === 'object') {
    Object.entries(answersSource as Record<string, unknown>).forEach(([key, value]) => {
      const index = Number(key);
      const answer = Number(value);
      if (Number.isFinite(index) && Number.isFinite(answer)) {
        studentMcqAnswers[index] = answer;
      }
    });
  }

  const essayDetails: EssayDetail[] = Array.isArray(raw?.essayDetails)
    ? raw.essayDetails.map((detail, index) => ({
        questionId: detail?.questionId ?? index,
        questionLabel: typeof detail?.questionLabel === 'string' ? detail.questionLabel : `Câu ${index + 1}`,
        questionContent: typeof detail?.questionContent === 'string' ? detail.questionContent : '',
        maxPoints: Math.max(0, asNumber(detail?.maxPoints, 0)),
        studentImages: Array.isArray(detail?.studentImages)
          ? detail.studentImages.filter((image): image is string => typeof image === 'string')
          : [],
        score: Math.max(0, asNumber(detail?.score, 0)),
        comment: typeof detail?.comment === 'string' ? detail.comment : '',
        graded: Boolean(detail?.graded),
        subParts: Array.isArray(detail?.subParts)
          ? detail.subParts.map((part, partIndex) => normalizeSubPart(part, partIndex))
          : [],
        subPartScores:
          detail?.subPartScores && typeof detail.subPartScores === 'object' && !Array.isArray(detail.subPartScores)
            ? Object.fromEntries(
                Object.entries(detail.subPartScores as Record<string, unknown>).map(([key, value]) => [
                  Number(key),
                  Math.max(0, asNumber(value, 0)),
                ]),
              )
            : {},
      }))
    : [];

  const shortAnswerDetails: ShortAnswerDetail[] = Array.isArray(raw?.shortAnswerDetails)
    ? raw.shortAnswerDetails.map((detail, index) => ({
        questionId: detail?.questionId ?? index,
        questionLabel:
          typeof detail?.questionLabel === 'string'
            ? detail.questionLabel
            : `Câu ${index + 1}`,
        questionContent:
          typeof detail?.questionContent === 'string' ? detail.questionContent : '',
        questionImage:
          typeof detail?.questionImage === 'string' ? detail.questionImage : '',
        maxPoints: Math.max(0, asNumber(detail?.maxPoints, 0)),
        correctAnswer: typeof detail?.correctAnswer === 'string' ? detail.correctAnswer : '',
        studentAnswer: typeof detail?.studentAnswer === 'string' ? detail.studentAnswer : '',
        correct: Boolean(detail?.correct),
        score: Math.max(0, asNumber(detail?.score, 0)),
        comment: typeof detail?.comment === 'string' ? detail.comment : '',
        explanation: detail?.explanation
          ? normalizeMcqExplanation(detail.explanation as Partial<McqExplanation>)
          : undefined,
        topic: typeof detail?.topic === 'string' && detail.topic ? detail.topic : undefined,
        level: typeof detail?.level === 'string' && detail.level ? detail.level : undefined,
      }))
    : [];

  const correctMcqAnswers = Array.isArray(raw?.correctMcqAnswers)
    ? raw.correctMcqAnswers.map((value) => clamp(Math.round(asNumber(value, 0)), 0, 3))
    : [];

  const extraDetails: ExtraDetail[] = Array.isArray(raw?.extraDetails)
    ? raw.extraDetails.map((detail, index) => ({
        questionId: detail?.questionId ?? `extra-${index}`,
        kind: detail?.kind === 'true-false' ? 'true-false' : 'multi-mcq',
        questionLabel:
          typeof detail?.questionLabel === 'string' ? detail.questionLabel : `Câu ${index + 1}`,
        questionContent: typeof detail?.questionContent === 'string' ? detail.questionContent : '',
        maxPoints: Math.max(0, asNumber(detail?.maxPoints, 0)),
        correctAnswer: typeof detail?.correctAnswer === 'string' ? detail.correctAnswer : '',
        studentAnswer: typeof detail?.studentAnswer === 'string' ? detail.studentAnswer : '',
        correct: Boolean(detail?.correct),
        score: Math.max(0, asNumber(detail?.score, 0)),
        comment: typeof detail?.comment === 'string' ? detail.comment : '',
        topic: typeof detail?.topic === 'string' && detail.topic ? detail.topic : undefined,
        level: typeof detail?.level === 'string' && detail.level ? detail.level : undefined,
      }))
    : [];

  return {
    id: String(raw?.id ?? createUuid()),
    examId: String(raw?.examId ?? ''),
    examTitle: typeof raw?.examTitle === 'string' && raw.examTitle ? raw.examTitle : 'Bài kiểm tra',
    studentName: typeof raw?.studentName === 'string' && raw.studentName ? raw.studentName : 'Học sinh',
    studentClass: typeof raw?.studentClass === 'string' && raw.studentClass ? raw.studentClass : '—',
    autoScore: Math.max(0, round1(asNumber(raw?.autoScore, 0))),
    score: Math.max(0, round1(asNumber(raw?.score, asNumber(raw?.autoScore, 0)))),
    mcqCount: clamp(Math.round(asNumber(raw?.mcqCount, correctMcqAnswers.length)), 0, 100),
    mcqCorrectCount: clamp(Math.round(asNumber(raw?.mcqCorrectCount, 0)), 0, 100),
    studentMcqAnswers,
    correctMcqAnswers,
    mcqImages: Array.isArray(raw?.mcqImages) ? raw.mcqImages.filter((image): image is string => typeof image === 'string') : [],
    mcqQuestions: normalizeMcqQuestions(raw?.mcqQuestions, clamp(Math.round(asNumber(raw?.mcqCount, correctMcqAnswers.length)), 0, 100)),
    mcqExplanationEnabled: raw?.mcqExplanationEnabled === true,
    mcqExplanations: Array.isArray(raw?.mcqExplanations)
      ? raw.mcqExplanations.map((item) =>
          normalizeMcqExplanation((item ?? {}) as Partial<McqExplanation>),
        )
      : [],
    extraDetails,
    shortAnswerDetails,
    essayDetails,
    status:
      typeof raw?.status === 'string' && raw.status
        ? raw.status
        : essayDetails.some((detail) => !detail.graded)
          ? 'Chờ giáo viên chấm tự luận'
          : 'Đã chấm điểm hoàn tất',
    submittedAt:
      typeof raw?.submittedAt === 'string'
        ? raw.submittedAt
        : typeof (raw as { timestamp?: string })?.timestamp === 'string'
          ? (raw as { timestamp?: string }).timestamp!
          : new Date().toLocaleString('vi-VN'),
    timeSpentSeconds: Math.max(0, Math.round(asNumber(raw?.timeSpentSeconds, 0))),
    questionTimings: raw && typeof raw.questionTimings === 'object' && raw.questionTimings !== null ? raw.questionTimings as Record<string, number> : undefined,
  };
}

export function seedExam(): Exam {
  return {
    id: 'seed-toan-9-giua-ki',
    title: 'Kiểm tra giữa kì I – Toán 9',
    subject: 'Toán học',
    grade: 9,
    durationMinutes: 45,
    totalPoints: 10,
    status: 'Đã xuất bản',
    type: 'official',
    mcqImages: [],
    mcqCount: 6,
    mcqPointPerQ: 0.5,
    mcqAnswers: [0, 1, 2, 3, 0, 2],
    shortAnswerQuestions: [],
    essayQuestions: [
      {
        id: 'seed-essay-1',
        questionLabel: 'Câu 7',
        points: 3,
        questionImage: '',
        subParts: [
          { label: 'a', content: 'Rút gọn biểu thức chứa căn bậc hai.', points: 1 },
          { label: 'b', content: 'Giải phương trình bậc nhất một ẩn.', points: 1 },
          { label: 'c', content: 'Tính giá trị của biểu thức tại x = 2.', points: 1 },
        ],
        rubric: 'Trình bày đúng mỗi ý 1 điểm. Thiếu điều kiện trừ 0,25 điểm.',
      },
      {
        id: 'seed-essay-2',
        questionLabel: 'Câu 8',
        points: 4,
        questionImage: '',
        subParts: [
          { label: 'a', content: 'Giải hệ phương trình 3x − 2y = 5 và x + 2y = −1.', points: 2 },
          { label: 'b', content: 'Giải phương trình (2x + 3)(3 − 5x) = 0.', points: 2 },
        ],
        rubric: 'Mỗi ý đúng đạt điểm tối đa. Kết luận nghiệm đầy đủ.',
      },
    ],
    createdAt: new Date().toISOString(),
  };
}

export function loadExams(): Exam[] {
  if (!hasWindow()) return [];

  const teacherRaw = window.localStorage.getItem(STORAGE_KEYS.exams);
  const availableRaw = window.localStorage.getItem(STORAGE_KEYS.availableExams);

  if (teacherRaw === null && availableRaw === null) {
    const seeded = [seedExam()];
    saveExams(seeded);
    return seeded;
  }

  const raw = teacherRaw ?? availableRaw;
  try {
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map((exam) => normalizeExam(exam));
  } catch {
    return [];
  }
}

export function saveExams(exams: Exam[]): boolean {
  const first = writeJSON(STORAGE_KEYS.exams, exams);
  const second = writeJSON(STORAGE_KEYS.availableExams, exams);
  return first && second;
}

export function loadSubmissions(): Submission[] {
  if (!hasWindow()) return [];
  const raw = window.localStorage.getItem(STORAGE_KEYS.submissions);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((submission) => normalizeSubmission(submission));
  } catch {
    return [];
  }
}

export function saveSubmissions(submissions: Submission[]): boolean {
  return writeJSON(STORAGE_KEYS.submissions, submissions);
}

export function addSubmission(submission: Submission): Submission[] {
  const list = [submission, ...loadSubmissions()];
  saveSubmissions(list);
  return list;
}

export function updateSubmission(submission: Submission): Submission[] {
  const list = loadSubmissions().map((item) => (item.id === submission.id ? submission : item));
  saveSubmissions(list);
  return list;
}

export function deleteSubmissionById(id: string): Submission[] {
  const list = loadSubmissions().filter((item) => item.id !== id);
  saveSubmissions(list);
  return list;
}

export function clearSubmissions(): Submission[] {
  saveSubmissions([]);
  return [];
}

export function replaceSubmissionId(oldId: string, newId: string): Submission[] {
  if (!hasWindow() || !oldId || !newId || oldId === newId) return loadSubmissions();
  const list = loadSubmissions().map((item) =>
    item.id === oldId ? { ...item, id: newId } : item,
  );
  saveSubmissions(list);

  const synced = loadSyncedSubmissionIds();
  if (synced.has(oldId)) {
    synced.delete(oldId);
    synced.add(newId);
    saveSyncedSubmissionIds(synced);
  }
  return list;
}

/** Các ID bài nộp đã từng được đồng bộ thành công lên máy chủ. */
export function loadSyncedSubmissionIds(): Set<string> {
  if (!hasWindow()) return new Set();
  const parsed = readJSON<unknown>(STORAGE_KEYS.submissionSync, []);
  if (!Array.isArray(parsed)) return new Set();
  return new Set(parsed.filter((item): item is string => typeof item === 'string' && item.length > 0));
}

function saveSyncedSubmissionIds(ids: Set<string>) {
  writeJSON(STORAGE_KEYS.submissionSync, [...ids]);
}

export function markSubmissionSynced(id: string) {
  if (!hasWindow() || !id) return;
  const ids = loadSyncedSubmissionIds();
  if (ids.has(id)) return;
  ids.add(id);
  saveSyncedSubmissionIds(ids);
}

export function markSubmissionsSynced(ids: Iterable<string>) {
  if (!hasWindow()) return;
  const synced = loadSyncedSubmissionIds();
  let changed = false;
  for (const id of ids) {
    if (id && !synced.has(id)) {
      synced.add(id);
      changed = true;
    }
  }
  if (changed) saveSyncedSubmissionIds(synced);
}

const TOMBSTONE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

function readTombstoneMap(): Record<string, number> {
  if (!hasWindow()) return {};
  const parsed = readJSON<unknown>(STORAGE_KEYS.submissionTombstones, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const cutoff = Date.now() - TOMBSTONE_MAX_AGE_MS;
  const result: Record<string, number> = {};
  for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
    const deletedAt = Number(value);
    if (id && Number.isFinite(deletedAt) && deletedAt >= cutoff) result[id] = deletedAt;
  }
  return result;
}

export function loadSubmissionTombstones(): Set<string> {
  return new Set(Object.keys(readTombstoneMap()));
}

export function addSubmissionTombstones(ids: Iterable<string>) {
  if (!hasWindow()) return;
  const map = readTombstoneMap();
  const now = Date.now();
  let changed = false;
  for (const id of ids) {
    if (id && !map[id]) {
      map[id] = now;
      changed = true;
    }
  }
  if (changed) writeJSON(STORAGE_KEYS.submissionTombstones, map);
}

/* ------------------------------ Tài liệu (documents) ------------------------------ */

function normalizeDocument(raw: Partial<TeacherDocument>): TeacherDocument {
  const fileType =
    raw?.fileType === 'pdf' ||
    raw?.fileType === 'docx' ||
    raw?.fileType === 'pptx' ||
    raw?.fileType === 'image'
      ? raw.fileType
      : 'text';
  const content = typeof raw?.content === 'string' ? raw.content : '';
  // Phân tích lại nội dung có đánh dấu trang để lấy danh sách trang,
  // số hình/bảng/công thức phát hiện được và cảnh báo (không cần lưu riêng).
  const analyzed = parseDocumentContent(content);
  const pages =
    Array.isArray(raw?.pages) && raw.pages.length > 0
      ? raw.pages.map((page, index) => ({
          page: Math.max(1, Math.round(asNumber(page?.page, index + 1))),
          text: typeof page?.text === 'string' ? page.text : '',
          words: Math.max(0, Math.round(asNumber(page?.words, 0))),
          status: page?.status === 'ok' || page?.status === 'low' ? page.status : 'failed',
        })) satisfies DocumentPage[]
      : analyzed.pages.length > 0
        ? analyzed.pages
        : undefined;
  const warnings =
    Array.isArray(raw?.warnings) && raw.warnings.length > 0
      ? raw.warnings.filter((warning): warning is string => typeof warning === 'string')
      : analyzed.warnings;
  return {
    id: String(raw?.id ?? `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    title: typeof raw?.title === 'string' && raw.title ? raw.title : 'Tài liệu chưa đặt tên',
    fileName: typeof raw?.fileName === 'string' ? raw.fileName : '',
    fileType,
    fileSize: Math.max(0, Math.round(asNumber(raw?.fileSize, 0))),
    content,
    imageData: typeof raw?.imageData === 'string' ? raw.imageData : undefined,
    pdfData: typeof raw?.pdfData === 'string' ? raw.pdfData : undefined,
    pageCount: raw?.pageCount && raw.pageCount > 0 ? Math.round(raw.pageCount) : pages?.length || undefined,
    pages,
    detected:
      raw?.detected && typeof raw.detected === 'object'
        ? {
            images: Math.max(0, Math.round(asNumber((raw.detected as { images?: unknown }).images, 0))),
            tables: Math.max(0, Math.round(asNumber((raw.detected as { tables?: unknown }).tables, 0))),
            formulas: Math.max(0, Math.round(asNumber((raw.detected as { formulas?: unknown }).formulas, 0))),
          }
        : analyzed.detected,
    warnings,
    ocrStatus: raw?.ocrStatus === 'done' || raw?.ocrStatus === 'failed' || raw?.ocrStatus === 'pending' ? raw.ocrStatus : undefined,
    ocrError: typeof raw?.ocrError === 'string' ? raw.ocrError : undefined,
    summary: typeof raw?.summary === 'string' ? raw.summary : undefined,
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function loadDocuments(): TeacherDocument[] {
  if (!hasWindow()) return [];
  const raw = window.localStorage.getItem(STORAGE_KEYS.documents);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((document) => normalizeDocument(document));
  } catch {
    return [];
  }
}

export function saveDocuments(documents: TeacherDocument[]): boolean {
  return writeJSON(STORAGE_KEYS.documents, documents);
}

/* ------------------------------ Lớp học (classes) ------------------------------ */

/** Chuẩn hóa một lớp học đọc từ localStorage: chỉ nhận dữ liệu hợp lệ. */
function normalizeClass(raw: Partial<TeacherClass>): TeacherClass {
  return {
    id: String(raw?.id ?? `class-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    name: typeof raw?.name === 'string' && raw.name ? raw.name : 'Lớp chưa đặt tên',
    code: typeof raw?.code === 'string' ? raw.code : '',
    subject: typeof raw?.subject === 'string' && raw.subject ? raw.subject : 'Chưa phân loại',
    studentCount: Math.max(0, Math.round(asNumber(raw?.studentCount, 0))),
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
  };
}

export function loadClasses(): TeacherClass[] {
  if (!hasWindow()) return [];
  const raw = window.localStorage.getItem(STORAGE_KEYS.classes);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeClass(item as Partial<TeacherClass>));
  } catch {
    return [];
  }
}

export function saveClasses(classes: TeacherClass[]): boolean {
  return writeJSON(STORAGE_KEYS.classes, classes);
}

/** Đáp án đúng dạng tóm tắt của câu hỏi mở rộng ("B, D" hoặc "Đ, S, S, Đ"). */
export function extraCorrectAnswerSummary(question: ExtraQuestion): string {
  if (question.kind === 'multi-mcq') {
    return (question.correctIndexes ?? [])
      .slice()
      .sort((a, b) => a - b)
      .map((index) => OPTION_LABELS[index] ?? '?')
      .join(', ');
  }
  return (question.statements ?? [])
    .map((statement) => (statement.answer ? 'Đ' : 'S'))
    .join(', ');
}

/** Rút gọn nội dung câu hỏi thành một dòng ngắn để chèn vào đáp án. */
function answerKeySnippet(value: string | undefined, max = 90): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Tự động soạn đáp án đầy đủ từ dữ liệu đề đã có (trắc nghiệm, câu mở rộng,
 * trả lời ngắn, tự luận). Giáo viên có thể sửa lại trước khi công bố.
 */
export function buildAnswerKeyText(exam: Exam): string {
  const lines: string[] = [];
  lines.push(`ĐÁP ÁN – ${exam.title}`);

  const meta = [
    exam.subject,
    exam.grade ? `Lớp ${exam.grade}` : '',
    `${exam.durationMinutes} phút`,
    `${exam.totalPoints} điểm`,
  ]
    .filter(Boolean)
    .join(' · ');
  if (meta) lines.push(meta);
  lines.push('');

  const mcqCount = Math.min(exam.mcqCount, exam.mcqAnswers.length);
  if (mcqCount > 0) {
    lines.push(`PHẦN TRẮC NGHIỆM (${mcqCount} câu)`);
    for (let index = 0; index < mcqCount; index += 1) {
      const answer = OPTION_LABELS[exam.mcqAnswers[index]] ?? '?';
      const snippet = answerKeySnippet(exam.mcqQuestions?.[index]?.content);
      lines.push(`Câu ${index + 1}: ${answer}${snippet ? ` — ${snippet}` : ''}`);
    }
    lines.push('');
  }

  const extraQuestions = exam.extraQuestions ?? [];
  if (extraQuestions.length > 0) {
    lines.push(`PHẦN CÂU HỎI MỞ RỘNG (${extraQuestions.length} câu)`);
    extraQuestions.forEach((question, index) => {
      const label = question.questionLabel || `Câu ${index + 1}`;
      const kindLabel = question.kind === 'true-false' ? 'Đúng/Sai' : 'TN nhiều đáp án';
      const answer = extraCorrectAnswerSummary(question) || 'Chưa có đáp án';
      const snippet = answerKeySnippet(question.content);
      lines.push(`${label} (${kindLabel}, ${question.points} điểm): ${answer}`);
      if (snippet) lines.push(`   Nội dung: ${snippet}`);
      const explanation = question.explanation?.text?.trim();
      if (explanation) lines.push(`   Giải thích: ${explanation.replace(/\n/g, '\n   ')}`);
    });
    lines.push('');
  }

  const shortQuestions = exam.shortAnswerQuestions ?? [];
  if (shortQuestions.length > 0) {
    lines.push(`PHẦN TRẢ LỜI NGẮN (${shortQuestions.length} câu)`);
    shortQuestions.forEach((question, index) => {
      const label = question.questionLabel || `Câu ${index + 1}`;
      const kindLabel = SHORT_KIND_LABELS[question.kind ?? 'text'];
      lines.push(`${label} (${kindLabel}, ${question.points} điểm): ${question.answer || 'Chưa có đáp án'}`);
      const snippet = answerKeySnippet(question.content);
      if (snippet) lines.push(`   Nội dung: ${snippet}`);
      if (question.rubric?.trim()) lines.push(`   Hướng dẫn chấm: ${question.rubric.trim()}`);
      if (question.explanation?.text?.trim()) lines.push(`   Giải thích: ${question.explanation.text.trim()}`);
    });
    lines.push('');
  }

  const essayQuestions = exam.essayQuestions ?? [];
  if (essayQuestions.length > 0) {
    lines.push(`PHẦN TỰ LUẬN (${essayQuestions.length} câu) — giáo viên bổ sung lời giải chi tiết`);
    essayQuestions.forEach((question, index) => {
      const label = question.questionLabel || `Câu ${index + 1}`;
      lines.push(`${label} (${question.points} điểm)`);
      (question.subParts ?? []).forEach((part) => {
        const content = answerKeySnippet(part.content, 160) || part.label;
        lines.push(`   ${part.label}) ${content}${part.points ? ` — ${part.points} điểm` : ''}`);
      });
      if (question.rubric?.trim()) lines.push(`   Hướng dẫn chấm: ${question.rubric.trim()}`);
    });
    lines.push('');
  }

  lines.push('— Hết —');
  return lines.join('\n').trim();
}

/** Chấm một câu hỏi mở rộng theo bài làm học sinh. */
export function gradeExtraQuestion(
  question: ExtraQuestion,
  answer: ExtraStudentAnswer | undefined,
): { detail: ExtraDetail; score: number } {
  const points = Math.max(0, Number(question.points) || 0);
  const correctSummary = extraCorrectAnswerSummary(question);

  if (question.kind === 'multi-mcq') {
    const choices = (answer?.choices ?? [])
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 3)
      .filter((value, index, list) => list.indexOf(value) === index);
    const correctList = [...(question.correctIndexes ?? [])].sort((a, b) => a - b);
    const chosen = [...choices].sort((a, b) => a - b);
    const correct =
      correctList.length > 0 &&
      chosen.length === correctList.length &&
      chosen.every((value, index) => value === correctList[index]);
    return {
      detail: {
        questionId: question.id,
        kind: question.kind,
        questionLabel: question.questionLabel,
        questionContent: question.content,
        maxPoints: points,
        correctAnswer: correctSummary,
        studentAnswer: chosen.map((index) => ['A', 'B', 'C', 'D'][index] ?? '?').join(', '),
        correct,
        score: correct ? points : 0,
        comment: '',
        topic: question.topic,
        level: question.level,
      },
      score: correct ? points : 0,
    };
  }

  // Đúng/Sai: chấm từng ý — mỗi ý đạt points / tổng số ý (điểm lẻ được làm tròn 2 chữ số).
  const statements = question.statements ?? [];
  const studentStatements = answer?.statements ?? [];
  const perStatement = statements.length > 0 ? points / statements.length : points;
  let earned = 0;
  let allCorrect = statements.length > 0;
  statements.forEach((statement, index) => {
    const studentValue = studentStatements[index];
    if (studentValue === true || studentValue === false) {
      const isCorrect = studentValue === statement.answer;
      if (isCorrect) earned += perStatement;
      else allCorrect = false;
    } else {
      allCorrect = false;
    }
  });
  const score = round1(earned);
  return {
    detail: {
      questionId: question.id,
      kind: question.kind,
      questionLabel: question.questionLabel,
      questionContent: question.content,
      maxPoints: points,
      correctAnswer: correctSummary,
      studentAnswer: statements
        .map((_, index) => {
          const value = studentStatements[index];
          return value === true ? 'Đ' : value === false ? 'S' : '—';
        })
        .join(', '),
      correct: allCorrect && score === round1(points),
      score,
      comment: '',
      topic: question.topic,
      level: question.level,
    },
    score,
  };
}

export function buildSubmission(
  exam: Exam,
  studentName: string,
  studentClass: string,
  mcqAnswers: Record<number, number>,
  shortAnswers: Record<string, string>,
  essayImages: Record<string, string[]>,
  extraAnswers: Record<string, ExtraStudentAnswer> = {},
  questionTimings: Record<string, number> = {},
): Submission {
  let mcqCorrectCount = 0;
  for (let index = 0; index < exam.mcqCount; index += 1) {
    if (mcqAnswers[index] === exam.mcqAnswers[index]) mcqCorrectCount += 1;
  }

  const mcqScore = round1(mcqCorrectCount * (exam.mcqPointPerQ || 0));

  const shortAnswerDetails: ShortAnswerDetail[] = exam.shortAnswerQuestions.map((question) => {
    const studentAnswer = shortAnswers[String(question.id)] || '';
    const correct = answerMatches(studentAnswer, question.answer);
    return {
      questionId: question.id,
      questionLabel: question.questionLabel,
      questionContent: question.content,
      questionImage: question.questionImage || '',
      maxPoints: question.points,
      correctAnswer: question.answer,
      studentAnswer,
      correct,
      score: correct ? question.points : 0,
      comment: '',
      explanation: question.explanation,
      topic: question.topic,
      level: question.level,
    };
  });
  const shortScore = round1(
    shortAnswerDetails.reduce((sum, detail) => sum + detail.score, 0),
  );

  // Chấm tự động các câu hỏi mở rộng (TN nhiều đáp án, Đúng/Sai).
  const extraQuestions = exam.extraQuestions ?? [];
  const gradedExtras = extraQuestions.map((question) =>
    gradeExtraQuestion(question, extraAnswers[String(question.id)]),
  );
  const extraDetails = gradedExtras.map((item) => item.detail);
  const extraScore = round1(gradedExtras.reduce((sum, item) => sum + item.score, 0));

  const autoScore = round1(mcqScore + shortScore + extraScore);

  const essayDetails: EssayDetail[] = exam.essayQuestions.map((question) => ({
    questionId: question.id,
    questionLabel: question.questionLabel,
    questionContent: question.subParts
      .map((part) => `${part.label}) ${part.content}`.trim())
      .join('  •  '),
    maxPoints: question.points,
    subParts: question.subParts.map((part) => ({ ...part })),
    subPartScores: {},
    studentImages: essayImages[String(question.id)] || [],
    score: 0,
    comment: '',
    graded: false,
  }));

  const pending = essayDetails.length > 0;

  return {
    id: createUuid(),
    examId: exam.id,
    examTitle: exam.title,
    studentName: studentName.trim() || 'Học sinh',
    studentClass: studentClass.trim() || '—',
    autoScore,
    score: autoScore,
    mcqCount: exam.mcqCount,
    mcqCorrectCount,
    studentMcqAnswers: mcqAnswers,
    correctMcqAnswers: exam.mcqAnswers,
    mcqImages: exam.mcqImages,
    mcqQuestions: exam.mcqQuestions ? exam.mcqQuestions.map((item) => (item ? { ...item } : null)) : [],
    mcqExplanationEnabled: exam.mcqExplanationEnabled === true,
    mcqExplanations: exam.mcqExplanations ? [...exam.mcqExplanations] : [],
    extraDetails,
    shortAnswerDetails,
    essayDetails,
    status: pending ? 'Chờ giáo viên chấm tự luận' : 'Đã chấm điểm hoàn tất',
    submittedAt: new Date().toLocaleString('vi-VN'),
    questionTimings: Object.keys(questionTimings).length > 0 ? { ...questionTimings } : undefined,
  };
}

export function totalConfiguredPoints(
  exam: Pick<
    Exam,
    'mcqCount' | 'mcqPointPerQ' | 'shortAnswerQuestions' | 'essayQuestions' | 'extraQuestions'
  >,
) {
  const mcqPoints = (exam.mcqCount || 0) * (exam.mcqPointPerQ || 0);
  const shortAnswerPoints = (exam.shortAnswerQuestions || []).reduce(
    (sum, question) => sum + (question.points || 0),
    0,
  );
  const extraPoints = (exam.extraQuestions || []).reduce((sum, question) => sum + (question.points || 0), 0);
  const essayPoints = (exam.essayQuestions || []).reduce((sum, question) => sum + (question.points || 0), 0);
  return round1(mcqPoints + shortAnswerPoints + extraPoints + essayPoints);
}

/* ------------------------------ Session / profile ------------------------------ */

export function getSession() {
  if (!hasWindow()) return { role: null as string | null, username: '' };
  return {
    role: window.localStorage.getItem(STORAGE_KEYS.role),
    username: window.localStorage.getItem(STORAGE_KEYS.username) || '',
  };
}

export function setTeacherSession(username: string) {
  if (!hasWindow()) return;
  window.localStorage.setItem(STORAGE_KEYS.role, 'TEACHER');
  window.localStorage.setItem(STORAGE_KEYS.username, username);
}

export function setStudentSession(name: string, className: string) {
  if (!hasWindow()) return;
  window.localStorage.setItem(STORAGE_KEYS.role, 'STUDENT');
  saveStudentProfile(name, className);
}

export function saveStudentProfile(name: string, className: string) {
  if (!hasWindow()) return;
  window.localStorage.setItem(STORAGE_KEYS.studentName, name);
  window.localStorage.setItem(STORAGE_KEYS.studentClass, className);
}

export function clearSession() {
  if (!hasWindow()) return;
  window.localStorage.removeItem(STORAGE_KEYS.role);
  window.localStorage.removeItem(STORAGE_KEYS.username);
}

export function getStudentProfile() {
  if (!hasWindow()) return { name: '', className: '' };
  return {
    name: window.localStorage.getItem(STORAGE_KEYS.studentName) || '',
    className: window.localStorage.getItem(STORAGE_KEYS.studentClass) || '',
  };
}

/* ------------------------------ Draft ------------------------------ */

/** Chuyển chuỗi tiếng Việt thành tên file an toàn: bỏ dấu, chỉ còn chữ/số/gạch nối. */
export function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 40);
}

export function examDraftKey(examId: string, studentName: string) {
  return `tht_exam_draft_${examId}_${slugify(studentName) || 'hoc-sinh'}`;
}

export function loadDraft(key: string): ExamDraft | null {
  if (!hasWindow()) return null;
  return readJSON<ExamDraft | null>(key, null);
}

export function saveDraft(key: string, draft: ExamDraft): boolean {
  return writeJSON(key, { ...draft, savedAt: Date.now() });
}

export function clearDraft(key: string) {
  if (!hasWindow()) return;
  window.localStorage.removeItem(key);
}
