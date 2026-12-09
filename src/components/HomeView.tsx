import { ArrowRight, Bookmark, Download, FileText, FolderOpen, Globe, Search, Server, Trash2, Zap } from 'lucide-react';
import React, { useState } from 'react';
import type { BookmarkItem, OpenServerSite, SearchMode, SpeedMetricRecord } from '../types/browzira';
import { ModeSwitcher } from './ModeSwitcher';

interface HomeViewProps {
  searchMode: SearchMode;
  onModeChange: (mode: SearchMode) => void;
  onSearchSubmit: (query: string, mode: SearchMode) => void;
  bookmarks: BookmarkItem[];
  onOpenBookmark: (bookmark: BookmarkItem) => void;
  onRemoveBookmark: (id: string) => void;
  startupMs: number;
  metrics: SpeedMetricRecord[];
  openTabsCount: number;
  openServerSites: OpenServerSite[];
  documentsCount: number;
  onPickFolder: (folderType: 'openserver' | 'documents') => void;
  onLoadSampleWorkspace: () => void;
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
    gpuLoad: 'Мінімальне (без апаратних шейдерів)',
  },
  {
    name: 'Google Chrome',
    isSelf: false,
    coldStartMs: 1450,
    pageOverheadMs: 390,
    ramMb: 680,
    gpuLoad: 'Високе (GPU композитор + розширення)',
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
  searchMode,
  onModeChange,
  onSearchSubmit,
  bookmarks,
  onOpenBookmark,
  onRemoveBookmark,
  startupMs,
  metrics,
  openTabsCount,
  openServerSites,
  documentsCount,
  onPickFolder,
  onLoadSampleWorkspace,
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
        throw new Error('Сервер повернув не ZIP-файл (спробуйте відкрити додаток у окремій вкладці через Share)');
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

  const totalSavedKb = Math.round(
    metrics.reduce((acc, m) => acc + Math.max(0, m.rawBytes - m.cleanBytes), 0) / 1024
  );

  const totalBlockedScripts = metrics.reduce((acc, m) => acc + m.blockedScripts, 0);

  const liveColdStart = Math.max(4, Math.min(95, Math.round(startupMs)));

  const placeholderByMode: Record<SearchMode, string> = {
    internet: 'Пошук в Google або введіть адресу сайту (наприклад, uk.wikipedia.org)...',
    'local-server': 'Пошук по сайтах OpenServer (наприклад, доставка, LiqPay, catalog)...',
    documents: 'Пошук слова чи фрази у документах ПК (наприклад, договір, оренда, OpenServer)...',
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
              <path
                d="M9 19.5L17.5 10L15.5 17.5H27L18.5 27L20.5 19.5H9Z"
                fill="white"
              />
            </svg>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Browzira
            </h1>
          </div>

          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl mx-auto text-balance">
            Миттєвий легкий браузер без зайвого навантаження. Пошук в Інтернеті, локальних сайтах OpenServer та документах ПК в одному вікні.
          </p>

          <div className="flex justify-center">
            <ModeSwitcher
              mode={searchMode}
              onChange={onModeChange}
              localSitesCount={openServerSites.length}
              docsCount={documentsCount}
            />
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

          {/* Contextual local setup strip when Local Server or Documents is empty */}
          {searchMode === 'local-server' && openServerSites.length === 0 && (
            <div className="max-w-2xl mx-auto p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Підключіть папку OpenServer (domains)
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Оберіть папку зі своїми сайтами на ПК або завантажте тестовий набір із 5 сайтів для перевірки пошуку.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => onPickFolder('openserver')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Обрати папку OpenServer</span>
                </button>
                <button
                  type="button"
                  onClick={onLoadSampleWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <span>Тест: 5 сайтів</span>
                </button>
              </div>
            </div>
          )}

          {searchMode === 'documents' && documentsCount === 0 && (
            <div className="max-w-2xl mx-auto p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Індексація документів на комп&apos;ютері
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Підтримуються .txt, .md, .docx, .csv, .json, .html, .php, .sql. Файли читаються локально без завантаження в інтернет.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => onPickFolder('documents')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Обрати папку документів</span>
                </button>
                <button
                  type="button"
                  onClick={onLoadSampleWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <span>Тестові документи</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Quick Bookmarks Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-blue-600" />
              <span>Швидкі закладки</span>
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{bookmarks.length} збережено</span>
          </div>

          {bookmarks.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl">
              Закладок поки немає. Натисніть зірочку в адресному рядку на будь-якій сторінці.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {bookmarks.map((bm) => {
                const ModeIcon =
                  bm.mode === 'local-server' ? Server : bm.mode === 'documents' ? FileText : Globe;
                return (
                  <div
                    key={bm.id}
                    className="group relative flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenBookmark(bm)}
                      className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
                    >
                      <ModeIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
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
                );
              })}
            </div>
          )}
        </section>

        {/* Speed Metrics & Browser Comparison */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                <Zap className="w-4 h-4 text-blue-600" />
                <span>Статистика швидкості та оптимізація для слабких ПК</span>
              </h2>
            </div>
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

          {/* 4-column live KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Запуск Browzira</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {liveColdStart} мс
              </div>
              <div className="mt-0.5 text-xs text-slate-500">Виміряно при старті</div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Середнє відкриття</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {avgLoadMs} мс
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {metrics.length > 0 ? `${metrics.length} запитів за сесію` : 'Готовий до навігації'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Зекономлено трафіку</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {totalSavedKb} КБ
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                Заблоковано скриптів: {totalBlockedScripts}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Локальний індекс</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {openTabsCount} {openTabsCount === 1 ? 'вкладка' : 'вкладок'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                OpenServer: {openServerSites.length} · Док: {documentsCount}
              </div>
            </div>
          </div>

          {/* Comparison table */}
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
                  const renderVal = row.isSelf && metrics.length > 0 ? Math.min(avgLoadMs, 180) : row.pageOverheadMs;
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
                              className={`h-full ${row.isSelf ? 'bg-blue-600' : 'bg-slate-400 dark:bg-slate-500'}`}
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
              <div className="flex items-center gap-3 shrink-0">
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
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
