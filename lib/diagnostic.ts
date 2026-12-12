import type { Exam, Submission } from './types';

/**
 * Bộ phân tích "Deep Diagnostic" cho bài nộp.
 * - Phần cốt lõi (local, chạy ngay) phục vụ dashboard phân tích cho mọi bài nộp.
 * - Phần AI (Gemini) sẽ bổ sung "whyWrong", "correctSteps", "memoryTip" sâu hơn khi có key.
 */

export type DiagnosticConfidence = 'cao' | 'trung bình' | 'thấp';

export type SkillStat = {
  topic: string;
  level: string;
  total: number;
  correct: number;
  accuracy: number;
  averageTimeSeconds: number;
};

export type MistakeType = 'knowledge-gap' | 'misread' | 'careless' | 'time-pressure' | 'guessing' | 'unanswered';

export type MistakePattern = {
  type: MistakeType;
  label: string;
  count: number;
  /** Tỷ lệ từ số câu đã trả lời (0..100). */
  share: number;
  description: string;
  questionLabels: string[];
};

export type QuestionExplanation = {
  questionLabel: string;
  topic: string;
  level: string;
  studentAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  whyWrong: string;
  correctSteps: string[];
  trap: string;
  memoryTip: string;
};

export type PriorityGap = {
  rank: number;
  topic: string;
  reason: string;
  action: string;
  expectedGain: string;
};

export type StudyPlanItem = {
  day: string;
  minutes: number;
  focus: string;
  tasks: string[];
};

export type StudyPlan = {
  priorityGaps: PriorityGap[];
  schedule: StudyPlanItem[];
  nextPracticeFocus: string[];
};

export type DiagnosticReport = {
  summary: {
    headline: string;
    overview: string;
    strengths: string[];
    weaknesses: string[];
    scoreComment: string;
    confidence: DiagnosticConfidence;
  };
  skillBreakdown: SkillStat[];
  mistakePatterns: MistakePattern[];
  questionExplanations: QuestionExplanation[];
  studyPlan: StudyPlan;
};

export type DiagnosticAnswer = {
  questionLabel: string;
  kind: string;
  topic: string;
  level: string;
  studentAnswer: string;
  correctAnswer: string;
  correct: boolean;
  points: number;
  maxPoints: number;
  timeSeconds?: number;
  teacherExplanation?: string;
};

export type DiagnosticInput = {
  examTitle: string;
  subject: string;
  grade?: number;
  totalPoints: number;
  durationMinutes: number;
  studentScore: number;
  mcqCorrectCount: number;
  mcqCount: number;
  timeSpentSeconds?: number;
  answers: DiagnosticAnswer[];
  essay?: { score: number; maxPoints: number; graded: boolean };
};

export function toSeconds(value: number | undefined) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : 0;
}

/** Chuyển câu hỏi gốc (đúng/sai, đáp án...) thành dữ liệu đầu vào phân tích. */
export function buildDiagnosticInput(
  submission: Submission,
  exam?: Exam | null,
): DiagnosticInput {
  const answers: DiagnosticAnswer[] = [];

  const mcqQuestions = submission.mcqQuestions ?? [];
  for (let index = 0; index < submission.mcqCount; index += 1) {
    const question = mcqQuestions[index];
    const correctIndex = submission.correctMcqAnswers[index];
    const studentAnswer = submission.studentMcqAnswers[index];
    const correct = studentAnswer === correctIndex;
    answers.push({
      questionLabel: `Câu ${index + 1}`,
      kind: 'mcq',
      topic: question?.topic || 'Chưa phân loại',
      level: question?.level || 'thông hiểu',
      studentAnswer: studentAnswer === undefined ? 'Bỏ trống' : ['A', 'B', 'C', 'D'][studentAnswer] ?? '?',
      correctAnswer: ['A', 'B', 'C', 'D'][correctIndex] ?? '?',
      correct,
      points: correct ? (exam?.mcqPointPerQ ?? 0) : 0,
      maxPoints: exam?.mcqPointPerQ ?? 0,
      timeSeconds: toSeconds(submission.questionTimings?.[`mcq:${index}`]) || undefined,
      teacherExplanation: submission.mcqExplanations?.[index]?.text?.trim() || undefined,
    });
  }

  for (const detail of submission.extraDetails ?? []) {
    answers.push({
      questionLabel: detail.questionLabel,
      kind: detail.kind,
      topic: detail.topic || 'Chưa phân loại',
      level: detail.level || 'thông hiểu',
      studentAnswer: detail.studentAnswer || 'Bỏ trống',
      correctAnswer: detail.correctAnswer,
      correct: detail.correct,
      points: detail.score,
      maxPoints: detail.maxPoints,
      timeSeconds: toSeconds(submission.questionTimings?.[`extra:${String(detail.questionId)}`]) || undefined,
    });
  }

  for (const detail of submission.shortAnswerDetails ?? []) {
    answers.push({
      questionLabel: detail.questionLabel,
      kind: 'short',
      topic: detail.topic || 'Chưa phân loại',
      level: detail.level || 'thông hiểu',
      studentAnswer: detail.studentAnswer || 'Bỏ trống',
      correctAnswer: detail.correctAnswer,
      correct: detail.correct,
      points: detail.score,
      maxPoints: detail.maxPoints,
      timeSeconds: toSeconds(submission.questionTimings?.[`short:${String(detail.questionId)}`]) || undefined,
      teacherExplanation: detail.explanation?.text?.trim() || undefined,
    });
  }

  const reportInput: DiagnosticInput = {
    examTitle: submission.examTitle,
    subject: exam?.subject || 'Chung',
    grade: exam?.grade,
    totalPoints: exam?.totalPoints || submission.score || 0,
    durationMinutes: exam?.durationMinutes || 0,
    studentScore: submission.score,
    mcqCorrectCount: submission.mcqCorrectCount,
    mcqCount: submission.mcqCount,
    timeSpentSeconds: submission.timeSpentSeconds,
    answers,
    essay: submission.essayDetails.length > 0
      ? {
          score: submission.essayDetails.reduce((sum, detail) => sum + (detail.score || 0), 0),
          maxPoints: submission.essayDetails.reduce((sum, detail) => sum + (detail.maxPoints || 0), 0),
          graded: submission.essayDetails.every((detail) => detail.graded),
        }
      : undefined,
  };

  return reportInput;
}

