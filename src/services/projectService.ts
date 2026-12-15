import type {
  AnnotationKind,
  EvaluationResult,
  HighlightTint,
  ProjectSourceType,
  ReadingAnnotation,
  ReadingPart,
  ReadingProject,
  SavedEvaluation,
  SegmentedArticleResponse,
  UserStudyProfile,
} from '../types';
import { SCHEMA_LIMITS } from '../types';

const LOCAL_OWNER_ID = 'local_device';
const PROFILE_STORAGE_KEY = 'folio_local_profile_v1';
const PROJECTS_STORAGE_KEY = 'folio_local_projects_v1';
const WORKSPACE_KEY_PREFIX = 'folio_local_workspace_v1_';

interface StoredWorkspace {
  parts: ReadingPart[];
  annotations: ReadingAnnotation[];
  evaluations: SavedEvaluation[];
}

function clampString(val: string | null | undefined, max: number, fallback = ''): string {
  const cleaned = (val ?? '').trim();
  if (!cleaned) return fallback;
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      throw new Error(
        'Browser storage is full on this device. Try deleting an older reading project to free up space.'
      );
    }
    throw new Error('Could not save data locally in your browser.');
  }
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function defaultProfile(): UserStudyProfile {
  return {
    uid: LOCAL_OWNER_ID,
    displayName: 'Reader',
    email: '',
    photoURL: '',
    streakDays: 0,
    longestStreak: 0,
    lastStudyDate: '',
    totalFocusMinutes: 0,
    recentStudyDays: [],
  };
}

