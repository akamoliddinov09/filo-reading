export interface TextHighlightSpan<T = string> {
  text: string;
  match?: {
    id: string;
    meta: T;
  };
}

export interface HighlightTarget<T = string> {
  id: string;
  phrase: string;
  meta: T;
}

/**
 * Safely partitions a plain-text paragraph into non-overlapping spans
 * matching any target phrases (case-insensitive), without raw HTML injection.
 */
export function segmentParagraphWithHighlights<T>(
  paragraph: string,
  targets: HighlightTarget<T>[]
): TextHighlightSpan<T>[] {
  const validTargets = targets
    .filter((t) => t.phrase && t.phrase.trim().length >= 2)
    .slice()
    .sort((a, b) => b.phrase.length - a.phrase.length);

  if (validTargets.length === 0) {
    return [{ text: paragraph }];
  }

  const lowerParagraph = paragraph.toLowerCase();
  const ranges: Array<{ start: number; end: number; id: string; meta: T }> = [];

  for (const target of validTargets) {
    const needle = target.phrase.trim().toLowerCase();
    let searchFrom = 0;
    while (searchFrom < lowerParagraph.length) {
      const idx = lowerParagraph.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const end = idx + needle.length;
      const overlaps = ranges.some((r) => idx < r.end && end > r.start);
      if (!overlaps) {
        ranges.push({ start: idx, end, id: target.id, meta: target.meta });
        break; // Highlight first non-overlapping occurrence per annotation/anchor
      }
      searchFrom = idx + 1;
    }
  }

  if (ranges.length === 0) {
    return [{ text: paragraph }];
  }

  ranges.sort((a, b) => a.start - b.start);

  const spans: TextHighlightSpan<T>[] = [];
  let cursor = 0;

  for (const range of ranges) {
    if (range.start > cursor) {
      spans.push({ text: paragraph.slice(cursor, range.start) });
    }
    spans.push({
      text: paragraph.slice(range.start, range.end),
      match: { id: range.id, meta: range.meta },
    });
    cursor = range.end;
  }

  if (cursor < paragraph.length) {
    spans.push({ text: paragraph.slice(cursor) });
  }

  return spans;
}
