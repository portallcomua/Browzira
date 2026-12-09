import { ExternalLink, ShieldCheck, Zap } from 'lucide-react';
import type { WebPagePayload } from '../types/browzira';

interface WebPageViewProps {
  page: WebPagePayload;
  turboMode: boolean;
  onToggleTurbo: () => void;
}

export function WebPageView({ page, turboMode, onToggleTurbo }: WebPageViewProps) {
  const savedKb = Math.max(0, Math.round((page.rawBytes - page.cleanBytes) / 1024));
  const totalKb = Math.max(1, Math.round(page.cleanBytes / 1024));

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950">
      {/* Compact Performance & Safety Info Strip */}
      <div className="px-4 py-1.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <span className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-200 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Відкрито в Browzira</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{page.fetchMs} мс</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{totalKb} КБ</span>
          {page.blockedScriptsCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Заблоковано скриптів: {page.blockedScriptsCount} (економія {savedKb} КБ)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTurbo}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium cursor-pointer ${
              turboMode
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>{turboMode ? 'Турбо-режим' : 'Звичайний режим'}</span>
          </button>

          <a
            href={page.finalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs"
          >
            <ExternalLink className="w-3 h-3" />
            <span>Оригінал</span>
          </a>
        </div>
      </div>

      {/* Sandboxed Opaque-Origin Viewport */}
      <iframe
        key={`${page.finalUrl}-${turboMode ? 'turbo' : 'std'}`}
        title={page.title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={page.html}
        className="flex-1 w-full bg-white border-0"
      />
    </div>
  );
}
