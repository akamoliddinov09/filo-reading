import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import type {
  EvaluationResult,
  ReadingGranularity,
  SegmentedArticleResponse,
} from './src/types.ts';
import { SCHEMA_LIMITS } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB PDF limit
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      cb(new Error('Only PDF files (.pdf) are supported.'));
      return;
    }
    cb(null, true);
  },
});

function truncate(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim();
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? Math.round(val) : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API authentication failed. Please check that GEMINI_API_KEY is configured in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'The AI service is currently rate-limited. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while processing the article.',
  };
}

function getGranularityInstruction(granularity: ReadingGranularity): string {
  switch (granularity) {
    case 'focused':
      return 'Divide the article into 3 to 4 substantive, self-contained reading parts.';
    case 'detailed':
      return 'Divide the article into 6 to 9 granular, tightly focused reading parts.';
    case 'balanced':
    default:
      return 'Divide the article into 4 to 6 well-paced, logical reading parts.';
  }
}

const SEGMENTATION_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'The clean, accurate title of the article.',
    },
    author: {
      type: 'string',
      description: 'Author name(s) if present in the article, otherwise "Unknown Author".',
    },
    topic: {
      type: 'string',
      description: 'Concise subject discipline (e.g., Philosophy, Cognitive Science, Economics, Architecture).',
    },
    overview: {
      type: 'string',
      description: 'A brief 2-sentence editorial deck introducing the article without spoiling its full conclusion.',
    },
    estimatedTotalMinutes: {
      type: 'integer',
      description: 'Total estimated careful reading time in minutes.',
    },
    parts: {
      type: 'array',
      description: 'Sequential reading parts covering the full article faithfully without omitting sections.',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: '1-based sequential part number.' },
          title: { type: 'string', description: 'Short editorial heading for this part.' },
          subtitle: { type: 'string', description: 'One concise line framing what this section examines.' },
          content: {
            type: 'string',
            description:
              'The full, clean prose of this part extracted faithfully from the source article, formatted into readable paragraphs separated by double newlines (\\n\\n). Strip running page headers, page numbers, and broken PDF line-wrap hyphens.',
          },
          focusPrompt: {
            type: 'string',
            description:
              'One thoughtful comprehension question to guide the reader as they write their summary of this part.',
          },
          readingMinutes: {
            type: 'integer',
            description: 'Estimated reading time in minutes for this part (at least 1).',
          },
        },
        required: ['index', 'title', 'subtitle', 'content', 'focusPrompt', 'readingMinutes'],
      },
    },
  },
  required: ['title', 'author', 'topic', 'overview', 'estimatedTotalMinutes', 'parts'],
};

const EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    overallScore: {
      type: 'integer',
      description: 'Overall comprehension score from 0 to 100 based on accuracy, depth, and coverage.',
    },
    comprehensionLevel: {
      type: 'string',
      enum: ['Deep Synthesis', 'Strong Understanding', 'Developing Grasp', 'Surface Reading'],
      description: 'Qualitative comprehension tier matching the score and depth.',
    },
    headlineVerdict: {
      type: 'string',
      description: 'One crisp editorial sentence summarizing the reader’s grasp of the article.',
    },
    overallConclusion: {
      type: 'string',
      description:
        'A rich, honest 2 to 3 paragraph editorial conclusion (separated by \\n\\n) directly addressing the reader ("You...") explaining how well they understood the full article, how their part-by-part summaries connected into the author’s overarching argument, and what key nuances they grasped or overlooked.',
    },
    dimensions: {
      type: 'object',
      properties: {
        thesisAccuracy: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            note: { type: 'string' },
          },
          required: ['score', 'note'],
        },
        detailRetention: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            note: { type: 'string' },
          },
          required: ['score', 'note'],
        },
        ownWordsSynthesis: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            note: { type: 'string' },
          },
          required: ['score', 'note'],
        },
        logicalContinuity: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            note: { type: 'string' },
          },
          required: ['score', 'note'],
        },
      },
      required: ['thesisAccuracy', 'detailRetention', 'ownWordsSynthesis', 'logicalContinuity'],
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 specific ideas or arguments from the article the reader captured accurately.',
    },
    missedConcepts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          partIndex: { type: 'integer' },
          concept: { type: 'string' },
          whyItMatters: { type: 'string' },
        },
        required: ['partIndex', 'concept', 'whyItMatters'],
      },
      description: 'Important points or evidence in the full article omitted from the user summaries.',
    },
    misconceptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          partIndex: { type: 'integer' },
          userClaim: { type: 'string' },
          articleReality: { type: 'string' },
        },
        required: ['partIndex', 'userClaim', 'articleReality'],
      },
      description: 'Any factual inaccuracies or misreadings in the user summaries (empty array if none).',
    },
    partComparisons: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          partIndex: { type: 'integer' },
          partTitle: { type: 'string' },
          alignment: { type: 'string', enum: ['Strong', 'Partial', 'Needs Review'] },
          idealSummary: {
            type: 'string',
            description: 'A crisp 2-3 sentence model synthesis of what this part actually establishes.',
          },
          feedback: {
            type: 'string',
            description: 'Constructive comparison of the reader’s summary against the full text of this part.',
          },
          coveredAnchors: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Up to 3 short verbatim phrases (4 to 14 words each, copied word-for-word from this part’s original text) representing ideas the reader successfully captured in their summary.',
          },
          missedAnchors: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Up to 3 short verbatim phrases (4 to 14 words each, copied word-for-word from this part’s original text) representing important points the reader overlooked or missed.',
          },
        },
        required: [
          'partIndex',
          'partTitle',
          'alignment',
          'idealSummary',
          'feedback',
          'coveredAnchors',
          'missedAnchors',
        ],
      },
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 concrete, actionable reading comprehension habits for the reader’s next study.',
    },
  },
  required: [
    'overallScore',
    'comprehensionLevel',
    'headlineVerdict',
    'overallConclusion',
    'dimensions',
    'strengths',
    'missedConcepts',
    'misconceptions',
    'partComparisons',
    'recommendations',
  ],
};

