import { ArrowLeft, ArrowRight, Globe, Home, Plus, RotateCw, Search, Star, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DesktopWebView, type ElectronWebviewElement } from './components/DesktopWebView';
import { WebPageView } from './components/WebPageView';
import type { BookmarkItem, WebPagePayload, WebSearchResult } from './types/browzira';

interface LiteHistoryEntry {
  kind: 'home' | 'web-page' | 'web-search';
  title: string;
  address: string;
  query?: string;
  targetUrl?: string;
}

interface LiteTab {
  id: string;
  history: LiteHistoryEntry[];
  historyIndex: number;
  loading: boolean;
  error: string | null;
  canGoBackDesktop?: boolean;
  canGoForwardDesktop?: boolean;
  webSearchResults?: {
    query: string;
    results: WebSearchResult[];
  };
  webPage?: WebPagePayload;
}

const LITE_BOOKMARKS_KEY = 'browzira_lite_bookmarks_v1';

function createHomeEntry(): LiteHistoryEntry {
  return {
    kind: 'home',
    title: 'Нова вкладка',
    address: '',
  };
}

function createLiteTab(id: string): LiteTab {
  return {
    id,
    history: [createHomeEntry()],
    historyIndex: 0,
    loading: false,
    error: null,
  };
}

function looksLikeWebUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  if (
    /^localhost(:\d+)?(\/.*)?$/i.test(trimmed) ||
    /^(127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/.*)?$/i.test(trimmed) ||
    /^[a-z0-9-]+\.(loc|local|test)(:\d+)?(\/.*)?$/i.test(trimmed)
  ) {
    return `http://${trimmed}`;
  }

  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function decodeAddress(addr: string): string {
  if (!addr) return '';
  try {
    return decodeURI(addr);
  } catch {
    return addr;
  }
}