function computeNextStreak(profile: UserStudyProfile, todayKey: string): {
  streakDays: number;
  longestStreak: number;
  lastStudyDate: string;
  recentStudyDays: string[];
} {
  const existingDays = Array.isArray(profile.recentStudyDays) ? profile.recentStudyDays : [];
  const mergedSet = new Set<string>(existingDays);
  mergedSet.add(todayKey);
  const recentStudyDays = Array.from(mergedSet)
    .sort()
    .slice(-SCHEMA_LIMITS.MAX_RECENT_DAYS);

  if (profile.lastStudyDate === todayKey) {
    const streakDays = Math.max(1, profile.streakDays || 1);
    return {
      streakDays,
      longestStreak: Math.max(profile.longestStreak || 0, streakDays),
      lastStudyDate: todayKey,
      recentStudyDays,
    };
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  const nextStreak = profile.lastStudyDate === yesterdayKey ? (profile.streakDays || 0) + 1 : 1;
  return {
    streakDays: nextStreak,
    longestStreak: Math.max(profile.longestStreak || 0, nextStreak),
    lastStudyDate: todayKey,
    recentStudyDays,
  };
}

function hydrateProject(raw: Record<string, unknown>): ReadingProject {
  return {
    id: String(raw.id ?? ''),
    ownerId: LOCAL_OWNER_ID,
    title: String(raw.title ?? 'Untitled Article'),
    author: String(raw.author ?? 'Unknown Author'),
    topic: String(raw.topic ?? 'General Reading'),
    sourceType: (raw.sourceType as ProjectSourceType) ?? 'pdf',
    fileName: String(raw.fileName ?? ''),
    overview: String(raw.overview ?? ''),
    estimatedTotalMinutes: Number(raw.estimatedTotalMinutes ?? 5),
    focusMinutes: Number(raw.focusMinutes ?? 0),
    partCount: Number(raw.partCount ?? 0),
    completedPartsCount: Number(raw.completedPartsCount ?? 0),
    status: (raw.status as ReadingProject['status']) ?? 'reading',
    overallScore: Number(raw.overallScore ?? -1),
    comprehensionLevel: String(raw.comprehensionLevel ?? ''),
    createdAt: toDateOrNull(raw.createdAt),
    updatedAt: toDateOrNull(raw.updatedAt),
  };
}

function readStoredProjects(): ReadingProject[] {
  const rawList = safeReadJson<Record<string, unknown>[]>(PROJECTS_STORAGE_KEY, []);
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
    .map(hydrateProject)
    .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
}

function writeStoredProjects(projects: ReadingProject[]): void {
  safeWriteJson(PROJECTS_STORAGE_KEY, projects);
}

function readStoredWorkspace(projectId: string): StoredWorkspace {
  const raw = safeReadJson<Record<string, unknown> | null>(
    `${WORKSPACE_KEY_PREFIX}${projectId}`,
    null
  );
  if (!raw) {
    return { parts: [], annotations: [], evaluations: [] };
  }

  const parts: ReadingPart[] = Array.isArray(raw.parts)
    ? raw.parts
        .map((p: Record<string, unknown>) => ({
          id: String(p.id ?? ''),
          projectId: String(p.projectId ?? projectId),
          ownerId: LOCAL_OWNER_ID,
          index: Number(p.index ?? 1),
          title: String(p.title ?? ''),
          subtitle: String(p.subtitle ?? ''),
          content: String(p.content ?? ''),
          focusPrompt: String(p.focusPrompt ?? ''),
          readingMinutes: Number(p.readingMinutes ?? 3),
          summary: String(p.summary ?? ''),
          wordCount: Number(p.wordCount ?? 0),
          createdAt: toDateOrNull(p.createdAt),
          updatedAt: toDateOrNull(p.updatedAt),
        }))
        .sort((a, b) => a.index - b.index)
    : [];

  const annotations: ReadingAnnotation[] = Array.isArray(raw.annotations)
    ? raw.annotations
        .map((a: Record<string, unknown>) => ({
          id: String(a.id ?? ''),
          projectId: String(a.projectId ?? projectId),
          partId: String(a.partId ?? ''),
          partIndex: Number(a.partIndex ?? 1),
          ownerId: LOCAL_OWNER_ID,
          kind: (a.kind as AnnotationKind) ?? 'highlight',
          quote: String(a.quote ?? ''),
          note: String(a.note ?? ''),
          tint: (a.tint as HighlightTint) ?? 'gold',
          createdAt: toDateOrNull(a.createdAt),
        }))
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    : [];

  const evaluations: SavedEvaluation[] = Array.isArray(raw.evaluations)
    ? raw.evaluations
        .map((e: Record<string, unknown>) => ({
          id: String(e.id ?? ''),
          projectId: String(e.projectId ?? projectId),
          ownerId: LOCAL_OWNER_ID,
          overallScore: Number(e.overallScore ?? 0),
          comprehensionLevel: e.comprehensionLevel as SavedEvaluation['comprehensionLevel'],
          headlineVerdict: String(e.headlineVerdict ?? ''),
          overallConclusion: String(e.overallConclusion ?? ''),
          dimensions: e.dimensions as SavedEvaluation['dimensions'],
          strengths: Array.isArray(e.strengths) ? (e.strengths as string[]) : [],
          missedConcepts: Array.isArray(e.missedConcepts)
            ? (e.missedConcepts as SavedEvaluation['missedConcepts'])
            : [],
          misconceptions: Array.isArray(e.misconceptions)
            ? (e.misconceptions as SavedEvaluation['misconceptions'])
            : [],
          partComparisons: Array.isArray(e.partComparisons)
            ? (e.partComparisons as SavedEvaluation['partComparisons'])
            : [],
          recommendations: Array.isArray(e.recommendations) ? (e.recommendations as string[]) : [],
          createdAt: toDateOrNull(e.createdAt),
        }))
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    : [];

  return { parts, annotations, evaluations };
}

function writeStoredWorkspace(projectId: string, workspace: StoredWorkspace): void {
  safeWriteJson(`${WORKSPACE_KEY_PREFIX}${projectId}`, workspace);
}

export function loadLocalProfile(): UserStudyProfile {
  const stored = safeReadJson<Partial<UserStudyProfile> | null>(PROFILE_STORAGE_KEY, null);
  const base = defaultProfile();
  if (!stored) {
    safeWriteJson(PROFILE_STORAGE_KEY, base);
    return base;
  }

  return {
    ...base,
    streakDays: typeof stored.streakDays === 'number' ? stored.streakDays : 0,
    longestStreak: typeof stored.longestStreak === 'number' ? stored.longestStreak : 0,
    lastStudyDate: typeof stored.lastStudyDate === 'string' ? stored.lastStudyDate : '',
    totalFocusMinutes: typeof stored.totalFocusMinutes === 'number' ? stored.totalFocusMinutes : 0,
    recentStudyDays: Array.isArray(stored.recentStudyDays)
      ? stored.recentStudyDays.slice(-SCHEMA_LIMITS.MAX_RECENT_DAYS)
      : [],
  };
}

export async function recordStudyActivity(params: {
  currentProfile: UserStudyProfile;
  projectId?: string;
  currentProjectFocusMinutes?: number;
  projectArchived?: boolean;
  minutesToAdd: number;
}): Promise<{ nextProfile: UserStudyProfile; nextProjectFocusMinutes?: number }> {
  const {
    currentProfile,
    projectId,
    currentProjectFocusMinutes = 0,
    projectArchived = false,
    minutesToAdd,
  } = params;

  const safeMinutes = Math.max(0, Math.min(240, Math.round(minutesToAdd)));
  const todayKey = getLocalDateKey();
  const alreadyStudiedToday = currentProfile.lastStudyDate === todayKey;

  if (safeMinutes === 0 && alreadyStudiedToday) {
    return { nextProfile: currentProfile, nextProjectFocusMinutes: currentProjectFocusMinutes };
  }

  const streakUpdate = computeNextStreak(currentProfile, todayKey);
  const nextTotalFocus = Math.min(1000000, (currentProfile.totalFocusMinutes || 0) + safeMinutes);

  const nextProfile: UserStudyProfile = {
    ...currentProfile,
    streakDays: streakUpdate.streakDays,
    longestStreak: streakUpdate.longestStreak,
    lastStudyDate: streakUpdate.lastStudyDate,
    totalFocusMinutes: nextTotalFocus,
    recentStudyDays: streakUpdate.recentStudyDays,
  };
  safeWriteJson(PROFILE_STORAGE_KEY, nextProfile);

  let nextProjectFocusMinutes = currentProjectFocusMinutes;
  if (projectId && safeMinutes > 0 && !projectArchived) {
    nextProjectFocusMinutes = Math.min(100000, currentProjectFocusMinutes + safeMinutes);
    const projects = readStoredProjects();
    const updated = projects.map((p) =>
      p.id === projectId
        ? { ...p, focusMinutes: nextProjectFocusMinutes, updatedAt: new Date() }
        : p
    );
    writeStoredProjects(updated);
  }

  return {
    nextProfile,
    nextProjectFocusMinutes,
  };
}

export async function listUserProjects(): Promise<ReadingProject[]> {
  return readStoredProjects();
}

export async function createReadingProject(params: {
  article: SegmentedArticleResponse;
  sourceType: ProjectSourceType;
  fileName: string;
}): Promise<{ project: ReadingProject; parts: ReadingPart[] }> {
  const { article, sourceType, fileName } = params;
  const projectId = makeSafeId('proj');
  const now = new Date();
  const safeParts = article.parts.slice(0, SCHEMA_LIMITS.MAX_PARTS);

  const project: ReadingProject = {
    id: projectId,
    ownerId: LOCAL_OWNER_ID,
    title: clampString(article.title, SCHEMA_LIMITS.TITLE_MAX, 'Untitled Article'),
    author: clampString(article.author, SCHEMA_LIMITS.AUTHOR_MAX, 'Unknown Author'),
    topic: clampString(article.topic, SCHEMA_LIMITS.TOPIC_MAX, 'General Reading'),
    sourceType,
    fileName: clampString(fileName, SCHEMA_LIMITS.FILE_NAME_MAX, 'article.pdf'),
    overview: clampString(article.overview, SCHEMA_LIMITS.OVERVIEW_MAX, ''),
    estimatedTotalMinutes: Math.max(
      1,
      Math.min(600, Math.round(article.estimatedTotalMinutes || 5))
    ),
    focusMinutes: 0,
    partCount: safeParts.length,
    completedPartsCount: 0,
    status: 'reading',
    overallScore: -1,
    comprehensionLevel: '',
    createdAt: now,
    updatedAt: now,
  };

  const createdParts: ReadingPart[] = safeParts.map((p, idx) => ({
    id: `part_${String(idx + 1).padStart(2, '0')}`,
    projectId,
    ownerId: LOCAL_OWNER_ID,
    index: idx + 1,
    title: clampString(p.title, SCHEMA_LIMITS.TITLE_MAX, `Part ${idx + 1}`),
    subtitle: clampString(p.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX, ''),
    content: clampString(p.content, SCHEMA_LIMITS.PART_CONTENT_MAX, ' '),
    focusPrompt: clampString(
      p.focusPrompt,
      SCHEMA_LIMITS.FOCUS_PROMPT_MAX,
      'Summarize the central argument of this section in your own words.'
    ),
    readingMinutes: Math.max(1, Math.min(120, Math.round(p.readingMinutes || 3))),
    summary: '',
    wordCount: 0,
    createdAt: now,
    updatedAt: now,
  }));

  writeStoredWorkspace(projectId, {
    parts: createdParts,
    annotations: [],
    evaluations: [],
  });

  const existing = readStoredProjects();
  writeStoredProjects([project, ...existing]);

  return { project, parts: createdParts };
}

export async function loadProjectWorkspace(projectId: string): Promise<{
  project: ReadingProject;
  parts: ReadingPart[];
  annotations: ReadingAnnotation[];
  evaluations: SavedEvaluation[];
}> {
  const projects = readStoredProjects();
  const project = projects.find((p) => p.id === projectId);
  if (!project) {
    throw new Error('Reading project not found on this device.');
  }

  const workspace = readStoredWorkspace(projectId);
  return {
    project,
    parts: workspace.parts,
    annotations: workspace.annotations,
    evaluations: workspace.evaluations,
  };
}

export async function createAnnotation(params: {
  projectId: string;
  partId: string;
  partIndex: number;
  kind: AnnotationKind;
  quote: string;
  note: string;
  tint: HighlightTint;
}): Promise<ReadingAnnotation> {
  const { projectId, partId, partIndex, kind, quote, note, tint } = params;
  const annotationId = makeSafeId('ann');

  const cleanQuote = clampString(quote, SCHEMA_LIMITS.QUOTE_MAX, 'Excerpt');
  const cleanNote =
    note.trim().length > SCHEMA_LIMITS.ANNOTATION_NOTE_MAX
      ? note.trim().slice(0, SCHEMA_LIMITS.ANNOTATION_NOTE_MAX)
      : note.trim();

  const created: ReadingAnnotation = {
    id: annotationId,
    projectId,
    partId,
    partIndex: Math.max(1, Math.min(SCHEMA_LIMITS.MAX_PARTS, Math.round(partIndex))),
    ownerId: LOCAL_OWNER_ID,
    kind,
    quote: cleanQuote,
    note: cleanNote,
    tint,
    createdAt: new Date(),
  };

  const workspace = readStoredWorkspace(projectId);
  writeStoredWorkspace(projectId, {
    ...workspace,
    annotations: [created, ...workspace.annotations],
  });

  return created;
}

export async function deleteAnnotation(projectId: string, annotationId: string): Promise<void> {
  const workspace = readStoredWorkspace(projectId);
  writeStoredWorkspace(projectId, {
    ...workspace,
    annotations: workspace.annotations.filter((a) => a.id !== annotationId),
  });
}

export async function savePartSummary(params: {
  projectId: string;
  partId: string;
  summary: string;
  newCompletedPartsCount: number;
  previousCompletedPartsCount: number;
}): Promise<{ wordCount: number }> {
  const { projectId, partId, summary, newCompletedPartsCount } = params;

  const cleanSummary =
    summary.length > SCHEMA_LIMITS.SUMMARY_MAX
      ? summary.slice(0, SCHEMA_LIMITS.SUMMARY_MAX)
      : summary;
  const wordCount = Math.min(3000, countWords(cleanSummary));
  const now = new Date();

  const workspace = readStoredWorkspace(projectId);
  const updatedParts = workspace.parts.map((p) =>
    p.id === partId ? { ...p, summary: cleanSummary, wordCount, updatedAt: now } : p
  );
  writeStoredWorkspace(projectId, { ...workspace, parts: updatedParts });

  const projects = readStoredProjects();
  const updatedProjects = projects.map((p) =>
    p.id === projectId
      ? { ...p, completedPartsCount: newCompletedPartsCount, updatedAt: now }
      : p
  );
  writeStoredProjects(updatedProjects);

  return { wordCount };
}

export async function saveProjectEvaluation(params: {
  projectId: string;
  evaluation: EvaluationResult;
}): Promise<SavedEvaluation> {
  const { projectId, evaluation } = params;
  const evalId = makeSafeId('eval');
  const now = new Date();

  const saved: SavedEvaluation = {
    id: evalId,
    projectId,
    ownerId: LOCAL_OWNER_ID,
    overallScore: Math.max(0, Math.min(100, Math.round(evaluation.overallScore))),
    comprehensionLevel: clampString(
      evaluation.comprehensionLevel,
      SCHEMA_LIMITS.LEVEL_MAX,
      'Developing Grasp'
    ) as SavedEvaluation['comprehensionLevel'],
    headlineVerdict: clampString(evaluation.headlineVerdict, SCHEMA_LIMITS.VERDICT_MAX, ''),
    overallConclusion: clampString(
      evaluation.overallConclusion,
      SCHEMA_LIMITS.CONCLUSION_MAX,
      ''
    ),
    dimensions: evaluation.dimensions,
    strengths: evaluation.strengths.slice(0, SCHEMA_LIMITS.MAX_STRENGTHS),
    missedConcepts: evaluation.missedConcepts.slice(0, SCHEMA_LIMITS.MAX_MISSED),
    misconceptions: evaluation.misconceptions.slice(0, SCHEMA_LIMITS.MAX_MISCONCEPTIONS),
    partComparisons: evaluation.partComparisons.slice(0, SCHEMA_LIMITS.MAX_PARTS),
    recommendations: evaluation.recommendations.slice(0, SCHEMA_LIMITS.MAX_RECOMMENDATIONS),
    createdAt: now,
  };

  const workspace = readStoredWorkspace(projectId);
  writeStoredWorkspace(projectId, {
    ...workspace,
    evaluations: [saved, ...workspace.evaluations],
  });

  const projects = readStoredProjects();
  const updatedProjects = projects.map((p) =>
    p.id === projectId
      ? {
          ...p,
          status: 'evaluated' as const,
          overallScore: saved.overallScore,
          comprehensionLevel: saved.comprehensionLevel,
          updatedAt: now,
        }
      : p
  );
  writeStoredProjects(updatedProjects);

  return saved;
}

export async function archiveReadingProject(projectId: string): Promise<void> {
  const now = new Date();
  const projects = readStoredProjects();
  const updatedProjects = projects.map((p) =>
    p.id === projectId ? { ...p, status: 'archived' as const, updatedAt: now } : p
  );
  writeStoredProjects(updatedProjects);
}

export async function deleteReadingProject(projectId: string): Promise<void> {
  try {
    localStorage.removeItem(`${WORKSPACE_KEY_PREFIX}${projectId}`);
  } catch {
    // ignore storage removal errors
  }
  const projects = readStoredProjects();
  writeStoredProjects(projects.filter((p) => p.id !== projectId));
}
