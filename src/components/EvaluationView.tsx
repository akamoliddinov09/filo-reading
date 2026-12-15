import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Columns2,
  FileText,
  Loader2,
  Lock,
  Moon,
  Printer,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type {
  AlignmentRating,
  ReadingPart,
  ReadingProject,
  SavedEvaluation,
  ThemeMode,
} from '../types';
import { segmentParagraphWithHighlights } from '../utils/highlightText';
import { ComprehensionRadarChart, ScoreRingGauge } from './AnalyticsVisuals';

interface EvaluationViewProps {
  project: ReadingProject;
  parts: ReadingPart[];
  evaluations: SavedEvaluation[];
  theme: ThemeMode;
  evaluating: boolean;
  archiving: boolean;
  evaluationError: string | null;
  onToggleTheme: () => void;
  onBackToStudio: (partIndex?: number) => void;
  onBackToLibrary: () => void;
  onReEvaluate: () => Promise<void>;
  onArchiveProject: () => Promise<void>;
}

type DossierMode = 'verdict' | 'diff';

function formatDateTime(d?: Date | null): string {
  if (!d) return 'Just now';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function AlignmentIndicator({ alignment }: { alignment: AlignmentRating }) {
  if (alignment === 'Strong') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#157A56] dark:text-[#34D399]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Strong Alignment</span>
      </span>
    );
  }
  if (alignment === 'Partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Partial Alignment</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
      <AlertTriangle className="w-3.5 h-3.5" />
      <span>Needs Review</span>
    </span>
  );
}

