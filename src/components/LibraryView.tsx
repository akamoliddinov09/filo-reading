import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import { CURATED_SAMPLES, type CuratedSampleArticle } from '../data/sampleArticles';
import type { ReadingProject, ThemeMode, UserStudyProfile } from '../types';
import { ScoreTrendChart, StreakRhythmStrip } from './AnalyticsVisuals';

interface LibraryViewProps {
  userName: string;
  userProfile: UserStudyProfile | null;
  theme: ThemeMode;
  projects: ReadingProject[];
  loading: boolean;
  creatingSampleId: string | null;
  deletingProjectId: string | null;
  onToggleTheme: () => void;
  onStartUpload: () => void;
  onOpenProject: (projectId: string, initialTab?: 'studio' | 'evaluation') => void;
  onDeleteProject: (projectId: string) => void;
  onStartSample: (sample: CuratedSampleArticle) => void;
}

type StatusFilter = 'all' | 'reading' | 'evaluated' | 'archived';

function formatDate(d?: Date | null): string {
  if (!d) return 'Just now';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function LibraryView({
  userName,
  userProfile,
  theme,
  projects,
  loading,
  creatingSampleId,
  deletingProjectId,
  onToggleTheme,
  onStartUpload,
  onOpenProject,
  onDeleteProject,
  onStartSample,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const evaluated = projects.filter((p) => p.overallScore >= 0);
    const avgScore =
      evaluated.length > 0
        ? Math.round(evaluated.reduce((sum, p) => sum + p.overallScore, 0) / evaluated.length)
        : null;
    const totalSummaries = projects.reduce((sum, p) => sum + p.completedPartsCount, 0);
    return {
      totalProjects: projects.length,
      evaluatedCount: evaluated.length,
      avgScore,
      totalSummaries,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.author.toLowerCase().includes(q) ||
          p.topic.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, filter, searchQuery]);

  return (
    <motion.main
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-[1280px] mx-auto px-6 lg:px-10 py-12 lg:py-16"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
        <div>
          <p className="text-xs tracking-wide text-[#157A56] dark:text-[#34D399] font-medium mb-2">
            Personal Study Archive
          </p>
          <h1 className="text-3xl lg:text-4xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
            {userName}’s Reading Library
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#475569] transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                <span>Paper Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#52657D]" />
                <span>Nocturnal Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStartUpload}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold shadow-2xs transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <Plus className="w-4 h-4" />
            <span>Upload PDF Article</span>
          </button>
        </div>
      </div>

      {/* Quiet Editorial Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 py-8 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Saved Projects</p>
          <p className="text-2xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums mt-1">
            {stats.totalProjects}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Section Summaries Written</p>
          <p className="text-2xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums mt-1">
            {stats.totalSummaries}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Completed Evaluations</p>
          <p className="text-2xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums mt-1">
            {stats.evaluatedCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Average Comprehension</p>
          <p className="text-2xl font-semibold text-[#157A56] dark:text-[#34D399] tabular-nums mt-1">
            {stats.avgScore !== null ? `${stats.avgScore} / 100` : '—'}
          </p>
        </div>
      </div>

      {/* Visual Progress Analytics Deck */}
      <section
        aria-label="Reading progress analytics"
        className="grid grid-cols-1 lg:grid-cols-2 gap-6 py-8 border-b border-[#E2E8F0] dark:border-[#1E2C40]"
      >
        <StreakRhythmStrip
          streakDays={userProfile?.streakDays ?? 0}
          longestStreak={userProfile?.longestStreak ?? 0}
          totalFocusMinutes={userProfile?.totalFocusMinutes ?? 0}
          recentStudyDays={userProfile?.recentStudyDays ?? []}
        />
        <ScoreTrendChart projects={projects} />
      </section>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-8">
        <div
          role="tablist"
          aria-label="Filter projects by status"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EDF2F7] dark:bg-[#0F1826] border border-[#E2E8F0] dark:border-[#1E2C40] self-start"
        >
          {(
            [
              { id: 'all', label: 'All Projects' },
              { id: 'reading', label: 'In Progress' },
              { id: 'evaluated', label: 'Evaluated' },
              { id: 'archived', label: 'Archived' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`relative px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#1D2D44] dark:text-[#F1F5F9]'
                    : 'text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="library-filter-pill"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#1B314D] shadow-2xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title, author, or topic…"
            aria-label="Filter projects"
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-white dark:bg-[#131E2E] border border-[#CBD5E1] dark:border-[#243449] text-sm text-[#1D2D44] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
          />
        </div>
      </div>

      {/* Project List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[0, 1].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-7 h-64 animate-pulse"
            >
              <div className="h-3 w-40 rounded bg-[#E6ECF4] dark:bg-[#1E2C40] mb-4" />
              <div className="h-6 w-3/4 rounded bg-[#E6ECF4] dark:bg-[#1E2C40] mb-2" />
              <div className="h-4 w-32 rounded bg-[#E6ECF4] dark:bg-[#1E2C40] mb-6" />
              <div className="h-3 w-full rounded bg-[#E6ECF4] dark:bg-[#1E2C40] mb-2" />
              <div className="h-3 w-2/3 rounded bg-[#E6ECF4] dark:bg-[#1E2C40]" />
            </div>
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="py-16 px-8 text-center rounded-2xl border border-[#E2E8F0] dark:border-[#243449] bg-white dark:bg-[#131E2E] shadow-2xs">
          <BookOpen className="w-7 h-7 text-[#157A56] dark:text-[#34D399] mx-auto mb-4" />
          <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-2">
            {projects.length === 0
              ? 'Your reading shelf is ready for its first article'
              : 'No projects match this filter'}
          </h2>
          <p className="text-base text-[#52657D] dark:text-[#94A3B8] max-w-lg mx-auto mb-8 leading-relaxed">
            {projects.length === 0
              ? 'Upload any PDF article to divide it into sections and summarize part by part, or begin immediately with one of the curated essays below.'
              : 'Try switching the status tab or clearing your search query.'}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={onStartUpload}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Upload Your First PDF</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredProjects.map((project, idx) => {
            const pct =
              project.partCount > 0
                ? Math.round((project.completedPartsCount / project.partCount) * 100)
                : 0;
            const isDeleting = deletingProjectId === project.id;
            const isConfirming = confirmDeleteId === project.id;

            return (
              <motion.article
                key={project.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.25) }}
                whileHover={{ y: -2 }}
                className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-7 flex flex-col justify-between hover:border-[#93C5FD] dark:hover:border-[#3B5578] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-4 text-xs text-[#64748B] dark:text-[#94A3B8] mb-3">
                    <div className="truncate">
                      <span>{project.topic}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span className="uppercase">{project.sourceType}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span className="tabular-nums">{project.partCount} Parts</span>
                      {project.focusMinutes > 0 && (
                        <>
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3 inline" />
                            {project.focusMinutes}m
                          </span>
                        </>
                      )}
                    </div>
                    <span className="shrink-0 tabular-nums">{formatDate(project.updatedAt)}</span>
                  </div>

                  <h2 className="text-xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-snug mb-1.5">
                    {project.title}
                  </h2>
                  <p className="text-sm italic text-[#64748B] dark:text-[#94A3B8] mb-4">
                    By {project.author}
                  </p>

                  {project.overview && (
                    <p className="text-sm leading-relaxed text-[#52657D] dark:text-[#94A3B8] line-clamp-2 mb-6">
                      {project.overview}
                    </p>
                  )}

                  <div className="mb-6">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="text-[#52657D] dark:text-[#94A3B8] tabular-nums">
                        {project.completedPartsCount} of {project.partCount} parts summarized
                      </span>

                      {project.status === 'archived' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#52657D] dark:text-[#94A3B8] font-medium">
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            Archived
                            {project.overallScore >= 0 ? ` · ${project.overallScore}/100` : ''}
                          </span>
                        </span>
                      ) : project.status === 'evaluated' && project.overallScore >= 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[#157A56] dark:text-[#34D399] font-semibold tabular-nums">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {project.overallScore}/100 · {project.comprehensionLevel}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#2563EB] dark:text-[#93C5FD] font-medium">
                          <FileText className="w-3.5 h-3.5" />
                          <span>In Progress</span>
                        </span>
                      )}
                    </div>

                    <div className="h-1.5 rounded-full bg-[#E6ECF4] dark:bg-[#1E2C40] w-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          project.status === 'evaluated' || project.status === 'archived'
                            ? 'bg-[#2FA98B] dark:bg-[#34D399]'
                            : 'bg-[#60A5FA] dark:bg-[#93C5FD]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t border-[#EFF4FA] dark:border-[#1E2C40] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id, 'studio')}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#157A56] dark:text-[#34D399] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
                    >
                      <span>
                        {project.status === 'archived'
                          ? 'Read Study'
                          : project.completedPartsCount > 0
                            ? 'Continue Reading'
                            : 'Start Reading'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    {project.overallScore >= 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id, 'evaluation')}
                        className="text-sm text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] underline underline-offset-4 decoration-[#CBD5E1] dark:decoration-[#334155] transition-colors whitespace-nowrap"
                      >
                        View Conclusion
                      </button>
                    )}
                  </div>

                  {isConfirming ? (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => {
                          onDeleteProject(project.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1 rounded-md bg-[#B45309] text-white font-medium hover:bg-[#92400E] disabled:opacity-50 whitespace-nowrap"
                      >
                        {isDeleting ? 'Deleting…' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(project.id)}
                      aria-label={`Delete project ${project.title}`}
                      className="p-2 rounded-lg text-[#94A3B8] hover:text-[#B45309] dark:hover:text-[#F87171] hover:bg-[#F8FAFC] dark:hover:bg-[#0F1826] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Curated Practice Shelf */}
      <section className="mt-20 pt-12 border-t border-[#E2E8F0] dark:border-[#1E2C40]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs tracking-wide text-[#157A56] dark:text-[#34D399] font-medium mb-1.5">
              Curated Practice Essays
            </p>
            <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
              Try a pre-segmented long-form study
            </h2>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Saves directly as a new project in your personal library.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {CURATED_SAMPLES.map((sample) => {
            const busy = creatingSampleId === sample.id;
            return (
              <div
                key={sample.id}
                className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-7 flex flex-col justify-between gap-6"
              >
                <div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-2">
                    <span>{sample.article.topic}</span>
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span className="tabular-nums">{sample.article.parts.length} Parts</span>
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                    <span className="tabular-nums">
                      {sample.article.estimatedTotalMinutes} min read
                    </span>
                  </p>
                  <h3 className="text-lg font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-1">
                    {sample.article.title}
                  </h3>
                  <p className="text-xs italic text-[#64748B] dark:text-[#94A3B8] mb-3">
                    By {sample.article.author}
                  </p>
                  <p className="text-sm text-[#52657D] dark:text-[#94A3B8] leading-relaxed">
                    {sample.article.overview}
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    disabled={creatingSampleId !== null}
                    onClick={() => onStartSample(sample)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EBF3FE] dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] text-sm font-semibold hover:bg-[#93C5FD] hover:text-[#0F2942] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <span>{busy ? 'Creating Project…' : 'Add to Library & Study'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </motion.main>
  );
}