function accuracy(correct: number, total: number) {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

function buildSkillBreakdown(input: DiagnosticInput): SkillStat[] {
  const byTopic = new Map<string, SkillStat>();
  const topicOrder: string[] = [];
  for (const answer of input.answers) {
    const topicKey = answer.topic || 'Chung';
    const levelKey = answer.level || 'thông hiểu';
    const current = byTopic.get(topicKey) ?? {
      topic: topicKey,
      level: levelKey,
      total: 0,
      correct: 0,
      accuracy: 0,
      averageTimeSeconds: 0,
    };
    current.total += 1;
    if (answer.correct) current.correct += 1;
    const timeSeconds = answer.timeSeconds ?? 0;
    current.averageTimeSeconds = Math.round((current.averageTimeSeconds * Math.max(1, current.total - 1) + timeSeconds) / Math.max(1, current.total));
    byTopic.set(topicKey, current);
    if (!topicOrder.includes(topicKey)) topicOrder.push(topicKey);
  }
  const stats = [...byTopic.values()].map((stat) => ({
    ...stat,
    accuracy: accuracy(stat.correct, stat.total),
  }));
  return stats.sort((a, b) => b.total - a.total || a.accuracy - b.accuracy);
}

function buildMistakePatterns(input: DiagnosticInput) {
  const wrong = input.answers.filter((answer) => !answer.correct);
  const unanswered = input.answers.filter((answer) => answer.studentAnswer === 'Bỏ trống');
  const patterns: MistakePattern[] = [];

  if (unanswered.length > 0) {
    patterns.push({
      type: 'time-pressure',
      label: 'Bỏ trống / hết thời gian',
      count: unanswered.length,
      share: Math.round((unanswered.length / Math.max(1, wrong.length)) * 100),
      description: 'Có câu chưa có câu trả lời — thường đi kèm áp lực thời gian hoặc quên lưu đáp án.',
      questionLabels: unanswered.map((answer) => answer.questionLabel),
    });
  }

  const careless = wrong.filter((answer) => (answer.timeSeconds ?? 0) > 0 && (answer.timeSeconds ?? 0) < 15);
  if (careless.length > 0) {
    patterns.push({
      type: 'careless',
      label: 'Bất cẩn / làm vội',
      count: careless.length,
      share: Math.round((careless.length / Math.max(1, wrong.length)) * 100),
      description: 'Trả lời nhanh nhưng sai — dấu hiệu học sinh đã làm vội hoặc không kiểm tra lại.',
      questionLabels: careless.map((answer) => answer.questionLabel),
    });
  }

  const knowledgeGaps = wrong.filter((answer) => answer.level === 'nhận biết' || answer.topic === 'Chưa phân loại');
  if (knowledgeGaps.length > 0) {
    patterns.push({
      type: 'knowledge-gap',
      label: 'Hổng kiến thức nền',
      count: knowledgeGaps.length,
      share: Math.round((knowledgeGaps.length / Math.max(1, wrong.length)) * 100),
      description: 'Các câu sai nằm ở mức nhận biết/nền — cho thấy cần củng cố nền tảng trước.',
      questionLabels: knowledgeGaps.map((answer) => answer.questionLabel),
    });
  }

  const gapTopics = [...new Set(knowledgeGaps.map((answer) => answer.topic))].slice(0, 3);
  if (patterns.length === 0 && wrong.length > 0) {
    patterns.push({
      type: 'misread',
      label: 'Hiểu nhầm bẫy / đề',
      count: wrong.length,
      share: 100,
      description: 'Các câu sai có thể do đọc đề/bẫy sai — cần đối chiếu từng ý.',
      questionLabels: wrong.map((answer) => answer.questionLabel),
    });
  }

  const uniqueTopics = [...new Set(gapTopics)] as string[];
  const topic = uniqueTopics[0] || input.subject;

  const priorities: PriorityGap[] = [...byTopicFrom(input.answers)]
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
    .slice(0, 3)
    .map((stat, index) => ({
      rank: index + 1,
      topic: stat.topic,
      reason: stat.total > 0 && stat.accuracy < 70 ? `Độ chính xác ${stat.accuracy}% sau ${stat.total} câu.` : 'Cần ôn lại nền tảng.',
      action: `Làm bài luyện tập bù cho chủ đề "${stat.topic}".`,
      expectedGain: `Có thể tăng thêm khoảng ${Math.max(5, 100 - stat.accuracy)}% độ chính xác ở chủ đề này.`,
    }));

  return { patterns, priorities, topic };
}

function byTopicFrom(answers: DiagnosticAnswer[]) {
  const byTopic = new Map<string, SkillStat>();
  answers.forEach((answer) => {
    const stat = byTopic.get(answer.topic) ?? { topic: answer.topic, level: answer.level, total: 0, correct: 0, accuracy: 0, averageTimeSeconds: 0 };
    stat.total += 1;
    if (answer.correct) stat.correct += 1;
    byTopic.set(answer.topic, stat);
  });
  return [...byTopic.values()].map((stat) => ({ ...stat, accuracy: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0 }));
}

export function analyzeDiagnostically(input: DiagnosticInput): DiagnosticReport {
  const skillBreakdown = buildSkillBreakdown(input);
  const { patterns, priorities, topic } = buildMistakePatterns(input);

  const wrongAnswers = input.answers.filter((answer) => !answer.correct);
  const explanations: QuestionExplanation[] = wrongAnswers.slice(0, 12).map((answer) => ({
    questionLabel: answer.questionLabel,
    topic: answer.topic,
    level: answer.level,
    studentAnswer: answer.studentAnswer,
    correctAnswer: answer.correctAnswer,
    isCorrect: false,
    whyWrong: answer.studentAnswer === 'Bỏ trống'
      ? 'Bạn chưa chọn/nhập câu trả lời cho câu này.'
      : `Bạn chọn "${answer.studentAnswer}" — đáp án đúng là "${answer.correctAnswer}".`,
    correctSteps: answer.teacherExplanation
      ? [answer.teacherExplanation]
      : ['Xem lại nội dung câu hỏi và đối chiếu bước giải của đáp án đúng.'],
    trap: '—',
    memoryTip: '—',
  }));

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  skillBreakdown.forEach((stat) => {
    if (stat.total > 0 && stat.accuracy >= 90) {
      strengths.push(`${stat.topic}: đạt ${stat.accuracy}% sau ${stat.total} câu.`);
    }
    if (stat.accuracy < 60) {
      weaknesses.push(`${stat.topic}: chỉ đạt ${stat.accuracy}% (${stat.correct}/${stat.total} câu đúng).`);
    }
  });
  if (strengths.length === 0) strengths.push('Bài làm có sự cố gắng nhất quán, hãy duy trì tốc độ làm bài.');
  if (weaknesses.length === 0) weaknesses.push('Không có chủ đề nào đáng báo động — tiếp tục duy trì lối học có kiểm tra.');

  const percent = input.totalPoints > 0 ? Math.round(((input.studentScore || 0) / input.totalPoints) * 100) : 0;
  const headline = `${Math.round(input.studentScore * 10) / 10} / ${Math.round(input.totalPoints * 10) / 10} điểm · ${percent}% thang điểm`;

  return {
    summary: {
      headline,
      overview: `Bài làm ${input.examTitle}: ${input.mcqCount} câu trắc nghiệm (đúng ${input.mcqCorrectCount}/${input.mcqCount}), ${explanations.length} câu còn lỗi. ${percent}% thang điểm tổng.`,
      strengths,
      weaknesses,
      scoreComment: percent >= 80 ? 'Kết quả tốt — giữ vững các kiến thức đã nắm.' : percent >= 60 ? 'Kết quả khá — cần cải thiện một số chủ đề.' : 'Kết quả cần cải thiện rõ rệt.',
      confidence: input.answers.length >= 5 && (input.timeSpentSeconds ?? 0) > 0 ? 'cao' : input.answers.length >= 3 ? 'trung bình' : 'thấp',
    },
    skillBreakdown,
    mistakePatterns: patterns,
    questionExplanations: explanations,
    studyPlan: {
      priorityGaps: priorities,
      schedule: [
        { day: 'Ngày 1', minutes: 20, focus: topic, tasks: [`Ôn lại nền tảng ${topic}`, 'Làm 5 câu luyện tập bù'] },
        { day: 'Ngày 2', minutes: 20, focus: topic, tasks: ['Làm lại các câu sai', 'Viết lại lời giải'] },
        { day: 'Ngày 3', minutes: 15, focus: topic, tasks: ['Kết hợp ôn tập có kiểm tra'] },
      ],
      nextPracticeFocus: [...new Set(priorities.slice(0, 2).map((item) => item.topic))],
    },
  };
}
