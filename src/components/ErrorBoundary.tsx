import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : 'An unexpected error occurred.';
    let friendly = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        friendly = parsed.error.includes('permission')
          ? 'Your session does not have permission for this action. Please sign in again or reload.'
          : parsed.error;
      }
    } catch {
      // plain string error
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: unknown) {
    console.error('Folio ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0C1422] text-[#1D2D44] dark:text-[#F1F5F9] flex items-center justify-center p-8">
          <div className="max-w-lg w-full bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#233248] rounded-2xl p-10 shadow-lg">
            <p className="text-xs tracking-wide text-[#64748B] dark:text-[#94A3B8] mb-2">
              Folio Workspace Notice
            </p>
            <h1 className="text-2xl font-medium mb-4">We paused to protect your reading data.</h1>
            <p className="text-sm text-[#52657D] dark:text-[#94A3B8] leading-relaxed mb-8">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