const VOCABULARY_SCHEMA = {
  type: 'object',
  properties: {
    word: { type: 'string', description: 'The cleaned word or short phrase being defined.' },
    partOfSpeech: { type: 'string', description: 'Concise grammatical role (e.g., noun, verb, adjective, phrase).' },
    phonetic: { type: 'string', description: 'Simple readable pronunciation guide (e.g., /ˈfluː.ən.si/).' },
    definition: { type: 'string', description: 'Clear, plain-English definition of the term.' },
    contextualNuance: {
      type: 'string',
      description: '1–2 concise sentences explaining how the author specifically uses this word in the provided sentence.',
    },
    synonyms: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 close contextual synonyms.',
    },
  },
  required: ['word', 'partOfSpeech', 'phonetic', 'definition', 'contextualNuance', 'synonyms'],
};

function sanitizeSegmentedResponse(raw: Partial<SegmentedArticleResponse>): SegmentedArticleResponse {
  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const parts = rawParts
    .slice(0, SCHEMA_LIMITS.MAX_PARTS)
    .map((p, idx) => ({
      index: idx + 1,
      title: truncate(p?.title, SCHEMA_LIMITS.TITLE_MAX, `Part ${idx + 1}`),
      subtitle: truncate(p?.subtitle, SCHEMA_LIMITS.SUBTITLE_MAX, ''),
      content: truncate(p?.content, SCHEMA_LIMITS.PART_CONTENT_MAX, ''),
      focusPrompt: truncate(
        p?.focusPrompt,
        SCHEMA_LIMITS.FOCUS_PROMPT_MAX,
        'What is the central claim and supporting reasoning in this section?'
      ),
      readingMinutes: clampInt(p?.readingMinutes, 1, 120, 3),
    }))
    .filter((p) => p.content.length > 0);

  if (parts.length === 0) {
    throw new Error('Could not extract readable article text from the document.');
  }

  const totalMinutes = parts.reduce((acc, p) => acc + p.readingMinutes, 0);

  return {
    title: truncate(raw.title, SCHEMA_LIMITS.TITLE_MAX, 'Untitled Article'),
    author: truncate(raw.author, SCHEMA_LIMITS.AUTHOR_MAX, 'Unknown Author'),
    topic: truncate(raw.topic, SCHEMA_LIMITS.TOPIC_MAX, 'General Reading'),
    overview: truncate(
      raw.overview,
      SCHEMA_LIMITS.OVERVIEW_MAX,
      'A structured reading study prepared for section-by-section summarization.'
    ),
    estimatedTotalMinutes: clampInt(raw.estimatedTotalMinutes, 1, 600, Math.max(1, totalMinutes)),
    parts,
  };
}

