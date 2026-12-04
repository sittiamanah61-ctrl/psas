export type QuestionSection = 'A' | 'B' | 'C';
export type QuestionDifficulty = 'Mudah' | 'Sedang' | 'Sulit';
export type ExamStatus = 'in_progress' | 'submitted' | 'terminated_violation';
export type AppView = 'portal' | 'exam' | 'result' | 'teacher';

export interface Question {
  id: string;
  number: number;
  section: QuestionSection;
  bab: string;
  difficulty: QuestionDifficulty;
  topic: string;
  questionText: string;
  options: string[]; // 5 choices (A..E) for Section A; [] for B & C
  correctAnswer: string;
  acceptedKeywords: string[];
  explanation: string;
  points: number;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamSettings {
  examTitle: string;
  subject: string;
  gradeLevel: string;
  durationMinutes: number;
  passingScore: number;
  maxViolations: number;
  shuffleQuestions: boolean;
  isExamActive: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface ExamSession {
  id: string;
  studentUid: string;
  studentEmail: string;
  studentName: string;
  studentClass: string;
  absenNumber: string;
  status: ExamStatus;
  answeredCount: number;
  totalQuestions: number;
  currentQuestionIndex: number;
  violationCount: number;
  lastViolationReason: string;
  answers: Record<string, string>;
  score: number;
  maxScore: number;
  passed: boolean;
  passingScore: number;
  teacherNote: string;
  startedAt?: unknown;
  updatedAt?: unknown;
}

export interface GradedQuestionResult {
  question: Question;
  studentAnswer: string;
  earnedPoints: number;
  maxPoints: number;
  isCorrect: boolean;
  isPartial: boolean;
  feedback: string;
}

export interface GradingSummary {
  totalScore: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  passingScore: number;
  sectionA: { earned: number; max: number; correctCount: number; totalCount: number };
  sectionB: { earned: number; max: number; correctCount: number; totalCount: number };
  sectionC: { earned: number; max: number; correctCount: number; totalCount: number };
  results: GradedQuestionResult[];
}

export const BLUEPRINT_LIMITS = {
  STUDENT_NAME_MIN: 2,
  STUDENT_NAME_MAX: 120,
  STUDENT_CLASS_MIN: 2,
  STUDENT_CLASS_MAX: 40,
  ABSEN_MIN: 1,
  ABSEN_MAX: 30,
  QUESTION_BAB_MAX: 160,
  QUESTION_TOPIC_MAX: 200,
  QUESTION_TEXT_MAX: 1500,
  CORRECT_ANSWER_MAX: 500,
  EXPLANATION_MAX: 2000,
  TEACHER_NOTE_MAX: 500,
  VIOLATION_REASON_MAX: 200,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
} as const;

export const SCHOOL_LOGO_URL = '/assets/aistudio/Nona_93a9cd4e.png';
export const SMK_BADGE_URL = '/assets/aistudio/Nona__1__a7991829.png';
export const TEACHER_DASHBOARD_PIN = 'Guru123';
export const BOOTSTRAPPED_TEACHER_EMAIL = 'sittiamanah61@guru.smk.belajar.id';
