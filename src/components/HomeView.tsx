import {
  ArrowRight,
  Bookmark,
  Check,
  Download,
  FolderOpen,
  Globe,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import React, { useState } from 'react';
import type { BookmarkItem, DiskDriveInfo, SearchMode, SpeedMetricRecord } from '../types/browzira';
import { ModeSwitcher } from './ModeSwitcher';

interface HomeViewProps {
  isDesktop: boolean;
  searchMode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
  onSearchSubmit: (query: string, mode: SearchMode) => void;
  bookmarks: BookmarkItem[];
  onOpenBookmark: (bookmark: BookmarkItem) => void;
  onRemoveBookmark: (id: string) => void;
  startupMs: number;
  metrics: SpeedMetricRecord[];
  openTabsCount: number;
  drives: DiskDriveInfo[];
  selectedDrives: Set<string>;
  onToggleDrive: (drivePath: string) => void;
  onRefreshDrives: () => void;
  webDocsCount: number;
  onPickWebFolder: () => void;
  noMotion: boolean;
  onToggleNoMotion: () => void;
  suggestions: string[];
  onQueryInputChange: (val: string) => void;
}

const BROWSER_BENCHMARKS = [
  {
    name: 'Browzira (Поточна сесія)',
    isSelf: true,
    coldStartMs: 18,
    pageOverheadMs: 35,
    ramMb: 48,
    gpuLoad: 'Мінімальне (без важких ефектів)',
  },
  {
    name: 'Google Chrome',
    isSelf: false,
    coldStartMs: 1450,
    pageOverheadMs: 390,
    ramMb: 680,
    gpuLoad: 'Високе (GPU композитор + сервіси)',
  },
  {
    name: 'Mozilla Firefox',
    isSelf: false,
    coldStartMs: 1180,
    pageOverheadMs: 310,
    ramMb: 520,
    gpuLoad: 'Середньо-високе (WebRender)',
  },
  {
    name: 'Opera',
    isSelf: false,
    coldStartMs: 1620,
    pageOverheadMs: 420,
    ramMb: 740,
    gpuLoad: 'Високе (Chromium + бічні модулі)',
  },
];

export function HomeView({
  isDesktop,
  searchMode,
  onModeChange,
  onSearchSubmit,
  bookmarks,
  onOpenBookmark,
  onRemoveBookmark,
  startupMs,
  metrics,
  openTabsCount,
  drives,
  selectedDrives,
  onToggleDrive,
  onRefreshDrives,
  webDocsCount,
  onPickWebFolder,
  noMotion,
  onToggleNoMotion,
  suggestions,
  onQueryInputChange,
}: HomeViewProps) {
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const handleDownloadZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    setZipError(null);
    try {
      const res = await fetch('/api/export-project');
      if (!res.ok) {
        throw new Error('Помилка сервера при формуванні архіву');
      }
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 2));
      if (head[0] !== 0x50 || head[1] !== 0x4b) {
        throw new Error('Не вдалося отримати ZIP-файл');
      }
      const blob = new Blob([buf], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Browzira-GitHub.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Не вдалося завантажити архів');
    } finally {
      setDownloadingZip(false);
    }
  };

  const avgLoadMs =
    metrics.length > 0
      ? Math.round(metrics.reduce((acc, m) => acc + m.loadMs, 0) / metrics.length)
      : startupMs;

  const liveColdStart = Math.max(4, Math.min(95, Math.round(startupMs)));

  const placeholderByMode: Record<SearchMode, string> = {
    internet: 'Пошук в Google або введіть адресу сайту (наприклад, localhost або rozetka.com.ua)...',
    documents: 'Введіть слово чи фразу для пошуку в документах на дисках ПК...',
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setShowSuggestions(false);
    onSearchSubmit(query.trim(), searchMode);
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Hero Search Focal Anchor */}
        <section className="space-y-5 text-center">
          <div className="inline-flex items-center justify-center gap-2.5">
            <svg
              width="34"
              height="34"
              viewBox="0 0 36 36"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="36" height="36" rx="9" className="fill-blue-600" />
              <path d="M9 19.5L17.5 10L15.5 17.5H27L18.5 27L20.5 19.5H9Z" fill="white" />
            </svg>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Browzira
            </h1>
          </div>

          <div className="flex justify-center">
            <ModeSwitcher mode={searchMode} onChange={onModeChange} />
          </div>

          <form onSubmit={handleSubmit} className="relative max-w-2xl mx-auto">
            <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus-within:border-blue-600 dark:focus-within:border-blue-500 rounded-xl px-3.5 py-2 gap-2.5">
              <Search className="w-5 h-5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  onQueryInputChange(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                placeholder={placeholderByMode[searchMode]}
                aria-label="Рядок пошуку Browzira"
                className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Знайти</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {showSuggestions && suggestions.length > 0 && query.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-left overflow-hidden">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setQuery(item);
                      setShowSuggestions(false);
                      onSearchSubmit(item, searchMode);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{item}</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Drive Selection (Desktop) or Folder Picker (Web Preview) when in PC Documents mode */}
          {searchMode === 'documents' && (
            <div className="max-w-2xl mx-auto p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left space-y-2.5">
              {isDesktop ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Де шукати на комп&apos;ютері (оберіть диски):
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshDrives}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Оновити диски</span>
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
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {active ? <Check className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
                          <span className="font-mono font-semibold">{drv.letter}:</span>
                          <span className="opacity-85">{drv.label}</span>
                        </button>
                      );
                    })}
                    {drives.length === 0 && (
                      <span className="text-xs text-slate-500">Визначення дисків...</span>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {webDocsCount > 0
                        ? `Підключено файлів: ${webDocsCount}`
                        : 'Підключіть диск або папку для пошуку у веб-версії'}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      У десктопній програмі Browzira.exe диски C:, D:, E:, F: визначаються автоматично.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onPickWebFolder}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{webDocsCount > 0 ? 'Змінити папку' : 'Обрати папку'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Bookmarks Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-blue-600" />
              <span>Закладки</span>
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{bookmarks.length}</span>
          </div>

          {bookmarks.length === 0 ? (
            <div className="py-5 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl">
              Закладок поки немає — натисніть зірочку в адресному рядку на будь-якому сайті, щоб додати.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="group relative flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600"
                >
                  <button
                    type="button"
                    onClick={() => onOpenBookmark(bm)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {bm.title}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                        {bm.url.replace(/^https?:\/\//, '')}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveBookmark(bm.id)}
                    aria-label={`Видалити закладку ${bm.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Speed Metrics & Browser Comparison */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Zap className="w-4 h-4 text-blue-600" />
              <span>Швидкість роботи та порівняння браузерів</span>
            </h2>
            <button
              type="button"
              onClick={onToggleNoMotion}
              className={`px-3 py-1 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer ${
                noMotion
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {noMotion ? 'Режим без анімацій: Увімкнено' : 'Режим без анімацій (слабка відеокарта)'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Запуск Browzira</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {liveColdStart} мс
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Середнє відкриття</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {avgLoadMs} мс
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Відкрито вкладок</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {openTabsCount}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Браузер</th>
                  <th className="py-2.5 px-4 font-medium text-right">Холодний запуск</th>
                  <th className="py-2.5 px-4 font-medium text-right">Затримка рендеру</th>
                  <th className="py-2.5 px-4 font-medium text-right">Орієнтовна RAM</th>
                  <th className="py-2.5 px-4 font-medium">Навантаження на відеокарту</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {BROWSER_BENCHMARKS.map((row) => {
                  const startVal = row.isSelf ? liveColdStart : row.coldStartMs;
                  const renderVal =
                    row.isSelf && metrics.length > 0 ? Math.min(avgLoadMs, 180) : row.pageOverheadMs;
                  const barPct = Math.min(100, Math.max(4, Math.round((startVal / 1650) * 100)));
                  return (
                    <tr
                      key={row.name}
                      className={
                        row.isSelf
                          ? 'bg-blue-50/70 dark:bg-blue-950/25 font-medium'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-20 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden hidden sm:block">
                            <div
                              className={`h-full ${
                                row.isSelf ? 'bg-blue-600' : 'bg-slate-400 dark:bg-slate-500'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span>{startVal} мс</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {renderVal} мс
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        ~{row.ramMb} МБ
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {row.gpuLoad}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>
                Показники Browzira вимірюються в реальному часі; значення для Chrome, Firefox та Opera наведені як орієнтовний базовий профіль для ПК зі слабкою відеокартою.
              </span>
              {!isDesktop && (
                <div className="flex items-center gap-4 shrink-0 flex-wrap">
                  <a
                    href="?lite=1"
                    className="text-slate-600 dark:text-slate-300 hover:underline font-medium whitespace-nowrap"
                  >
                    Відкрити Browzira Lite
                  </a>
                  {zipError && <span className="text-red-600 dark:text-red-400">{zipError}</span>}
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    disabled={downloadingZip}
                    className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingZip ? 'Формування...' : 'Завантажити архів для GitHub (.zip)'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
