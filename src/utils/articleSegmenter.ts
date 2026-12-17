import type {
  ReadingGranularity,
  SegmentedArticleResponse,
  SegmentedPartDraft,
} from '../types.ts';
import { SCHEMA_LIMITS } from '../types.ts';

function clampText(text: string, max: number): string {
  const cleaned = text.trim();
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function cleanFilenameTitle(fileName?: string): string {
  if (!fileName) return '';
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isStandalonePageNumber(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  return (
    /^(?:page|p\.?)\s*\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(t) ||
    /^[-–—•·]?\s*\d{1,4}\s*[-–—•·]?$/.test(t)
  );
}

function isLikelyHeading(line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 110) return false;
  if (/^#{1,6}\s+/.test(t)) return true;
  if (/^(?:chapter|section|part)\s+[\dIVXLC]+/i.test(t)) return true;
  if (/^(?:[IVXLC]+|\d+(?:\.\d+)*)[.)]\s+[A-Z]/.test(t) && !/[.!?]$/.test(t)) return true;
  if (t === t.toUpperCase() && /[A-Z]{3,}/.test(t) && t.length <= 75) return true;
  const words = t.split(/\s+/);
  if (
    words.length >= 2 &&
    words.length <= 12 &&
    !/[.,;:!?]$/.test(t) &&
    /^[A-Z0-9"“‘]/.test(t) &&
    words.filter((w) => /^[A-Z]/.test(w)).length >= Math.ceil(words.length * 0.5)
  ) {
    return true;
  }
  return false;
}

function stripRepeatedHeadersAndFooters(pages: string[]): string[] {
  if (pages.length < 3) return pages;

  const firstLineCounts = new Map<string, number>();
  const lastLineCounts = new Map<string, number>();

  const pageLines = pages.map((page) =>
    page
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
  );

  for (const lines of pageLines) {
    if (lines.length >= 2) {
      const first = lines[0].toLowerCase();
      const last = lines[lines.length - 1].toLowerCase();
      if (first.length <= 100) {
        firstLineCounts.set(first, (firstLineCounts.get(first) ?? 0) + 1);
      }
      if (last.length <= 100) {
        lastLineCounts.set(last, (lastLineCounts.get(last) ?? 0) + 1);
      }
    }
  }

  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  return pageLines.map((lines) => {
    const filtered = [...lines];
    if (filtered.length >= 2) {
      const firstKey = filtered[0].toLowerCase();
      if ((firstLineCounts.get(firstKey) ?? 0) >= threshold) {
        filtered.shift();
      }
    }
    if (filtered.length >= 2) {
      const lastKey = filtered[filtered.length - 1].toLowerCase();
      if ((lastLineCounts.get(lastKey) ?? 0) >= threshold) {
        filtered.pop();
      }
    }
    return filtered.join('\n');
  });
}

function normalizeProseToParagraphs(rawInput: string, isPdfSource: boolean): string[] {
  const normalized = rawInput
    .replace(/\r\n?/g, '\n')
    .replace(/\u00A0/g, ' ')
    // Rejoin hyphenated line wraps common in PDFs
    .replace(/([A-Za-z])-\n([a-z])/g, '$1$2');

  const lines = normalized.split('\n');
  const paragraphs: string[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    const joined = buffer
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (joined) paragraphs.push(joined);
    buffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      flush();
      continue;
    }

    if (isStandalonePageNumber(line)) {
      continue;
    }

    if (isLikelyHeading(line)) {
      flush();
      paragraphs.push(line.replace(/^#{1,6}\s+/, '').trim());
      continue;
    }

    buffer.push(line);

    const nextLine = lines[i + 1]?.trim() ?? '';
    const endsSentence = /[.!?]["”’')\]]?$/.test(line);
    // In PDFs, single line breaks often wrap mid-sentence, whereas short terminal lines or
    // explicit line breaks in pasted text mark paragraph breaks.
    if (!isPdfSource) {
      // For copy-pasted text: preserve explicit line breaks as paragraph breaks when a line ends a sentence
      if (endsSentence && nextLine.length > 0 && /^[A-Z0-9"“‘(\[]/.test(nextLine)) {
        flush();
      }
    } else {
      // For PDFs: break paragraph if line is noticeably shorter than typical column width and ends a sentence
      if (endsSentence && line.length < 62 && nextLine.length > 0 && /^[A-Z"“‘]/.test(nextLine)) {
        flush();
      }
    }
  }
  flush();

  // If the entire text came in as 1 or 2 giant paragraphs (e.g., pasted without breaks),
  // break overly long paragraphs cleanly on sentence boundaries so Lora typography breathes.
  const expanded: string[] = [];
  for (const para of paragraphs) {
    if (countWords(para) > 160 && !isLikelyHeading(para)) {
      const sentences = para.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [para];
      let chunk: string[] = [];
      let chunkWords = 0;
      for (const s of sentences) {
        const cleanS = s.trim();
        if (!cleanS) continue;
        const w = countWords(cleanS);
        if (chunk.length > 0 && chunkWords + w > 95) {
          expanded.push(chunk.join(' '));
          chunk = [cleanS];
          chunkWords = w;
        } else {
          chunk.push(cleanS);
          chunkWords += w;
        }
      }
      if (chunk.length > 0) {
        expanded.push(chunk.join(' '));
      }
    } else {
      expanded.push(para);
    }
  }

  return expanded.filter((p) => p.trim().length > 0);
}

function inferTopic(fullText: string): string {
  const sample = fullText.slice(0, 6000).toLowerCase();
  const buckets: Array<{ topic: string; terms: string[] }> = [
    {
      topic: 'Cognitive Science',
      terms: ['memory', 'cognitive', 'brain', 'attention', 'psychology', 'learning', 'perception', 'neuroscience'],
    },
    {
      topic: 'Technology & AI',
      terms: ['algorithm', 'software', 'artificial intelligence', 'machine learning', 'neural', 'computing', 'digital', 'model'],
    },
    {
      topic: 'Economics & Policy',
      terms: ['market', 'inflation', 'economy', 'policy', 'capital', 'trade', 'fiscal', 'gdp', 'labor'],
    },
    {
      topic: 'Science & Environment',
      terms: ['climate', 'ecosystem', 'carbon', 'species', 'energy', 'biology', 'physics', 'experiment', 'research'],
    },
    {
      topic: 'Philosophy & Ethics',
      terms: ['ethics', 'moral', 'philosophy', 'epistemology', 'virtue', 'justice', 'consciousness', 'truth'],
    },
    {
      topic: 'History & Society',
      terms: ['century', 'historical', 'empire', 'society', 'culture', 'democracy', 'institution', 'civil'],
    },
    {
      topic: 'Architecture & Design',
      terms: ['urban', 'city', 'architecture', 'design', 'building', 'space', 'landscape', 'typography'],
    },
    {
      topic: 'Medicine & Health',
      terms: ['clinical', 'patient', 'health', 'disease', 'therapy', 'medical', 'treatment', 'diagnosis'],
    },
  ];

  let bestTopic = 'Close Reading';
  let bestScore = 0;
  for (const bucket of buckets) {
    let score = 0;
    for (const term of bucket.terms) {
      if (sample.includes(term)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTopic = bucket.topic;
    }
  }
  return bestScore >= 2 ? bestTopic : 'General Reading';
}

function buildPartFocusPrompt(index: number, total: number, partTitle: string): string {
  if (index === 1) {
    return 'What central problem, thesis, or framing does the author establish in this opening section?';
  }
  if (index === total) {
    return 'What final conclusions, implications, or lasting shift in perspective does the author leave you with here?';
  }
  if (index === 2) {
    return `How does "${partTitle}" develop the main argument, and what evidence or reasoning supports it?`;
  }
  return `In your own words, what key distinction, evidence, or turning point does the author introduce in this section?`;
}

function buildPartSubtitle(content: string): string {
  const firstSentence = content.match(/^[^.!?]{20,180}[.!?]/)?.[0]?.trim();
  if (firstSentence) {
    return clampText(firstSentence, 160);
  }
  const clean = content.replace(/\s+/g, ' ').trim();
  if (clean.length <= 130) return clean;
  return `${clean.slice(0, 126).replace(/\s+\S*$/, '')}…`;
}

function derivePartTitle(
  detectedHeading: string | null,
  partIndex: number,
  totalParts: number,
  content: string
): string {
  if (detectedHeading) {
    return clampText(detectedHeading, 90);
  }
  if (partIndex === 1) return 'Opening Frame & Premise';
  if (partIndex === totalParts && totalParts > 1) return 'Synthesis & Conclusions';

  // Pull a concise, natural phrase from the first sentence if clean
  const firstLine = content.split('\n\n')[0] ?? '';
  const clause = firstLine.split(/[.:;—–]/)[0]?.trim() ?? '';
  const words = clause.split(/\s+/).filter(Boolean);
  if (words.length >= 3 && words.length <= 8 && clause.length <= 68) {
    return clause.replace(/^["“‘]+|["”’]+$/g, '');
  }

  const stageNames = [
    'Developing the Core Idea',
    'Evidence & Mechanism',
    'Counterpoints & Nuance',
    'Broader Context',
    'Deeper Implications',
    'Applied Perspective',
    'Critical Reflection',
  ];
  return stageNames[(partIndex - 2) % stageNames.length] ?? `Section ${partIndex}`;
}

function targetPartCount(wordCount: number, granularity: ReadingGranularity): number {
  if (wordCount < 90) return 1;
  if (wordCount < 220) return 2;

  const ranges: Record<ReadingGranularity, [number, number]> = {
    focused: [3, 4],
    balanced: [4, 6],
    detailed: [6, 9],
  };
  const [minP, maxP] = ranges[granularity];

  // Scale naturally with article length (~120-260 words per part for short/medium essays)
  const ideal =
    granularity === 'focused'
      ? Math.round(wordCount / 320)
      : granularity === 'detailed'
        ? Math.round(wordCount / 140)
        : Math.round(wordCount / 210);

  return Math.max(minP, Math.min(maxP, ideal));
}

export function segmentArticleLocally(params: {
  rawText?: string;
  pages?: string[];
  titleHint?: string;
  authorHint?: string;
  fileName?: string;
  granularity: ReadingGranularity;
}): SegmentedArticleResponse {
  const isPdfSource = Array.isArray(params.pages) && params.pages.length > 0;
  const cleanedSource = isPdfSource
    ? stripRepeatedHeadersAndFooters(params.pages!).join('\n\n')
    : (params.rawText ?? '');

  let paragraphs = normalizeProseToParagraphs(cleanedSource, isPdfSource);
  if (paragraphs.length === 0) {
    throw new Error('Could not find readable text to segment.');
  }

  let title = (params.titleHint ?? '').trim();
  let author = (params.authorHint ?? '').trim();

  // Check if the very first paragraph is a standalone title
  if (
    paragraphs.length >= 2 &&
    paragraphs[0].length <= 120 &&
    !/[.!?]$/.test(paragraphs[0]) &&
    countWords(paragraphs[0]) <= 16
  ) {
    if (!title) {
      title = paragraphs[0];
    }
    if (paragraphs[0].toLowerCase() === title.toLowerCase()) {
      paragraphs = paragraphs.slice(1);
    }
  }

  // Check if the next short line is a byline ("By Jane Doe")
  if (paragraphs.length >= 2 && /^by\s+[A-Z][^\n]{2,80}$/i.test(paragraphs[0]) && countWords(paragraphs[0]) <= 10) {
    if (!author) {
      author = paragraphs[0].replace(/^by\s+/i, '').trim();
    }
    paragraphs = paragraphs.slice(1);
  }

  if (!title) {
    title = cleanFilenameTitle(params.fileName) || 'Untitled Reading Study';
  }
  if (!author) {
    author = 'Unknown Author';
  }

  // Build paragraph blocks, attaching detected section headings to the paragraph that follows
  interface SectionBlock {
    heading: string | null;
    paragraphs: string[];
    words: number;
  }

  const blocks: SectionBlock[] = [];
  let pendingHeading: string | null = null;

  for (const p of paragraphs) {
    if (isLikelyHeading(p) && paragraphs.length > 1) {
      pendingHeading = p;
      continue;
    }
    const w = countWords(p);
    blocks.push({
      heading: pendingHeading,
      paragraphs: [p],
      words: w,
    });
    pendingHeading = null;
  }

  if (pendingHeading && blocks.length > 0) {
    blocks[blocks.length - 1].paragraphs.push(pendingHeading);
    blocks[blocks.length - 1].words += countWords(pendingHeading);
  } else if (pendingHeading && blocks.length === 0) {
    blocks.push({ heading: null, paragraphs: [pendingHeading], words: countWords(pendingHeading) });
  }

  const totalWords = blocks.reduce((acc, b) => acc + b.words, 0);
  const desiredParts = Math.min(
    SCHEMA_LIMITS.MAX_PARTS,
    Math.min(blocks.length, targetPartCount(totalWords, params.granularity))
  );

  // If we only have 1 block but enough sentences for multiple parts, split on sentence boundaries
  let workingBlocks = blocks;
  if (desiredParts === 1 && blocks.length === 1 && totalWords >= 120) {
    const sentences = blocks[0].paragraphs[0].match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [];
    if (sentences.length >= 4) {
      const target = Math.min(targetPartCount(totalWords, params.granularity), Math.floor(sentences.length / 2));
      const perBucket = Math.ceil(sentences.length / target);
      workingBlocks = [];
      for (let i = 0; i < sentences.length; i += perBucket) {
        const text = sentences.slice(i, i + perBucket).map((s) => s.trim()).join(' ');
        workingBlocks.push({ heading: null, paragraphs: [text], words: countWords(text) });
      }
    }
  }

  const finalPartCount = Math.max(
    1,
    Math.min(SCHEMA_LIMITS.MAX_PARTS, Math.min(workingBlocks.length, targetPartCount(totalWords, params.granularity)))
  );

  // Group workingBlocks into `finalPartCount` balanced parts, preferring splits on detected headings
  const grouped: Array<{ heading: string | null; paragraphs: string[]; words: number }> = [];
  const targetWordsPerPart = totalWords / finalPartCount;

  let currentHeading: string | null = null;
  let currentParas: string[] = [];
  let currentWords = 0;

  for (let i = 0; i < workingBlocks.length; i++) {
    const block = workingBlocks[i];
    const remainingBlocks = workingBlocks.length - i;
    const remainingPartsNeeded = finalPartCount - grouped.length;

    const mustStartNewPart =
      currentParas.length > 0 && remainingBlocks === remainingPartsNeeded - 1;
    const goodHeadingSplit =
      currentParas.length > 0 &&
      block.heading !== null &&
      currentWords >= targetWordsPerPart * 0.55 &&
      grouped.length < finalPartCount - 1;
    const reachedTargetWords =
      currentParas.length > 0 &&
      currentWords >= targetWordsPerPart * 0.88 &&
      grouped.length < finalPartCount - 1;

    if (mustStartNewPart || goodHeadingSplit || reachedTargetWords) {
      grouped.push({
        heading: currentHeading,
        paragraphs: currentParas,
        words: currentWords,
      });
      currentHeading = block.heading;
      currentParas = [...block.paragraphs];
      currentWords = block.words;
    } else {
      if (!currentHeading && block.heading) {
        currentHeading = block.heading;
      } else if (block.heading) {
        currentParas.push(block.heading);
      }
      currentParas.push(...block.paragraphs);
      currentWords += block.words;
    }
  }

  if (currentParas.length > 0) {
    grouped.push({
      heading: currentHeading,
      paragraphs: currentParas,
      words: currentWords,
    });
  }

  const parts: SegmentedPartDraft[] = grouped.map((g, idx) => {
    const content = clampText(g.paragraphs.join('\n\n'), SCHEMA_LIMITS.PART_CONTENT_MAX);
    const partTitle = derivePartTitle(g.heading, idx + 1, grouped.length, content);
    const readingMinutes = Math.max(1, Math.min(120, Math.round(g.words / 200) || 1));
    return {
      index: idx + 1,
      title: clampText(partTitle, SCHEMA_LIMITS.TITLE_MAX),
      subtitle: clampText(buildPartSubtitle(content), SCHEMA_LIMITS.SUBTITLE_MAX),
      content,
      focusPrompt: clampText(
        buildPartFocusPrompt(idx + 1, grouped.length, partTitle),
        SCHEMA_LIMITS.FOCUS_PROMPT_MAX
      ),
      readingMinutes,
    };
  });

  const fullText = parts.map((p) => p.content).join('\n\n');
  const firstTwoSentences =
    fullText
      .replace(/\s+/g, ' ')
      .match(/^([^.!?]+[.!?])(?:\s+([^.!?]+[.!?]))?/)
      ?.[0]?.trim() ?? '';

  const overview =
    firstTwoSentences.length >= 30
      ? clampText(firstTwoSentences, 320)
      : `A ${parts.length}-part reading comprehension study prepared for sequential active summarization.`;

  const estimatedTotalMinutes = Math.max(
    1,
    parts.reduce((sum, p) => sum + p.readingMinutes, 0)
  );

  return {
    title: clampText(title, SCHEMA_LIMITS.TITLE_MAX),
    author: clampText(author, SCHEMA_LIMITS.AUTHOR_MAX),
    topic: clampText(inferTopic(fullText), SCHEMA_LIMITS.TOPIC_MAX),
    overview: clampText(overview, SCHEMA_LIMITS.OVERVIEW_MAX),
    estimatedTotalMinutes,
    parts,
  };
}
