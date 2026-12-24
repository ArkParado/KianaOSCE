export type ExamMode = 'paper' | 'typing' | 'mcq';

export interface ArrowAnnotation {
  id: string;
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PinAnnotation {
  id: string;
  type: 'pin';
  x: number;
  y: number;
  number: number;
}

export interface MaskAnnotation {
  id: string;
  type: 'mask';
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ImageAnnotation = ArrowAnnotation | PinAnnotation | MaskAnnotation;

export interface Question {
  id: string;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  distractors: string[];
}

export interface StationSet {
  id: string;
  name: string;
  order: number;
  isSample?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Station {
  id: string;
  setId: string;
  order: number;
  title: string;
  imageId: string | null;
  annotations: ImageAnnotation[];
  questions: Question[];
  explanation: string;
  needsReview: boolean;
  consecutiveCorrect: number;
  createdAt: number;
  updatedAt: number;
}

export interface StoredImage {
  id: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
}

export interface QuestionResult {
  questionId: string;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  selectedAnswer?: string | null;
  typedAnswer?: string;
  choices?: string[];
  isCorrect: boolean;
}

export interface StationSessionResult {
  stationId: string;
  stationTitle: string;
  imageId: string | null;
  /** URL ảnh trực tiếp cho lượt thi Online (không cần lưu Blob trùng vào IndexedDB) */
  imageUrl?: string | null;
  annotations: ImageAnnotation[];
  explanation: string;
  questionResults: QuestionResult[];
}

export interface ExamSession {
  id: string;
  setId: string;
  setName: string;
  mode: ExamMode;
  isReviewSession: boolean;
  isOnlineSession?: boolean;
  roomCode?: string;
  startedAt: number;
  completedAt: number;
  stationOrder: string[];
  stationResults: StationSessionResult[];
  correctCount: number;
  totalQuestions: number;
  score: number;
}

export interface PreparedExamQuestion {
  question: Question;
  choices?: string[]; // Only for MCQ mode
}

export interface PreparedExamStation {
  station: Station;
  questions: PreparedExamQuestion[];
}

export interface ActiveExamConfig {
  setId: string;
  setName: string;
  mode: ExamMode;
  isReviewSession: boolean;
  fastMode?: boolean;
  stations: PreparedExamStation[];
}

export function getReadyQuestions(station: Station): Question[] {
  return station.questions.filter((q) => q.correctAnswer.trim().length > 0);
}

export function isStationReady(station: Station): boolean {
  return getReadyQuestions(station).length > 0;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
