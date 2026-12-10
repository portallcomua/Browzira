import { Check, FileText, FolderOpen, Globe, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import type {
  DiskDriveInfo,
  DiskSearchHit,
  IndexedLocalFile,
  LocalSearchHit,
  SearchMode,
  WebSearchResult,
} from '../types/browzira';
import { buildHighlightedSegments } from '../utils/localIndexDb';

interface SearchResultsViewProps {
  isDesktop: boolean;
  mode: SearchMode;
  query: string;
  loading: boolean;
  error: string | null;
  webData?: {
    results: WebSearchResult[];
    searchMs: number;
    engine: string;
  };
  diskHits?: DiskSearchHit[];
  diskSearchMs?: number;
  diskScannedFiles?: number;
  drives: DiskDriveInfo[];
  selectedDrives: Set<string>;
  onToggleDrive: (drivePath: string) => void;
  onRefreshDrives: () => void;
  localHits?: LocalSearchHit[];
  localSearchMs?: number;
  documentsCount: number;
  allLocalFiles?: IndexedLocalFile[];
  onOpenWebUrl: (url: string) => void;
  onOpenDiskDocument: (fullPath: string, query: string) => void;
  onOpenWebLocalFile: (file: IndexedLocalFile, query: string) => void;
  onPickFolder: () => void;
  onClearFolderIndex: () => void;
  onRetryWebSearch: () => void;
}

export function SearchResultsView({
  isDesktop,
  mode,
  query,
  loading,
  error,
  webData,
  diskHits = [],
  diskSearchMs = 0,
  diskScannedFiles = 0,
  drives,
  selectedDrives,
  onToggleDrive,
  onRefreshDrives,
  localHits = [],
  localSearchMs = 0,
  documentsCount,
  allLocalFiles = [],
  onOpenWebUrl,
  onOpenDiskDocument,
  onOpenWebLocalFile,
  onPickFolder,
  onClearFolderIndex,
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
                Спробуйте змінити формулювання або введіть URL-адресу в рядок браузера.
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

  // PC Documents Search Mode
  const cleanQuery = query.trim();
  const terms = cleanQuery
    ? cleanQuery.split(/\s+/).filter((w) => w.length >= 2).length > 1
      ? [cleanQuery, ...cleanQuery.split(/\s+/).filter((w) => w.length >= 2)]
      : [cleanQuery]
    : [];

  if (isDesktop) {
    return (
      <div className="h-full overflow-y-auto bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
          {/* Drive Selector Bar */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <HardDrive className="w-4 h-4 text-blue-600" />
                <span>Диски комп&apos;ютера</span>
              </div>
              <button
                type="button"
                onClick={onRefreshDrives}
                className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Оновити список</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {drives.map((drv) => {
                const active = selectedDrives.has(drv.path);
                return (
                  <button
                    key={drv.path}
                    type="button"
                    onClick={() => onToggleDrive(drv.path)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {active ? <Check className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
                    <span className="font-mono font-semibold">{drv.letter}:</span>
                    <span className="opacity-85">{drv.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loading && (
            <div className="py-8 text-center text-sm text-slate-500">
              Пошук «{query}» на вибраних дисках...
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {!loading && cleanQuery && (
            <div className="pb-2 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
              <span>
                Знайдено <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{diskHits.length}</strong>{' '}
                документів за запитом «{cleanQuery}»
              </span>
              <span className="font-mono tabular-nums">
                Перевірено файлів: {diskScannedFiles} · {diskSearchMs} мс
              </span>
            </div>
          )}

          {!loading && !cleanQuery && (
            <div className="p-8 text-center border border-dashed border-slate-300 dark:border-slate-800 rounded-xl text-sm text-slate-500">
              Оберіть потрібні диски вище (наприклад, C:, D:, E:, F:) та введіть слово чи фразу в рядок пошуку.
            </div>
          )}

          {!loading && cleanQuery && diskHits.length === 0 && (
            <div className="p-8 text-center border border-slate-200 dark:border-slate-800 rounded-xl space-y-1.5">
              <div className="text-base font-semibold">Нічого не знайдено за запитом «{cleanQuery}»</div>
              <p className="text-sm text-slate-500">
                Перевірте, чи вибраний потрібний диск вище, або введіть інше слово.
              </p>
            </div>
          )}

          {!loading && diskHits.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-900">
              {diskHits.map((hit) => {
                const sizeKb =
                  hit.sizeBytes >= 1024 ? `${(hit.sizeBytes / 1024).toFixed(1)} КБ` : `${hit.sizeBytes} Б`;
                const segments = buildHighlightedSegments(hit.snippet, terms);
                return (
                  <article key={hit.id} className="py-4 first:pt-1 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono text-slate-600 dark:text-slate-300 break-all">
                        {hit.fullPath}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Збігів: {hit.matchCount}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{sizeKb}</span>
                    </div>

                    <h3>
                      <button
                        type="button"
                        onClick={() => onOpenDiskDocument(hit.fullPath, cleanQuery)}
                        className="text-left text-lg font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {hit.name}
                      </button>
                    </h3>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                      {segments.map((seg, i) =>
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

  // Web Preview fallback for PC Documents
  const hasIndex = documentsCount > 0;
  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-semibold">
              Проіндексовані документи ({documentsCount})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPickFolder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{hasIndex ? 'Змінити папку' : 'Обрати папку / диск'}</span>
            </button>
            {hasIndex && (
              <button
                type="button"
                onClick={onClearFolderIndex}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:text-red-600 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Очистити</span>
              </button>
            )}
          </div>
        </div>

        {!hasIndex && (
          <div className="p-8 text-center border border-dashed border-slate-300 dark:border-slate-800 rounded-xl space-y-2">
            <div className="text-base font-semibold">Папка з документами не вибрана</div>
            <p className="text-sm text-slate-500 max-w-lg mx-auto">
              У веб-версії оберіть папку для пошуку (у програмі Browzira.exe для Windows доступні всі диски C:, D:, E:, F: без вибору папок).
            </p>
          </div>
        )}

        {hasIndex && cleanQuery && (
          <div className="pb-2 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>
              Знайдено <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{localHits.length}</strong>{' '}
              документів за запитом «{cleanQuery}»
            </span>
            <span className="font-mono tabular-nums">{localSearchMs} мс</span>
          </div>
        )}

        {hasIndex && !cleanQuery && allLocalFiles.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            {allLocalFiles.slice(0, 40).map((file) => (
              <div
                key={file.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-900/60"
              >
                <button
                  type="button"
                  onClick={() => onOpenWebLocalFile(file, '')}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline truncate">
                    {file.name}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {file.fullPathLabel}
                  </div>
                </button>
              </div>
            ))}
          </div>
        )}

        {hasIndex && localHits.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-900">
            {localHits.map((hit) => {
              const sizeKb =
                hit.file.sizeBytes >= 1024
                  ? `${(hit.file.sizeBytes / 1024).toFixed(1)} КБ`
                  : `${hit.file.sizeBytes} Б`;
              return (
                <article key={hit.file.id} className="py-4 first:pt-1 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono text-slate-600 dark:text-slate-300 break-all">
                      {hit.file.fullPathLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Збігів: {hit.matchCount}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{sizeKb}</span>
                  </div>

                  <h3>
                    <button
                      type="button"
                      onClick={() => onOpenWebLocalFile(hit.file, cleanQuery)}
                      className="text-left text-lg font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {hit.file.name}
                    </button>
                  </h3>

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
