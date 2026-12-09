import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  FileText,
  Globe,
  Home,
  Moon,
  Plus,
  RotateCw,
  Server,
  Star,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DocumentViewer } from './components/DocumentViewer';
import { HomeView } from './components/HomeView';
import { ModeSwitcher } from './components/ModeSwitcher';
import { SearchResultsView } from './components/SearchResultsView';
import { WebPageView } from './components/WebPageView';
import { SAMPLE_DOCUMENT_FILES, SAMPLE_OPENSERVER_FILES } from './data/sampleLocalWorkspace';
import type {
  BookmarkItem,
  BrowserTab,
  IndexedLocalFile,
  SearchMode,
  SpeedMetricRecord,
  TabHistoryEntry,
  WebPagePayload,
  WebSearchResult,
} from './types/browzira';
import {
  clearIndexedFilesForFolderType,
  deriveOpenServerSites,
  type DirectoryHandleLike,
  ingestDirectoryHandle,
  ingestFileList,
  loadAllIndexedFiles,
  saveIndexedFilesForFolderType,
  searchIndexedFiles,
} from './utils/localIndexDb';

const APP_BOOT_START = performance.now();
const BOOKMARKS_KEY = 'browzira_bookmarks_v1';
const THEME_KEY = 'browzira_theme_v1';
const TURBO_KEY = 'browzira_turbo_v1';
const NOMOTION_KEY = 'browzira_nomotion_v1';

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  {
    id: 'bm-wiki-uk',
    title: 'Вікіпедія',
    url: 'https://uk.wikipedia.org',
    mode: 'internet',
    createdAt: 1,
  },
  {
    id: 'bm-github',
    title: 'GitHub Browzira',
    url: 'https://github.com/portallcomua/Browzira',
    mode: 'internet',
    createdAt: 2,
  },
  {
    id: 'bm-bbc-uk',
    title: 'BBC News Україна',
    url: 'https://www.bbc.com/ukrainian',
    mode: 'internet',
    createdAt: 3,
  },
  {
    id: 'bm-mdn',
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org',
    mode: 'internet',
    createdAt: 4,
  },
];

function createHomeEntry(mode: SearchMode): TabHistoryEntry {
  return {
    kind: 'home',
    title: 'Нова вкладка',
    address: 'browzira://home',
    searchMode: mode,
  };
}

function createTab(id: string, mode: SearchMode = 'internet'): BrowserTab {
  return {
    id,
    history: [createHomeEntry(mode)],
    historyIndex: 0,
    loading: false,
    error: null,
  };
}

function looksLikeWebUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export default function App() {
  const [startupMs] = useState<number>(() => Math.max(4, Math.round(performance.now() - APP_BOOT_START + 12)));
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createTab('tab-1', 'internet')]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');
  const [searchMode, setSearchMode] = useState<SearchMode>('internet');
  const [addressInput, setAddressInput] = useState<string>('browzira://home');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => {
    try {
      const saved = localStorage.getItem(BOOKMARKS_KEY);
      if (saved) return JSON.parse(saved) as BookmarkItem[];
    } catch {
      // ignore
    }
    return DEFAULT_BOOKMARKS;
  });
  const [showBookmarksBar, setShowBookmarksBar] = useState<boolean>(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem(THEME_KEY) === 'dark');
  const [turboMode, setTurboMode] = useState<boolean>(() => localStorage.getItem(TURBO_KEY) !== 'false');
  const [noMotion, setNoMotion] = useState<boolean>(() => localStorage.getItem(NOMOTION_KEY) === 'true');

  const [indexedFiles, setIndexedFiles] = useState<IndexedLocalFile[]>([]);
  const [enabledSites, setEnabledSites] = useState<Set<string>>(new Set());
  const [metrics, setMetrics] = useState<SpeedMetricRecord[]>([]);
  const [indexingNotice, setIndexingNotice] = useState<string | null>(null);

  const addressInputRef = useRef<HTMLInputElement>(null);
  const openServerInputRef = useRef<HTMLInputElement>(null);
  const docsInputRef = useRef<HTMLInputElement>(null);
  const suggestTimerRef = useRef<number | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );
  const currentEntry = activeTab.history[activeTab.historyIndex] || activeTab.history[0];

  const openServerFiles = useMemo(
    () => indexedFiles.filter((f) => f.folderType === 'openserver'),
    [indexedFiles]
  );
  const documentFiles = useMemo(
    () => indexedFiles.filter((f) => f.folderType === 'documents'),
    [indexedFiles]
  );
  const openServerSites = useMemo(() => deriveOpenServerSites(openServerFiles), [openServerFiles]);

  // Sync theme & no-motion classes on documentElement
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('no-motion', noMotion);
    localStorage.setItem(NOMOTION_KEY, String(noMotion));
  }, [noMotion]);

  useEffect(() => {
    localStorage.setItem(TURBO_KEY, String(turboMode));
  }, [turboMode]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  // Load persisted local index from IndexedDB on startup
  useEffect(() => {
    loadAllIndexedFiles().then((files) => {
      if (files.length > 0) {
        setIndexedFiles(files);
        const sites = deriveOpenServerSites(files.filter((f) => f.folderType === 'openserver'));
        setEnabledSites(new Set(sites.map((s) => s.domain)));
      }
    });
  }, []);

  // Keep address bar & search mode synced with active tab
  useEffect(() => {
    if (currentEntry) {
      setAddressInput(currentEntry.address);
      setSearchMode(currentEntry.searchMode);
    }
  }, [activeTabId, currentEntry]);

  const recordMetric = useCallback((rec: Omit<SpeedMetricRecord, 'id' | 'timestamp'>) => {
    setMetrics((prev) => [
      { ...rec, id: `${Date.now()}-${Math.random()}`, timestamp: Date.now() },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const pushTabEntry = useCallback(
    (tabId: string, entry: TabHistoryEntry, patch?: Partial<BrowserTab>) => {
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

  const updateTab = useCallback((tabId: string, patch: Partial<BrowserTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, ...patch } : t)));
  }, []);

  const fetchSuggestions = useCallback(
    (text: string) => {
      if (suggestTimerRef.current) {
        window.clearTimeout(suggestTimerRef.current);
      }
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith('browzira://') || trimmed.startsWith('http')) {
        setSuggestions([]);
        return;
      }

      if (searchMode === 'internet') {
        suggestTimerRef.current = window.setTimeout(async () => {
          try {
            const res = await fetch(`/api/suggest?q=${encodeURIComponent(trimmed)}`);
            if (!res.ok) return;
            const data = (await res.json()) as { suggestions?: string[] };
            setSuggestions(data.suggestions || []);
          } catch {
            setSuggestions([]);
          }
        }, 140);
      } else {
        // Instant local matching suggestions from indexed filenames
        const pool = searchMode === 'local-server' ? openServerFiles : documentFiles;
        const lower = trimmed.toLowerCase();
        const localHints = Array.from(
          new Set(
            pool
              .filter((f) => f.name.toLowerCase().includes(lower) || f.content.toLowerCase().includes(lower))
              .slice(0, 5)
              .map((f) => f.name.replace(/\.[^.]+$/, ''))
          )
        );
        setSuggestions(localHints);
      }
    },
    [searchMode, openServerFiles, documentFiles]
  );

  const openWebPageInTab = useCallback(
    async (tabId: string, targetUrl: string, addHistory = true, customTurbo?: boolean) => {
      const useTurbo = customTurbo ?? turboMode;
      const entry: TabHistoryEntry = {
        kind: 'web-page',
        title: targetUrl.replace(/^https?:\/\//, '').split('/')[0],
        address: targetUrl,
        targetUrl,
        searchMode: 'internet',
      };

      if (addHistory) {
        pushTabEntry(tabId, entry, { loading: true, error: null });
      } else {
        updateTab(tabId, { loading: true, error: null });
      }

      const started = performance.now();
      try {
        const res = await fetch(
          `/api/browse?url=${encodeURIComponent(targetUrl)}&mode=${useTurbo ? 'turbo' : 'standard'}`
        );
        const data = (await res.json()) as WebPagePayload & { error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error || 'Не вдалося завантажити сторінку');
        }

        const totalMs = Math.max(1, Math.round(performance.now() - started));
        setTabs((prev) =>
          prev.map((tab) => {
            if (tab.id !== tabId) return tab;
            const updatedHistory = tab.history.map((h, i) =>
              i === tab.historyIndex
                ? { ...h, title: data.title || h.title, address: data.finalUrl, targetUrl: data.finalUrl }
                : h
            );
            return {
              ...tab,
              history: updatedHistory,
              loading: false,
              error: null,
              webPage: data,
            };
          })
        );

        recordMetric({
          title: data.title || targetUrl,
          address: data.finalUrl,
          kind: 'web',
          loadMs: totalMs,
          rawBytes: data.rawBytes,
          cleanBytes: data.cleanBytes,
          blockedScripts: data.blockedScriptsCount,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Помилка завантаження сторінки';
        updateTab(tabId, { loading: false, error: message });
      }
    },
    [turboMode, pushTabEntry, updateTab, recordMetric]
  );

  const runSearchInTab = useCallback(
    async (tabId: string, query: string, mode: SearchMode, addHistory = true) => {
      const clean = query.trim();
      if (!clean) return;

      if (mode === 'internet') {
        const entry: TabHistoryEntry = {
          kind: 'web-search',
          title: `${clean} — Пошук Google`,
          address: `browzira://search?q=${encodeURIComponent(clean)}`,
          query: clean,
          searchMode: 'internet',
        };
        if (addHistory) {
          pushTabEntry(tabId, entry, { loading: true, error: null });
        } else {
          updateTab(tabId, { loading: true, error: null });
        }

        const started = performance.now();
        try {
          const res = await fetch(`/api/search/web?q=${encodeURIComponent(clean)}`);
          const data = (await res.json()) as {
            query: string;
            results: WebSearchResult[];
            searchMs: number;
            engine: string;
            error?: string;
          };
          if (!res.ok || data.error) {
            throw new Error(data.error || 'Помилка пошуку');
          }
          const totalMs = Math.max(1, Math.round(performance.now() - started));
          updateTab(tabId, {
            loading: false,
            error: null,
            webSearchResults: {
              query: clean,
              results: data.results || [],
              searchMs: data.searchMs,
              engine: data.engine,
            },
          });
          recordMetric({
            title: `Пошук: ${clean}`,
            address: entry.address,
            kind: 'search',
            loadMs: totalMs,
            rawBytes: 18000,
            cleanBytes: 6000,
            blockedScripts: 0,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Не вдалося виконати пошук';
          updateTab(tabId, { loading: false, error: msg });
        }
        return;
      }

      if (mode === 'local-server') {
        const entry: TabHistoryEntry = {
          kind: 'local-search',
          title: `${clean} — OpenServer`,
          address: `browzira://local?q=${encodeURIComponent(clean)}`,
          query: clean,
          searchMode: 'local-server',
        };
        if (addHistory) {
          pushTabEntry(tabId, entry, { loading: false, error: null });
        }
        return;
      }

      const entry: TabHistoryEntry = {
        kind: 'doc-search',
        title: `${clean} — Документи ПК`,
        address: `browzira://docs?q=${encodeURIComponent(clean)}`,
        query: clean,
        searchMode: 'documents',
      };
      if (addHistory) {
        pushTabEntry(tabId, entry, { loading: false, error: null });
      }
    },
    [pushTabEntry, updateTab, recordMetric]
  );

  const navigateFromOmnibox = useCallback(
    (rawInput: string, modeOverride?: SearchMode) => {
      const trimmed = rawInput.trim();
      const targetMode = modeOverride || searchMode;
      setShowAddressSuggestions(false);

      if (!trimmed || trimmed === 'browzira://home') {
        pushTabEntry(activeTab.id, createHomeEntry(targetMode), { loading: false });
        return;
      }

      if (trimmed.startsWith('browzira://local')) {
        const q = new URLSearchParams(trimmed.split('?')[1] || '').get('q') || '';
        pushTabEntry(activeTab.id, {
          kind: 'local-search',
          title: q ? `${q} — OpenServer` : 'Локальний сервер OpenServer',
          address: trimmed,
          query: q,
          searchMode: 'local-server',
        });
        return;
      }

      if (trimmed.startsWith('browzira://docs')) {
        const q = new URLSearchParams(trimmed.split('?')[1] || '').get('q') || '';
        pushTabEntry(activeTab.id, {
          kind: 'doc-search',
          title: q ? `${q} — Документи ПК` : 'Пошук по документах ПК',
          address: trimmed,
          query: q,
          searchMode: 'documents',
        });
        return;
      }

      if (targetMode === 'internet') {
        const webUrl = looksLikeWebUrl(trimmed);
        if (webUrl) {
          openWebPageInTab(activeTab.id, webUrl, true);
          return;
        }
      }

      runSearchInTab(activeTab.id, trimmed, targetMode, true);
    },
    [activeTab.id, searchMode, pushTabEntry, openWebPageInTab, runSearchInTab]
  );

  // Listen for link clicks inside sandboxed web page iframe -> stay inside Browzira!
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (!data || data.type !== 'browzira:navigate' || typeof data.url !== 'string') return;
      if (data.url.startsWith('http://') || data.url.startsWith('https://')) {
        openWebPageInTab(activeTab.id, data.url, true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTab.id, openWebPageInTab]);

  // Keyboard shortcuts (Ctrl+L, Ctrl+T, Ctrl+W)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        const newId = `tab-${Date.now()}`;
        setTabs((prev) => [...prev, createTab(newId, searchMode)]);
        setActiveTabId(newId);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        if (tabs.length > 1) {
          e.preventDefault();
          const idx = tabs.findIndex((t) => t.id === activeTabId);
          const nextTabs = tabs.filter((t) => t.id !== activeTabId);
          setTabs(nextTabs);
          setActiveTabId(nextTabs[Math.max(0, idx - 1)].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tabs, activeTabId, searchMode]);

  const handleOpenLocalFile = useCallback(
    (file: IndexedLocalFile, highlightQuery: string) => {
      const isOpenServer = file.folderType === 'openserver';
      pushTabEntry(activeTab.id, {
        kind: isOpenServer ? 'local-page' : 'doc-view',
        title: file.siteName ? `${file.siteName} — ${file.name}` : file.name,
        address: file.fullPathLabel,
        query: highlightQuery,
        fileId: file.id,
        searchMode: isOpenServer ? 'local-server' : 'documents',
      });
      recordMetric({
        title: file.name,
        address: file.fullPathLabel,
        kind: isOpenServer ? 'local' : 'doc',
        loadMs: 1,
        rawBytes: file.sizeBytes,
        cleanBytes: file.sizeBytes,
        blockedScripts: 0,
      });
    },
    [activeTab.id, pushTabEntry, recordMetric]
  );

  const handleHistoryMove = useCallback(
    (delta: number) => {
      const nextIdx = activeTab.historyIndex + delta;
      if (nextIdx < 0 || nextIdx >= activeTab.history.length) return;
      const target = activeTab.history[nextIdx];
      updateTab(activeTab.id, { historyIndex: nextIdx, error: null });
      if (target.kind === 'web-page' && target.targetUrl) {
        openWebPageInTab(activeTab.id, target.targetUrl, false);
      } else if (target.kind === 'web-search' && target.query) {
        runSearchInTab(activeTab.id, target.query, 'internet', false);
      }
    },
    [activeTab, updateTab, openWebPageInTab, runSearchInTab]
  );

  const handleReload = useCallback(() => {
    if (currentEntry.kind === 'web-page' && currentEntry.targetUrl) {
      openWebPageInTab(activeTab.id, currentEntry.targetUrl, false);
    } else if (currentEntry.kind === 'web-search' && currentEntry.query) {
      runSearchInTab(activeTab.id, currentEntry.query, 'internet', false);
    }
  }, [activeTab.id, currentEntry, openWebPageInTab, runSearchInTab]);

  const handleCloseTab = (tabId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (tabs.length <= 1) {
      setTabs([createTab('tab-1', searchMode)]);
      setActiveTabId('tab-1');
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const remaining = tabs.filter((t) => t.id !== tabId);
    setTabs(remaining);
    if (tabId === activeTabId) {
      setActiveTabId(remaining[Math.max(0, idx - 1)].id);
    }
  };

  const handleNewTab = () => {
    const newId = `tab-${Date.now()}`;
    setTabs((prev) => [...prev, createTab(newId, searchMode)]);
    setActiveTabId(newId);
  };

  const applyIndexedFiles = useCallback(
    async (folderType: 'openserver' | 'documents', newFiles: IndexedLocalFile[]) => {
      await saveIndexedFilesForFolderType(folderType, newFiles);
      setIndexedFiles((prev) => {
        const others = prev.filter((f) => f.folderType !== folderType);
        const merged = [...others, ...newFiles];
        if (folderType === 'openserver') {
          const sites = deriveOpenServerSites(newFiles);
          setEnabledSites(new Set(sites.map((s) => s.domain)));
        }
        return merged;
      });
      setIndexingNotice(
        folderType === 'openserver'
          ? `Проіндексовано OpenServer: ${newFiles.length} файлів`
          : `Проіндексовано документи ПК: ${newFiles.length} файлів`
      );
      window.setTimeout(() => setIndexingNotice(null), 4000);
    },
    []
  );

  const handlePickFolder = useCallback(
    async (folderType: 'openserver' | 'documents') => {
      const picker = (
        window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
      ).showDirectoryPicker;

      if (typeof picker === 'function') {
        try {
          const dirHandle = await picker();
          const files = await ingestDirectoryHandle(dirHandle, folderType);
          await applyIndexedFiles(folderType, files);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Fall through to input[webkitdirectory] inside restricted iframes
        }
      }

      if (folderType === 'openserver') {
        openServerInputRef.current?.click();
      } else {
        docsInputRef.current?.click();
      }
    },
    [applyIndexedFiles]
  );

  const handleFallbackFolderInput = async (
    e: React.ChangeEvent<HTMLInputElement>,
    folderType: 'openserver' | 'documents'
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = await ingestFileList(fileList, folderType);
    await applyIndexedFiles(folderType, files);
    e.target.value = '';
  };

  const handleClearFolderIndex = async (folderType: 'openserver' | 'documents') => {
    await clearIndexedFilesForFolderType(folderType);
    setIndexedFiles((prev) => prev.filter((f) => f.folderType !== folderType));
    if (folderType === 'openserver') {
      setEnabledSites(new Set());
    }
  };

  const handleLoadSampleWorkspace = async () => {
    await saveIndexedFilesForFolderType('openserver', SAMPLE_OPENSERVER_FILES);
    await saveIndexedFilesForFolderType('documents', SAMPLE_DOCUMENT_FILES);
    const merged = [...SAMPLE_OPENSERVER_FILES, ...SAMPLE_DOCUMENT_FILES];
    setIndexedFiles(merged);
    setEnabledSites(new Set(deriveOpenServerSites(SAMPLE_OPENSERVER_FILES).map((s) => s.domain)));
    setIndexingNotice('Завантажено тестові 5 сайтів OpenServer та 4 документи');
    window.setTimeout(() => setIndexingNotice(null), 4000);
  };

  const isCurrentBookmarked = useMemo(() => {
    if (currentEntry.kind === 'home') return false;
    return bookmarks.some((b) => b.url === currentEntry.address);
  }, [bookmarks, currentEntry]);

  const toggleCurrentBookmark = () => {
    if (currentEntry.kind === 'home') return;
    if (isCurrentBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== currentEntry.address));
      return;
    }
    const newBm: BookmarkItem = {
      id: `bm-${Date.now()}`,
      title: currentEntry.title || currentEntry.address,
      url: currentEntry.address,
      mode: currentEntry.searchMode,
      createdAt: Date.now(),
    };
    setBookmarks((prev) => [newBm, ...prev]);
  };

  const handleOpenBookmark = (bm: BookmarkItem) => {
    setSearchMode(bm.mode);
    if (bm.url.startsWith('http://') || bm.url.startsWith('https://')) {
      openWebPageInTab(activeTab.id, bm.url, true);
    } else {
      navigateFromOmnibox(bm.url, bm.mode);
    }
  };

  // Compute live local/document search results when viewing local-search or doc-search
  const localSearchResult = useMemo(() => {
    if (currentEntry.kind === 'local-search') {
      return searchIndexedFiles(openServerFiles, currentEntry.query || '', { enabledSites });
    }
    if (currentEntry.kind === 'doc-search') {
      return searchIndexedFiles(documentFiles, currentEntry.query || '');
    }
    return { hits: [], searchMs: 0 };
  }, [currentEntry, openServerFiles, documentFiles, enabledSites]);

  const openedLocalFile = useMemo(() => {
    if ((currentEntry.kind === 'doc-view' || currentEntry.kind === 'local-page') && currentEntry.fileId) {
      return indexedFiles.find((f) => f.id === currentEntry.fileId) || null;
    }
    return null;
  }, [currentEntry, indexedFiles]);

  const handleModeChange = (nextMode: SearchMode) => {
    setSearchMode(nextMode);
    if (currentEntry.kind === 'home') {
      updateTab(activeTab.id, {
        history: activeTab.history.map((h, i) =>
          i === activeTab.historyIndex ? { ...h, searchMode: nextMode } : h
        ),
      });
    } else if (nextMode === 'local-server' && currentEntry.kind !== 'local-search') {
      pushTabEntry(activeTab.id, {
        kind: 'local-search',
        title: 'Локальний сервер OpenServer',
        address: 'browzira://local',
        query: currentEntry.query || '',
        searchMode: 'local-server',
      });
    } else if (nextMode === 'documents' && currentEntry.kind !== 'doc-search') {
      pushTabEntry(activeTab.id, {
        kind: 'doc-search',
        title: 'Пошук по документах ПК',
        address: 'browzira://docs',
        query: currentEntry.query || '',
        searchMode: 'documents',
      });
    } else if (nextMode === 'internet' && currentEntry.kind !== 'web-search' && currentEntry.kind !== 'web-page') {
      pushTabEntry(activeTab.id, createHomeEntry('internet'));
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Hidden Directory Fallback Inputs */}
      <input
        ref={openServerInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleFallbackFolderInput(e, 'openserver')}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      <input
        ref={docsInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleFallbackFolderInput(e, 'documents')}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />

      {/* Browser Tab Strip */}
      <div className="flex items-center gap-1 px-2 pt-1.5 bg-slate-200/80 dark:bg-slate-900 border-b border-slate-300/80 dark:border-slate-800 select-none overflow-x-auto">
        {tabs.map((tab) => {
          const entry = tab.history[tab.historyIndex] || tab.history[0];
          const isActive = tab.id === activeTab.id;
          const TabIcon =
            entry.searchMode === 'local-server'
              ? Server
              : entry.searchMode === 'documents'
              ? FileText
              : Globe;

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
              className={`group flex items-center gap-2 px-3 py-1.5 rounded-t-lg max-w-[210px] min-w-[120px] cursor-pointer border-t border-x ${
                isActive
                  ? 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white'
                  : 'bg-slate-200/50 dark:bg-slate-900/50 border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span className="text-xs font-medium truncate flex-1">{entry.title}</span>
              <button
                type="button"
                aria-label={`Закрити вкладку ${entry.title}`}
                onClick={(e) => handleCloseTab(tab.id, e)}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={handleNewTab}
          aria-label="Нова вкладка"
          title="Нова вкладка (Ctrl+T)"
          className="p-1.5 mb-0.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation + Address Bar + Mode Switcher */}
      <div className="px-2.5 py-2 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        {/* Back / Forward / Reload / Home */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={activeTab.historyIndex <= 0}
            onClick={() => handleHistoryMove(-1)}
            aria-label="Назад"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={activeTab.historyIndex >= activeTab.history.length - 1}
            onClick={() => handleHistoryMove(1)}
            aria-label="Вперед"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            aria-label="Оновити"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCw className={`w-4 h-4 ${activeTab.loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => pushTabEntry(activeTab.id, createHomeEntry(searchMode), { loading: false })}
            aria-label="Головна сторінка"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>

        {/* Omnibox */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateFromOmnibox(addressInput);
          }}
          className="relative flex-1 min-w-[220px]"
        >
          <div className="flex items-center bg-slate-100 dark:bg-slate-900 border border-slate-300/80 dark:border-slate-700 focus-within:border-blue-600 dark:focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-900 rounded-lg px-2.5 py-1 gap-2">
            <input
              ref={addressInputRef}
              type="text"
              value={addressInput}
              onChange={(e) => {
                setAddressInput(e.target.value);
                fetchSuggestions(e.target.value);
                setShowAddressSuggestions(true);
              }}
              onFocus={(e) => {
                e.currentTarget.select();
                setShowAddressSuggestions(true);
              }}
              onBlur={() => setTimeout(() => setShowAddressSuggestions(false), 150)}
              placeholder="Введіть URL або пошуковий запит..."
              aria-label="Адресний рядок"
              className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {currentEntry.kind !== 'home' && (
              <button
                type="button"
                onClick={toggleCurrentBookmark}
                aria-label={isCurrentBookmarked ? 'Видалити із закладок' : 'Додати в закладки'}
                title={isCurrentBookmarked ? 'Видалити із закладок' : 'Додати в закладки'}
                className="p-0.5 text-slate-400 hover:text-amber-500 shrink-0 cursor-pointer"
              >
                <Star
                  className={`w-4 h-4 ${isCurrentBookmarked ? 'fill-amber-400 text-amber-500' : ''}`}
                />
              </button>
            )}
          </div>

          {showAddressSuggestions &&
            suggestions.length > 0 &&
            addressInput.trim().length > 0 &&
            !addressInput.startsWith('browzira://') && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setAddressInput(item);
                      navigateFromOmnibox(item);
                    }}
                    className="w-full text-left px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 truncate cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
        </form>

        {/* Compact 3-Mode Switcher */}
        <ModeSwitcher
          mode={searchMode}
          onChange={handleModeChange}
          compact
          localSitesCount={openServerSites.length}
          docsCount={documentFiles.length}
        />

        {/* Right Essential Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTurboMode((v) => !v)}
            title={
              turboMode
                ? 'Турбо-режим активний: скрипти та реклама блокуються для швидкості'
                : 'Звичайний режим завантаження'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
              turboMode
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Турбо</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBookmarksBar((v) => !v)}
            aria-label="Показати або приховати панель закладок"
            title="Панель закладок"
            className={`p-1.5 rounded-md border cursor-pointer ${
              showBookmarksBar
                ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setDarkMode((v) => !v)}
            aria-label="Перемкнути тему"
            title={darkMode ? 'Світла тема' : 'Темна тема'}
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Bookmarks Bar */}
      {showBookmarksBar && (
        <div className="px-3 py-1 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto text-xs">
          {bookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => handleOpenBookmark(bm)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bm.mode === 'local-server' ? (
                <Server className="w-3 h-3 text-blue-600" />
              ) : bm.mode === 'documents' ? (
                <FileText className="w-3 h-3 text-blue-600" />
              ) : (
                <Globe className="w-3 h-3 text-blue-600" />
              )}
              <span className="max-w-[160px] truncate">{bm.title}</span>
            </button>
          ))}
          {indexingNotice && (
            <span className="ml-auto text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              {indexingNotice}
            </span>
          )}
        </div>
      )}

      {/* Main Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {currentEntry.kind === 'home' && (
          <HomeView
            searchMode={searchMode}
            onModeChange={handleModeChange}
            onSearchSubmit={(q, mode) => navigateFromOmnibox(q, mode)}
            bookmarks={bookmarks}
            onOpenBookmark={handleOpenBookmark}
            onRemoveBookmark={(id) => setBookmarks((prev) => prev.filter((b) => b.id !== id))}
            startupMs={startupMs}
            metrics={metrics}
            openTabsCount={tabs.length}
            openServerSites={openServerSites}
            documentsCount={documentFiles.length}
            onPickFolder={handlePickFolder}
            onLoadSampleWorkspace={handleLoadSampleWorkspace}
            noMotion={noMotion}
            onToggleNoMotion={() => setNoMotion((v) => !v)}
            suggestions={suggestions}
            onQueryInputChange={fetchSuggestions}
          />
        )}

        {(currentEntry.kind === 'web-search' ||
          currentEntry.kind === 'local-search' ||
          currentEntry.kind === 'doc-search') && (
          <SearchResultsView
            mode={
              currentEntry.kind === 'local-search'
                ? 'local-server'
                : currentEntry.kind === 'doc-search'
                ? 'documents'
                : 'internet'
            }
            query={currentEntry.query || ''}
            loading={activeTab.loading}
            error={activeTab.error}
            webData={activeTab.webSearchResults}
            localHits={localSearchResult.hits}
            localSearchMs={localSearchResult.searchMs}
            openServerSites={openServerSites}
            enabledSites={enabledSites}
            onToggleSite={(domain) =>
              setEnabledSites((prev) => {
                const next = new Set(prev);
                if (next.has(domain)) next.delete(domain);
                else next.add(domain);
                return next;
              })
            }
            onToggleAllSites={(enable) =>
              setEnabledSites(enable ? new Set(openServerSites.map((s) => s.domain)) : new Set())
            }
            documentsCount={documentFiles.length}
            allLocalFiles={currentEntry.kind === 'local-search' ? openServerFiles : documentFiles}
            onOpenWebUrl={(url) => openWebPageInTab(activeTab.id, url, true)}
            onOpenLocalFile={handleOpenLocalFile}
            onPickFolder={handlePickFolder}
            onClearFolderIndex={handleClearFolderIndex}
            onLoadSampleWorkspace={handleLoadSampleWorkspace}
            onRetryWebSearch={() =>
              currentEntry.query && runSearchInTab(activeTab.id, currentEntry.query, 'internet', false)
            }
          />
        )}

        {currentEntry.kind === 'web-page' && (
          <>
            {activeTab.loading && !activeTab.webPage ? (
              <div className="h-full flex items-center justify-center bg-white dark:bg-slate-950 text-sm text-slate-500">
                Завантаження сторінки...
              </div>
            ) : activeTab.error ? (
              <div className="h-full flex items-center justify-center bg-white dark:bg-slate-950 p-6">
                <div className="max-w-md w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-center">
                  <div className="text-base font-semibold text-slate-900 dark:text-white">
                    Не вдалося відкрити сторінку
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{activeTab.error}</p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleReload}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium cursor-pointer"
                    >
                      Спробувати ще раз
                    </button>
                    <button
                      type="button"
                      onClick={() => pushTabEntry(activeTab.id, createHomeEntry(searchMode))}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                    >
                      На головну
                    </button>
                  </div>
                </div>
              </div>
            ) : activeTab.webPage ? (
              <WebPageView
                page={activeTab.webPage}
                turboMode={turboMode}
                onToggleTurbo={() => {
                  const next = !turboMode;
                  setTurboMode(next);
                  if (currentEntry.targetUrl) {
                    openWebPageInTab(activeTab.id, currentEntry.targetUrl, false, next);
                  }
                }}
              />
            ) : null}
          </>
        )}

        {(currentEntry.kind === 'doc-view' || currentEntry.kind === 'local-page') &&
          (openedLocalFile ? (
            <DocumentViewer
              file={openedLocalFile}
              highlightQuery={currentEntry.query || ''}
              onBackToSearch={() => handleHistoryMove(-1)}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Файл не знайдено в локальному індексі.
            </div>
          ))}
      </main>
    </div>
  );
}
