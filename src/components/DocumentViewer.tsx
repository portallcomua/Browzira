import { ArrowLeft, ChevronDown, ChevronUp, Code, Eye, FileText, Server } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { IndexedLocalFile } from '../types/browzira';
import { buildHighlightedSegments } from '../utils/localIndexDb';

interface DocumentViewerProps {
  file: IndexedLocalFile;
  highlightQuery?: string;
  onBackToSearch?: () => void;
}

export function DocumentViewer({ file, highlightQuery = '', onBackToSearch }: DocumentViewerProps) {
  const isHtml = file.ext === 'html' || file.ext === 'htm';
  const [viewMode, setViewMode] = useState<'preview' | 'text'>(
    file.folderType === 'openserver' && isHtml ? 'preview' : 'text'
  );
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const terms = useMemo(() => {
    const clean = highlightQuery.trim();
    if (!clean) return [];
    const words = clean.split(/\s+/).filter((w) => w.length >= 2);
    return words.length > 1 ? [clean, ...words] : [clean];
  }, [highlightQuery]);

  const segments = useMemo(() => buildHighlightedSegments(file.content, terms), [file.content, terms]);

  const matchCount = useMemo(() => segments.filter((s) => s.highlighted).length, [segments]);

  useEffect(() => {
    setActiveMatchIdx(0);
  }, [file.id, highlightQuery]);

  useEffect(() => {
    if (viewMode !== 'text' || matchCount === 0) return;
    const marks = containerRef.current?.querySelectorAll('mark[data-hit="true"]');
    const target = marks?.[activeMatchIdx];
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  }, [activeMatchIdx, matchCount, viewMode]);

  const jumpPrev = () => {
    if (matchCount === 0) return;
    setActiveMatchIdx((prev) => (prev - 1 + matchCount) % matchCount);
  };

  const jumpNext = () => {
    if (matchCount === 0) return;
    setActiveMatchIdx((prev) => (prev + 1) % matchCount);
  };

  const sizeLabel =
    file.sizeBytes >= 1024
      ? `${(file.sizeBytes / 1024).toFixed(1)} КБ`
      : `${file.sizeBytes} Б`;

  let runningHitCounter = -1;

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Document Header Bar */}
      <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToSearch && (
            <button
              type="button"
              onClick={onBackToSearch}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>До результатів</span>
            </button>
          )}
          {file.folderType === 'openserver' ? (
            <Server className="w-4 h-4 text-blue-600 shrink-0" />
          ) : (
            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">{file.name}</div>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
              {file.fullPathLabel} · {sizeLabel} · .{file.ext}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isHtml && (
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Сторінка</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('text')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  viewMode === 'text'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Code className="w-3.5 h-3.5" />
                <span>Код / Текст</span>
              </button>
            </div>
          )}

          {viewMode === 'text' && matchCount > 0 && (
            <div className="inline-flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 bg-white dark:bg-slate-900">
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Збіг {activeMatchIdx + 1} / {matchCount}
              </span>
              <button
                type="button"
                onClick={jumpPrev}
                aria-label="Попередній збіг"
                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={jumpNext}
                aria-label="Наступний збіг"
                className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Document Body */}
      {viewMode === 'preview' && isHtml ? (
        <iframe
          title={file.name}
          sandbox=""
          srcDoc={file.content}
          className="flex-1 w-full bg-white border-0"
        />
      ) : (
        <div ref={containerRef} className="flex-1 overflow-y-auto p-4 sm:p-8">
          <div className="max-w-4xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
            <pre
              className={`whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200 ${
                ['php', 'js', 'ts', 'tsx', 'css', 'json', 'sql', 'html', 'htm', 'xml', 'csv'].includes(
                  file.ext
                )
                  ? 'font-mono text-[13px]'
                  : 'font-sans text-[15px]'
              }`}
            >
              {segments.map((seg, idx) => {
                if (!seg.highlighted) {
                  return <span key={idx}>{seg.text}</span>;
                }
                runningHitCounter += 1;
                const isActive = runningHitCounter === activeMatchIdx;
                return (
                  <mark
                    key={idx}
                    data-hit="true"
                    className={`browzira-hit ${isActive ? 'browzira-hit-active' : ''}`}
                  >
                    {seg.text}
                  </mark>
                );
              })}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