function sanitizeEvaluationResponse(
  raw: Partial<EvaluationResult>,
  partCount: number
): EvaluationResult {
  const allowedLevels = new Set([
    'Deep Synthesis',
    'Strong Understanding',
    'Developing Grasp',
    'Surface Reading',
  ]);
  const allowedAlignments = new Set(['Strong', 'Partial', 'Needs Review']);

  const overallScore = clampInt(raw.overallScore, 0, 100, 70);
  const rawLevel = typeof raw.comprehensionLevel === 'string' ? raw.comprehensionLevel : '';
  const comprehensionLevel = (
    allowedLevels.has(rawLevel)
      ? rawLevel
      : overallScore >= 85
        ? 'Deep Synthesis'
        : overallScore >= 70
          ? 'Strong Understanding'
          : overallScore >= 50
            ? 'Developing Grasp'
            : 'Surface Reading'
  ) as EvaluationResult['comprehensionLevel'];

  const safeDim = (d: Partial<{ score: number; note: string }> | undefined) => ({
    score: clampInt(d?.score, 0, 100, overallScore),
    note: truncate(d?.note, SCHEMA_LIMITS.NOTE_MAX, 'Evaluated against the full source text.'),
  });

  return {
    overallScore,
    comprehensionLevel,
    headlineVerdict: truncate(
      raw.headlineVerdict,
      SCHEMA_LIMITS.VERDICT_MAX,
      'Your summaries show engagement with the article’s main ideas.'
    ),
    overallConclusion: truncate(
      raw.overallConclusion,
      SCHEMA_LIMITS.CONCLUSION_MAX,
      'Your section summaries were compared against the full text of the article.'
    ),
    dimensions: {
      thesisAccuracy: safeDim(raw.dimensions?.thesisAccuracy),
      detailRetention: safeDim(raw.dimensions?.detailRetention),
      ownWordsSynthesis: safeDim(raw.dimensions?.ownWordsSynthesis),
      logicalContinuity: safeDim(raw.dimensions?.logicalContinuity),
    },
    strengths: (Array.isArray(raw.strengths) ? raw.strengths : [])
      .slice(0, SCHEMA_LIMITS.MAX_STRENGTHS)
      .map((s) => truncate(s, SCHEMA_LIMITS.LIST_ITEM_MAX))
      .filter(Boolean),
    missedConcepts: (Array.isArray(raw.missedConcepts) ? raw.missedConcepts : [])
      .slice(0, SCHEMA_LIMITS.MAX_MISSED)
      .map((m) => ({
        partIndex: clampInt(m?.partIndex, 1, Math.max(1, partCount), 1),
        concept: truncate(m?.concept, SCHEMA_LIMITS.TITLE_MAX, 'Key concept'),
        whyItMatters: truncate(m?.whyItMatters, SCHEMA_LIMITS.LIST_ITEM_MAX, ''),
      }))
      .filter((m) => m.concept.length > 0),
    misconceptions: (Array.isArray(raw.misconceptions) ? raw.misconceptions : [])
      .slice(0, SCHEMA_LIMITS.MAX_MISCONCEPTIONS)
      .map((m) => ({
        partIndex: clampInt(m?.partIndex, 1, Math.max(1, partCount), 1),
        userClaim: truncate(m?.userClaim, SCHEMA_LIMITS.LIST_ITEM_MAX, ''),
        articleReality: truncate(m?.articleReality, SCHEMA_LIMITS.LIST_ITEM_MAX, ''),
      }))
      .filter((m) => m.userClaim.length > 0 && m.articleReality.length > 0),
    partComparisons: (Array.isArray(raw.partComparisons) ? raw.partComparisons : [])
      .slice(0, SCHEMA_LIMITS.MAX_PARTS)
      .map((pc, idx) => ({
        partIndex: clampInt(pc?.partIndex, 1, Math.max(1, partCount), idx + 1),
        partTitle: truncate(pc?.partTitle, SCHEMA_LIMITS.TITLE_MAX, `Part ${idx + 1}`),
        alignment: (
          typeof pc?.alignment === 'string' && allowedAlignments.has(pc.alignment)
            ? pc.alignment
            : 'Partial'
        ) as EvaluationResult['partComparisons'][number]['alignment'],
        idealSummary: truncate(pc?.idealSummary, SCHEMA_LIMITS.OVERVIEW_MAX, ''),
        feedback: truncate(pc?.feedback, SCHEMA_LIMITS.OVERVIEW_MAX, ''),
        coveredAnchors: (Array.isArray(pc?.coveredAnchors) ? pc.coveredAnchors : [])
          .slice(0, SCHEMA_LIMITS.MAX_ANCHORS_PER_PART)
          .map((a) => truncate(a, SCHEMA_LIMITS.ANCHOR_MAX))
          .filter((a) => a.length >= 4),
        missedAnchors: (Array.isArray(pc?.missedAnchors) ? pc.missedAnchors : [])
          .slice(0, SCHEMA_LIMITS.MAX_ANCHORS_PER_PART)
          .map((a) => truncate(a, SCHEMA_LIMITS.ANCHOR_MAX))
          .filter((a) => a.length >= 4),
      })),
    recommendations: (Array.isArray(raw.recommendations) ? raw.recommendations : [])
      .slice(0, SCHEMA_LIMITS.MAX_RECOMMENDATIONS)
      .map((r) => truncate(r, SCHEMA_LIMITS.LIST_ITEM_MAX))
      .filter(Boolean),
  };
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/articles/segment',
    (req, res, next) => {
      const contentType = req.headers['content-type'] || '';
      if (contentType.includes('multipart/form-data')) {
        upload.single('file')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req, res) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          res.status(500).json({
            error: 'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
          });
          return;
        }

        const rawGranularity = (req.body?.granularity as string) || 'balanced';
        const granularity: ReadingGranularity =
          rawGranularity === 'focused' || rawGranularity === 'detailed'
            ? rawGranularity
            : 'balanced';

        const granularityNote = getGranularityInstruction(granularity);
        const systemInstruction =
          'You are an exacting literary editor preparing articles for active reading comprehension study. ' +
          'Extract the COMPLETE, authentic text of the article faithfully without summarizing or condensing the author’s prose. ' +
          'Clean up PDF formatting artifacts (hyphenated line wraps, stray page numbers, running headers/footers), ' +
          'preserve clear paragraph breaks using double newlines (\\n\\n), and partition the full article into logical, sequential reading parts. ' +
          'Return valid JSON strictly conforming to the requested schema.';

        let inputBlocks: Array<
          | { type: 'document'; mime_type: 'application/pdf'; data: string }
          | { type: 'text'; text: string }
        >;

        if (req.file) {
          const base64Pdf = req.file.buffer.toString('base64');
          const fileTitleHint = req.file.originalname.replace(/\.pdf$/i, '');
          inputBlocks = [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: base64Pdf,
            },
            {
              type: 'text',
              text:
                `Extract the full readable article text from this PDF (filename hint: "${fileTitleHint}") ` +
                `and divide it into cohesive sequential sections for close reading.\n\n` +
                `Segmentation requirement: ${granularityNote}\n` +
                `Important: Keep the author's real prose intact inside each part's "content" field so the user can read the actual article in full. ` +
                `Do not omit paragraphs or rewrite the text into a summary.`,
            },
          ];
        } else {
          const articleText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
          const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
          if (articleText.length < 200) {
            res.status(400).json({
              error: 'Please upload a PDF file or provide at least 200 characters of article text.',
            });
            return;
          }
          if (articleText.length > 150000) {
            res.status(400).json({
              error: 'Article text exceeds the 150,000-character limit. Please upload a shorter article.',
            });
            return;
          }

          inputBlocks = [
            {
              type: 'text',
              text:
                `Prepare the following article for part-by-part reading comprehension study.\n` +
                (customTitle ? `Suggested title: "${customTitle}"\n` : '') +
                `Segmentation requirement: ${granularityNote}\n` +
                `Keep the author's full original prose intact inside each part's "content" field (separated into paragraphs with \\n\\n). Do not condense the prose.\n\n` +
                `--- ARTICLE TEXT ---\n${articleText}`,
            },
          ];
        }

        const interaction = await withRetry(() =>
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: inputBlocks,
            system_instruction: systemInstruction,
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: SEGMENTATION_SCHEMA,
            },
          })
        );

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          throw new Error('The model returned an empty response while parsing the document.');
        }

        const parsed = JSON.parse(rawJson) as Partial<SegmentedArticleResponse>;
        const sanitized = sanitizeSegmentedResponse(parsed);
        res.json(sanitized);
      } catch (err) {
        console.error('Error in /api/articles/segment:', err);
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.post('/api/articles/evaluate', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
        });
        return;
      }

      const title = truncate(req.body?.title, SCHEMA_LIMITS.TITLE_MAX, 'Untitled Article');
      const author = truncate(req.body?.author, SCHEMA_LIMITS.AUTHOR_MAX, 'Unknown Author');
      const rawParts: Array<{ index?: number; title?: string; content?: string; summary?: string }> =
        Array.isArray(req.body?.parts) ? req.body.parts : [];

      if (rawParts.length === 0) {
        res.status(400).json({ error: 'Article parts are required for comprehension evaluation.' });
        return;
      }

      const normalizedParts = rawParts.slice(0, SCHEMA_LIMITS.MAX_PARTS).map((p, idx) => ({
        index: clampInt(p?.index, 1, SCHEMA_LIMITS.MAX_PARTS, idx + 1),
        title: truncate(p?.title, SCHEMA_LIMITS.TITLE_MAX, `Part ${idx + 1}`),
        content: truncate(p?.content, SCHEMA_LIMITS.PART_CONTENT_MAX, ''),
        summary: truncate(p?.summary, SCHEMA_LIMITS.SUMMARY_MAX, ''),
      }));

      const summarizedCount = normalizedParts.filter((p) => p.summary.length > 0).length;
      if (summarizedCount === 0) {
        res.status(400).json({
          error: 'Please write summaries for the article parts before requesting an evaluation.',
        });
        return;
      }

      const fullArticleText = normalizedParts
        .map((p) => `### Part ${p.index}: ${p.title}\n${p.content}`)
        .join('\n\n');

      const userSummariesText = normalizedParts
        .map(
          (p) =>
            `### Reader's Summary for Part ${p.index} (${p.title})\n` +
            (p.summary.length > 0 ? p.summary : '[No summary written by reader for this part]')
        )
        .join('\n\n');

      const systemInstruction =
        'You are a thoughtful, rigorous reading comprehension mentor and editorial critic. ' +
        'Compare the reader’s section-by-section summaries carefully against the COMPLETE original article. ' +
        'Judge genuine understanding—not surface word-matching. Reward accurate synthesis in the reader’s own words, ' +
        'point out specific arguments, evidence, or structural shifts they missed, gently correct any misreadings, ' +
        'and write a deeply insightful multi-paragraph conclusion explaining how well they understood the whole piece. ' +
        'Be honest, specific, encouraging, and grounded strictly in the article text.';

      const prompt =
        `Article: "${title}" by ${author}\n\n` +
        `================ FULL ORIGINAL ARTICLE ================\n${fullArticleText}\n\n` +
        `================ READER'S PART-BY-PART SUMMARIES ================\n${userSummariesText}\n\n` +
        `Evaluate the reader's overall comprehension across the entire article and for each individual part (${normalizedParts.length} parts total). ` +
        `Include a partComparison entry for every part from 1 to ${normalizedParts.length}.`;

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EVALUATION_SCHEMA,
          },
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error('The model returned an empty evaluation response.');
      }

      const parsed = JSON.parse(rawJson) as Partial<EvaluationResult>;
      const sanitized = sanitizeEvaluationResponse(parsed, normalizedParts.length);
      res.json(sanitized);
    } catch (err) {
      console.error('Error in /api/articles/evaluate:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/articles/define', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.',
        });
        return;
      }

      const word = truncate(req.body?.word, 120, '');
      const contextSentence = truncate(req.body?.contextSentence, 1200, '');
      const articleTitle = truncate(req.body?.articleTitle, 240, 'this article');

      if (!word) {
        res.status(400).json({ error: 'Please select a word or phrase to define.' });
        return;
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input:
            `Define the selected term "${word}" as it appears in the article "${articleTitle}".\n` +
            (contextSentence ? `Surrounding passage: "${contextSentence}"\n` : '') +
            `Provide a crisp dictionary definition, simple pronunciation, contextual nuance in this specific passage, and 2–4 contextual synonyms.`,
          system_instruction:
            'You are a scholarly literary lexicographer assisting an active reader. Be crisp, accurate, and directly tied to the passage context.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: VOCABULARY_SCHEMA,
          },
        })
      );

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error('Could not generate a definition right now.');
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        word: truncate(parsed?.word, 120, word),
        partOfSpeech: truncate(parsed?.partOfSpeech, 40, 'term'),
        phonetic: truncate(parsed?.phonetic, 80, ''),
        definition: truncate(parsed?.definition, 600, ''),
        contextualNuance: truncate(parsed?.contextualNuance, 600, ''),
        synonyms: (Array.isArray(parsed?.synonyms) ? parsed.synonyms : [])
          .slice(0, 5)
          .map((s: unknown) => truncate(s, 60))
          .filter(Boolean),
      });
    } catch (err) {
      console.error('Error in /api/articles/define:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio server running on http://localhost:${PORT}`);
  });
}

startServer();
