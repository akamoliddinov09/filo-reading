import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { extractText, getDocumentProxy, getMeta } from 'unpdf';
import type {
  EvaluationResult,
  ReadingGranularity,
  SegmentedArticleResponse,
} from './src/types.ts';
import { SCHEMA_LIMITS } from './src/types.ts';
import { segmentArticleLocally } from './src/utils/articleSegmenter.ts';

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

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced) as T;
    }
    throw new Error('The AI response was not valid JSON. Please try again.');
  }
}

let hydrogenCooldownUntil = 0;

function isFallbackableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('service_unavailable') ||
    msg.includes('Rate limit exceeded') ||
    msg.toLowerCase().includes('timeout') ||
    msg.toLowerCase().includes('timed out') ||
    name.toLowerCase().includes('timeout') ||
    name === 'AbortError'
  );
}

async function runGeminiInteraction(params: {
  input:
    | string
    | Array<
        | { type: 'document'; mime_type: 'application/pdf'; data: string }
        | { type: 'text'; text: string }
      >;
  systemInstruction: string;
}): Promise<string> {
  // Primary model: gemini-4-hydrogen (fast fail on 429/503/timeout so requests never hang)
  if (Date.now() >= hydrogenCooldownUntil) {
    try {
      const primary = await ai.interactions.create(
        {
          model: 'gemini-4-hydrogen',
          input: params.input,
          system_instruction: params.systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        },
        { maxRetries: 0, timeout: 15_000 }
      );
      const out = primary.output_text?.trim();
      if (out) return out;
    } catch (err) {
      if (!isFallbackableError(err)) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('Rate limit') || msg.includes('RESOURCE_EXHAUSTED')) {
        hydrogenCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
      console.warn('gemini-4-hydrogen unavailable/rate-limited; falling back to gemini-3.5-flash-lite.');
    }
  }

  // Fallback model: gemini-3.5-flash-lite (separate free-tier quota, fast)
  const fallback = await ai.interactions.create(
    {
      model: 'gemini-3.5-flash-lite',
      input: params.input,
      system_instruction: params.systemInstruction,
      store: false,
    },
    { maxRetries: 1, timeout: 40_000 }
  );

  const fallbackOut = fallback.output_text?.trim();
  if (!fallbackOut) {
    throw new Error('The AI model returned an empty response. Please try again.');
  }
  return fallbackOut;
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
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429') || raw.includes('Rate limit')) {
    return {
      status: 429,
      message:
        'The AI service reached its current rate limit. Please wait a moment and try again, or select a paid API key in Settings > Secrets.',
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

const SEGMENTATION_JSON_CONTRACT = `{
  "title": "Clean, accurate title of the article",
  "author": "Author name(s) if present, otherwise \\"Unknown Author\\"",
  "topic": "Concise subject discipline (e.g., Philosophy, Cognitive Science, Economics)",
  "overview": "A brief 2-sentence editorial deck introducing the article without spoiling its full conclusion.",
  "estimatedTotalMinutes": 8,
  "parts": [
    {
      "index": 1,
      "title": "Short editorial heading for this part",
      "subtitle": "One concise line framing what this section examines",
      "content": "Full, clean prose of this part extracted faithfully from the source, separated into paragraphs with \\\\n\\\\n. Do NOT summarize or omit prose.",
      "focusPrompt": "One thoughtful comprehension question to guide the reader as they write their summary of this part.",
      "readingMinutes": 2
    }
  ]
}`;

const EVALUATION_JSON_CONTRACT = `{
  "overallScore": 84,
  "comprehensionLevel": "Deep Synthesis | Strong Understanding | Developing Grasp | Surface Reading",
  "headlineVerdict": "One crisp editorial sentence summarizing the reader's grasp of the article.",
  "overallConclusion": "Rich, honest 2 to 3 paragraph editorial conclusion separated by \\\\n\\\\n directly addressing the reader (\\"You...\\").",
  "dimensions": {
    "thesisAccuracy": { "score": 86, "note": "Concise evaluation note." },
    "detailRetention": { "score": 80, "note": "Concise evaluation note." },
    "ownWordsSynthesis": { "score": 88, "note": "Concise evaluation note." },
    "logicalContinuity": { "score": 82, "note": "Concise evaluation note." }
  },
  "strengths": ["Specific idea 1 captured accurately", "Specific idea 2 captured accurately"],
  "missedConcepts": [
    { "partIndex": 1, "concept": "Important omitted point", "whyItMatters": "Why it matters to the thesis." }
  ],
  "misconceptions": [
    { "partIndex": 1, "userClaim": "Claim made by reader", "articleReality": "What the article actually states" }
  ],
  "partComparisons": [
    {
      "partIndex": 1,
      "partTitle": "Part title",
      "alignment": "Strong | Partial | Needs Review",
      "idealSummary": "Crisp 2-3 sentence model synthesis of this part.",
      "feedback": "Constructive comparison of the reader's summary against the full text of this part.",
      "coveredAnchors": ["Short verbatim 4-14 word phrase from this part's original text that the reader captured"],
      "missedAnchors": ["Short verbatim 4-14 word phrase from this part's original text that the reader missed"]
    }
  ],
  "recommendations": ["Concrete reading habit 1", "Concrete reading habit 2"]
}`;

const VOCABULARY_JSON_CONTRACT = `{
  "word": "Cleaned word or short phrase",
  "partOfSpeech": "noun | verb | adjective | adverb | phrase",
  "phonetic": "/simple pronunciation/",
  "definition": "Clear, plain-English definition of the term.",
  "contextualNuance": "1-2 concise sentences explaining how the author specifically uses this word in the provided passage.",
  "synonyms": ["synonym 1", "synonym 2", "synonym 3"]
}`;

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

  app.use(express.json({ limit: '10mb' }));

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
        const rawGranularity = (req.body?.granularity as string) || 'balanced';
        const granularity: ReadingGranularity =
          rawGranularity === 'focused' || rawGranularity === 'detailed'
            ? rawGranularity
            : 'balanced';

        if (req.file) {
          // 1. Extract text directly from the PDF buffer using unpdf (fast, exact, zero AI quota)
          let extractedPages: string[] = [];
          let metaTitle = '';
          let metaAuthor = '';

          try {
            const pdfData = new Uint8Array(req.file.buffer);
            const pdfProxy = await getDocumentProxy(pdfData);
            const [meta, textResult] = await Promise.all([
              getMeta(pdfProxy).catch(() => null),
              extractText(pdfProxy, { mergePages: false }),
            ]);

            if (meta?.info && typeof meta.info === 'object') {
              const info = meta.info as unknown as Record<string, unknown>;
              if (typeof info.Title === 'string') metaTitle = info.Title.trim();
              if (typeof info.Author === 'string') metaAuthor = info.Author.trim();
            }

            if (Array.isArray(textResult.text)) {
              extractedPages = textResult.text.map((p) => String(p ?? ''));
            } else if (typeof textResult.text === 'string') {
              extractedPages = [textResult.text];
            }
          } catch (pdfErr) {
            console.warn('Direct PDF text extraction failed, trying AI OCR fallback:', pdfErr);
          }

          const combinedLength = extractedPages.join(' ').replace(/\s+/g, ' ').trim().length;

          if (combinedLength >= 40) {
            const segmented = segmentArticleLocally({
              pages: extractedPages,
              titleHint: metaTitle,
              authorHint: metaAuthor,
              fileName: req.file.originalname,
              granularity,
            });
            res.json(segmented);
            return;
          }

          // 2. Scanned / image-only PDF fallback using Gemini OCR
          if (!process.env.GEMINI_API_KEY) {
            res.status(422).json({
              error:
                'This PDF appears to contain scanned images rather than selectable text, and no AI OCR key is configured.',
            });
            return;
          }

          const base64Pdf = req.file.buffer.toString('base64');
          const fileTitleHint = req.file.originalname.replace(/\.pdf$/i, '');
          const granularityNote = getGranularityInstruction(granularity);
          const systemInstruction =
            'You are an exacting literary editor preparing scanned PDF articles for active reading comprehension study. ' +
            'Extract the COMPLETE, authentic text of the article faithfully without summarizing or condensing the author’s prose. ' +
            'Clean up PDF formatting artifacts, preserve paragraph breaks using double newlines (\\n\\n), and partition into logical sequential parts.\n\n' +
            'CRITICAL OUTPUT REQUIREMENT: Return ONLY a single valid JSON object (no markdown fences, no commentary) matching this structure:\n' +
            SEGMENTATION_JSON_CONTRACT;

          const rawOutput = await runGeminiInteraction({
            input: [
              { type: 'document', mime_type: 'application/pdf', data: base64Pdf },
              {
                type: 'text',
                text:
                  `Extract the full readable article text from this scanned PDF (filename hint: "${fileTitleHint}") ` +
                  `and divide it into cohesive sequential sections.\n${granularityNote}\nOutput ONLY valid JSON.`,
              },
            ],
            systemInstruction,
          });

          const parsed = extractJsonObject<Partial<SegmentedArticleResponse>>(rawOutput);
          res.json(sanitizeSegmentedResponse(parsed));
          return;
        }

        // Copy-pasted article text: fast, exact local structural segmentation
        const articleText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
        const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

        if (articleText.length < 30) {
          res.status(400).json({
            error: 'Please upload a PDF file or paste at least 30 characters of article text.',
          });
          return;
        }
        if (articleText.length > 150000) {
          res.status(400).json({
            error: 'Article text exceeds the 150,000-character limit. Please upload a shorter article.',
          });
          return;
        }

        const segmented = segmentArticleLocally({
          rawText: articleText,
          titleHint: customTitle,
          granularity,
        });
        res.json(segmented);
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
        'Be honest, specific, encouraging, and grounded strictly in the article text.\n\n' +
        'CRITICAL OUTPUT REQUIREMENT: Return ONLY a single valid JSON object (no markdown fences, no commentary, no extra text) strictly matching this exact structure:\n' +
        EVALUATION_JSON_CONTRACT;

      const prompt =
        `Article: "${title}" by ${author}\n\n` +
        `================ FULL ORIGINAL ARTICLE ================\n${fullArticleText}\n\n` +
        `================ READER'S PART-BY-PART SUMMARIES ================\n${userSummariesText}\n\n` +
        `Evaluate the reader's overall comprehension across the entire article and for each individual part (${normalizedParts.length} parts total). ` +
        `Include a partComparison entry for every part from 1 to ${normalizedParts.length}, including coveredAnchors and missedAnchors copied verbatim from each part's original text. Output ONLY valid JSON.`;

      const rawOutput = await runGeminiInteraction({
        input: prompt,
        systemInstruction,
      });

      const parsed = extractJsonObject<Partial<EvaluationResult>>(rawOutput);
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

      const rawOutput = await runGeminiInteraction({
        input:
          `Define the selected term "${word}" as it appears in the article "${articleTitle}".\n` +
          (contextSentence ? `Surrounding passage: "${contextSentence}"\n` : '') +
          `Provide a crisp dictionary definition, simple pronunciation, contextual nuance in this specific passage, and 2–4 contextual synonyms. Output ONLY valid JSON.`,
        systemInstruction:
          'You are a scholarly literary lexicographer assisting an active reader. Be crisp, accurate, and directly tied to the passage context.\n\n' +
          'CRITICAL OUTPUT REQUIREMENT: Return ONLY a single valid JSON object (no markdown fences, no commentary) matching this exact structure:\n' +
          VOCABULARY_JSON_CONTRACT,
      });

      const parsed = extractJsonObject<Record<string, unknown>>(rawOutput);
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
