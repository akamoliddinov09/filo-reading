import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import { LogOut } from 'lucide-react';

export type AppView = 'landing' | 'library' | 'upload' | 'studio' | 'evaluation';

interface TopBarProps {
  user: User | null;
  authReady: boolean;
  currentView: AppView;
  hasActiveProject: boolean;
  hasEvaluation: boolean;
  signingIn: boolean;
  onNavigate: (view: AppView) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  user,
  authReady,
  currentView,
  hasActiveProject,
  hasEvaluation,
  signingIn,
  onNavigate,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const firstName =
    user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Reader';

  const signedInTabs: Array<{ id: AppView; label: string }> = [
    { id: 'library', label: 'Library' },
    { id: 'upload', label: 'Upload PDF' },
    ...(hasActiveProject ? [{ id: 'studio' as AppView, label: 'Reading Studio' }] : []),
    ...(hasActiveProject && hasEvaluation
      ? [{ id: 'evaluation' as AppView, label: 'Conclusion' }]
      : []),
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/94 dark:bg-[#0C1422]/94 backdrop-blur-md border-b border-[#E2E8F0]/80 dark:border-[#1E2C40] transition-colors duration-200 no-print">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark with classical arch folio emblem */}
        <button
          type="button"
          onClick={() => onNavigate(user ? 'library' : 'landing')}
          className="inline-flex items-center gap-2.5 text-xl font-semibold tracking-tight text-[#1D2D44] dark:text-[#F1F5F9] hover:text-[#157A56] dark:hover:text-[#34D399] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#157A56]"
        >
          <svg
            width="22"
            height="16"
            viewBox="0 0 24 18"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-[#157A56] dark:text-[#34D399]"
          >
            <path
              d="M2 15C2 8.373 6.477 3 12 3C17.523 3 22 8.373 22 15"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M7 15C7 10.8 9.239 8 12 8C14.761 8 17 10.8 17 15"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.55"
            />
          </svg>
          <span>Folio</span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm text-[#52657D] dark:text-[#94A3B8]"
        >
          {!user ? (
            <>
              <a
                href="#studio-preview"
                className="hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] hover:underline underline-offset-8 decoration-[#157A56] dark:decoration-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                Studio
              </a>
              <a
                href="#features"
                className="hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] hover:underline underline-offset-8 decoration-[#157A56] dark:decoration-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                Features
              </a>
              <a
                href="#method"
                className="hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] hover:underline underline-offset-8 decoration-[#157A56] dark:decoration-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                Method
              </a>
              <a
                href="#essays"
                className="hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] hover:underline underline-offset-8 decoration-[#157A56] dark:decoration-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                Essays
              </a>
            </>
          ) : (
            signedInTabs.map((tab) => {
              const isActive = currentView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigate(tab.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#1D2D44] dark:text-[#F1F5F9] font-medium'
                      : 'hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-underline"
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute left-0 right-0 -bottom-1 h-[2px] rounded-full bg-[#157A56] dark:bg-[#34D399]"
                    />
                  )}
                </button>
              );
            })
          )}
        </nav>

        {/* Zone 3: Single primary action styled in serene sky-blue rounded button */}
        <div className="shrink-0">
          {!authReady ? (
            <span className="text-sm text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
              Loading…
            </span>
          ) : !user ? (
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-5 py-2 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold shadow-2xs disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {signingIn ? 'Signing in…' : 'Start reading'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.email || firstName}. Click to sign out.`}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg border border-[#CBD5E1] dark:border-[#2B3B52] bg-white dark:bg-[#131E2E] text-sm text-[#1D2D44] dark:text-[#F1F5F9] hover:border-[#94A3B8] dark:hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <span className="max-w-[110px] truncate font-medium">{firstName}</span>
              <span aria-hidden="true" className="text-[#CBD5E1] dark:text-[#334155]">
                ·
              </span>
              <LogOut className="w-3.5 h-3.5 text-[#52657D] dark:text-[#94A3B8]" />
              <span className="text-[#52657D] dark:text-[#94A3B8]">Sign out</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
