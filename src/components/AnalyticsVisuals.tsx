import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Flame } from 'lucide-react';
import { getLocalDateKey } from '../services/projectService';
import type { ReadingProject } from '../types';

interface RadarDatum {
  label: string;
  shortLabel: string;
  score: number;
  note?: string;
}

export function ComprehensionRadarChart({
  data,
  size = 250,
}: {
  data: RadarDatum[];
  size?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const levels = [25, 50, 75, 100];

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / data.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const polygonPoints = data
    .map((d, i) => {
      const pt = getPoint(i, d.score);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const hoveredItem = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="flex flex-col items-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="Four-axis comprehension radar chart"
        className="overflow-visible select-none"
      >
        {levels.map((lvl) => {
          const pts = data
            .map((_, i) => {
              const pt = getPoint(i, lvl);
              return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              className="stroke-[#DCE4EE] dark:stroke-[#243449]"
              strokeWidth={lvl === 100 ? 1.2 : 0.85}
              strokeDasharray={lvl === 100 ? undefined : '2 3'}
            />
          );
        })}

        {data.map((_, i) => {
          const outer = getPoint(i, 100);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              className="stroke-[#DCE4EE] dark:stroke-[#243449]"
              strokeWidth={0.9}
            />
          );
        })}

        <motion.polygon
          initial={{ scale: 0.25, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: `${cx}px ${cy}px` }}
          points={polygonPoints}
          className="fill-[#157A56]/16 dark:fill-[#34D399]/20 stroke-[#157A56] dark:stroke-[#34D399]"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {data.map((item, i) => {
          const pt = getPoint(i, item.score);
          const labelPt = getPoint(i, 125);
          const isActive = hoveredIdx === i;
          return (
            <g
              key={item.label}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <motion.circle
                initial={{ r: 0 }}
                animate={{ r: isActive ? 6 : 4.2 }}
                transition={{ duration: 0.25, delay: 0.15 + i * 0.06 }}
                cx={pt.x}
                cy={pt.y}
                className="fill-[#157A56] dark:fill-[#34D399] stroke-white dark:stroke-[#131E2E]"
                strokeWidth={2}
              />
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className={`text-[11px] transition-colors ${
                  isActive
                    ? 'fill-[#157A56] dark:fill-[#34D399] font-semibold'
                    : 'fill-[#52657D] dark:fill-[#94A3B8]'
                }`}
              >
                {item.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="min-h-[36px] mt-1.5 text-center max-w-[250px]">
        {hoveredItem ? (
          <p className="text-xs text-[#1D2D44] dark:text-[#F1F5F9] leading-relaxed">
            <span className="font-semibold">{hoveredItem.label}:</span>{' '}
            <span className="tabular-nums font-semibold text-[#157A56] dark:text-[#34D399]">
              {hoveredItem.score}/100
            </span>
          </p>
        ) : (
          <p className="text-xs italic text-[#64748B] dark:text-[#94A3B8]">
            Hover any axis to inspect score
          </p>
        )}
      </div>
    </div>
  );
}

export function ScoreRingGauge({
  score,
  label,
  size = 136,
}: {
  score: number;
  label: string;
  size?: number;
}) {
  const strokeWidth = 7;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-[#E6ECF4] dark:stroke-[#1E2C40]"
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="stroke-[#157A56] dark:stroke-[#34D399]"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums leading-none">
            {clamped}
          </span>
          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
            of 100
          </span>
        </div>
      </div>
      <p className="text-sm font-semibold text-[#1D2D44] dark:text-[#F1F5F9] mt-2.5 text-center">
        {label}
      </p>
    </div>
  );
}

export function StreakRhythmStrip({
  streakDays,
  longestStreak,
  totalFocusMinutes,
  recentStudyDays,
}: {
  streakDays: number;
  longestStreak: number;
  totalFocusMinutes: number;
  recentStudyDays: string[];
}) {
  const days = useMemo(() => {
    const activeSet = new Set(recentStudyDays);
    const list: Array<{ key: string; label: string; weekday: string; active: boolean; isToday: boolean }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      list.push({
        key,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        weekday: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
        active: activeSet.has(key),
        isToday: i === 0,
      });
    }
    return list;
  }, [recentStudyDays]);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-6 shadow-2xs">
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-5">
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">Daily Study Rhythm</p>
          <div className="flex items-center gap-2.5">
            <Flame
              className={`w-5 h-5 ${
                streakDays > 0
                  ? 'text-[#157A56] dark:text-[#34D399]'
                  : 'text-[#94A3B8] dark:text-[#475569]'
              }`}
            />
            <span className="text-2xl font-semibold text-[#1D2D44] dark:text-[#F1F5F9] tabular-nums">
              {streakDays} {streakDays === 1 ? 'Day' : 'Days'}
            </span>
          </div>
        </div>
        <div className="text-right text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
          <p>Best streak: {longestStreak}d</p>
          <p className="mt-0.5">Focus logged: {totalFocusMinutes} min</p>
        </div>
      </div>

      <div
        className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1.5"
        role="list"
        aria-label="Last 14 days study activity"
      >
        {days.map((day, idx) => (
          <motion.div
            key={day.key}
            role="listitem"
            title={`${day.label}: ${day.active ? 'Studied' : 'No session logged'}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: idx * 0.02 }}
            className="flex flex-col items-center gap-1.5"
          >
            <div
              className={`w-full aspect-square rounded-md border transition-colors ${
                day.active
                  ? 'bg-[#2FA98B] dark:bg-[#34D399] border-[#157A56] dark:border-[#34D399]'
                  : day.isToday
                    ? 'bg-[#EBF3FE] dark:bg-[#1B314D] border-[#93C5FD] dark:border-[#60A5FA]'
                    : 'bg-[#F1F5F9] dark:bg-[#0F1826] border-[#E2E8F0] dark:border-[#1E2C40]'
              }`}
            />
            <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{day.weekday}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function ScoreTrendChart({ projects }: { projects: ReadingProject[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const evaluated = useMemo(() => {
    return projects
      .filter((p) => p.overallScore >= 0)
      .slice()
      .sort((a, b) => (a.updatedAt?.getTime() ?? 0) - (b.updatedAt?.getTime() ?? 0))
      .slice(-8);
  }, [projects]);

  const activeProject = evaluated.find((p) => p.id === activeId) ?? evaluated[evaluated.length - 1];

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] p-6 shadow-2xs flex flex-col justify-between">
      <div className="flex items-baseline justify-between gap-4 mb-4">
        <div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">Comprehension Trajectory</p>
          <p className="text-base font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
            {evaluated.length > 0 ? 'Recent Evaluated Articles' : 'No evaluations yet'}
          </p>
        </div>
        {activeProject && (
          <p className="text-xs text-[#157A56] dark:text-[#34D399] font-semibold tabular-nums truncate max-w-[180px]">
            {activeProject.overallScore}/100 · {activeProject.title}
          </p>
        )}
      </div>

      {evaluated.length === 0 ? (
        <div className="py-6 text-xs italic text-[#64748B] dark:text-[#94A3B8]">
          Complete your first full-article comparison to chart your comprehension growth over time.
        </div>
      ) : (
        <div className="flex items-end gap-2.5 h-24 pt-2">
          {evaluated.map((proj, idx) => {
            const heightPct = Math.max(12, Math.min(100, proj.overallScore));
            const isSelected = activeProject?.id === proj.id;
            return (
              <button
                key={proj.id}
                type="button"
                onMouseEnter={() => setActiveId(proj.id)}
                onFocus={() => setActiveId(proj.id)}
                className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group focus:outline-none"
                aria-label={`${proj.title}: ${proj.overallScore} out of 100`}
              >
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.5, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                  style={{ height: `${heightPct}%`, transformOrigin: 'bottom' }}
                  className={`w-full rounded-t-md transition-colors ${
                    isSelected
                      ? 'bg-[#2FA98B] dark:bg-[#34D399]'
                      : 'bg-[#CBD5E1] dark:bg-[#243449] group-hover:bg-[#93C5FD] dark:group-hover:bg-[#60A5FA]'
                  }`}
                />
                <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {proj.overallScore}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
