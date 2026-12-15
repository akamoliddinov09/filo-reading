import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Columns2,
  Flame,
  Highlighter,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { CURATED_SAMPLES } from '../data/sampleArticles';
import type { ThemeMode } from '../types';
import { ComprehensionRadarChart } from './AnalyticsVisuals';

interface LandingViewProps {
  theme: ThemeMode;
  signingIn: boolean;
  authError: string | null;
  onToggleTheme: () => void;
  onSignIn: () => void;
}

const ENGRAVING_HERO = '/src/assets/images/classical_academy_engraving_1797357363774.jpg';

const ROTATING_WORDS = ['article', 'research paper', 'essay', 'chapter', 'report'];

const DEMO_RADAR = [
  { label: 'Thesis Accuracy', shortLabel: 'Thesis', score: 92 },
  { label: 'Key Detail Retention', shortLabel: 'Details', score: 85 },
  { label: 'Own-Words Synthesis', shortLabel: 'Synthesis', score: 90 },
  { label: 'Logical Continuity', shortLabel: 'Continuity', score: 86 },
];

type StudioPreviewTab = 'read' | 'summarize' | 'compare';

function useTypewriterWord(words: string[]) {
  const [wordIdx, setWordIdx] = useState(0);
  const [charCount, setCharCount] = useState(words[0].length);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const current = words[wordIdx];
    let timeoutMs = deleting ? 55 : 95;

    if (!deleting && charCount === current.length) {
      timeoutMs = 2100;
    } else if (deleting && charCount === 0) {
      timeoutMs = 320;
    }

    const id = window.setTimeout(() => {
      if (!deleting && charCount === current.length) {
        setDeleting(true);
      } else if (deleting && charCount === 0) {
        setDeleting(false);
        setWordIdx((prev) => (prev + 1) % words.length);
      } else {
        setCharCount((prev) => prev + (deleting ? -1 : 1));
      }
    }, timeoutMs);

    return () => window.clearTimeout(id);
  }, [words, wordIdx, charCount, deleting]);

  return words[wordIdx].slice(0, charCount);
}

function formatDemoClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LandingView({
  theme,
  signingIn,
  authError,
  onToggleTheme,
  onSignIn,
}: LandingViewProps) {
  const typedWord = useTypewriterWord(ROTATING_WORDS);
  const [previewTab, setPreviewTab] = useState<StudioPreviewTab>('read');
  const [demoTint, setDemoTint] = useState<'gold' | 'sage' | 'lapis'>('sage');
  const [demoSummary, setDemoSummary] = useState(
    'When prose glides by smoothly, we confuse surface familiarity for true memory. Pausing after each part to reconstruct the thesis in our own words turns passive scanning into real understanding.'
  );
  const [demoClock, setDemoClock] = useState(24 * 60 + 18);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const id = window.setInterval(() => {
      setDemoClock((prev) => (prev > 0 ? prev - 1 : 24 * 60 + 18));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const markFailed = (key: string) => {
    setFailedImages((prev) => ({ ...prev, [key]: true }));
  };

  const tintClass =
    demoTint === 'gold'
      ? 'folio-hl-gold'
      : demoTint === 'lapis'
        ? 'folio-hl-lapis'
        : 'folio-hl-sage';

  const summaryWords = demoSummary.trim() ? demoSummary.trim().split(/\s+/).length : 0;

  return (
    <main className="bg-[#F8FAFC] dark:bg-[#0C1422] text-[#1D2D44] dark:text-[#F1F5F9] transition-colors duration-200">
      {/* FULL-BLEED CLASSICAL ACADEMY ENGRAVING HERO */}
      <section className="relative overflow-hidden border-b border-[#DCE4EE] dark:border-[#1E2C40]">
        {/* Classical Copperplate Engraving Backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none select-none overflow-hidden"
        >
          {!failedImages['engraving'] && (
            <img
              src={ENGRAVING_HERO}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => markFailed('engraving')}
              className="w-full h-full object-cover object-center scale-[1.13] opacity-[0.42] dark:opacity-[0.13] grayscale contrast-[0.95] dark:invert transition-opacity duration-300"
            />
          )}
          {/* Soft Luminous Mist Over Center So Headline & Floating Card Read Effortlessly */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_78%_68%_at_50%_34%,rgba(248,250,252,0.88)_0%,rgba(248,250,252,0.52)_58%,rgba(248,250,252,0.18)_100%)] dark:bg-[radial-gradient(ellipse_78%_68%_at_50%_34%,rgba(12,20,34,0.88)_0%,rgba(12,20,34,0.68)_58%,rgba(12,20,34,0.38)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#111E32]/15 dark:from-[#0C1422] to-transparent" />
        </div>

        {/* Hero Foreground Container */}
        <div className="relative z-10 max-w-[1160px] mx-auto px-6 lg:px-10 pt-8 pb-20 lg:pt-12 lg:pb-24">
          {/* Quiet Top-Right Reading Mode Switch (kept outside 3-zone header) */}
          <div className="flex justify-end mb-6 lg:mb-8">
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-white/88 dark:bg-[#131E2E]/88 backdrop-blur-sm border border-[#CBD5E1]/80 dark:border-[#243449] text-xs font-medium text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] shadow-2xs transition-colors whitespace-nowrap"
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
          </div>

          {/* Centered Monumental Typewriter Headline */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="text-center max-w-3xl mx-auto mb-10 lg:mb-12"
          >
            <h1 className="text-[clamp(2.5rem,5.2vw,4.15rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-[#1D2D44] dark:text-[#F1F5F9]">
              <span className="block">Finally understand that</span>
              <span className="inline-flex items-baseline justify-center min-h-[1.18em] text-[#157A56] dark:text-[#34D399]">
                <span>{typedWord}</span>
                <span
                  aria-hidden="true"
                  className="folio-caret inline-block w-[3px] h-[0.78em] bg-[#157A56] dark:bg-[#34D399] ml-1 translate-y-[0.06em]"
                />
              </span>
            </h1>

            <p className="mt-5 text-base sm:text-[17px] leading-[1.75] text-[#475A70] dark:text-[#CBD5E1] max-w-[540px] mx-auto">
              Folio is a focused reading studio for PDF articles, essays, and papers. Read part by
              part in Lora typography, write your own summaries, and see how deeply you grasped the
              full text.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-5 max-w-md mx-auto p-3.5 rounded-xl bg-white dark:bg-[#131E2E] border border-[#B45309]/40 text-sm text-[#B45309] dark:text-[#FBBF24] shadow-xs"
              >
                {authError}
              </div>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold shadow-sm disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <span>{signingIn ? 'Opening Google Sign-In…' : 'Upload a PDF & Start Reading'}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>

              <a
                href="#essays"
                className="px-5 py-3 rounded-lg bg-white/90 dark:bg-[#131E2E]/90 border border-[#CBD5E1] dark:border-[#2B3B52] text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#475569] shadow-2xs transition-colors whitespace-nowrap"
              >
                Browse practice essays
              </a>
            </div>
          </motion.div>

          {/* FLOATING MACOS-STYLE INTERACTIVE STUDIO WINDOW (Exact Centerpiece) */}
          <motion.div
            id="studio-preview"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-[920px] mx-auto rounded-2xl bg-white dark:bg-[#131E2E] border border-[#DCE4EE] dark:border-[#243449] shadow-[0_32px_70px_-16px_rgba(15,23,42,0.22)] dark:shadow-[0_32px_70px_-16px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            {/* Window Top Chrome */}
            <div className="h-11 px-5 bg-[#FAFBFD] dark:bg-[#0F1826] border-b border-[#E6ECF4] dark:border-[#1E2C40] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 shrink-0" aria-hidden="true">
                <span className="w-3 h-3 rounded-full bg-[#F87171]/90" />
                <span className="w-3 h-3 rounded-full bg-[#FBBF24]/90" />
                <span className="w-3 h-3 rounded-full bg-[#4ADE80]/90" />
              </div>

              <p className="text-xs font-medium text-[#52657D] dark:text-[#94A3B8] tabular-nums truncate">
                Focus session · {formatDemoClock(demoClock)}
              </p>

              <p className="text-xs font-semibold text-[#157A56] dark:text-[#34D399] tabular-nums whitespace-nowrap shrink-0">
                88% Grasp
              </p>
            </div>

            {/* Window Split Body: Calm Sidebar + Tranquil Lora Reading Page */}
            <div className="grid grid-cols-1 md:grid-cols-12 min-h-[385px]">
              {/* Left Sidebar (Matches Reference Sidebar + Daily Goal Card) */}
              <aside className="md:col-span-4 lg:col-span-3 bg-[#F8FAFC] dark:bg-[#0F1826] border-b md:border-b-0 md:border-r border-[#E6ECF4] dark:border-[#1E2C40] p-5 flex flex-col justify-between gap-6">
                <div>
                  <p className="text-[11px] font-medium tracking-wider text-[#64748B] dark:text-[#94A3B8] px-2.5 mb-3">
                    Today’s Study
                  </p>

                  <div className="space-y-1" role="tablist" aria-label="Interactive preview modes">
                    {(
                      [
                        { id: 'read', label: 'Part 01 · Highlight' },
                        { id: 'summarize', label: 'Part 02 · Summary' },
                        { id: 'compare', label: 'Article Diff & Radar' },
                      ] as const
                    ).map((item) => {
                      const active = previewTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPreviewTab(item.id)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#EBF3FE] dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] font-semibold'
                              : 'text-[#52657D] dark:text-[#94A3B8] hover:bg-[#EFF4FA] dark:hover:bg-[#162336] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Daily Reading Goal Mini Card */}
                <div className="rounded-xl bg-white dark:bg-[#131E2E] border border-[#E6ECF4] dark:border-[#243449] p-4 shadow-2xs">
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">Daily goal</p>
                  <p className="text-lg font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums mb-2.5">
                    3 / 4 <span className="text-xs font-normal text-[#64748B]">parts</span>
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-[#E6ECF4] dark:bg-[#1E2C40] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: '75%' }}
                      transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-[#2FA98B] dark:bg-[#34D399]"
                    />
                  </div>
                </div>
              </aside>

              {/* Right Main Lora Studio Canvas */}
              <div className="md:col-span-8 lg:col-span-9 p-7 sm:p-10 flex flex-col justify-between bg-white dark:bg-[#131E2E]">
                <AnimatePresence mode="wait">
                  {previewTab === 'read' && (
                    <motion.div
                      key="tab-read"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.24 }}
                      className="space-y-6 my-auto"
                    >
                      <div className="space-y-4 text-[17px] sm:text-[18px] leading-[1.9] text-[#2B3D54] dark:text-[#E2E8F0]">
                        <p>
                          The page feels quiet enough to hear the author’s argument arrive.
                        </p>
                        <p>
                          Cognitive psychologists call passive smoothness the{' '}
                          <span className={tintClass}>fluency illusion</span>—when sentences feel
                          effortless to skim, we mistake familiarity for true understanding.
                        </p>
                        <p>
                          One highlighted passage becomes a note. One summary becomes mastery.
                          <span
                            aria-hidden="true"
                            className="folio-caret inline-block w-[2px] h-[1em] bg-[#2563EB] dark:bg-[#60A5FA] ml-1.5 align-middle"
                          />
                        </p>
                      </div>

                      {/* Subtle Inline Contextual Lookup & Tint Switcher */}
                      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                            fluency illusion{' '}
                            <span className="font-normal italic text-[#64748B] dark:text-[#94A3B8]">
                              · contextual definition
                            </span>
                          </p>
                          <p className="text-xs text-[#52657D] dark:text-[#94A3B8] mt-1 leading-relaxed">
                            The mental trap of assuming easy reading speed equals durable recall.
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0" aria-label="Try highlight ink">
                          {(
                            [
                              { id: 'sage', label: 'Sage ink', swatch: 'bg-[#157A56] dark:bg-[#34D399]' },
                              { id: 'gold', label: 'Gold ink', swatch: 'bg-[#D9A520]' },
                              { id: 'lapis', label: 'Sky ink', swatch: 'bg-[#2563EB] dark:bg-[#60A5FA]' },
                            ] as const
                          ).map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setDemoTint(t.id)}
                              aria-label={t.label}
                              className={`w-6 h-6 rounded-md flex items-center justify-center border transition-colors ${
                                demoTint === t.id
                                  ? 'border-[#1D2D44] dark:border-[#F1F5F9] bg-white dark:bg-[#131E2E]'
                                  : 'border-transparent hover:border-[#CBD5E1]'
                              }`}
                            >
                              <span className={`w-3 h-3 rounded-xs block ${t.swatch}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {previewTab === 'summarize' && (
                    <motion.div
                      key="tab-summarize"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.24 }}
                      className="space-y-4 my-auto"
                    >
                      <div className="flex items-baseline justify-between gap-4">
                        <div>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">
                            Try typing your own part summary
                          </p>
                          <h2 className="text-lg font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                            Part 02 · Active Recall Synthesis
                          </h2>
                        </div>
                        <span className="text-xs text-[#157A56] dark:text-[#34D399] font-medium tabular-nums">
                          {summaryWords} words
                        </span>
                      </div>

                      <textarea
                        rows={5}
                        aria-label="Interactive sample summary editor"
                        value={demoSummary}
                        onChange={(e) => setDemoSummary(e.target.value)}
                        className="w-full p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#DCE4EE] dark:border-[#243449] text-[15.5px] leading-[1.8] text-[#1D2D44] dark:text-[#F1F5F9] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] resize-none"
                      />

                      <p className="text-xs italic text-[#64748B] dark:text-[#94A3B8]">
                        Every section summary auto-saves privately to your personal reading library.
                      </p>
                    </motion.div>
                  )}

                  {previewTab === 'compare' && (
                    <motion.div
                      key="tab-compare"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.24 }}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center my-auto"
                    >
                      <div className="sm:col-span-6 space-y-3">
                        <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                          Full-Article Diff Preview
                        </p>
                        <p className="text-sm leading-[1.85] text-[#2B3D54] dark:text-[#E2E8F0] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E6ECF4] dark:border-[#243449] p-4">
                          Stopping after a section to{' '}
                          <span className="folio-diff-covered">
                            reconstruct a claim in your own words
                          </span>{' '}
                          replaces illusion with recall. This friction—
                          <span className="folio-diff-missed">desirable difficulty</span>—reveals
                          hidden gaps immediately.
                        </p>
                        <div className="flex items-center gap-4 text-xs">
                          <span className="text-[#157A56] dark:text-[#34D399] font-medium">
                            Captured in summary
                          </span>
                          <span aria-hidden="true" className="text-[#CBD5E1]">
                            ·
                          </span>
                          <span className="text-[#B45309] dark:text-[#FBBF24] font-medium">
                            Worth revisiting
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-6 flex justify-center">
                        <ComprehensionRadarChart data={DEMO_RADAR} size={215} />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="pt-5 mt-6 border-t border-[#EFF4FA] dark:border-[#1E2C40] flex items-center justify-between gap-4 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <span>Interactive preview · click tabs on the left</span>
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-4 whitespace-nowrap"
                  >
                    Start your session →
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ARCHITECTURAL DEEP CLASSICAL NAVY BAND (Echoes Screenshot's Dark Navy Floor) */}
      <section
        id="features"
        className="bg-[#111E32] dark:bg-[#09101C] text-[#F1F5F9] border-b border-[#1E2E46]"
      >
        <div className="max-w-[1160px] mx-auto px-6 lg:px-10 py-20 lg:py-24">
          <div className="max-w-2xl mb-14">
            <p className="text-xs tracking-wide text-[#93C5FD] mb-3">
              A Calm Space Built for Serious Reading
            </p>
            <h2 className="text-3xl lg:text-4xl font-medium text-white leading-tight mb-4">
              Every instrument to turn passive skimming into lasting comprehension
            </h2>
            <p className="text-base leading-[1.78] text-[#94A3B8]">
              Set completely in Lora typography, Folio brings highlighting, contextual definitions,
              timed focus blocks, and full-article comparison into one distraction-free desk.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: Highlighter,
                title: 'Highlights & Margin Notes',
                desc: 'Tint key sentences in sage, gold, or sky ink and attach personal marginalia saved per part.',
              },
              {
                icon: Sparkles,
                title: 'Contextual Vocabulary',
                desc: 'Highlight any unfamiliar word to see its exact meaning inside the author’s surrounding sentence.',
              },
              {
                icon: Flame,
                title: 'Focus Timer & Streaks',
                desc: 'Read in calm 20-minute focus sessions and watch your 14-day study rhythm grow in your library.',
              },
              {
                icon: Columns2,
                title: 'Article Diff & Radar',
                desc: 'Compare every part summary side by side against the original text with a four-axis visual verdict.',
              },
            ].map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <motion.div
                  key={feat.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.4, delay: idx * 0.06 }}
                  className="rounded-2xl bg-[#182840]/85 border border-[#243856] p-6 space-y-3.5"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#203452] flex items-center justify-center">
                    <Icon className="w-4 h-4 text-[#93C5FD]" />
                  </div>
                  <h3 className="text-lg font-medium text-white">{feat.title}</h3>
                  <p className="text-sm leading-[1.75] text-[#94A3B8]">{feat.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* THREE-STAGE COMPREHENSION METHOD */}
      <section
        id="method"
        className="bg-white dark:bg-[#0F1826] border-b border-[#E2E8F0] dark:border-[#1E2C40]"
      >
        <div className="max-w-[1160px] mx-auto px-6 lg:px-10 py-20 lg:py-24">
          <div className="max-w-2xl mb-14">
            <p className="text-xs tracking-wide text-[#157A56] dark:text-[#34D399] font-medium mb-2.5">
              How Folio Works
            </p>
            <h2 className="text-3xl lg:text-4xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-tight">
              Three quiet steps from raw PDF to deep understanding
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                num: '01.',
                title: 'Upload & Segment Your PDF',
                body: 'Drop in any PDF essay, journal article, or report. Folio extracts the full prose cleanly and divides it into balanced sequential chapters.',
              },
              {
                num: '02.',
                title: 'Read, Highlight & Summarize',
                body: 'Study one focused part at a time in Lora font. Highlight passages, look up tricky vocabulary, and distill each part in your own words.',
              },
              {
                num: '03.',
                title: 'Compare Against the Full Text',
                body: 'Receive an editorial comprehension conclusion, a four-axis radar chart, and a side-by-side passage diff saved permanently to your account.',
              },
            ].map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.4, delay: idx * 0.08 }}
                className="rounded-2xl bg-[#F8FAFC] dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-7"
              >
                <p className="text-sm font-semibold text-[#157A56] dark:text-[#34D399] tabular-nums mb-3">
                  {step.num}
                </p>
                <h3 className="text-xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-3">
                  {step.title}
                </h3>
                <p className="text-sm sm:text-base leading-[1.78] text-[#52657D] dark:text-[#94A3B8]">
                  {step.body}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CURATED PRACTICE ESSAYS */}
      <section id="essays" className="bg-[#F8FAFC] dark:bg-[#0C1422]">
        <div className="max-w-[1160px] mx-auto px-6 lg:px-10 py-20 lg:py-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-xs tracking-wide text-[#64748B] dark:text-[#94A3B8] mb-2.5">
                Ready Inside Your Library
              </p>
              <h2 className="text-3xl lg:text-4xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] leading-tight">
                Upload any PDF, or begin with a curated essay
              </h2>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="text-sm font-semibold text-[#157A56] dark:text-[#34D399] hover:underline underline-offset-8 whitespace-nowrap self-start md:self-auto"
            >
              Sign in to open your library →
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {CURATED_SAMPLES.map((sample) => (
              <motion.article
                key={sample.id}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.2 }}
                className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-xs overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/10] bg-[#EDF2F7] dark:bg-[#0F1826] border-b border-[#E2E8F0] dark:border-[#243449] overflow-hidden">
                    {!failedImages[sample.id] ? (
                      <img
                        src={sample.imageUrl}
                        alt={sample.imageAlt}
                        referrerPolicy="no-referrer"
                        onError={() => markFailed(sample.id)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-8">
                        <span className="text-lg italic text-[#52657D] dark:text-[#94A3B8]">
                          {sample.article.title}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="p-8">
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-3">
                      <span>{sample.article.topic}</span>
                      <span aria-hidden="true" className="mx-2">
                        ·
                      </span>
                      <span className="tabular-nums">{sample.article.parts.length} Parts</span>
                      <span aria-hidden="true" className="mx-2">
                        ·
                      </span>
                      <span className="tabular-nums">
                        {sample.article.estimatedTotalMinutes} min read
                      </span>
                    </p>
                    <h3 className="text-2xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-2">
                      {sample.article.title}
                    </h3>
                    <p className="text-sm italic text-[#64748B] dark:text-[#94A3B8] mb-4">
                      By {sample.article.author}
                    </p>
                    <p className="text-base leading-[1.75] text-[#52657D] dark:text-[#94A3B8]">
                      {sample.article.overview}
                    </p>
                  </div>
                </div>
                <div className="px-8 pb-8 pt-2">
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#157A56] dark:text-[#34D399] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Sign in to study this essay</span>
                  </button>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* QUIET DEEP NAVY EDITORIAL FOOTER */}
      <footer className="bg-[#111E32] dark:bg-[#09101C] border-t border-[#1E2E46] text-[#94A3B8]">
        <div className="max-w-[1160px] mx-auto px-6 lg:px-10 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <p className="font-semibold text-white">Folio — Reading Comprehension Studio</p>
          <p>Set entirely in Lora · Light & Dark Reading Modes · Private per-reader archives</p>
        </div>
      </footer>
    </main>
  );
}
