import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  FileUp,
  Loader2,
  X,
} from 'lucide-react';
import type {
  ProjectSourceType,
  ReadingGranularity,
  SegmentedArticleResponse,
} from '../types';

interface UploadViewProps {
  onBack: () => void;
  onArticleReady: (params: {
    article: SegmentedArticleResponse;
    sourceType: ProjectSourceType;
    fileName: string;
  }) => Promise<void>;
}

export function UploadView({ onBack, onArticleReady }: UploadViewProps) {
  const [sourceTab, setSourceTab] = useState<'pdf' | 'text'>('pdf');
  const [granularity, setGranularity] = useState<ReadingGranularity>('balanced');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePicked = (file: File | null) => {
    setError(null);
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setError('Please select a valid PDF document (.pdf).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('PDF files must be 15 MB or smaller.');
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFilePicked(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (sourceTab === 'pdf' && !selectedFile) {
      setError('Please choose a PDF file to upload.');
      return;
    }
    if (sourceTab === 'text' && pastedText.trim().length < 30) {
      setError('Please paste at least 30 characters of article text to segment.');
      return;
    }

    try {
      setProcessingStage(
        sourceTab === 'pdf'
          ? 'Reading PDF and dividing the article into logical parts…'
          : 'Analyzing article structure and dividing into reading parts…'
      );

      let response: Response;
      if (sourceTab === 'pdf' && selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('granularity', granularity);
        response = await fetch('/api/articles/segment', {
          method: 'POST',
          body: formData,
        });
      } else {
        response = await fetch('/api/articles/segment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: pastedTitle.trim(),
            text: pastedText.trim(),
            granularity,
          }),
        });
      }

      const rawBody = await response.text();
      let data: Record<string, unknown> = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
      } catch {
        throw new Error(
          response.ok
            ? 'Received an unexpected response from the server. Please try again.'
            : `Server error (${response.status}). Please try again.`
        );
      }

      if (!response.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Could not process the article.'
        );
      }

      setProcessingStage('Saving reading project to this device…');
      await onArticleReady({
        article: data as unknown as SegmentedArticleResponse,
        sourceType: sourceTab,
        fileName:
          sourceTab === 'pdf' && selectedFile
            ? selectedFile.name
            : `${(pastedTitle.trim() || String(data.title || 'article')).slice(0, 60)}.txt`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while preparing the study.');
      setProcessingStage(null);
    }
  };

  const isBusy = processingStage !== null;

  return (
    <motion.main
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-[920px] mx-auto px-6 lg:px-10 py-12 lg:py-16"
    >
      <button
        type="button"
        onClick={onBack}
        disabled={isBusy}
        className="inline-flex items-center gap-2 text-sm text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] mb-8 transition-colors disabled:opacity-50"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Library</span>
      </button>

      <div className="rounded-2xl bg-white dark:bg-[#131E2E] border border-[#E2E8F0] dark:border-[#243449] shadow-sm p-8 sm:p-10">
        <div className="pb-8 border-b border-[#EFF4FA] dark:border-[#1E2C40] mb-8">
          <p className="text-xs tracking-wide text-[#157A56] dark:text-[#34D399] font-medium mb-2">
            New Reading Project
          </p>
          <h1 className="text-3xl font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-3">
            Prepare an article for close study
          </h1>
          <p className="text-base text-[#52657D] dark:text-[#94A3B8] leading-relaxed max-w-2xl">
            Upload a PDF essay, journal article, or report. Folio extracts the full readable prose,
            partitions it into sequential parts, and saves the project automatically on this device.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div>
            <label className="block text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-3">
              Source Material
            </label>
            <div className="inline-flex p-1 rounded-xl bg-[#EDF2F7] dark:bg-[#0F1826] border border-[#E2E8F0] dark:border-[#1E2C40]">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setSourceTab('pdf');
                  setError(null);
                }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  sourceTab === 'pdf'
                    ? 'bg-white dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] shadow-2xs'
                    : 'text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                }`}
              >
                Upload PDF File
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setSourceTab('text');
                  setError(null);
                }}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  sourceTab === 'text'
                    ? 'bg-white dark:bg-[#1B314D] text-[#1D2D44] dark:text-[#F1F5F9] shadow-2xs'
                    : 'text-[#52657D] dark:text-[#94A3B8] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9]'
                }`}
              >
                Paste Article Text
              </button>
            </div>
          </div>

          {sourceTab === 'pdf' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                disabled={isBusy}
                onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
                className="hidden"
              />

              {!selectedFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!isBusy) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  onClick={() => !isBusy && fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-2xl border-2 border-dashed p-12 text-center transition-colors cursor-pointer ${
                    dragActive
                      ? 'border-[#157A56] dark:border-[#34D399] bg-[#EBF3FE]/60 dark:bg-[#1B314D]/40'
                      : 'border-[#CBD5E1] dark:border-[#2B3B52] bg-[#F8FAFC] dark:bg-[#0F1826] hover:border-[#93C5FD] dark:hover:border-[#60A5FA]'
                  }`}
                >
                  <FileUp className="w-8 h-8 text-[#157A56] dark:text-[#34D399] mx-auto mb-4" />
                  <p className="text-lg font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-1.5">
                    Drop your PDF article here, or browse your computer
                  </p>
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                    Supports essays, academic papers, and multi-column PDFs up to 15 MB.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#E2E8F0] dark:border-[#243449] p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-[#EBF3FE] dark:bg-[#1B314D] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-[#157A56] dark:text-[#34D399]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-base font-medium text-[#1D2D44] dark:text-[#F1F5F9] truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mt-0.5">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to segment
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Remove selected PDF"
                    className="p-2 rounded-lg text-[#64748B] hover:text-[#1D2D44] dark:hover:text-[#F1F5F9] disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="article-title"
                  className="block text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-2"
                >
                  Article Title (optional)
                </label>
                <input
                  id="article-title"
                  type="text"
                  disabled={isBusy}
                  value={pastedTitle}
                  onChange={(e) => setPastedTitle(e.target.value)}
                  placeholder="e.g., On the Architecture of Attention"
                  className="w-full px-4 py-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#CBD5E1] dark:border-[#243449] text-base text-[#1D2D44] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
                />
              </div>

              <div>
                <label
                  htmlFor="article-body"
                  className="block text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-2"
                >
                  Full Article Text
                </label>
                <textarea
                  id="article-body"
                  rows={10}
                  disabled={isBusy}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste the complete text of the article you wish to study…"
                  className="w-full p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0F1826] border border-[#CBD5E1] dark:border-[#243449] text-base leading-relaxed text-[#1D2D44] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
                />
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mt-2">
                  {pastedText.trim().length.toLocaleString()} characters
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-[#1D2D44] dark:text-[#F1F5F9] mb-3">
              Reading Segmentation Depth
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(
                [
                  {
                    id: 'focused',
                    title: 'Focused Study',
                    desc: '3–4 substantial chapters for brisk essays.',
                  },
                  {
                    id: 'balanced',
                    title: 'Balanced Cadence',
                    desc: '4–6 measured sections for most articles.',
                  },
                  {
                    id: 'detailed',
                    title: 'Deep Breakdown',
                    desc: '6–9 fine-grained parts for dense papers.',
                  },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setGranularity(option.id)}
                  className={`text-left p-5 rounded-xl border transition-colors ${
                    granularity === option.id
                      ? 'border-[#93C5FD] dark:border-[#60A5FA] bg-[#EBF3FE] dark:bg-[#1B314D]'
                      : 'border-[#E2E8F0] dark:border-[#243449] bg-[#F8FAFC] dark:bg-[#0F1826] hover:border-[#CBD5E1] dark:hover:border-[#3B5578]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#1D2D44] dark:text-[#F1F5F9]">
                    {option.title}
                  </p>
                  <p className="text-xs text-[#52657D] dark:text-[#94A3B8] mt-1 leading-relaxed">
                    {option.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-xl bg-[#FEF3C7]/40 dark:bg-[#B45309]/15 border border-[#B45309]/35 text-sm text-[#B45309] dark:text-[#FBBF24]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {processingStage && (
            <div className="flex items-center gap-3 p-5 rounded-xl bg-[#EBF3FE] dark:bg-[#1B314D] border border-[#93C5FD]/60 dark:border-[#3B82F6]/40 text-sm text-[#0F2942] dark:text-[#DBEAFE]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{processingStage}</span>
            </div>
          )}

          <div className="pt-5 border-t border-[#EFF4FA] dark:border-[#1E2C40] flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              The complete original prose is preserved and formatted in Lora.
            </p>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#93C5FD] hover:bg-[#7BB7FC] text-[#0F2942] text-sm font-semibold shadow-2xs disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Preparing Study…</span>
                </>
              ) : (
                <span>Segment Article & Begin Reading</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </motion.main>
  );
}
