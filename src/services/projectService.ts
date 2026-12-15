import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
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
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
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

export async function syncUserProfile(user: User): Promise<UserStudyProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampString(
      user.displayName || user.email?.split('@')[0],
      SCHEMA_LIMITS.DISPLAY_NAME_MAX,
      'Reader'
    );
    const email = clampString(user.email, SCHEMA_LIMITS.EMAIL_MAX, 'unknown@example.com');
    const photoURL = clampString(user.photoURL, SCHEMA_LIMITS.PHOTO_URL_MAX, '');

    if (!snap.exists()) {
      const freshProfile: UserStudyProfile = {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        streakDays: 0,
        longestStreak: 0,
        lastStudyDate: '',
        totalFocusMinutes: 0,
        recentStudyDays: [],
      };
      await setDoc(ref, {
        ...freshProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return freshProfile;
    }

    const data = snap.data();
    const hasStreakSchema =
      typeof data.streakDays === 'number' &&
      typeof data.longestStreak === 'number' &&
      typeof data.lastStudyDate === 'string' &&
      typeof data.totalFocusMinutes === 'number' &&
      Array.isArray(data.recentStudyDays);

    const profile: UserStudyProfile = {
      uid: user.uid,
      displayName,
      email,
      photoURL,
      streakDays: typeof data.streakDays === 'number' ? data.streakDays : 0,
      longestStreak: typeof data.longestStreak === 'number' ? data.longestStreak : 0,
      lastStudyDate: typeof data.lastStudyDate === 'string' ? data.lastStudyDate : '',
      totalFocusMinutes: typeof data.totalFocusMinutes === 'number' ? data.totalFocusMinutes : 0,
      recentStudyDays: Array.isArray(data.recentStudyDays)
        ? data.recentStudyDays.slice(-SCHEMA_LIMITS.MAX_RECENT_DAYS)
        : [],
    };

    if (!hasStreakSchema) {
      await updateDoc(ref, {
        displayName,
        photoURL,
        streakDays: profile.streakDays,
        longestStreak: profile.longestStreak,
        lastStudyDate: profile.lastStudyDate,
        totalFocusMinutes: profile.totalFocusMinutes,
        recentStudyDays: profile.recentStudyDays,
        updatedAt: serverTimestamp(),
      });
    } else if (data.displayName !== displayName || data.photoURL !== photoURL) {
      await updateDoc(ref, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordStudyActivity(params: {
  uid: string;
  currentProfile: UserStudyProfile;
  projectId?: string;
  currentProjectFocusMinutes?: number;
  projectArchived?: boolean;
  minutesToAdd: number;
}): Promise<{ nextProfile: UserStudyProfile; nextProjectFocusMinutes?: number }> {
  const {
    uid,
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

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      streakDays: streakUpdate.streakDays,
      longestStreak: streakUpdate.longestStreak,
      lastStudyDate: streakUpdate.lastStudyDate,
      totalFocusMinutes: nextTotalFocus,
      recentStudyDays: streakUpdate.recentStudyDays,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  let nextProjectFocusMinutes = currentProjectFocusMinutes;
  if (projectId && safeMinutes > 0 && !projectArchived) {
    nextProjectFocusMinutes = Math.min(100000, currentProjectFocusMinutes + safeMinutes);
    const projectPath = `projects/${projectId}`;
    try {
      await updateDoc(doc(db, 'projects', projectId), {
        focusMinutes: nextProjectFocusMinutes,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, projectPath);
    }
  }

  return {
    nextProfile: {
      ...currentProfile,
      streakDays: streakUpdate.streakDays,
      longestStreak: streakUpdate.longestStreak,
      lastStudyDate: streakUpdate.lastStudyDate,
      totalFocusMinutes: nextTotalFocus,
      recentStudyDays: streakUpdate.recentStudyDays,
    },
    nextProjectFocusMinutes,
  };
}

export async function listUserProjects(uid: string): Promise<ReadingProject[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    const projects: ReadingProject[] = snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? uid),
        title: String(data.title ?? 'Untitled Article'),
        author: String(data.author ?? 'Unknown Author'),
        topic: String(data.topic ?? 'General Reading'),
        sourceType: (data.sourceType as ProjectSourceType) ?? 'pdf',
        fileName: String(data.fileName ?? ''),
        overview: String(data.overview ?? ''),
        estimatedTotalMinutes: Number(data.estimatedTotalMinutes ?? 5),
        focusMinutes: Number(data.focusMinutes ?? 0),
        partCount: Number(data.partCount ?? 0),
        completedPartsCount: Number(data.completedPartsCount ?? 0),
        status: (data.status as ReadingProject['status']) ?? 'reading',
        overallScore: Number(data.overallScore ?? -1),
        comprehensionLevel: String(data.comprehensionLevel ?? ''),
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });

    projects.sort((a, b) => {
      const tA = a.updatedAt?.getTime() ?? 0;
      const tB = b.updatedAt?.getTime() ?? 0;
      return tB - tA;
    });
    return projects;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createReadingProject(params: {
  uid: string;
  article: SegmentedArticleResponse;
  sourceType: ProjectSourceType;
  fileName: string;
}): Promise<{ project: ReadingProject; parts: ReadingPart[] }> {
  const { uid, article, sourceType, fileName } = params;
  const projectId = makeSafeId('proj');
  const projectPath = `projects/${projectId}`;

  const safeParts = article.parts.slice(0, SCHEMA_LIMITS.MAX_PARTS);
  const projectPayload = {
    ownerId: uid,
    title: clampString(article.title, SCHEMA_LIMITS.TITLE_MAX, 'Untitled Article'),
    author: clampString(article.author, SCHEMA_LIMITS.AUTHOR_MAX, 'Unknown Author'),
    topic: clampString(article.topic, SCHEMA_LIMITS.TOPIC_MAX, 'General Reading'),
    sourceType,
    fileName: clampString(fileName, SCHEMA_LIMITS.FILE_NAME_MAX, 'article.pdf'),
    overview: clampString(article.overview, SCHEMA_LIMITS.OVERVIEW_MAX, ''),
    estimatedTotalMinutes: Math.max(1, Math.min(600, Math.round(article.estimatedTotalMinutes || 5))),
    focusMinutes: 0,
    partCount: safeParts.length,
    completedPartsCount: 0,
    status: 'reading' as const,
    overallScore: -1,
    comprehensionLevel: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId), projectPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }

  const partsPath = `projects/${projectId}/parts`;
  const createdParts: ReadingPart[] = [];
  try {
    const batch = writeBatch(db);
    safeParts.forEach((p, idx) => {
      const partId = `part_${String(idx + 1).padStart(2, '0')}`;
      const partRef = doc(db, 'projects', projectId, 'parts', partId);
      const partData = {
        projectId,
        ownerId: uid,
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(partRef, partData);
      createdParts.push({
        id: partId,
        ...partData,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, partsPath);
  }

  const now = new Date();
  return {
    project: {
      id: projectId,
      ...projectPayload,
      createdAt: now,
      updatedAt: now,
    },
    parts: createdParts,
  };
}

export async function loadProjectWorkspace(
  uid: string,
  projectId: string
): Promise<{
  project: ReadingProject;
  parts: ReadingPart[];
  annotations: ReadingAnnotation[];
  evaluations: SavedEvaluation[];
}> {
  const projectPath = `projects/${projectId}`;
  let project: ReadingProject;

  try {
    const snap = await getDoc(doc(db, 'projects', projectId));
    if (!snap.exists()) {
      throw new Error('Reading project not found.');
    }
    const data = snap.data();
    project = {
      id: snap.id,
      ownerId: String(data.ownerId ?? uid),
      title: String(data.title ?? 'Untitled Article'),
      author: String(data.author ?? 'Unknown Author'),
      topic: String(data.topic ?? 'General Reading'),
      sourceType: (data.sourceType as ProjectSourceType) ?? 'pdf',
      fileName: String(data.fileName ?? ''),
      overview: String(data.overview ?? ''),
      estimatedTotalMinutes: Number(data.estimatedTotalMinutes ?? 5),
      focusMinutes: Number(data.focusMinutes ?? 0),
      partCount: Number(data.partCount ?? 0),
      completedPartsCount: Number(data.completedPartsCount ?? 0),
      status: (data.status as ReadingProject['status']) ?? 'reading',
      overallScore: Number(data.overallScore ?? -1),
      comprehensionLevel: String(data.comprehensionLevel ?? ''),
      createdAt: toDateOrNull(data.createdAt),
      updatedAt: toDateOrNull(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, projectPath);
  }

  const partsPath = `projects/${projectId}/parts`;
  let parts: ReadingPart[] = [];
  try {
    const q = query(
      collection(db, 'projects', projectId, 'parts'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    parts = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId ?? projectId),
          ownerId: String(data.ownerId ?? uid),
          index: Number(data.index ?? 1),
          title: String(data.title ?? ''),
          subtitle: String(data.subtitle ?? ''),
          content: String(data.content ?? ''),
          focusPrompt: String(data.focusPrompt ?? ''),
          readingMinutes: Number(data.readingMinutes ?? 3),
          summary: String(data.summary ?? ''),
          wordCount: Number(data.wordCount ?? 0),
          createdAt: toDateOrNull(data.createdAt),
          updatedAt: toDateOrNull(data.updatedAt),
        };
      })
      .sort((a, b) => a.index - b.index);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, partsPath);
  }

  const annotationsPath = `projects/${projectId}/annotations`;
  let annotations: ReadingAnnotation[] = [];
  try {
    const q = query(
      collection(db, 'projects', projectId, 'annotations'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    annotations = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId ?? projectId),
          partId: String(data.partId ?? ''),
          partIndex: Number(data.partIndex ?? 1),
          ownerId: String(data.ownerId ?? uid),
          kind: (data.kind as AnnotationKind) ?? 'highlight',
          quote: String(data.quote ?? ''),
          note: String(data.note ?? ''),
          tint: (data.tint as HighlightTint) ?? 'gold',
          createdAt: toDateOrNull(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, annotationsPath);
  }

  const evalsPath = `projects/${projectId}/evaluations`;
  let evaluations: SavedEvaluation[] = [];
  try {
    const q = query(
      collection(db, 'projects', projectId, 'evaluations'),
      where('ownerId', '==', uid),
      limit(15)
    );
    const snap = await getDocs(q);
    evaluations = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId ?? projectId),
          ownerId: String(data.ownerId ?? uid),
          overallScore: Number(data.overallScore ?? 0),
          comprehensionLevel: data.comprehensionLevel,
          headlineVerdict: String(data.headlineVerdict ?? ''),
          overallConclusion: String(data.overallConclusion ?? ''),
          dimensions: data.dimensions,
          strengths: Array.isArray(data.strengths) ? data.strengths : [],
          missedConcepts: Array.isArray(data.missedConcepts) ? data.missedConcepts : [],
          misconceptions: Array.isArray(data.misconceptions) ? data.misconceptions : [],
          partComparisons: Array.isArray(data.partComparisons) ? data.partComparisons : [],
          recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
          createdAt: toDateOrNull(data.createdAt),
        } as SavedEvaluation;
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, evalsPath);
  }

  return { project, parts, annotations, evaluations };
}

export async function createAnnotation(params: {
  uid: string;
  projectId: string;
  partId: string;
  partIndex: number;
  kind: AnnotationKind;
  quote: string;
  note: string;
  tint: HighlightTint;
}): Promise<ReadingAnnotation> {
  const { uid, projectId, partId, partIndex, kind, quote, note, tint } = params;
  const annotationId = makeSafeId('ann');
  const annPath = `projects/${projectId}/annotations/${annotationId}`;

  const cleanQuote = clampString(quote, SCHEMA_LIMITS.QUOTE_MAX, 'Excerpt');
  const cleanNote =
    note.trim().length > SCHEMA_LIMITS.ANNOTATION_NOTE_MAX
      ? note.trim().slice(0, SCHEMA_LIMITS.ANNOTATION_NOTE_MAX)
      : note.trim();

  const payload = {
    projectId,
    partId,
    partIndex: Math.max(1, Math.min(SCHEMA_LIMITS.MAX_PARTS, Math.round(partIndex))),
    ownerId: uid,
    kind,
    quote: cleanQuote,
    note: cleanNote,
    tint,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'annotations', annotationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, annPath);
  }

  return {
    id: annotationId,
    ...payload,
    createdAt: new Date(),
  };
}

export async function deleteAnnotation(projectId: string, annotationId: string): Promise<void> {
  const annPath = `projects/${projectId}/annotations/${annotationId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'annotations', annotationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, annPath);
  }
}

export async function savePartSummary(params: {
  projectId: string;
  partId: string;
  summary: string;
  newCompletedPartsCount: number;
  previousCompletedPartsCount: number;
}): Promise<{ wordCount: number }> {
  const {
    projectId,
    partId,
    summary,
    newCompletedPartsCount,
    previousCompletedPartsCount,
  } = params;

  const cleanSummary =
    summary.length > SCHEMA_LIMITS.SUMMARY_MAX
      ? summary.slice(0, SCHEMA_LIMITS.SUMMARY_MAX)
      : summary;
  const wordCount = Math.min(3000, countWords(cleanSummary));
  const partPath = `projects/${projectId}/parts/${partId}`;

  try {
    await updateDoc(doc(db, 'projects', projectId, 'parts', partId), {
      summary: cleanSummary,
      wordCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, partPath);
  }

  if (newCompletedPartsCount !== previousCompletedPartsCount) {
    const projectPath = `projects/${projectId}`;
    try {
      await updateDoc(doc(db, 'projects', projectId), {
        completedPartsCount: newCompletedPartsCount,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, projectPath);
    }
  }

  return { wordCount };
}

export async function saveProjectEvaluation(params: {
  uid: string;
  projectId: string;
  evaluation: EvaluationResult;
}): Promise<SavedEvaluation> {
  const { uid, projectId, evaluation } = params;
  const evalId = makeSafeId('eval');
  const evalPath = `projects/${projectId}/evaluations/${evalId}`;

  const payload = {
    projectId,
    ownerId: uid,
    overallScore: Math.max(0, Math.min(100, Math.round(evaluation.overallScore))),
    comprehensionLevel: clampString(
      evaluation.comprehensionLevel,
      SCHEMA_LIMITS.LEVEL_MAX,
      'Developing Grasp'
    ),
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
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'evaluations', evalId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, evalPath);
  }

  const projectPath = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      status: 'evaluated',
      overallScore: payload.overallScore,
      comprehensionLevel: payload.comprehensionLevel,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }

  return {
    ...evaluation,
    id: evalId,
    projectId,
    ownerId: uid,
    createdAt: new Date(),
  };
}

export async function archiveReadingProject(projectId: string): Promise<void> {
  const projectPath = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }
}

export async function deleteReadingProject(uid: string, projectId: string): Promise<void> {
  const subPath = `projects/${projectId}/(parts|annotations|evaluations)`;
  const projectPath = `projects/${projectId}`;

  try {
    const [partsSnap, annsSnap, evalsSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'projects', projectId, 'parts'), where('ownerId', '==', uid), limit(25))
      ),
      getDocs(
        query(
          collection(db, 'projects', projectId, 'annotations'),
          where('ownerId', '==', uid),
          limit(100)
        )
      ),
      getDocs(
        query(
          collection(db, 'projects', projectId, 'evaluations'),
          where('ownerId', '==', uid),
          limit(25)
        )
      ),
    ]);

    const batch = writeBatch(db);
    partsSnap.docs.forEach((d) => batch.delete(d.ref));
    annsSnap.docs.forEach((d) => batch.delete(d.ref));
    evalsSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, subPath);
  }

  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, projectPath);
  }
}