export default function LiteApp() {
  const isDesktop =
    typeof window !== 'undefined' && Boolean(window.browziraDesktop?.isDesktop);

  const [tabs, setTabs] = useState<LiteTab[]>(() => [createLiteTab('lite-1')]);
  const [activeTabId, setActiveTabId] = useState<string>('lite-1');
  const [addressInput, setAddressInput] = useState<string>('');
  const [homeQuery, setHomeQuery] = useState<string>('');
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => {
    try {
      const saved = localStorage.getItem(LITE_BOOKMARKS_KEY);
      if (saved) return JSON.parse(saved) as BookmarkItem[];
    } catch {
      // ignore
    }
    return [];
  });

  const addressInputRef = useRef<HTMLInputElement>(null);
  const webviewRefs = useRef<Record<string, ElectronWebviewElement | null>>({});
  const activeTabIdRef = useRef<string>(activeTabId);
  activeTabIdRef.current = activeTabId;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );
  const currentEntry = activeTab.history[activeTab.historyIndex] || activeTab.history[0];

  useEffect(() => {
    try {
      localStorage.setItem(LITE_BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  useEffect(() => {
    setAddressInput(decodeAddress(currentEntry.address));
  }, [activeTabId, currentEntry]);

  const pushEntry = useCallback(
    (tabId: string, entry: LiteHistoryEntry, patch?: Partial<LiteTab>) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== tabId) return tab;
          const sliced = tab.history.slice(0, tab.historyIndex + 1);
          const nextHistory = [...sliced, entry];
          return {
            ...tab,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
            error: null,
            ...patch,
          };
        })
      );
    },
    []
  );

  const updateTab = useCallback((tabId: string, patch: Partial<LiteTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, ...patch } : t)));
  }, []);

  const registerWebview = useCallback((tabId: string, el: ElectronWebviewElement | null) => {
    webviewRefs.current[tabId] = el;
  }, []);

  const handleWebviewLoading = useCallback(
    (tabId: string, loading: boolean) => {
      updateTab(tabId, { loading });
    },
    [updateTab]
  );

  const handleWebviewNavigate = useCallback(
    (tabId: string, url: string, title: string, canBack: boolean, canForward: boolean) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== tabId) return tab;
          const updatedHistory = tab.history.map((h, i) =>
            i === tab.historyIndex && h.kind === 'web-page'
              ? { ...h, targetUrl: url, address: url, title: title || h.title }
              : h
          );
          return {
            ...tab,
            history: updatedHistory,
            canGoBackDesktop: canBack,
            canGoForwardDesktop: canForward,
          };
        })
      );
    },
    []
  );

  const handleWebviewTitle = useCallback((tabId: string, title: string) => {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId) return tab;
        const updatedHistory = tab.history.map((h, i) =>
          i === tab.historyIndex && h.kind === 'web-page' ? { ...h, title } : h
        );
        return { ...tab, history: updatedHistory };
      })
    );
  }, []);

  const openUrlInAdjacentTab = useCallback((url: string, activate = true) => {
    const newId = `lite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let hostname = url;
    try {
      hostname = new URL(url).hostname || url;
    } catch {
      hostname = url.replace(/^https?:\/\//, '').split('/')[0];
    }
    const tab: LiteTab = {
      id: newId,
      history: [
        {
          kind: 'web-page',
          title: hostname,
          address: url,
          targetUrl: url,
        },
      ],
      historyIndex: 0,
      loading: true,
      error: null,
    };
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === activeTabIdRef.current);
      if (idx === -1) return [...prev, tab];
      const next = [...prev];
      next.splice(idx + 1, 0, tab);
      return next;
    });
    if (activate) {
      setActiveTabId(newId);
    }
  }, []);

  useEffect(() => {
    if (!isDesktop || !window.browziraDesktop) return;
    return window.browziraDesktop.onOpenTab((payload) => {
      const url = typeof payload === 'string' ? payload : payload.url;
      const activate = typeof payload === 'string' ? true : payload.activate !== false;
      if (url) {
        openUrlInAdjacentTab(url, activate);
      }
    });
  }, [isDesktop, openUrlInAdjacentTab]);

  const openUrlInTab = useCallback(
    async (tabId: string, targetUrl: string, addHistory = true) => {
      if (isDesktop) {
        const wv = webviewRefs.current[tabId];
        const existingTab = tabs.find((t) => t.id === tabId);
        const existingEntry = existingTab?.history[existingTab.historyIndex];
        if (wv && existingEntry?.kind === 'web-page') {
          try {
            await wv.loadURL(targetUrl);
          } catch {
            // handled by webview events
          }
          return;
        }
        const entry: LiteHistoryEntry = {
          kind: 'web-page',
          title: targetUrl.replace(/^https?:\/\//, '').split('/')[0],
          address: targetUrl,
          targetUrl,
        };
        if (addHistory) pushEntry(tabId, entry, { loading: true, error: null });
        else updateTab(tabId, { loading: true, error: null });
        return;
      }

      // Web preview fallback
      const entry: LiteHistoryEntry = {
        kind: 'web-page',
        title: targetUrl.replace(/^https?:\/\//, '').split('/')[0],
        address: targetUrl,
        targetUrl,
      };
      if (addHistory) pushEntry(tabId, entry, { loading: true, error: null });
      else updateTab(tabId, { loading: true, error: null });

      try {
        const res = await fetch(`/api/browse?url=${encodeURIComponent(targetUrl)}`);
        const data = (await res.json()) as WebPagePayload & { error?: string };
        if (!res.ok || data.error) throw new Error(data.error || 'Не вдалося завантажити сторінку');
        setTabs((prev) =>
          prev.map((tab) => {
            if (tab.id !== tabId) return tab;
            const updatedHistory = tab.history.map((h, i) =>
              i === tab.historyIndex
                ? { ...h, title: data.title || h.title, address: data.finalUrl, targetUrl: data.finalUrl }
                : h
            );
            return { ...tab, history: updatedHistory, loading: false, error: null, webPage: data };
          })
        );
      } catch (err) {
        updateTab(tabId, {
          loading: false,
          error: err instanceof Error ? err.message : 'Помилка завантаження',
        });
      }
    },
    [isDesktop, tabs, pushEntry, updateTab]
  );

  const runGoogleSearch = useCallback(
    async (tabId: string, query: string, addHistory = true) => {
      const clean = query.trim();
      if (!clean) return;
      const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(clean)}`;

      if (isDesktop) {
        await openUrlInTab(tabId, googleUrl, addHistory);
        return;
      }

      const entry: LiteHistoryEntry = {
        kind: 'web-search',
        title: `${clean} — Google`,
        address: googleUrl,
        query: clean,
      };
      if (addHistory) pushEntry(tabId, entry, { loading: true, error: null });
      else updateTab(tabId, { loading: true, error: null });

      try {
        const res = await fetch(`/api/search/web?q=${encodeURIComponent(clean)}`);
        const data = (await res.json()) as { results?: WebSearchResult[]; error?: string };
        if (!res.ok || data.error) throw new Error(data.error || 'Помилка пошуку');
        updateTab(tabId, {
          loading: false,
          error: null,
          webSearchResults: { query: clean, results: data.results || [] },
        });
      } catch (err) {
        updateTab(tabId, {
          loading: false,
          error: err instanceof Error ? err.message : 'Не вдалося виконати пошук',
        });
      }
    },
    [isDesktop, openUrlInTab, pushEntry, updateTab]
  );

  const navigateInput = useCallback(
    (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        pushEntry(activeTab.id, createHomeEntry(), { loading: false });
        return;
      }
      const url = looksLikeWebUrl(trimmed);
      if (url) {
        openUrlInTab(activeTab.id, url, true);
      } else {
        runGoogleSearch(activeTab.id, trimmed, true);
      }
    },
    [activeTab.id, pushEntry, openUrlInTab, runGoogleSearch]
  );

  useEffect(() => {
    if (isDesktop) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string; activate?: boolean } | null;
      if (!data || typeof data.url !== 'string') return;
      if (!data.url.startsWith('http://') && !data.url.startsWith('https://')) return;
      if (data.type === 'browzira:navigate') {
        openUrlInTab(activeTab.id, data.url, true);
      } else if (data.type === 'browzira:open-tab') {
        openUrlInAdjacentTab(data.url, data.activate !== false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isDesktop, activeTab.id, openUrlInTab, openUrlInAdjacentTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        const newId = `lite-${Date.now()}`;
        setTabs((prev) => [...prev, createLiteTab(newId)]);
        setActiveTabId(newId);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        if (tabs.length > 1) {
          e.preventDefault();
          const idx = tabs.findIndex((t) => t.id === activeTabId);
          const next = tabs.filter((t) => t.id !== activeTabId);
          setTabs(next);
          setActiveTabId(next[Math.max(0, idx - 1)].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tabs, activeTabId]);

  const handleBackForward = (delta: number) => {
    if (isDesktop && currentEntry.kind === 'web-page') {
      const wv = webviewRefs.current[activeTab.id];
      if (wv) {
        if (delta < 0 && wv.canGoBack()) {
          wv.goBack();
          return;
        }
        if (delta > 0 && wv.canGoForward()) {
          wv.goForward();
          return;
        }
      }
    }
    const nextIdx = activeTab.historyIndex + delta;
    if (nextIdx < 0 || nextIdx >= activeTab.history.length) return;
    const target = activeTab.history[nextIdx];
    updateTab(activeTab.id, { historyIndex: nextIdx, error: null });
    if (!isDesktop && target.kind === 'web-page' && target.targetUrl) {
      openUrlInTab(activeTab.id, target.targetUrl, false);
    } else if (target.kind === 'web-search' && target.query) {
      runGoogleSearch(activeTab.id, target.query, false);
    }
  };

  const handleReload = () => {
    if (isDesktop && currentEntry.kind === 'web-page') {
      webviewRefs.current[activeTab.id]?.reload();
      return;
    }
    if (currentEntry.kind === 'web-page' && currentEntry.targetUrl) {
      openUrlInTab(activeTab.id, currentEntry.targetUrl, false);
    } else if (currentEntry.kind === 'web-search' && currentEntry.query) {
      runGoogleSearch(activeTab.id, currentEntry.query, false);
    }
  };

  const handleCloseTab = (tabId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (tabs.length <= 1) {
      setTabs([createLiteTab('lite-1')]);
      setActiveTabId('lite-1');
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (tabId === activeTabId) {
      setActiveTabId(remaining[Math.max(0, idx - 1)].id);
    }
  };

  const isBookmarked = useMemo(() => {
    if (currentEntry.kind !== 'web-page' || !currentEntry.address) return false;
    return bookmarks.some((b) => b.url === currentEntry.address);
  }, [bookmarks, currentEntry]);

  const toggleBookmark = () => {
    if (currentEntry.kind !== 'web-page' || !currentEntry.address) return;
    if (isBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== currentEntry.address));
      return;
    }
    setBookmarks((prev) => [
      {
        id: `bm-${Date.now()}`,
        title: currentEntry.title || currentEntry.address,
        url: currentEntry.address,
        createdAt: Date.now(),
      },
      ...prev,
    ]);
  };

  const canGoBack =
    activeTab.historyIndex > 0 ||
    Boolean(isDesktop && currentEntry.kind === 'web-page' && activeTab.canGoBackDesktop);
  const canGoForward =
    activeTab.historyIndex < activeTab.history.length - 1 ||
    Boolean(isDesktop && currentEntry.kind === 'web-page' && activeTab.canGoForwardDesktop);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white text-slate-900">
      {/* Tab Strip */}
      <div className="flex items-center gap-1 px-2 pt-1.5 bg-slate-200 border-b border-slate-300 select-none overflow-x-auto">
        {tabs.map((tab) => {
          const entry = tab.history[tab.historyIndex] || tab.history[0];
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTabId(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  handleCloseTab(tab.id);
                }
              }}
              className={`group flex items-center gap-2 px-3 py-1.5 rounded-t-lg max-w-[220px] min-w-[120px] cursor-pointer border-t border-x ${
                isActive
                  ? 'bg-white border-slate-300 text-slate-900'
                  : 'bg-slate-200/60 border-transparent text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0 text-blue-600" />
              <span className="text-xs font-medium truncate flex-1">{entry.title}</span>
              <button
                type="button"
                aria-label={`Закрити вкладку ${entry.title}`}
                onClick={(e) => handleCloseTab(tab.id, e)}
                className="p-0.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => {
            const newId = `lite-${Date.now()}`;
            setTabs((prev) => [...prev, createLiteTab(newId)]);
            setActiveTabId(newId);
          }}
          aria-label="Нова вкладка"
          className="p-1.5 mb-0.5 rounded-md text-slate-600 hover:bg-slate-300/60 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Minimal Navigation + Address Bar */}
      <div className="px-2.5 py-1.5 bg-white border-b border-slate-200 flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canGoBack}
          onClick={() => handleBackForward(-1)}
          aria-label="Назад"
          className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={!canGoForward}
          onClick={() => handleBackForward(1)}
          aria-label="Вперед"
          className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleReload}
          aria-label="Оновити"
          className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
        >
          <RotateCw className={`w-4 h-4 ${activeTab.loading ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => pushEntry(activeTab.id, createHomeEntry(), { loading: false })}
          aria-label="Головна"
          className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
        >
          <Home className="w-4 h-4" />
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateInput(addressInput);
          }}
          className="flex-1 min-w-0"
        >
          <div className="flex items-center bg-slate-100 border border-slate-300/80 focus-within:border-blue-600 focus-within:bg-white rounded-full px-3.5 py-1 gap-2">
            <input
              ref={addressInputRef}
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              placeholder="Пошук в Google або введіть URL"
              aria-label="Адресний рядок"
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {currentEntry.kind === 'web-page' && currentEntry.address && (
              <button
                type="button"
                onClick={toggleBookmark}
                aria-label={isBookmarked ? 'Видалити із закладок' : 'Додати в закладки'}
                className="p-0.5 text-slate-400 hover:text-amber-500 shrink-0 cursor-pointer"
              >
                <Star className={`w-4 h-4 ${isBookmarked ? 'fill-amber-400 text-amber-500' : ''}`} />
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Bookmarks Bar */}
      {bookmarks.length > 0 && (
        <div className="px-3 py-1 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto text-xs">
          {bookmarks.map((bm) => (
            <div
              key={bm.id}
              className="group inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-200/80 text-slate-700 shrink-0"
            >
              <button
                type="button"
                onClick={() => openUrlInTab(activeTab.id, bm.url, true)}
                className="inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Globe className="w-3 h-3 text-blue-600 shrink-0" />
                <span className="max-w-[160px] truncate">{bm.title}</span>
              </button>
              <button
                type="button"
                aria-label={`Видалити закладку ${bm.title}`}
                onClick={() => setBookmarks((prev) => prev.filter((b) => b.id !== bm.id))}
                className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main Browser Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden relative">
        {isDesktop &&
          tabs.map((tab) => {
            const entry = tab.history[tab.historyIndex] || tab.history[0];
            if (entry.kind !== 'web-page' || !entry.targetUrl) return null;
            return (
              <DesktopWebView
                key={`${tab.id}-${tab.historyIndex}`}
                tabId={tab.id}
                initialUrl={entry.targetUrl}
                visible={tab.id === activeTab.id}
                registerWebview={registerWebview}
                onLoadingChange={handleWebviewLoading}
                onNavigate={handleWebviewNavigate}
                onTitleChange={handleWebviewTitle}
              />
            );
          })}

        {currentEntry.kind === 'home' && (
          <div className="h-full flex flex-col items-center justify-center px-4 bg-white">
            <div className="w-full max-w-xl space-y-6 text-center -mt-12">
              <div className="inline-flex items-center gap-2.5">
                <svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                  <rect width="36" height="36" rx="9" className="fill-blue-600" />
                  <path d="M9 19.5L17.5 10L15.5 17.5H27L18.5 27L20.5 19.5H9Z" fill="white" />
                </svg>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900">Browzira Lite</h1>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!homeQuery.trim()) return;
                  const val = homeQuery.trim();
                  setHomeQuery('');
                  navigateInput(val);
                }}
                className="flex items-center bg-white border border-slate-300 focus-within:border-blue-600 rounded-full px-4 py-2.5 gap-3"
              >
                <Search className="w-5 h-5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={homeQuery}
                  onChange={(e) => setHomeQuery(e.target.value)}
                  placeholder="Пошук в Google або введіть адресу"
                  aria-label="Пошук в Google"
                  autoFocus
                  className="w-full bg-transparent text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </form>
            </div>
          </div>
        )}

        {!isDesktop && currentEntry.kind === 'web-search' && (
          <div className="h-full overflow-y-auto bg-white">
            <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
              {activeTab.loading && <div className="text-sm text-slate-500">Пошук...</div>}
              {!activeTab.loading && activeTab.error && (
                <div className="text-sm text-red-600">{activeTab.error}</div>
              )}
              {!activeTab.loading &&
                activeTab.webSearchResults?.results.map((item, idx) => (
                  <article key={`${item.url}-${idx}`} className="py-3 border-b border-slate-100 space-y-1">
                    <div className="text-xs font-mono text-slate-500 truncate">{item.domain}</div>
                    <h3>
                      <button
                        type="button"
                        onClick={() => openUrlInTab(activeTab.id, item.url, true)}
                        className="text-left text-lg font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        {item.title}
                      </button>
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.snippet}</p>
                  </article>
                ))}
            </div>
          </div>
        )}

        {!isDesktop && currentEntry.kind === 'web-page' && (
          <>
            {activeTab.loading && !activeTab.webPage ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Завантаження...
              </div>
            ) : activeTab.error ? (
              <div className="h-full flex items-center justify-center p-6 text-sm text-red-600">
                {activeTab.error}
              </div>
            ) : activeTab.webPage ? (
              <WebPageView page={activeTab.webPage} />
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
