import { Check, FileText, FolderOpen, Globe, RefreshCw, Server, Trash2 } from 'lucide-react';
import type {
  IndexedLocalFile,
  LocalSearchHit,
  OpenServerSite,
  SearchMode,
  WebSearchResult,
} from '../types/browzira';

interface SearchResultsViewProps {
  mode: SearchMode;
  query: string;
  loading: boolean;
  error: string | null;
  webData?: {
    results: WebSearchResult[];
    searchMs: number;
    engine: string;
  };
  localHits?: LocalSearchHit[];
  localSearchMs?: number;
  openServerSites: OpenServerSite[];
  enabledSites: Set<string>;
  onToggleSite: (domain: string) => void;
  onToggleAllSites: (enable: boolean) => void;
  documentsCount: number;
  allLocalFiles?: IndexedLocalFile[];
  onOpenWebUrl: (url: string) => void;
  onOpenLocalFile: (file: IndexedLocalFile, query: string) => void;
  onPickFolder: (folderType: 'openserver' | 'documents') => void;
  onClearFolderIndex: (folderType: 'openserver' | 'documents') => void;
  onLoadSampleWorkspace: () => void;
  onRetryWebSearch: () => void;
}

export function SearchResultsView({
  mode,
  query,
  loading,
  error,
  webData,
  localHits = [],
  localSearchMs = 0,
  openServerSites,
  enabledSites,
  onToggleSite,
  onToggleAllSites,
  documentsCount,
  allLocalFiles = [],
  onOpenWebUrl,
  onOpenLocalFile,
  onPickFolder,
  onClearFolderIndex,
  onLoadSampleWorkspace,
  onRetryWebSearch,
}: SearchResultsViewProps) {
  if (mode === 'internet') {
    return (
      <div className="h-full overflow-y-auto bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <div>
              {loading ? (
                <span>Пошук «{query}»...</span>
              ) : webData ? (
                <span>
                  {webData.engine} · Знайдено {webData.results.length} результатів ·{' '}
                  <span className="font-mono tabular-nums">{webData.searchMs} мс</span>
                </span>
              ) : (
                <span>Результати пошуку</span>
              )}
            </div>
            <span>Відкриття відбувається всередині Browzira</span>
          </div>

          {loading && (
            <div className="space-y-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-2 py-2">
                  <div className="h-3 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-5 w-80 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-3.5 w-full bg-slate-100 dark:bg-slate-900 rounded" />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="p-5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 space-y-3">
              <div className="text-sm font-medium text-red-800 dark:text-red-300">{error}</div>
              <button
                type="button"
                onClick={onRetryWebSearch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Спробувати ще раз</span>
              </button>
            </div>
          )}

          {!loading && !error && webData && webData.results.length === 0 && (
            <div className="p-8 text-center border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="text-base font-semibold">Нічого не знайдено за запитом «{query}»</div>
              <p className="text-sm text-slate-500">
                Спробуйте змінити формулювання або введіть точну URL-адресу в рядок браузера.
              </p>
            </div>
          )}

          {!loading && !error && webData && webData.results.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-900">
              {webData.results.map((item, idx) => (
                <article key={`${item.url}-${idx}`} className="py-4 first:pt-1 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span className="font-mono truncate">{item.domain}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.source}</span>
                  </div>
                  <h3>
                    <button
                      type="button"
                      onClick={() => onOpenWebUrl(item.url)}
                      className="text-left text-lg font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {item.title}
                    </button>
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {item.snippet}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Local Server (OpenServer) or PC Documents Mode
  const isLocalServer = mode === 'local-server';
  const hasIndex = isLocalServer ? openServerSites.length > 0 : documentsCount > 0;

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Top Management & Site Filter Bar */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isLocalServer ? (
                <Server className="w-4 h-4 text-blue-600" />
              ) : (
                <FileText className="w-4 h-4 text-blue-600" />
              )}
              <span className="text-sm font-semibold">
                {isLocalServer
                  ? `Сайти OpenServer (${openServerSites.length})`
                  : `Проіндексовані документи ПК (${documentsCount})`}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onPickFolder(isLocalServer ? 'openserver' : 'documents')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{hasIndex ? 'Оновити папку' : 'Обрати папку'}</span>
              </button>

              {!hasIndex && (
                <button
                  type="button"
                  onClick={onLoadSampleWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <span>Завантажити тестові дані</span>
                </button>
              )}

              {hasIndex && (
                <button
                  type="button"
                  onClick={() => onClearFolderIndex(isLocalServer ? 'openserver' : 'documents')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:text-red-600 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Очистити</span>
                </button>
              )}
            </div>
          </div>

          {isLocalServer && openServerSites.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Оберіть сайти, по яких виконувати пошук:</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleAllSites(true)}
                    className="hover:text-blue-600 cursor-pointer"
                  >
                    Увімкнути всі
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAllSites(false)}
                    className="hover:text-blue-600 cursor-pointer"
                  >
                    Зняти всі
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {openServerSites.map((site) => {
                  const checked = enabledSites.has(site.domain);
                  return (
                    <button
                      key={site.domain}
                      type="button"
                      onClick={() => onToggleSite(site.domain)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono cursor-pointer ${
                        checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                      <span>{site.domain}</span>
                      <span className="opacity-75">({site.fileCount})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Search Stats Line */}
        {hasIndex && query.trim() && (
          <div className="pb-2 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>
              Знайдено <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{localHits.length}</strong>{' '}
              {isLocalServer ? 'сторінок/файлів' : 'документів'} за запитом «{query}»
            </span>
            <span className="font-mono tabular-nums">{localSearchMs} мс</span>
          </div>
        )}

        {/* Empty States */}
        {!hasIndex && (
          <div className="p-8 text-center border border-dashed border-slate-300 dark:border-slate-800 rounded-xl space-y-2">
            <div className="text-base font-semibold">
              {isLocalServer
                ? 'Папка сайтів OpenServer ще не підключена'
                : 'Папка з документами ПК ще не підключена'}
            </div>
            <p className="text-sm text-slate-500 max-w-lg mx-auto">
              {isLocalServer
                ? 'Натисніть «Обрати папку» та вкажіть директорію domains вашого OpenServer (наприклад, C:\\OSPanel\\domains), або завантажте тестові 5 сайтів.'
                : 'Натисніть «Обрати папку» та вкажіть папку з документами (.txt, .md, .docx, .csv, .json, .html), або завантажте тестові документи.'}
            </p>
          </div>
        )}

        {hasIndex && query.trim() && localHits.length === 0 && (
          <div className="p-8 text-center border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
            <div className="text-base font-semibold">Збігів за запитом «{query}» не знайдено</div>
            <p className="text-sm text-slate-500">
              {isLocalServer
                ? 'Перевірте, чи увімкнені потрібні сайти OpenServer вище, або введіть інше ключове слово.'
                : 'Спробуйте інше слово або коротшу фразу.'}
            </p>
          </div>
        )}

        {/* Google-Style Local / Document Results */}
        {hasIndex && localHits.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-900">
            {localHits.map((hit) => {
              const sizeKb =
                hit.file.sizeBytes >= 1024
                  ? `${(hit.file.sizeBytes / 1024).toFixed(1)} КБ`
                  : `${hit.file.sizeBytes} Б`;
              return (
                <article key={hit.file.id} className="py-4 first:pt-1 space-y-1.5">
                  {/* Path & Metadata line */}
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                    {isLocalServer ? (
                      <Server className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="font-mono text-slate-600 dark:text-slate-300 break-all">
                      {hit.file.fullPathLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Збігів: {hit.matchCount}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{sizeKb}</span>
                  </div>

                  {/* Clickable Result Title */}
                  <h3>
                    <button
                      type="button"
                      onClick={() => onOpenLocalFile(hit.file, query)}
                      className="text-left text-lg font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {hit.file.siteName ? `${hit.file.siteName} — ${hit.file.name}` : hit.file.name}
                    </button>
                  </h3>

                  {/* Highlighted Snippet Around Matched Word/Phrase */}
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                    {hit.snippetSegments.map((seg, i) =>
                      seg.highlighted ? (
                        <mark key={i} className="browzira-hit">
                          {seg.text}
                        </mark>
                      ) : (
                        <span key={i}>{seg.text}</span>
                      )
                    )}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
