import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

interface FocusTimerProps {
  projectFocusMinutes: number;
  disabled?: boolean;
  onCommitMinutes: (minutesToAdd: number) => void;
}

const FOCUS_BLOCK_SECONDS = 20 * 60;

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FocusTimer({
  projectFocusMinutes,
  disabled = false,
  onCommitMinutes,
}: FocusTimerProps) {
  const [mode, setMode] = useState<'stopwatch' | 'pomodoro'>('pomodoro');
  const [running, setRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const uncommittedSecondsRef = useRef(0);
  const onCommitRef = useRef(onCommitMinutes);

  useEffect(() => {
    onCommitRef.current = onCommitMinutes;
  }, [onCommitMinutes]);

  const flushMinutes = () => {
    const mins = Math.floor(uncommittedSecondsRef.current / 60);
    if (mins >= 1) {
      uncommittedSecondsRef.current -= mins * 60;
      onCommitRef.current(mins);
    }
  };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        uncommittedSecondsRef.current += 1;
        if (mode === 'pomodoro' && next >= FOCUS_BLOCK_SECONDS) {
          setRunning(false);
          const mins = Math.max(1, Math.floor(uncommittedSecondsRef.current / 60));
          uncommittedSecondsRef.current = 0;
          onCommitRef.current(mins);
          return FOCUS_BLOCK_SECONDS;
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [running, mode]);

  useEffect(() => {
    return () => {
      flushMinutes();
    };
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (running) {
      setRunning(false);
      flushMinutes();
    } else {
      if (mode === 'pomodoro' && elapsedSeconds >= FOCUS_BLOCK_SECONDS) {
        setElapsedSeconds(0);
      }
      setRunning(true);
    }
  };

  const handleReset = () => {
    setRunning(false);
    flushMinutes();
    setElapsedSeconds(0);
  };

  const displaySeconds =
    mode === 'pomodoro'
      ? Math.max(0, FOCUS_BLOCK_SECONDS - elapsedSeconds)
      : elapsedSeconds;

  const ringProgress =
    mode === 'pomodoro'
      ? Math.min(1, elapsedSeconds / FOCUS_BLOCK_SECONDS)
      : (elapsedSeconds % 60) / 60;

  const r = 11;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - ringProgress);

  return (
    <div className="inline-flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#CBD5E1] dark:border-[#243449]">
      <svg width="26" height="26" viewBox="0 0 26 26" className="-rotate-90 shrink-0">
        <circle
          cx="13"
          cy="13"
          r={r}
          fill="none"
          strokeWidth="2.2"
          className="stroke-[#DCE4EE] dark:stroke-[#243449]"
        />
        <circle
          cx="13"
          cy="13"
          r={r}
          fill="none"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          className="stroke-[#157A56] dark:stroke-[#34D399] transition-all duration-300"
        />
      </svg>

      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums">
          {formatClock(displaySeconds)}
        </span>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            flushMinutes();
            setElapsedSeconds(0);
            setMode((m) => (m === 'pomodoro' ? 'stopwatch' : 'pomodoro'));
          }}
          className="text-[11px] text-[#64748B] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] underline underline-offset-2 whitespace-nowrap"
          title="Switch between 20-minute focus session and stopwatch"
        >
          {mode === 'pomodoro' ? '20m' : 'Open'}
        </button>
      </div>

      <div className="flex items-center gap-1 pl-1 border-l border-[#DCE4EE] dark:border-[#243449]">
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggle}
          aria-label={running ? 'Pause focus timer' : 'Start focus timer'}
          className="p-1.5 rounded-md text-[#157A56] dark:text-[#34D399] hover:bg-[#EBF3FE] dark:hover:bg-[#1B314D] disabled:opacity-40 transition-colors"
        >
          {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          disabled={disabled || elapsedSeconds === 0}
          onClick={handleReset}
          aria-label="Reset focus timer"
          className="p-1.5 rounded-md text-[#64748B] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] disabled:opacity-35 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {projectFocusMinutes > 0 && (
        <span
          className="hidden xl:inline text-[11px] text-[#157A56] dark:text-[#34D399] font-medium tabular-nums pl-2 border-l border-[#DCE4EE] dark:border-[#243449] whitespace-nowrap"
          title="Total focused reading time saved on this project"
        >
          +{projectFocusMinutes}m
        </span>
      )}
    </div>
  );
}
