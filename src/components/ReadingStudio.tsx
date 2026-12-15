import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Highlighter,
  Loader2,
  Lock,
  MessageSquarePlus,
  Moon,
  Save,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { countWords } from '../services/projectService';
import type {
  AnnotationKind,
  HighlightTint,
  ReadingAnnotation,
  ReadingPart,
  ReadingProject,
  ThemeMode,
  VocabularyDefinition,
} from '../types';
import { SCHEMA_LIMITS } from '../types';
import { segmentParagraphWithHighlights } from '../utils/highlightText';
import { FocusTimer } from './FocusTimer';

interface ReadingStudioProps {
  project: ReadingProject;
  parts: ReadingPart[];
  annotations: ReadingAnnotation[];
  theme: ThemeMode;
  initialPartIndex?: number;
  hasEvaluation: boolean;
  evaluating: boolean;
  evaluationError: string | null;
  onToggleTheme: () => void;
  onBackToLibrary: () => void;
  onSaveSummary: (partId: string, summary: string) => Promise<void>;
  onAddAnnotation: (params: {
    partId: string;
    partIndex: number;
    kind: AnnotationKind;
    quote: string;
    note: string;
    tint: HighlightTint;
  }) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onCommitFocusMinutes: (minutesToAdd: number) => void;
  onRunEvaluation: () => Promise<void>;
  onOpenEvaluation: () => void;
}

type TypeScale = 'standard' | 'large' | 'generous';
type MarginTab = 'summary' | 'notes';

interface SelectionState {
  text: string;
  contextSentence: string;
  top: number;
  left: number;
}

const TYPE_SCALE_CLASSES: Record<TypeScale, string> = {
  standard: 'text-[17px] leading-[1.85]',
  large: 'text-[19px] leading-[1.9]',
  generous: 'text-[21px] leading-[1.92]',
};

const TINT_CLASS_MAP: Record<HighlightTint, string> = {
  gold: 'folio-hl-gold',
  sage: 'folio-hl-sage',
  lapis: 'folio-hl-lapis',
};

