import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EvaluationView } from './components/EvaluationView';
import { LandingView } from './components/LandingView';
import { LibraryView } from './components/LibraryView';
import { ReadingStudio } from './components/ReadingStudio';
import { TopBar, type AppView } from './components/TopBar';
import { UploadView } from './components/UploadView';
import type { CuratedSampleArticle } from './data/sampleArticles';
import {
  archiveReadingProject,
  countWords,
  createAnnotation,
  createReadingProject,
  deleteAnnotation,
  deleteReadingProject,
  listUserProjects,
  loadLocalProfile,
  loadProjectWorkspace,
  recordStudyActivity,
  savePartSummary,
  saveProjectEvaluation,
} from './services/projectService';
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
  ThemeMode,
  UserStudyProfile,
} from './types';

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem('folio_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function FolioApp() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [userProfile, setUserProfile] = useState<UserStudyProfile>(() => loadLocalProfile());
  const [view, setView] = useState<AppView>('landing');
  const [projects, setProjects] = useState<ReadingProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [creatingSampleId, setCreatingSampleId] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  const [activeProject, setActiveProject] = useState<ReadingProject | null>(null);
  const [activeParts, setActiveParts] = useState<ReadingPart[]>([]);
  const [activeAnnotations, setActiveAnnotations] = useState<ReadingAnnotation[]>([]);
  const [activeEvaluations, setActiveEvaluations] = useState<SavedEvaluation[]>([]);
  const [studioInitialPartIndex, setStudioInitialPartIndex] = useState(0);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [evaluating, setEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('folio_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingProjects(true);
      try {
        const items = await listUserProjects();
        if (!active) return;
        setProjects(items);
        if (items.length > 0) {
          setView('library');
        }
      } catch (err) {
        if (!active) return;
        setGlobalError(
          err instanceof Error ? err.message : 'Unable to load your saved reading projects.'
        );
      } finally {
        if (active) setLoadingProjects(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleLogStudyActivity = useCallback(
    async (minutesToAdd: number, targetProject?: ReadingProject | null) => {
      try {
        const res = await recordStudyActivity({
          currentProfile: userProfile,
          projectId: targetProject?.id,
          currentProjectFocusMinutes: targetProject?.focusMinutes ?? 0,
          projectArchived: targetProject?.status === 'archived',
          minutesToAdd,
        });
        setUserProfile(res.nextProfile);

        if (targetProject && typeof res.nextProjectFocusMinutes === 'number' && minutesToAdd > 0) {
          const updatedProj: ReadingProject = {
            ...targetProject,
            focusMinutes: res.nextProjectFocusMinutes,
            updatedAt: new Date(),
          };
          setActiveProject((curr) => (curr?.id === updatedProj.id ? updatedProj : curr));
          setProjects((prev) => prev.map((p) => (p.id === updatedProj.id ? updatedProj : p)));
        }
      } catch (err) {
        console.error('Failed to record study streak/focus:', err);
      }
    },
    [userProfile]
  );

  const handleCreateProject = async (params: {
    article: SegmentedArticleResponse;
    sourceType: ProjectSourceType;
    fileName: string;
  }) => {
    const { project, parts } = await createReadingProject({
      article: params.article,
      sourceType: params.sourceType,
      fileName: params.fileName,
    });

    setProjects((prev) => [project, ...prev]);
    setActiveProject(project);
    setActiveParts(parts);
    setActiveAnnotations([]);
    setActiveEvaluations([]);
    setStudioInitialPartIndex(0);
    setEvaluationError(null);
    setView('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartSample = async (sample: CuratedSampleArticle) => {
    setCreatingSampleId(sample.id);
    setGlobalError(null);
    try {
      await handleCreateProject({
        article: sample.article,
        sourceType: 'sample',
        fileName: sample.fileName,
      });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Could not create sample study project.'
      );
    } finally {
      setCreatingSampleId(null);
    }
  };

  const handleOpenProject = async (
    projectId: string,
    targetTab: 'studio' | 'evaluation' = 'studio'
  ) => {
    setLoadingWorkspace(true);
    setGlobalError(null);
    setEvaluationError(null);
    try {
      const workspace = await loadProjectWorkspace(projectId);
      setActiveProject(workspace.project);
      setActiveParts(workspace.parts);
      setActiveAnnotations(workspace.annotations);
      setActiveEvaluations(workspace.evaluations);

      const firstEmptyIdx = workspace.parts.findIndex((p) => p.summary.trim().length === 0);
      setStudioInitialPartIndex(firstEmptyIdx >= 0 ? firstEmptyIdx : 0);

      if (targetTab === 'evaluation' && workspace.evaluations.length > 0) {
        setView('evaluation');
      } else {
        setView('studio');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Could not open this reading project.'
      );
    } finally {
      setLoadingWorkspace(false);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    setDeletingProjectId(projectId);
    setGlobalError(null);
    try {
      await deleteReadingProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        setActiveParts([]);
        setActiveAnnotations([]);
        setActiveEvaluations([]);
        setView('library');
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not delete project.');
    } finally {
      setDeletingProjectId(null);
    }
  };

  const handleSavePartSummary = async (partId: string, summary: string) => {
    if (!activeProject) return;

    const updatedParts = activeParts.map((p) =>
      p.id === partId
        ? { ...p, summary, wordCount: countWords(summary), updatedAt: new Date() }
        : p
    );
    const newCompletedCount = updatedParts.filter((p) => p.summary.trim().length > 0).length;

    await savePartSummary({
      projectId: activeProject.id,
      partId,
      summary,
      newCompletedPartsCount: newCompletedCount,
      previousCompletedPartsCount: activeProject.completedPartsCount,
    });

    setActiveParts(updatedParts);
    const nextProject: ReadingProject = {
      ...activeProject,
      completedPartsCount: newCompletedCount,
      updatedAt: new Date(),
    };
    setActiveProject(nextProject);
    setProjects((prev) => prev.map((p) => (p.id === nextProject.id ? nextProject : p)));

    if (summary.trim().length > 0) {
      void handleLogStudyActivity(0, nextProject);
    }
  };

  const handleAddAnnotation = async (params: {
    partId: string;
    partIndex: number;
    kind: AnnotationKind;
    quote: string;
    note: string;
    tint: HighlightTint;
  }) => {
    if (!activeProject) return;
    const created = await createAnnotation({
      projectId: activeProject.id,
      ...params,
    });
    setActiveAnnotations((prev) => [created, ...prev]);
  };

  const handleDeleteAnnotation = async (annotationId: string) => {
    if (!activeProject) return;
    await deleteAnnotation(activeProject.id, annotationId);
    setActiveAnnotations((prev) => prev.filter((a) => a.id !== annotationId));
  };

  const handleRunEvaluation = async () => {
    if (!activeProject) return;
    setEvaluating(true);
    setEvaluationError(null);

    try {
      const response = await fetch('/api/articles/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeProject.title,
          author: activeProject.author,
          parts: activeParts.map((p) => ({
            index: p.index,
            title: p.title,
            content: p.content,
            summary: p.summary,
          })),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Could not evaluate your summaries.');
      }

      const saved = await saveProjectEvaluation({
        projectId: activeProject.id,
        evaluation: data as EvaluationResult,
      });

      setActiveEvaluations((prev) => [saved, ...prev]);
      const nextProject: ReadingProject = {
        ...activeProject,
        status: 'evaluated',
        overallScore: saved.overallScore,
        comprehensionLevel: saved.comprehensionLevel,
        updatedAt: new Date(),
      };
      setActiveProject(nextProject);
      setProjects((prev) => prev.map((p) => (p.id === nextProject.id ? nextProject : p)));
      void handleLogStudyActivity(0, nextProject);
      setView('evaluation');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setEvaluationError(
        err instanceof Error ? err.message : 'Unable to generate comprehension conclusion.'
      );
    } finally {
      setEvaluating(false);
    }
  };

  const handleArchiveProject = async () => {
    if (!activeProject) return;
    setArchiving(true);
    setEvaluationError(null);
    try {
      await archiveReadingProject(activeProject.id);
      const nextProject: ReadingProject = {
        ...activeProject,
        status: 'archived',
        updatedAt: new Date(),
      };
      setActiveProject(nextProject);
      setProjects((prev) => prev.map((p) => (p.id === nextProject.id ? nextProject : p)));
    } catch (err) {
      setEvaluationError(
        err instanceof Error ? err.message : 'Could not archive this reading project.'
      );
    } finally {
      setArchiving(false);
    }
  };

  const navigateTo = (next: AppView) => {
    setGlobalError(null);
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0C1422] text-[#1D2D44] dark:text-[#F1F5F9] transition-colors duration-200">
      <TopBar
        currentView={view}
        hasActiveProject={activeProject !== null}
        hasEvaluation={activeEvaluations.length > 0}
        onNavigate={navigateTo}
      />

      {globalError && (
        <div role="alert" className="max-w-[1280px] mx-auto px-6 lg:px-10 pt-6">
          <div className="p-4 rounded-xl bg-white dark:bg-[#131E2E] border border-[#B45309]/40 dark:border-[#FBBF24]/40 text-sm text-[#B45309] dark:text-[#FBBF24] flex items-center justify-between gap-4 shadow-xs">
            <span>{globalError}</span>
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              className="text-xs underline underline-offset-4 shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loadingWorkspace ? (
        <main className="max-w-[1280px] mx-auto px-6 py-24 text-center">
          <p className="text-base text-[#52657D] dark:text-[#94A3B8]">
            Opening your reading project…
          </p>
        </main>
      ) : (
        <AnimatePresence mode="wait">
          {view === 'landing' ? (
            <motion.div
              key="view-landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <LandingView
                theme={theme}
                creatingSampleId={creatingSampleId}
                onToggleTheme={handleToggleTheme}
                onStartUpload={() => navigateTo('upload')}
                onOpenLibrary={() => navigateTo('library')}
                onStartSample={(sample) => void handleStartSample(sample)}
              />
            </motion.div>
          ) : view === 'upload' ? (
            <motion.div
              key="view-upload"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <UploadView
                onBack={() => navigateTo('library')}
                onArticleReady={handleCreateProject}
              />
            </motion.div>
          ) : view === 'studio' && activeProject ? (
            <motion.div
              key={`view-studio-${activeProject.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <ReadingStudio
                project={activeProject}
                parts={activeParts}
                annotations={activeAnnotations}
                theme={theme}
                initialPartIndex={studioInitialPartIndex}
                hasEvaluation={activeEvaluations.length > 0}
                evaluating={evaluating}
                evaluationError={evaluationError}
                onToggleTheme={handleToggleTheme}
                onBackToLibrary={() => navigateTo('library')}
                onSaveSummary={handleSavePartSummary}
                onAddAnnotation={handleAddAnnotation}
                onDeleteAnnotation={handleDeleteAnnotation}
                onCommitFocusMinutes={(mins) => void handleLogStudyActivity(mins, activeProject)}
                onRunEvaluation={handleRunEvaluation}
                onOpenEvaluation={() => navigateTo('evaluation')}
              />
            </motion.div>
          ) : view === 'evaluation' && activeProject ? (
            <motion.div
              key={`view-eval-${activeProject.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <EvaluationView
                project={activeProject}
                parts={activeParts}
                evaluations={activeEvaluations}
                theme={theme}
                evaluating={evaluating}
                archiving={archiving}
                evaluationError={evaluationError}
                onToggleTheme={handleToggleTheme}
                onBackToStudio={(partIndex) => {
                  if (typeof partIndex === 'number') {
                    setStudioInitialPartIndex(partIndex);
                  }
                  navigateTo('studio');
                }}
                onBackToLibrary={() => navigateTo('library')}
                onReEvaluate={handleRunEvaluation}
                onArchiveProject={handleArchiveProject}
              />
            </motion.div>
          ) : (
            <motion.div
              key="view-library"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <LibraryView
                userProfile={userProfile}
                theme={theme}
                projects={projects}
                loading={loadingProjects}
                creatingSampleId={creatingSampleId}
                deletingProjectId={deletingProjectId}
                onToggleTheme={handleToggleTheme}
                onStartUpload={() => navigateTo('upload')}
                onOpenProject={(id, tab) => void handleOpenProject(id, tab)}
                onDeleteProject={(id) => void handleDeleteProject(id)}
                onStartSample={(sample) => void handleStartSample(sample)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FolioApp />
    </ErrorBoundary>
  );
}
