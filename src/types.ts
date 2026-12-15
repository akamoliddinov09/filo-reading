export type ReadingGranularity = 'focused' | 'balanced' | 'detailed';

export type ProjectSourceType = 'pdf' | 'text' | 'sample';

export type ProjectStatus = 'reading' | 'evaluated' | 'archived';

export type ThemeMode = 'light' | 'dark';

export type HighlightTint = 'gold' | 'sage' | 'lapis';

export type AnnotationKind = 'highlight' | 'note' | 'vocab';

export type ComprehensionLevel =
  | 'Deep Synthesis'
  | 'Strong Understanding'
  | 'Developing Grasp'
  | 'Surface Reading';

export type AlignmentRating = 'Strong' | 'Partial' | 'Needs Review';

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json & firestore.rules.
 */
export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 200,
  PHOTO_URL_MAX: 500,
  DATE_STR_MAX: 16,
  MAX_RECENT_DAYS: 14,
  TITLE_MAX: 240,
  AUTHOR_MAX: 160,
  TOPIC_MAX: 100,
  FILE_NAME_MAX: 240,
  OVERVIEW_MAX: 1500,
  SUBTITLE_MAX: 320,
  PART_CONTENT_MAX: 30000,
  FOCUS_PROMPT_MAX: 400,
  SUMMARY_MAX: 12000,
  MAX_PARTS: 20,
  QUOTE_MAX: 800,
  ANNOTATION_NOTE_MAX: 2000,
  VERDICT_MAX: 300,
  CONCLUSION_MAX: 8000,
  LEVEL_MAX: 60,
  NOTE_MAX: 400,
  LIST_ITEM_MAX: 600,
  MAX_STRENGTHS: 10,
  MAX_MISSED: 15,
  MAX_MISCONCEPTIONS: 15,
  MAX_RECOMMENDATIONS: 10,
  MAX_ANCHORS_PER_PART: 5,
  ANCHOR_MAX: 180,
} as const;

export interface UserStudyProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  streakDays: number;
  longestStreak: number;
  lastStudyDate: string; // YYYY-MM-DD or ''
  totalFocusMinutes: number;
  recentStudyDays: string[]; // up to 14 YYYY-MM-DD strings
}

export interface SegmentedPartDraft {
  index: number;
  title: string;
  subtitle: string;
  content: string;
  focusPrompt: string;
  readingMinutes: number;
}

export interface SegmentedArticleResponse {
  title: string;
  author: string;
  topic: string;
  overview: string;
  estimatedTotalMinutes: number;
  parts: SegmentedPartDraft[];
}

export interface DimensionScore {
  score: number;
  note: string;
}

export interface MissedConcept {
  partIndex: number;
  concept: string;
  whyItMatters: string;
}

export interface MisconceptionItem {
  partIndex: number;
  userClaim: string;
  articleReality: string;
}

export interface PartComparison {
  partIndex: number;
  partTitle: string;
  alignment: AlignmentRating;
  idealSummary: string;
  feedback: string;
  coveredAnchors?: string[];
  missedAnchors?: string[];
}

export interface EvaluationResult {
  overallScore: number;
  comprehensionLevel: ComprehensionLevel;
  headlineVerdict: string;
  overallConclusion: string;
  dimensions: {
    thesisAccuracy: DimensionScore;
    detailRetention: DimensionScore;
    ownWordsSynthesis: DimensionScore;
    logicalContinuity: DimensionScore;
  };
  strengths: string[];
  missedConcepts: MissedConcept[];
  misconceptions: MisconceptionItem[];
  partComparisons: PartComparison[];
  recommendations: string[];
}

export interface VocabularyDefinition {
  word: string;
  partOfSpeech: string;
  phonetic: string;
  definition: string;
  contextualNuance: string;
  synonyms: string[];
}

export interface ReadingProject {
  id: string;
  ownerId: string;
  title: string;
  author: string;
  topic: string;
  sourceType: ProjectSourceType;
  fileName: string;
  overview: string;
  estimatedTotalMinutes: number;
  focusMinutes: number;
  partCount: number;
  completedPartsCount: number;
  status: ProjectStatus;
  overallScore: number; // -1 when not yet evaluated, 0-100 when evaluated
  comprehensionLevel: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ReadingPart {
  id: string;
  projectId: string;
  ownerId: string;
  index: number;
  title: string;
  subtitle: string;
  content: string;
  focusPrompt: string;
  readingMinutes: number;
  summary: string;
  wordCount: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ReadingAnnotation {
  id: string;
  projectId: string;
  partId: string;
  partIndex: number;
  ownerId: string;
  kind: AnnotationKind;
  quote: string;
  note: string;
  tint: HighlightTint;
  createdAt?: Date | null;
}

export interface SavedEvaluation extends EvaluationResult {
  id: string;
  projectId: string;
  ownerId: string;
  createdAt?: Date | null;
}