export function ReadingStudio({
  project,
  parts,
  annotations,
  theme,
  initialPartIndex = 0,
  hasEvaluation,
  evaluating,
  evaluationError,
  onToggleTheme,
  onBackToLibrary,
  onSaveSummary,
  onAddAnnotation,
  onDeleteAnnotation,
  onCommitFocusMinutes,
  onRunEvaluation,
  onOpenEvaluation,
}: ReadingStudioProps) {
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.min(Math.max(0, initialPartIndex), Math.max(0, parts.length - 1))
  );
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    parts.forEach((p) => {
      initial[p.id] = p.summary;
    });
    return initial;
  });
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [typeScale, setTypeScale] = useState<TypeScale>('large');
  const [marginTab, setMarginTab] = useState<MarginTab>('summary');
  const [showPrompt, setShowPrompt] = useState(true);
  const [showFullArticle, setShowFullArticle] = useState(false);

  // Selection popover, margin note composer & contextual vocabulary lookup
  const proseContainerRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [noteComposerQuote, setNoteComposerQuote] = useState<string | null>(null);
  const [noteComposerText, setNoteComposerText] = useState('');
  const [noteComposerTint, setNoteComposerTint] = useState<HighlightTint>('gold');
  const [savingAnnotation, setSavingAnnotation] = useState(false);
  const [annotationError, setAnnotationError] = useState<string | null>(null);

  const [vocabLoading, setVocabLoading] = useState(false);
  const [vocabResult, setVocabResult] = useState<VocabularyDefinition | null>(null);
  const [vocabError, setVocabError] = useState<string | null>(null);
  const [vocabSaved, setVocabSaved] = useState(false);

  const debounceRef = useRef<number | null>(null);
  const lastSavedMapRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const nextSaved: Record<string, string> = {};
    parts.forEach((p) => {
      nextSaved[p.id] = p.summary;
    });
    lastSavedMapRef.current = nextSaved;
    setDrafts((prev) => {
      const merged = { ...prev };
      parts.forEach((p) => {
        if (merged[p.id] === undefined) {
          merged[p.id] = p.summary;
        }
      });
      return merged;
    });
  }, [parts]);

  useEffect(() => {
    if (initialPartIndex >= 0 && initialPartIndex < parts.length) {
      setActiveIdx(initialPartIndex);
    }
  }, [initialPartIndex, parts.length]);

  const activePart = parts[activeIdx];
  const isArchived = project.status === 'archived';
  const currentDraft = activePart ? (drafts[activePart.id] ?? '') : '';
  const currentWordCount = useMemo(() => countWords(currentDraft), [currentDraft]);

  const partAnnotations = useMemo(() => {
    if (!activePart) return [];
    return annotations.filter((a) => a.partId === activePart.id);
  }, [annotations, activePart]);

  const highlightTargets = useMemo(() => {
    return partAnnotations.map((a) => ({
      id: a.id,
      phrase: a.quote,
      meta: a,
    }));
  }, [partAnnotations]);

  const summarizedPartsCount = useMemo(() => {
    return parts.filter((p) => (drafts[p.id] ?? p.summary).trim().length > 0).length;
  }, [parts, drafts]);

  const missingPartIndices = useMemo(() => {
    return parts
      .filter((p) => (drafts[p.id] ?? p.summary).trim().length === 0)
      .map((p) => p.index);
  }, [parts, drafts]);

  const progressPct =
    parts.length > 0 ? Math.round((summarizedPartsCount / parts.length) * 100) : 0;

  const persistPart = async (partId: string, textToSave: string) => {
    if (isArchived) return;
    const normalized = textToSave.slice(0, SCHEMA_LIMITS.SUMMARY_MAX);
    if (lastSavedMapRef.current[partId] === normalized) {
      setSaveState('saved');
      return;
    }
    setSaveState('saving');
    setSaveError(null);
    try {
      await onSaveSummary(partId, normalized);
      lastSavedMapRef.current[partId] = normalized;
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setSaveError(err instanceof Error ? err.message : 'Could not save summary.');
    }
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const handleDraftChange = (partId: string, value: string) => {
    if (isArchived) return;
    const clipped = value.slice(0, SCHEMA_LIMITS.SUMMARY_MAX);
    setDrafts((prev) => ({ ...prev, [partId]: clipped }));
    setSaveState('dirty');
    setSaveError(null);

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      void persistPart(partId, clipped);
    }, 1500);
  };

  const flushCurrentDraft = async () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (activePart && !isArchived) {
      await persistPart(activePart.id, drafts[activePart.id] ?? '');
    }
  };

  const handleSwitchPart = async (targetIdx: number) => {
    if (targetIdx === activeIdx || targetIdx < 0 || targetIdx >= parts.length) return;
    await flushCurrentDraft();
    setSelection(null);
    setVocabResult(null);
    setVocabError(null);
    setNoteComposerQuote(null);
    setActiveIdx(targetIdx);
    setSaveState('idle');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTextMouseUp = () => {
    const sel = window.getSelection();
    const container = proseContainerRef.current;
    if (!sel || sel.isCollapsed || !container) {
      setSelection(null);
      return;
    }

    const rawText = sel.toString().trim().replace(/\s+/g, ' ');
    if (rawText.length < 2 || rawText.length > 600) {
      setSelection(null);
      return;
    }

    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) {
      setSelection(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const top = Math.max(0, rect.top - containerRect.top - 52);
    const left = Math.min(
      Math.max(12, rect.left - containerRect.left + rect.width / 2),
      containerRect.width - 12
    );

    const parentBlock =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as HTMLElement).closest('p')
        : range.commonAncestorContainer.parentElement?.closest('p');
    const contextSentence = (parentBlock?.textContent || rawText).trim().slice(0, 800);

    setSelection({ text: rawText, contextSentence, top, left });
  };

  const clearBrowserSelection = () => {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleQuickHighlight = async (tint: HighlightTint) => {
    if (!activePart || !selection || isArchived) return;
    setSavingAnnotation(true);
    setAnnotationError(null);
    try {
      await onAddAnnotation({
        partId: activePart.id,
        partIndex: activePart.index,
        kind: 'highlight',
        quote: selection.text,
        note: '',
        tint,
      });
      clearBrowserSelection();
    } catch (err) {
      setAnnotationError(err instanceof Error ? err.message : 'Could not save highlight.');
    } finally {
      setSavingAnnotation(false);
    }
  };

  const handleOpenNoteComposer = () => {
    if (!selection || isArchived) return;
    setNoteComposerQuote(selection.text);
    setNoteComposerText('');
    setNoteComposerTint('lapis');
    setMarginTab('notes');
    clearBrowserSelection();
  };

  const handleSaveMarginNote = async () => {
    if (!activePart || !noteComposerQuote || isArchived) return;
    setSavingAnnotation(true);
    setAnnotationError(null);
    try {
      await onAddAnnotation({
        partId: activePart.id,
        partIndex: activePart.index,
        kind: noteComposerText.trim() ? 'note' : 'highlight',
        quote: noteComposerQuote,
        note: noteComposerText.trim(),
        tint: noteComposerTint,
      });
      setNoteComposerQuote(null);
      setNoteComposerText('');
    } catch (err) {
      setAnnotationError(err instanceof Error ? err.message : 'Could not save margin note.');
    } finally {
      setSavingAnnotation(false);
    }
  };

  const handleLookupVocabulary = async () => {
    if (!selection) return;
    const selectedWord = selection.text.slice(0, 100);
    const contextSentence = selection.contextSentence;
    clearBrowserSelection();

    setVocabLoading(true);
    setVocabError(null);
    setVocabResult(null);
    setVocabSaved(false);

    try {
      const response = await fetch('/api/articles/define', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: selectedWord,
          contextSentence,
          articleTitle: project.title,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Could not look up that term.');
      }
      setVocabResult(data as VocabularyDefinition);
    } catch (err) {
      setVocabError(err instanceof Error ? err.message : 'Vocabulary lookup failed.');
    } finally {
      setVocabLoading(false);
    }
  };

  const handleSaveVocabToNotes = async () => {
    if (!activePart || !vocabResult || isArchived) return;
    setSavingAnnotation(true);
    setAnnotationError(null);
    try {
      const formattedNote = `${vocabResult.partOfSpeech}${
        vocabResult.phonetic ? ` (${vocabResult.phonetic})` : ''
      } — ${vocabResult.definition} ${vocabResult.contextualNuance}`.trim();

      await onAddAnnotation({
        partId: activePart.id,
        partIndex: activePart.index,
        kind: 'vocab',
        quote: vocabResult.word,
        note: formattedNote,
        tint: 'sage',
      });
      setVocabSaved(true);
    } catch (err) {
      setAnnotationError(err instanceof Error ? err.message : 'Could not save definition.');
    } finally {
      setSavingAnnotation(false);
    }
  };

  const handleTriggerEvaluation = async () => {
    await flushCurrentDraft();
    await onRunEvaluation();
  };

  if (!activePart) {
    return (
      <main className="max-w-3xl mx-auto px-6 py-16 text-center">
        <p className="text-base text-[#575652] dark:text-[#B5B0A6]">
          This project has no readable parts.
        </p>
        <button
          type="button"
          onClick={onBackToLibrary}
          className="mt-4 text-sm font-medium text-[#1E3A8A] dark:text-[#60A5FA] underline underline-offset-4"
        >
          Return to Library
        </button>
      </main>
    );
  }

  const paragraphs = activePart.content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const allPartsSummarized = missingPartIndices.length === 0;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] dark:bg-[#0C1422] transition-colors duration-200">
      {/* Animated Progress Line */}
      <div className="h-1 bg-[#E6ECF4] dark:bg-[#1E2C40] w-full overflow-hidden">
        <motion.div
          className="h-full bg-[#2FA98B] dark:bg-[#34D399]"
          initial={false}
          animate={{ width: `${progressPct}%` }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>

      {/* Studio Sub-Header, Focus Timer & Chapter Rail */}
      <div className="bg-white dark:bg-[#131E2E] border-b border-[#E2E8F0] dark:border-[#1E2C40] transition-colors">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-10 py-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
            <div className="min-w-0">
              <div className="flex items-center gap-3 text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">
                <button
                  type="button"
                  onClick={async () => {
                    await flushCurrentDraft();
                    onBackToLibrary();
                  }}
                  className="inline-flex items-center gap-1.5 text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Library</span>
                </button>
                <span aria-hidden="true">·</span>
                <span className="truncate">{project.topic}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums whitespace-nowrap text-[#157A56] dark:text-[#34D399] font-medium">
                  {summarizedPartsCount} of {parts.length} summarized
                </span>
              </div>
              <h1 className="text-xl lg:text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] truncate">
                {project.title}
                <span className="text-base italic font-normal text-[#64748B] dark:text-[#94A3B8] ml-3">
                  by {project.author}
                </span>
              </h1>
            </div>

            {/* Workspace Toolbar Controls */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <FocusTimer
                projectFocusMinutes={project.focusMinutes}
                disabled={isArchived}
                onCommitMinutes={onCommitFocusMinutes}
              />

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={
                  theme === 'dark' ? 'Switch to light paper theme' : 'Switch to dark reading theme'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-[#F8FAFC] dark:bg-[#0F1826] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#475569] transition-colors whitespace-nowrap"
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

              <button
                type="button"
                onClick={() => setShowFullArticle(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#243449] bg-[#F8FAFC] dark:bg-[#0F1826] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#475569] transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#52657D] dark:text-[#94A3B8]" />
                <span>Full Text</span>
              </button>

              {hasEvaluation && (
                <button
                  type="button"
                  onClick={async () => {
                    await flushCurrentDraft();
                    onOpenEvaluation();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#157A56] dark:bg-[#059669] text-white text-xs font-semibold hover:bg-[#116446] transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Conclusion</span>
                </button>
              )}
            </div>
          </div>

          {/* Chapter Navigation Rail */}
          <div
            role="tablist"
            aria-label="Article parts"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {parts.map((part, idx) => {
              const isSelected = idx === activeIdx;
              const isDone = (drafts[part.id] ?? part.summary).trim().length > 0;
              return (
                <button
                  key={part.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => void handleSwitchPart(idx)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'border-[#93C5FD] dark:border-[#3B82F6] bg-[#EBF3FE] dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] font-semibold'
                      : isDone
                        ? 'border-[#DCE4EE] dark:border-[#243449] bg-[#F8FAFC] dark:bg-[#0F1826] text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8]'
                        : 'border-[#E2E8F0] dark:border-[#1E2C40] bg-white dark:bg-[#131E2E] text-[#52657D] dark:text-[#94A3B8] hover:border-[#94A3B8]'
                  }`}
                >
                  <span className="tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {String(part.index).padStart(2, '0')}
                  </span>
                  <span className="max-w-[155px] truncate">{part.title}</span>
                  {isDone && (
                    <Check className="w-3.5 h-3.5 shrink-0 text-[#157A56] dark:text-[#34D399]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split Editorial Workspace */}
      <main className="max-w-[1280px] mx-auto px-6 lg:px-10 py-10 lg:py-12">
        {isArchived && (
          <div className="mb-8 p-4 rounded-xl bg-white dark:bg-[#131E2E] border border-[#CBD5E1] dark:border-[#243449] flex items-center gap-3 text-sm text-[#52657D] dark:text-[#94A3B8] shadow-2xs">
            <Lock className="w-4 h-4 text-[#1D2D44] dark:text-[#F1F5F9] shrink-0" />
            <span>
              This reading project is archived as a permanent record. Your highlights, summaries,
              and conclusion remain preserved in read-only mode.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column: Floating Calm Lora Article Canvas */}
          <article className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-[0_14px_40px_-14px_rgba(15,23,42,0.08)] px-8 py-10 sm:px-12 sm:py-12 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-[#EFF4FA] dark:border-[#1E2C40]">
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                <span>
                  Part {String(activePart.index).padStart(2, '0')} of{' '}
                  {String(parts.length).padStart(2, '0')}
                </span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span>{activePart.readingMinutes} min read</span>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span className="italic">Select text to highlight, note, or define</span>
              </p>

              <div
                aria-label="Reading text size"
                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#0F1826]"
              >
                {(
                  [
                    { id: 'standard', label: 'A−' },
                    { id: 'large', label: 'A' },
                    { id: 'generous', label: 'A+' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setTypeScale(s.id)}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                      typeScale === s.id
                        ? 'bg-white dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] font-semibold shadow-2xs'
                        : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activePart.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              >
                <header className="mb-9 max-w-[66ch]">
                  <h2 className="text-2xl sm:text-3xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-snug mb-2.5">
                    {activePart.title}
                  </h2>
                  {activePart.subtitle && (
                    <p className="text-base italic text-[#52657D] dark:text-[#94A3B8] leading-relaxed">
                      {activePart.subtitle}
                    </p>
                  )}
                </header>

                {/* Prose Container with Floating Selection Toolbar */}
                <div
                  ref={proseContainerRef}
                  onMouseUp={handleTextMouseUp}
                  className="relative"
                >
                  <AnimatePresence>
                    {selection && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        style={{
                          top: `${selection.top}px`,
                          left: `${selection.left}px`,
                          transform: 'translateX(-50%)',
                        }}
                        onMouseDown={(e) => e.preventDefault()}
                        className="absolute z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#111E32] dark:bg-[#F1F5F9] text-white dark:text-[#0F2942] shadow-xl border border-[#243856] dark:border-[#CBD5E1]"
                      >
                        {!isArchived && (
                          <>
                            <span className="text-[11px] opacity-70 pl-1 pr-0.5 hidden sm:inline">
                              Tint
                            </span>
                            {(
                              [
                                { id: 'gold', label: 'Gold highlight', dot: 'bg-[#EAB308]' },
                                { id: 'sage', label: 'Sage highlight', dot: 'bg-[#2FA98B]' },
                                { id: 'lapis', label: 'Sky highlight', dot: 'bg-[#60A5FA]' },
                              ] as const
                            ).map((swatch) => (
                              <button
                                key={swatch.id}
                                type="button"
                                disabled={savingAnnotation}
                                onClick={() => void handleQuickHighlight(swatch.id)}
                                aria-label={swatch.label}
                                className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-white/15 dark:hover:bg-black/10 transition-colors"
                              >
                                <span className={`w-3 h-3 rounded-xs block ${swatch.dot}`} />
                              </button>
                            ))}

                            <span className="w-px h-4 bg-white/20 dark:bg-black/15 mx-0.5" />

                            <button
                              type="button"
                              onClick={handleOpenNoteComposer}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium hover:bg-white/15 dark:hover:bg-black/10 transition-colors whitespace-nowrap"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" />
                              <span>Note</span>
                            </button>

                            <span className="w-px h-4 bg-white/20 dark:bg-black/15 mx-0.5" />
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleLookupVocabulary()}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium hover:bg-white/15 dark:hover:bg-black/10 transition-colors whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Define</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div
                    className={`max-w-[66ch] space-y-6 text-[#2B3D54] dark:text-[#E2E8F0] ${TYPE_SCALE_CLASSES[typeScale]}`}
                  >
                    {paragraphs.map((para, pIdx) => {
                      const spans = segmentParagraphWithHighlights(para, highlightTargets);
                      return (
                        <p key={pIdx} className={pIdx === 0 ? 'editorial-drop-cap' : undefined}>
                          {spans.map((span, sIdx) =>
                            span.match ? (
                              <mark
                                key={sIdx}
                                onClick={() => setMarginTab('notes')}
                                title={
                                  span.match.meta.note
                                    ? `Note: ${span.match.meta.note}`
                                    : 'Saved highlight — click to view in margin notes'
                                }
                                className={`${TINT_CLASS_MAP[span.match.meta.tint]} text-inherit cursor-pointer`}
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
                </div>

                {/* Contextual Vocabulary Lookup Card */}
                <AnimatePresence>
                  {(vocabLoading || vocabResult || vocabError) && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.22 }}
                      className="mt-10 p-6 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#DCE4EE] dark:border-[#243449] max-w-[66ch]"
                    >
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div className="flex items-center gap-2 text-xs text-[#157A56] dark:text-[#34D399] font-semibold">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Contextual Vocabulary Lookup</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setVocabResult(null);
                            setVocabError(null);
                          }}
                          aria-label="Close definition"
                          className="p-1 text-[#64748B] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {vocabLoading ? (
                        <div className="flex items-center gap-2.5 text-sm text-[#52657D] dark:text-[#94A3B8] py-2">
                          <Loader2 className="w-4 h-4 animate-spin text-[#157A56] dark:text-[#34D399]" />
                          <span>Analyzing word meaning in this passage…</span>
                        </div>
                      ) : vocabError ? (
                        <p className="text-sm text-[#B45309] dark:text-[#FBBF24]">{vocabError}</p>
                      ) : vocabResult ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-baseline gap-2.5">
                            <h3 className="text-xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                              {vocabResult.word}
                            </h3>
                            <span className="text-xs italic text-[#64748B] dark:text-[#94A3B8]">
                              {vocabResult.partOfSpeech}
                            </span>
                            {vocabResult.phonetic && (
                              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                                {vocabResult.phonetic}
                              </span>
                            )}
                          </div>
                          <p className="text-sm leading-relaxed text-[#1D2D44] dark:text-[#F1F5F9]">
                            {vocabResult.definition}
                          </p>
                          <p className="text-sm italic leading-relaxed text-[#52657D] dark:text-[#94A3B8]">
                            In this passage: {vocabResult.contextualNuance}
                          </p>
                          {vocabResult.synonyms.length > 0 && (
                            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                              <span className="font-medium text-[#52657D] dark:text-[#CBD5E1]">
                                Related terms:{' '}
                              </span>
                              {vocabResult.synonyms.join(' · ')}
                            </p>
                          )}

                          {!isArchived && (
                            <div className="pt-2">
                              <button
                                type="button"
                                disabled={savingAnnotation || vocabSaved}
                                onClick={() => void handleSaveVocabToNotes()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EBF3FE] dark:bg-[#1B314D] text-xs font-semibold text-[#1D2D44] dark:text-[#F1F5F9] hover:bg-[#93C5FD] hover:text-[#0F2942] disabled:opacity-60 transition-colors"
                              >
                                {vocabSaved ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-[#157A56] dark:text-[#34D399]" />
                                    <span>Saved to Highlights & Notes</span>
                                  </>
                                ) : (
                                  <>
                                    <BookmarkPlus className="w-3.5 h-3.5" />
                                    <span>Save to Margin Notes</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            </AnimatePresence>

            {/* Bottom Part Navigation */}
            <div className="mt-14 pt-6 border-t border-[#EFF4FA] dark:border-[#1E2C40] flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={activeIdx === 0}
                onClick={() => void handleSwitchPart(activeIdx - 1)}
                className="inline-flex items-center gap-2 text-sm text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] disabled:opacity-35 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Previous Part</span>
              </button>

              <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                Section {activePart.index} / {parts.length}
              </span>

              <button
                type="button"
                disabled={activeIdx >= parts.length - 1}
                onClick={() => void handleSwitchPart(activeIdx + 1)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#157A56] dark:text-[#34D399] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] disabled:opacity-35 transition-colors whitespace-nowrap"
              >
                <span>Next Part</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Right Column: Sticky Floating Summary & Marginalia Desk */}
          <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
            <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-[0_14px_40px_-14px_rgba(15,23,42,0.08)] overflow-hidden transition-colors">
              {/* Animated 2-Tab Switcher */}
              <div className="flex bg-[#F8FAFC] dark:bg-[#0F1826] border-b border-[#E6ECF4] dark:border-[#1E2C40]">
                {(
                  [
                    { id: 'summary', label: `Part ${activePart.index} Summary` },
                    { id: 'notes', label: `Highlights & Notes (${partAnnotations.length})` },
                  ] as const
                ).map((tab) => {
                  const isActive = marginTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMarginTab(tab.id)}
                      className={`relative flex-1 py-4 px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'text-[#1D2D44] dark:text-[#F1F5F9]'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {isActive && (
                        <motion.span
                          layoutId="margin-tab-indicator"
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute left-4 right-4 bottom-0 h-[2px] rounded-full bg-[#157A56] dark:bg-[#34D399]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="p-7 sm:p-8">
                {marginTab === 'summary' ? (
                  <div>
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mb-1">
                          Active Synthesis · Part {activePart.index}
                        </p>
                        <h3 className="text-xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
                          Write Your Summary
                        </h3>
                      </div>

                      {!isArchived && (
                        <button
                          type="button"
                          onClick={() => void flushCurrentDraft()}
                          disabled={saveState === 'saving'}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] dark:border-[#243449] text-xs font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {saveState === 'saving' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save</span>
                        </button>
                      )}
                    </div>

                    {activePart.focusPrompt && (
                      <div className="mb-5 pb-4 border-b border-[#EFF4FA] dark:border-[#1E2C40]">
                        <button
                          type="button"
                          onClick={() => setShowPrompt((prev) => !prev)}
                          className="w-full flex items-center justify-between text-xs font-medium text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]"
                        >
                          <span>Guiding Focus Question</span>
                          {showPrompt ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {showPrompt && (
                          <p className="mt-2.5 text-sm italic leading-relaxed text-[#52657D] dark:text-[#94A3B8]">
                            {activePart.focusPrompt}
                          </p>
                        )}
                      </div>
                    )}

                    <label htmlFor="part-summary-input" className="sr-only">
                      Summary for Part {activePart.index}
                    </label>
                    <textarea
                      id="part-summary-input"
                      rows={9}
                      disabled={isArchived}
                      value={currentDraft}
                      onChange={(e) => handleDraftChange(activePart.id, e.target.value)}
                      onBlur={() => void flushCurrentDraft()}
                      placeholder="Distill the central claim, key reasoning, and turning points of this part in your own words…"
                      className="w-full p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#DCE4EE] dark:border-[#243449] text-base leading-[1.78] text-[#1D2D44] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:bg-white dark:focus:bg-[#131E2E] focus:border-[#2563EB] dark:focus:border-[#60A5FA] disabled:opacity-75 resize-y"
                    />

                    <div className="mt-3 flex items-center justify-between gap-4 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      <span className="tabular-nums">
                        {currentWordCount} {currentWordCount === 1 ? 'word' : 'words'}
                        {currentWordCount > 0 && currentWordCount < 15 && (
                          <span className="text-[#B45309] dark:text-[#FBBF24] ml-2">
                            · Try adding more detail
                          </span>
                        )}
                      </span>

                      <span>
                        {saveState === 'saving' && 'Saving to library…'}
                        {saveState === 'saved' && (
                          <span className="text-[#157A56] dark:text-[#34D399]">Saved to library</span>
                        )}
                        {saveState === 'dirty' && 'Unsaved changes…'}
                        {saveState === 'error' && (
                          <span className="text-[#B45309] dark:text-[#FBBF24]">Save failed</span>
                        )}
                      </span>
                    </div>

                    {saveError && (
                      <div
                        role="alert"
                        className="mt-4 p-3 rounded-lg bg-[#FEF3C7]/40 dark:bg-[#B45309]/15 border border-[#B45309]/35 text-xs text-[#B45309] dark:text-[#FBBF24]"
                      >
                        {saveError}
                      </div>
                    )}

                    <div className="mt-6 pt-5 border-t border-[#EFF4FA] dark:border-[#1E2C40] space-y-3">
                      {activeIdx < parts.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => void handleSwitchPart(activeIdx + 1)}
                          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold shadow-2xs transition-colors whitespace-nowrap"
                        >
                          <span>Save & Continue to Part {activePart.index + 1}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : null}

                      {!isArchived && (
                        <button
                          type="button"
                          disabled={evaluating || !allPartsSummarized}
                          onClick={() => void handleTriggerEvaluation()}
                          className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                            activeIdx === parts.length - 1
                              ? 'bg-[#157A56] hover:bg-[#116446] text-white disabled:bg-[#DCE4EE] dark:disabled:bg-[#1E2C40] disabled:text-[#64748B]'
                              : 'border border-[#157A56] dark:border-[#34D399] text-[#157A56] dark:text-[#34D399] hover:bg-[#157A56] hover:text-white dark:hover:bg-[#059669] dark:hover:text-white disabled:border-[#DCE4EE] dark:disabled:border-[#1E2C40] disabled:text-[#94A3B8] disabled:hover:bg-transparent'
                          }`}
                        >
                          {evaluating ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Comparing Summaries Against Full Article…</span>
                            </>
                          ) : (
                            <span>
                              {hasEvaluation
                                ? 'Re-compare All Summaries with Full Article'
                                : 'Compare Summaries & Write Conclusion'}
                            </span>
                          )}
                        </button>
                      )}

                      {!allPartsSummarized && !isArchived && (
                        <div className="pt-1 text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                          <span>
                            Complete summaries for all parts to unlock your full-article
                            conclusion. Missing:{' '}
                          </span>
                          {missingPartIndices.map((partNum, i) => (
                            <span key={partNum}>
                              <button
                                type="button"
                                onClick={() => void handleSwitchPart(partNum - 1)}
                                className="text-[#157A56] dark:text-[#34D399] font-medium underline underline-offset-2"
                              >
                                Part {partNum}
                              </button>
                              {i < missingPartIndices.length - 1 ? ', ' : '.'}
                            </span>
                          ))}
                        </div>
                      )}

                      {evaluationError && (
                        <div
                          role="alert"
                          className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FEF3C7]/40 dark:bg-[#B45309]/15 border border-[#B45309]/35 text-xs text-[#B45309] dark:text-[#FBBF24]"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{evaluationError}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Tab 2: Highlights, Margin Notes & Saved Vocabulary */
                  <div className="space-y-5">
                    {annotationError && (
                      <div
                        role="alert"
                        className="p-3 rounded-lg bg-[#FEF3C7]/40 dark:bg-[#B45309]/15 border border-[#B45309]/35 text-xs text-[#B45309] dark:text-[#FBBF24]"
                      >
                        {annotationError}
                      </div>
                    )}

                    {noteComposerQuote !== null && !isArchived && (
                      <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#93C5FD] dark:border-[#3B82F6]/60 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#157A56] dark:text-[#34D399]">
                            Attach Margin Note
                          </span>
                          <button
                            type="button"
                            onClick={() => setNoteComposerQuote(null)}
                            aria-label="Cancel margin note"
                            className="text-[#64748B] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-xs italic text-[#52657D] dark:text-[#94A3B8] line-clamp-3">
                          “{noteComposerQuote}”
                        </p>

                        <textarea
                          rows={3}
                          value={noteComposerText}
                          onChange={(e) => setNoteComposerText(e.target.value)}
                          placeholder="Write your reflection, question, or connection…"
                          className="w-full p-3 rounded-lg bg-white dark:bg-[#131E2E] border border-[#CBD5E1] dark:border-[#243449] text-sm text-[#1D2D44] dark:text-[#F1F5F9] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
                        />

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1.5">
                            {(
                              [
                                { id: 'gold', dot: 'bg-[#EAB308]' },
                                { id: 'sage', dot: 'bg-[#2FA98B]' },
                                { id: 'lapis', dot: 'bg-[#60A5FA]' },
                              ] as const
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setNoteComposerTint(t.id)}
                                aria-label={`Select ${t.id} tint`}
                                className={`w-6 h-6 rounded-md flex items-center justify-center border ${
                                  noteComposerTint === t.id
                                    ? 'border-[#1D2D44] dark:border-[#F1F5F9]'
                                    : 'border-transparent'
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-xs block ${t.dot}`} />
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            disabled={savingAnnotation}
                            onClick={() => void handleSaveMarginNote()}
                            className="px-4 py-1.5 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-xs font-semibold disabled:opacity-50"
                          >
                            {savingAnnotation ? 'Saving…' : 'Save Note'}
                          </button>
                        </div>
                      </div>
                    )}

                    {partAnnotations.length === 0 ? (
                      <div className="py-10 text-center space-y-2.5">
                        <Highlighter className="w-6 h-6 text-[#157A56] dark:text-[#34D399] mx-auto" />
                        <p className="text-sm font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                          No highlights on Part {activePart.index} yet
                        </p>
                        <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8] max-w-xs mx-auto">
                          Drag across any sentence or unfamiliar word in the article to highlight,
                          attach a margin note, or look up its contextual definition.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-4 max-h-[440px] overflow-y-auto pr-1">
                        {partAnnotations.map((ann) => (
                          <li
                            key={ann.id}
                            className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                              <span className="capitalize font-medium">
                                {ann.kind === 'vocab'
                                  ? 'Vocabulary Entry'
                                  : ann.kind === 'note'
                                    ? 'Margin Note'
                                    : 'Highlight'}
                              </span>
                              {!isArchived && (
                                <button
                                  type="button"
                                  onClick={() => void onDeleteAnnotation(ann.id)}
                                  aria-label="Delete annotation"
                                  className="text-[#94A3B8] hover:text-[#B45309] dark:hover:text-[#F87171] p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <p className="text-sm leading-relaxed text-[#1D2D44] dark:text-[#F1F5F9]">
                              <span className={TINT_CLASS_MAP[ann.tint]}>“{ann.quote}”</span>
                            </p>

                            {ann.note && (
                              <p className="text-xs leading-relaxed text-[#52657D] dark:text-[#94A3B8] pt-1">
                                {ann.note}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Quiet Part Checklist */}
            <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-6 shadow-2xs transition-colors">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mb-3">
                Study Progress
              </p>
              <ul className="divide-y divide-[#EFF4FA] dark:divide-[#1E2C40]">
                {parts.map((part, idx) => {
                  const text = (drafts[part.id] ?? part.summary).trim();
                  const wc = countWords(text);
                  const partNoteCount = annotations.filter((a) => a.partId === part.id).length;
                  return (
                    <li key={part.id} className="py-2.5 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => void handleSwitchPart(idx)}
                        className="w-full flex items-center justify-between gap-3 text-left group"
                      >
                        <span
                          className={`text-sm truncate ${
                            idx === activeIdx
                              ? 'font-semibold text-[#157A56] dark:text-[#34D399]'
                              : 'text-[#1D2D44] dark:text-[#F1F5F9] group-hover:text-[#157A56] dark:group-hover:text-[#34D399]'
                          }`}
                        >
                          <span className="tabular-nums mr-2 text-[#64748B] dark:text-[#94A3B8]">
                            {String(part.index).padStart(2, '0')}.
                          </span>
                          {part.title}
                        </span>
                        <span className="text-xs shrink-0 tabular-nums flex items-center gap-2.5">
                          {partNoteCount > 0 && (
                            <span className="text-[#64748B] dark:text-[#94A3B8]">
                              {partNoteCount}n
                            </span>
                          )}
                          {wc > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[#157A56] dark:text-[#34D399] font-medium">
                              <Check className="w-3.5 h-3.5" />
                              <span>{wc}w</span>
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">Pending</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        </div>
      </main>

      {/* Full Article Modal Drawer */}
      <AnimatePresence>
        {showFullArticle && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label="Full article text"
            className="fixed inset-0 z-50 bg-[#0C1422]/60 backdrop-blur-xs flex justify-end"
            onClick={() => setShowFullArticle(false)}
          >
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-3xl bg-[#F8FAFC] dark:bg-[#0C1422] h-full overflow-y-auto border-l border-[#E2E8F0] dark:border-[#1E2C40] p-8 sm:p-12"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 pb-6 mb-8 border-b border-[#E2E8F0] dark:border-[#1E2C40]">
                <div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">
                    Complete Article · {parts.length} Parts
                  </p>
                  <h2 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9]">
                    {project.title}
                  </h2>
                  <p className="text-sm italic text-[#64748B] dark:text-[#94A3B8] mt-1">
                    By {project.author}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFullArticle(false)}
                  aria-label="Close full article view"
                  className="p-2 rounded-lg text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-12 max-w-[65ch]">
                {parts.map((part) => (
                  <section key={part.id}>
                    <p className="text-xs text-[#157A56] dark:text-[#34D399] font-medium tabular-nums mb-1">
                      Part {String(part.index).padStart(2, '0')}
                    </p>
                    <h3 className="text-xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-4">
                      {part.title}
                    </h3>
                    <div className="space-y-5 text-[17px] leading-[1.85] text-[#2B3D54] dark:text-[#E2E8F0]">
                      {part.content
                        .split(/\n\s*\n/)
                        .map((p) => p.trim())
                        .filter(Boolean)
                        .map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}
                    </div>
                  </section>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