export function EvaluationView({
  project,
  parts,
  evaluations,
  theme,
  evaluating,
  archiving,
  evaluationError,
  onToggleTheme,
  onBackToStudio,
  onBackToLibrary,
  onReEvaluate,
  onArchiveProject,
}: EvaluationViewProps) {
  const [selectedEvalIdx, setSelectedEvalIdx] = useState(0);
  const [dossierMode, setDossierMode] = useState<DossierMode>('verdict');
  const [diffPartIndex, setDiffPartIndex] = useState(1);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const activeEval = evaluations[selectedEvalIdx] ?? evaluations[0];
  const isArchived = project.status === 'archived';

  const radarData = useMemo(() => {
    if (!activeEval) return [];
    return [
      {
        label: 'Thesis Accuracy',
        shortLabel: 'Thesis',
        score: activeEval.dimensions.thesisAccuracy.score,
        note: activeEval.dimensions.thesisAccuracy.note,
      },
      {
        label: 'Key Detail Retention',
        shortLabel: 'Details',
        score: activeEval.dimensions.detailRetention.score,
        note: activeEval.dimensions.detailRetention.note,
      },
      {
        label: 'Own-Words Synthesis',
        shortLabel: 'Synthesis',
        score: activeEval.dimensions.ownWordsSynthesis.score,
        note: activeEval.dimensions.ownWordsSynthesis.note,
      },
      {
        label: 'Logical Continuity',
        shortLabel: 'Continuity',
        score: activeEval.dimensions.logicalContinuity.score,
        note: activeEval.dimensions.logicalContinuity.note,
      },
    ];
  }, [activeEval]);

  if (!activeEval) {
    return (
      <main className="max-w-3xl mx-auto px-6 py-16 text-center">
        <h1 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-3">
          No comprehension evaluation yet
        </h1>
        <p className="text-base text-[#52657D] dark:text-[#94A3B8] mb-6">
          Summarize the sections of your article first, then run a full-article comparison.
        </p>
        <button
          type="button"
          onClick={() => onBackToStudio(0)}
          className="px-6 py-2.5 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold"
        >
          Return to Reading Studio
        </button>
      </main>
    );
  }

  const conclusionParagraphs = activeEval.overallConclusion
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const activeDiffPart = parts.find((p) => p.index === diffPartIndex) ?? parts[0];
  const activeDiffComp =
    activeEval.partComparisons.find((c) => c.partIndex === activeDiffPart?.index) ??
    activeEval.partComparisons[0];

  const diffTargets = [
    ...(activeDiffComp?.coveredAnchors ?? []).map((phrase, idx) => ({
      id: `cov_${idx}`,
      phrase,
      meta: 'covered' as const,
    })),
    ...(activeDiffComp?.missedAnchors ?? []).map((phrase, idx) => ({
      id: `mis_${idx}`,
      phrase,
      meta: 'missed' as const,
    })),
  ];

  const diffPartParagraphs = (activeDiffPart?.content || '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <motion.main
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-[1280px] mx-auto px-6 lg:px-10 py-12 lg:py-16"
    >
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-8 border-b border-[#E2E8F0] dark:border-[#1E2C40] no-print">
        <div className="flex items-center gap-4 text-sm text-[#52657D] dark:text-[#94A3B8]">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center gap-1.5 hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Library</span>
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onBackToStudio(0)}
            className="hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] underline underline-offset-4 decoration-[#CBD5E1] dark:decoration-[#334155]"
          >
            {isArchived ? 'Read Article & Summaries' : 'Edit Summaries'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {evaluations.length > 1 && (
            <select
              aria-label="Select evaluation revision"
              value={selectedEvalIdx}
              onChange={(e) => setSelectedEvalIdx(Number(e.target.value))}
              className="px-3 py-2 rounded-lg bg-white dark:bg-[#131E2E] border border-[#CBD5E1] dark:border-[#243449] text-xs text-[#1D2D44] dark:text-[#F1F5F9] focus:outline-none focus:border-[#2563EB]"
            >
              {evaluations.map((ev, idx) => (
                <option key={ev.id} value={idx}>
                  Revision {evaluations.length - idx} ({ev.overallScore}/100 ·{' '}
                  {formatDateTime(ev.createdAt)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#52657D]" />
                <span>Dark</span>
              </>
            )}
          </button>

          {!isArchived && (
            <button
              type="button"
              disabled={evaluating}
              onClick={() => void onReEvaluate()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {evaluating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{evaluating ? 'Re-evaluating…' : 'Re-run Comparison'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          {!isArchived ? (
            confirmArchive ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#131E2E] border border-[#1D2D44] dark:border-[#93C5FD] text-xs">
                <span className="text-[#52657D] dark:text-[#94A3B8]">Lock permanently?</span>
                <button
                  type="button"
                  disabled={archiving}
                  onClick={async () => {
                    await onArchiveProject();
                    setConfirmArchive(false);
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#111E32] dark:bg-[#93C5FD] text-white dark:text-[#0F2942] font-semibold disabled:opacity-50"
                >
                  {archiving ? 'Archiving…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmArchive(false)}
                  className="text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmArchive(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-xs font-medium text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Archive</span>
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#52657D] dark:text-[#94A3B8] px-3 py-2 rounded-lg bg-[#EDF2F7] dark:bg-[#0F1826]">
              <Lock className="w-3.5 h-3.5" />
              <span>Archived Record</span>
            </span>
          )}
        </div>
      </div>

      {evaluationError && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 p-4 rounded-xl bg-white dark:bg-[#131E2E] border border-[#B45309]/40 text-sm text-[#B45309] dark:text-[#FBBF24]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{evaluationError}</span>
        </div>
      )}

      {/* Floating Score Ring + Radar Hero Card */}
      <section className="mt-8 rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-sm p-8 sm:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6">
            <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-3">
              <span>Comprehension Dossier</span>
              <span aria-hidden="true" className="mx-2 text-[#CBD5E1] dark:text-[#334155]">
                ·
              </span>
              <span className="text-[#64748B] dark:text-[#94A3B8]">
                Compared Against Full {parts.length}-Part Article
              </span>
              <span aria-hidden="true" className="mx-2 text-[#CBD5E1] dark:text-[#334155]">
                ·
              </span>
              <span className="tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                {formatDateTime(activeEval.createdAt)}
              </span>
            </p>
            <h1 className="text-3xl sm:text-4xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-tight mb-2">
              {project.title}
            </h1>
            <p className="text-base italic text-[#64748B] dark:text-[#94A3B8] mb-5">
              By {project.author}
            </p>
            <p className="text-lg text-[#2B3D54] dark:text-[#E2E8F0] leading-relaxed max-w-xl">
              {activeEval.headlineVerdict}
            </p>
          </div>

          <div className="lg:col-span-6 flex flex-col sm:flex-row items-center justify-around gap-8 pt-8 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[#EFF4FA] dark:border-[#1E2C40] lg:pl-8">
            <ScoreRingGauge
              score={activeEval.overallScore}
              label={activeEval.comprehensionLevel}
              size={148}
            />
            <ComprehensionRadarChart data={radarData} size={238} />
          </div>
        </div>
      </section>

      {/* Mode Switcher */}
      <div className="py-6 border-b border-[#E2E8F0] dark:border-[#1E2C40] flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="inline-flex p-1 rounded-xl bg-[#EDF2F7] dark:bg-[#0F1826] border border-[#E2E8F0] dark:border-[#1E2C40]">
          {(
            [
              { id: 'verdict', label: 'Editorial Verdict & Audit', icon: FileText },
              { id: 'diff', label: 'Side-by-Side Article Diff', icon: Columns2 },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = dossierMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setDossierMode(mode.id)}
                className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#1D2D44] dark:text-[#F1F5F9]'
                    : 'text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dossier-mode-pill"
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#1B314D] shadow-2xs"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{mode.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          {dossierMode === 'diff'
            ? 'Inspect captured vs. missed passages directly inside the original prose.'
            : 'Full synthesis verdict, rubric scores, and section-by-section feedback.'}
        </p>
      </div>

      <AnimatePresence mode="wait">
        {dossierMode === 'diff' ? (
          <motion.section
            key="diff-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24 }}
            className="py-10 space-y-8"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {parts.map((part) => {
                  const comp = activeEval.partComparisons.find((c) => c.partIndex === part.index);
                  const active = activeDiffPart?.index === part.index;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => setDiffPartIndex(part.index)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#93C5FD] dark:border-[#3B82F6] bg-[#EBF3FE] dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] font-semibold'
                          : 'border-[#E2E8F0] dark:border-[#243449] bg-white dark:bg-[#131E2E] text-[#52657D] dark:text-[#94A3B8] hover:border-[#94A3B8]'
                      }`}
                    >
                      <span className="tabular-nums">Part {String(part.index).padStart(2, '0')}</span>
                      {comp && <span className="opacity-80">· {comp.alignment}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-5 text-xs shrink-0">
                <span className="inline-flex items-center gap-1.5 text-[#157A56] dark:text-[#34D399]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="folio-diff-covered px-1.5">Captured passage</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#B45309] dark:text-[#FBBF24]">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span className="folio-diff-missed px-1.5">Missed nuance</span>
                </span>
              </div>
            </div>

            {activeDiffPart && activeDiffComp && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <article className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-8 sm:p-10">
                  <div className="pb-5 mb-6 border-b border-[#EFF4FA] dark:border-[#1E2C40] flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mb-1">
                        Original Article · Part {String(activeDiffPart.index).padStart(2, '0')}
                      </p>
                      <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
                        {activeDiffPart.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => onBackToStudio(activeDiffPart.index - 1)}
                      className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 whitespace-nowrap"
                    >
                      Open in Studio
                    </button>
                  </div>

                  <div className="space-y-5 text-[17px] leading-[1.88] text-[#2B3D54] dark:text-[#E2E8F0] max-w-[65ch]">
                    {diffPartParagraphs.map((para, pIdx) => {
                      const spans = segmentParagraphWithHighlights(para, diffTargets);
                      return (
                        <p key={pIdx}>
                          {spans.map((span, sIdx) =>
                            span.match ? (
                              <mark
                                key={sIdx}
                                title={
                                  span.match.meta === 'covered'
                                    ? 'Captured in your summary'
                                    : 'Missed nuance from this passage'
                                }
                                className={
                                  span.match.meta === 'covered'
                                    ? 'folio-diff-covered text-inherit'
                                    : 'folio-diff-missed text-inherit'
                                }
                              >
                                {span.text}
                              </mark>
                            ) : (
                              <span key={sIdx}>{span.text}</span>
                            )
                          )}
                        </p>
                      );
                    })}
                  </div>
                </article>

                <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
                  <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-7 space-y-6">
                    <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#EFF4FA] dark:border-[#1E2C40]">
                      <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                        Part {activeDiffPart.index} Comparison
                      </p>
                      <AlignmentIndicator alignment={activeDiffComp.alignment} />
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-2">
                        Your Written Summary
                      </p>
                      <p className="text-sm leading-[1.8] text-[#1D2D44] dark:text-[#F1F5F9] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4">
                        {activeDiffPart.summary.trim() || 'No summary written for this part.'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-2">
                        Model Core Synthesis
                      </p>
                      <p className="text-sm leading-[1.8] text-[#52657D] dark:text-[#94A3B8] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4">
                        {activeDiffComp.idealSummary}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                        Editorial Commentary
                      </p>
                      <p className="text-sm leading-relaxed text-[#2B3D54] dark:text-[#E2E8F0]">
                        {activeDiffComp.feedback}
                      </p>
                    </div>

                    {((activeDiffComp.coveredAnchors?.length ?? 0) > 0 ||
                      (activeDiffComp.missedAnchors?.length ?? 0) > 0) && (
                      <div className="pt-4 border-t border-[#EFF4FA] dark:border-[#1E2C40] space-y-4">
                        {(activeDiffComp.coveredAnchors?.length ?? 0) > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] mb-2">
                              Passages You Captured
                            </p>
                            <ul className="space-y-1.5 text-xs italic text-[#52657D] dark:text-[#94A3B8]">
                              {activeDiffComp.coveredAnchors?.map((a, i) => (
                                <li key={i}>“{a}”</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {(activeDiffComp.missedAnchors?.length ?? 0) > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24] mb-2">
                              Passages Worth Revisiting
                            </p>
                            <ul className="space-y-1.5 text-xs italic text-[#52657D] dark:text-[#94A3B8]">
                              {activeDiffComp.missedAnchors?.map((a, i) => (
                                <li key={i}>“{a}”</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}
          </motion.section>
        ) : (
          <motion.div
            key="verdict-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24 }}
          >
            {/* Editorial Conclusion Essay */}
            <section className="py-12 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                <div className="lg:col-span-4">
                  <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-2">
                    01. Editorial Verdict
                  </p>
                  <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-snug">
                    How you understood the full article
                  </h2>
                </div>
                <div className="lg:col-span-8 max-w-[66ch] space-y-5 text-[17px] leading-[1.85] text-[#2B3D54] dark:text-[#E2E8F0]">
                  {conclusionParagraphs.map((para, idx) => (
                    <p key={idx} className={idx === 0 ? 'editorial-drop-cap' : undefined}>
                      {para}
                    </p>
                  ))}
                </div>
              </div>
            </section>

            {/* Four Comprehension Dimensions */}
            <section className="py-12 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
              <div className="mb-8">
                <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-2">
                  02. Rubric Dimensions
                </p>
                <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
                  Where your reading comprehension stood out
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {radarData.map((dim) => (
                  <div
                    key={dim.label}
                    className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-6"
                  >
                    <div className="flex items-baseline justify-between gap-4 mb-3">
                      <h3 className="text-base font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                        {dim.label}
                      </h3>
                      <span className="text-lg font-semibold text-[#157A56] dark:text-[#34D399] tabular-nums">
                        {dim.score} / 100
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E6ECF4] dark:bg-[#1E2C40] w-full mb-4 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(0, dim.score))}%` }}
                        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                        className="h-full rounded-full bg-[#2FA98B] dark:bg-[#34D399]"
                      />
                    </div>
                    <p className="text-sm leading-relaxed text-[#52657D] dark:text-[#94A3B8]">
                      {dim.note}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Strengths & Missed Concepts */}
            <section className="py-12 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
                <div>
                  <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-2">
                    03. Captured Accurately
                  </p>
                  <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-6">
                    What you grasped well
                  </h2>
                  {activeEval.strengths.length === 0 ? (
                    <p className="text-sm italic text-[#64748B] dark:text-[#94A3B8]">
                      No specific highlights recorded.
                    </p>
                  ) : (
                    <ul className="space-y-4">
                      {activeEval.strengths.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 text-base leading-[1.7] text-[#2B3D54] dark:text-[#E2E8F0]"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#157A56] dark:text-[#34D399] shrink-0 mt-1.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="text-xs text-[#B45309] dark:text-[#FBBF24] font-medium mb-2">
                    04. Blind Spots & Omissions
                  </p>
                  <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-6">
                    Nuances missed from the full text
                  </h2>
                  {activeEval.missedConcepts.length === 0 ? (
                    <p className="text-base leading-relaxed text-[#157A56] dark:text-[#34D399]">
                      You covered every major structural argument in the article without significant
                      omissions.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {activeEval.missedConcepts.map((missed, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-5 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-4 mb-2">
                            <h3 className="text-base font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                              {missed.concept}
                            </h3>
                            <button
                              type="button"
                              onClick={() => {
                                setDiffPartIndex(missed.partIndex);
                                setDossierMode('diff');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 whitespace-nowrap shrink-0 no-print"
                            >
                              Diff Part {missed.partIndex}
                            </button>
                          </div>
                          <p className="text-sm leading-relaxed text-[#52657D] dark:text-[#94A3B8]">
                            {missed.whyItMatters}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Clarifications / Misconceptions */}
            <section className="py-12 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium mb-2">
                05. Precision Check
              </p>
              <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-6">
                Clarifications & potential misreadings
              </h2>

              {activeEval.misconceptions.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-6 flex items-center gap-3 text-base text-[#157A56] dark:text-[#34D399] shadow-2xs">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    No factual misreadings detected—your summaries stayed faithful to the author’s
                    claims.
                  </span>
                </div>
              ) : (
                <div className="space-y-5">
                  {activeEval.misconceptions.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-6 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-4 mb-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Clarification on Part {item.partIndex}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onBackToStudio(Math.max(0, item.partIndex - 1))}
                          className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 no-print"
                        >
                          Open Part {item.partIndex}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                            What Your Summary Suggested
                          </p>
                          <p className="text-sm leading-relaxed text-[#1D2D44] dark:text-[#F1F5F9]">
                            {item.userClaim}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                            What the Full Article Argues
                          </p>
                          <p className="text-sm leading-relaxed text-[#52657D] dark:text-[#94A3B8]">
                            {item.articleReality}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Part-by-Part Comparison */}
            <section className="py-12 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
                <div>
                  <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-2">
                    06. Section-by-Section Audit
                  </p>
                  <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
                    Your summaries alongside the core article synthesis
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDossierMode('diff');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 no-print"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>Open Side-by-Side Article Diff</span>
                </button>
              </div>

              <div className="space-y-6">
                {activeEval.partComparisons.map((comp) => {
                  const matchingPart = parts.find((p) => p.index === comp.partIndex);
                  return (
                    <article
                      key={comp.partIndex}
                      className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-7"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-5 border-b border-[#EFF4FA] dark:border-[#1E2C40]">
                        <div>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mb-1">
                            Part {String(comp.partIndex).padStart(2, '0')}
                          </p>
                          <h3 className="text-lg font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                            {comp.partTitle}
                          </h3>
                        </div>

                        <div className="flex items-center gap-4">
                          <AlignmentIndicator alignment={comp.alignment} />
                          <button
                            type="button"
                            onClick={() => {
                              setDiffPartIndex(comp.partIndex);
                              setDossierMode('diff');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 no-print"
                          >
                            Compare in full text
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-5">
                        <div>
                          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-2">
                            Your Summary
                          </p>
                          <p className="text-sm leading-[1.8] text-[#1D2D44] dark:text-[#F1F5F9] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4">
                            {matchingPart?.summary?.trim() || 'No summary written for this part.'}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-2">
                            Core Synthesis of Part {comp.partIndex}
                          </p>
                          <p className="text-sm leading-[1.8] text-[#52657D] dark:text-[#94A3B8] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4">
                            {comp.idealSummary}
                          </p>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-[#EFF4FA] dark:border-[#1E2C40]">
                        <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
                          Editorial Feedback
                        </p>
                        <p className="text-sm leading-relaxed text-[#2B3D54] dark:text-[#E2E8F0]">
                          {comp.feedback}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Recommendations for Next Reading */}
            <section className="py-12">
              <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium mb-2">
                07. Next Study Practice
              </p>
              <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-6">
                Recommendations for your next article
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {activeEval.recommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-2xs p-6"
                  >
                    <p className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] tabular-nums mb-2">
                      0{idx + 1}.
                    </p>
                    <p className="text-sm leading-[1.75] text-[#2B3D54] dark:text-[#E2E8F0]">
                      {rec}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.main>
  );
}
