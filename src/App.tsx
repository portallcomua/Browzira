import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Globe,
  HardDrive,
  Home,
  Moon,
  Plus,
  RotateCw,
  Star,
  Sun,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DesktopWebView, type ElectronWebviewElement } from './components/DesktopWebView';
import { DocumentViewer, type ViewerDocumentData } from './components/DocumentViewer';
import { HomeView } from './components/HomeView';
import { ModeSwitcher } from './components/ModeSwitcher';
import { SearchResultsView } from './components/SearchResultsView';
import { WebPageView } from './components/WebPageView';
import type {
  BookmarkItem,
  BrowserTab,
  DiskDriveInfo,
  DiskSearchHit,
  IndexedLocalFile,
  SearchMode,
  SpeedMetricRecord,
  TabHistoryEntry,
  WebPagePayload,
  WebSearchResult,
} from './types/browzira';
import {
  clearIndexedFilesForFolderType,
  type DirectoryHandleLike,
  ingestDirectoryHandle,
  ingestFileList,
  loadAllIndexedFiles,
  saveIndexedFilesForFolderType,
  searchIndexedFiles,
} from './utils/localIndexDb';

const APP_BOOT_START = performance.now();
const BOOKMARKS_KEY = 'browzira_bookmarks_v2';
const THEME_KEY = 'browzira_theme_v1';
const NOMOTION_KEY = 'browzira_nomotion_v1';

function createHomeEntry(mode: SearchMode): TabHistoryEntry {
  return {
    kind: 'home',
    title: 'Нова вкладка',
    address: '',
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

  // Local servers: localhost, localhost:port, 127.0.0.1, 192.168.x.x, *.loc, *.local, *.test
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

function formatReadableAddress(addr: string): string {
  if (!addr) return '';
  try {
    return decodeURI(addr);
  } catch {
    return addr;
  }
}

export default function App() {
  const isDesktop =
    typeof window !== 'undefined' && Boolean(window.browziraDesktop?.isDesktop);

  const [startupMs] = useState<number>(() =>
    Math.max(4, Math.round(performance.now() - APP_BOOT_START + 10))
  );
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createTab('tab-1', 'internet')]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-1');
  const [searchMode, setSearchMode] = useState<SearchMode>('internet');
  const [addressInput, setAddressInput] = useState<string>('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);

  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => {
    try {
      const saved = localStorage.getItem(BOOKMARKS_KEY);
      if (saved) return JSON.parse(saved) as BookmarkItem[];
    } catch {
      // ignore
    }
    return [];
  });
  const [showBookmarksBar, setShowBookmarksBar] = useState<boolean>(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem(THEME_KEY) === 'dark');
  const [noMotion, setNoMotion] = useState<boolean>(() => localStorage.getItem(NOMOTION_KEY) === 'true');

  // Desktop Windows drives & search state
  const [drives, setDrives] = useState<DiskDriveInfo[]>([]);
  const [selectedDrives, setSelectedDrives] = useState<Set<string>>(new Set());
  const [diskSearchData, setDiskSearchData] = useState<
    Record<string, { hits: DiskSearchHit[]; searchMs: number; scannedFiles: number }>
  >({});
  const [desktopDocs, setDesktopDocs] = useState<Record<string, ViewerDocumentData>>({});

  // Web preview fallback local folder state
  const [indexedFiles, setIndexedFiles] = useState<IndexedLocalFile[]>([]);
  const [metrics, setMetrics] = useState<SpeedMetricRecord[]>([]);

  const addressInputRef = useRef<HTMLInputElement>(null);
  const docsInputRef = useRef<HTMLInputElement>(null);
  const suggestTimerRef = useRef<number | null>(null);
  const webviewRefs = useRef<Record<string, ElectronWebviewElement | null>>({});
  const activeTabIdRef = useRef<string>(activeTabId);
  activeTabIdRef.current = activeTabId;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );
  const currentEntry = activeTab.history[activeTab.historyIndex] || activeTab.history[0];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('no-motion', noMotion);
    localStorage.setItem(NOMOTION_KEY, String(noMotion));
  }, [noMotion]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  const refreshDesktopDrives = useCallback(async () => {
    if (!window.browziraDesktop) return;
    try {
      const list = await window.browziraDesktop.listDrives();
      setDrives(list);
      setSelectedDrives((prev) => {
        if (prev.size > 0) return prev;
        const fixed = list.filter((d) => d.driveType !== 'CD-ROM').map((d) => d.path);
        return new Set(fixed);
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (isDesktop) {
      refreshDesktopDrives();
    } else {
      loadAllIndexedFiles().then((files) => {
        const docs = files.filter((f) => f.folderType === 'documents');
        if (docs.length > 0) setIndexedFiles(docs);
      });
    }
  }, [isDesktop, refreshDesktopDrives]);

  // Keep address bar & search mode synced with active tab
  useEffect(() => {
    if (currentEntry) {
      setAddressInput(formatReadableAddress(currentEntry.address));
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

  const registerWebview = useCallback((tabId: string, el: ElectronWebviewElement | null) => {
    webviewRefs.current[tabId] = el;
  }, []);

  const handleWebviewLoading = useCallback(
    (tabId: string, loading: boolean, loadMs?: number) => {
      updateTab(tabId, { loading });
      if (!loading && typeof loadMs === 'number') {
        recordMetric({
          title: 'Веб-сторінка',
          address: '',
          kind: 'web',
          loadMs,
        });
      }
    },
    [updateTab, recordMetric]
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
    const newId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let hostname = url;
    try {
      hostname = new URL(url).hostname || url;
    } catch {
      hostname = url.replace(/^https?:\/\//, '').split('/')[0];
    }
    const tab: BrowserTab = {
      id: newId,
      history: [
        {
          kind: 'web-page',
          title: hostname,
          address: url,
          targetUrl: url,
          searchMode: 'internet',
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

  // Listen for right-click "open in new tab" / target="_blank" / middle-click from Electron webviews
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

  const fetchSuggestions = useCallback(
    (text: string) => {
      if (suggestTimerRef.current) {
        window.clearTimeout(suggestTimerRef.current);
      }
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith('http')) {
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
        setSuggestions([]);
      }
    },
    [searchMode]
  );

  const openWebPageInTab = useCallback(
    async (tabId: string, targetUrl: string, addHistory = true) => {
      if (isDesktop) {
        const wv = webviewRefs.current[tabId];
        const existingTab = tabs.find((t) => t.id === tabId);
        const existingEntry = existingTab?.history[existingTab.historyIndex];

        if (wv && existingEntry?.kind === 'web-page') {
          try {
            await wv.loadURL(targetUrl);
          } catch {
            // webview handles navigation
          }
          return;
        }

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
        return;
      }

      // Web Preview proxy mode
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
        const res = await fetch(`/api/browse?url=${encodeURIComponent(targetUrl)}`);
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
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Помилка завантаження сторінки';
        updateTab(tabId, { loading: false, error: message });
      }
    },
    [isDesktop, tabs, pushTabEntry, updateTab, recordMetric]
  );

  const runSearchInTab = useCallback(
    async (tabId: string, query: string, mode: SearchMode, addHistory = true) => {
      const clean = query.trim();
      if (!clean) return;

      if (mode === 'internet') {
        const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(clean)}`;

        // On Desktop Browzira.exe -> open REAL Google inside native Chromium webview!
        if (isDesktop) {
          await openWebPageInTab(tabId, googleUrl, addHistory);
          return;
        }

        // In AI Studio Web Preview -> show clean search results inside Browzira
        const entry: TabHistoryEntry = {
          kind: 'web-search',
          title: `${clean} — Пошук Google`,
          address: googleUrl,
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
            address: googleUrl,
            kind: 'search',
            loadMs: totalMs,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Не вдалося виконати пошук';
          updateTab(tabId, { loading: false, error: msg });
        }
        return;
      }

      // PC Documents Search Mode
      const entry: TabHistoryEntry = {
        kind: 'doc-search',
        title: `${clean} — Пошук по ПК`,
        address: clean,
        query: clean,
        searchMode: 'documents',
      };

      if (isDesktop && window.browziraDesktop) {
        if (addHistory) {
          pushTabEntry(tabId, entry, { loading: true, error: null });
        } else {
          updateTab(tabId, { loading: true, error: null });
        }
        try {
          const drivesToSearch = Array.from(selectedDrives);
          if (drivesToSearch.length === 0) {
            throw new Error('Оберіть хоча б один диск для пошуку (C:, D:, E: тощо).');
          }
          const res = await window.browziraDesktop.searchDisk({
            drives: drivesToSearch,
            query: clean,
          });
          setDiskSearchData((prev) => ({ ...prev, [tabId]: res }));
          updateTab(tabId, { loading: false, error: null });
          recordMetric({
            title: `Пошук по ПК: ${clean}`,
            address: clean,
            kind: 'doc',
            loadMs: res.searchMs,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Помилка пошуку по дисках';
          updateTab(tabId, { loading: false, error: msg });
        }
        return;
      }

      if (addHistory) {
        pushTabEntry(tabId, entry, { loading: false, error: null });
      }
    },
    [isDesktop, selectedDrives, openWebPageInTab, pushTabEntry, updateTab, recordMetric]
  );

  const navigateFromOmnibox = useCallback(
    (rawInput: string, modeOverride?: SearchMode) => {
      const trimmed = rawInput.trim();
      const targetMode = modeOverride || searchMode;
      setShowAddressSuggestions(false);

      if (!trimmed) {
        pushTabEntry(activeTab.id, createHomeEntry(targetMode), { loading: false });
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

  // Web Preview iframe postMessage navigation
  useEffect(() => {
    if (isDesktop) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string; activate?: boolean } | null;
      if (!data || typeof data.url !== 'string') return;
      if (!data.url.startsWith('http://') && !data.url.startsWith('https://')) return;
      if (data.type === 'browzira:navigate') {
        openWebPageInTab(activeTab.id, data.url, true);
      } else if (data.type === 'browzira:open-tab') {
        openUrlInAdjacentTab(data.url, data.activate !== false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isDesktop, activeTab.id, openWebPageInTab, openUrlInAdjacentTab]);

  // Keyboard shortcuts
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

  const handleOpenDiskDocument = useCallback(
    async (fullPath: string, highlightQuery: string) => {
      if (!window.browziraDesktop) return;
      try {
        const doc = await window.browziraDesktop.readDocument(fullPath);
        setDesktopDocs((prev) => ({ ...prev, [fullPath]: doc }));
        pushTabEntry(activeTab.id, {
          kind: 'doc-view',
          title: doc.name,
          address: doc.fullPath,
          query: highlightQuery,
          fileId: doc.fullPath,
          searchMode: 'documents',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не вдалося відкрити документ';
        updateTab(activeTab.id, { error: msg });
      }
    },
    [activeTab.id, pushTabEntry, updateTab]
  );

  const handleOpenWebLocalFile = useCallback(
    (file: IndexedLocalFile, highlightQuery: string) => {
      pushTabEntry(activeTab.id, {
        kind: 'doc-view',
        title: file.name,
        address: file.fullPathLabel,
        query: highlightQuery,
        fileId: file.id,
        searchMode: 'documents',
      });
    },
    [activeTab.id, pushTabEntry]
  );

  const handleHistoryMove = useCallback(
    (delta: number) => {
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
        openWebPageInTab(activeTab.id, target.targetUrl, false);
      } else if (target.kind === 'web-search' && target.query) {
        runSearchInTab(activeTab.id, target.query, 'internet', false);
      }
    },
    [isDesktop, currentEntry.kind, activeTab, updateTab, openWebPageInTab, runSearchInTab]
  );

  const handleReload = useCallback(() => {
    if (isDesktop && currentEntry.kind === 'web-page') {
      webviewRefs.current[activeTab.id]?.reload();
      return;
    }
    if (currentEntry.kind === 'web-page' && currentEntry.targetUrl) {
      openWebPageInTab(activeTab.id, currentEntry.targetUrl, false);
    } else if (currentEntry.kind === 'web-search' && currentEntry.query) {
      runSearchInTab(activeTab.id, currentEntry.query, 'internet', false);
    } else if (currentEntry.kind === 'doc-search' && currentEntry.query) {
      runSearchInTab(activeTab.id, currentEntry.query, 'documents', false);
    }
  }, [isDesktop, activeTab.id, currentEntry, openWebPageInTab, runSearchInTab]);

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

  const handlePickWebFolder = useCallback(async () => {
    const picker = (
      window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
    ).showDirectoryPicker;

    if (typeof picker === 'function') {
      try {
        const dirHandle = await picker();
        const files = await ingestDirectoryHandle(dirHandle, 'documents');
        await saveIndexedFilesForFolderType('documents', files);
        setIndexedFiles(files);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    docsInputRef.current?.click();
  }, []);

  const handleFallbackFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = await ingestFileList(fileList, 'documents');
    await saveIndexedFilesForFolderType('documents', files);
    setIndexedFiles(files);
    e.target.value = '';
  };

  const handleClearWebFolderIndex = async () => {
    await clearIndexedFilesForFolderType('documents');
    setIndexedFiles([]);
  };

  const isCurrentBookmarked = useMemo(() => {
    if (currentEntry.kind === 'home' || !currentEntry.address) return false;
    return bookmarks.some((b) => b.url === currentEntry.address);
  }, [bookmarks, currentEntry]);

  const toggleCurrentBookmark = () => {
    if (currentEntry.kind === 'home' || !currentEntry.address) return;
    if (isCurrentBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== currentEntry.address));
      return;
    }
    const newBm: BookmarkItem = {
      id: `bm-${Date.now()}`,
      title: currentEntry.title || currentEntry.address,
      url: currentEntry.address,
      createdAt: Date.now(),
    };
    setBookmarks((prev) => [newBm, ...prev]);
  };

  const handleOpenBookmark = (bm: BookmarkItem) => {
    setSearchMode('internet');
    if (bm.url.startsWith('http://') || bm.url.startsWith('https://')) {
      openWebPageInTab(activeTab.id, bm.url, true);
    } else {
      navigateFromOmnibox(bm.url, 'internet');
    }
  };

  const webLocalSearchResult = useMemo(() => {
    if (!isDesktop && currentEntry.kind === 'doc-search') {
      return searchIndexedFiles(indexedFiles, currentEntry.query || '');
    }
    return { hits: [], searchMs: 0 };
  }, [isDesktop, currentEntry, indexedFiles]);

  const openedDocData: ViewerDocumentData | null = useMemo(() => {
    if (currentEntry.kind !== 'doc-view' || !currentEntry.fileId) return null;
    if (isDesktop) {
      return desktopDocs[currentEntry.fileId] || null;
    }
    const found = indexedFiles.find((f) => f.id === currentEntry.fileId);
    if (!found) return null;
    return {
      name: found.name,
      fullPath: found.fullPathLabel,
      ext: found.ext,
      sizeBytes: found.sizeBytes,
      content: found.content,
    };
  }, [currentEntry, isDesktop, desktopDocs, indexedFiles]);

  const handleModeChange = (nextMode: SearchMode) => {
    setSearchMode(nextMode);
    if (currentEntry.kind === 'home') {
      updateTab(activeTab.id, {
        history: activeTab.history.map((h, i) =>
          i === activeTab.historyIndex ? { ...h, searchMode: nextMode } : h
        ),
      });
    } else if (nextMode === 'documents' && currentEntry.kind !== 'doc-search') {
      pushTabEntry(activeTab.id, {
        kind: 'doc-search',
        title: 'Пошук по ПК',
        address: '',
        query: '',
        searchMode: 'documents',
      });
    } else if (nextMode === 'internet' && currentEntry.kind !== 'web-search' && currentEntry.kind !== 'web-page') {
      pushTabEntry(activeTab.id, createHomeEntry('internet'));
    }
  };

  const canGoBack =
    activeTab.historyIndex > 0 ||
    Boolean(isDesktop && currentEntry.kind === 'web-page' && activeTab.canGoBackDesktop);
  const canGoForward =
    activeTab.historyIndex < activeTab.history.length - 1 ||
    Boolean(isDesktop && currentEntry.kind === 'web-page' && activeTab.canGoForwardDesktop);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <input
        ref={docsInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFallbackFolderInput}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />

      {/* Browser Tab Strip */}
      <div className="flex items-center gap-1 px-2 pt-1.5 bg-slate-200/80 dark:bg-slate-900 border-b border-slate-300/80 dark:border-slate-800 select-none overflow-x-auto">
        {tabs.map((tab) => {
          const entry = tab.history[tab.historyIndex] || tab.history[0];
          const isActive = tab.id === activeTab.id;
          const TabIcon = entry.searchMode === 'documents' ? HardDrive : Globe;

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
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => handleHistoryMove(-1)}
            aria-label="Назад"
            className="p-1.5 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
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

        {/* Clean Address Bar */}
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
              placeholder={
                searchMode === 'documents'
                  ? 'Введіть слово чи фразу для пошуку по ПК...'
                  : 'Пошук в Google або введіть URL-адресу (наприклад, localhost)...'
              }
              aria-label="Адресний рядок"
              className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {currentEntry.kind === 'web-page' && currentEntry.address && (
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

          {showAddressSuggestions && suggestions.length > 0 && addressInput.trim().length > 0 && (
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

        <ModeSwitcher mode={searchMode} onChange={handleModeChange} compact />

        <div className="flex items-center gap-1 shrink-0">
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

      {/* Bookmarks Bar (only shown when user has bookmarks) */}
      {showBookmarksBar && bookmarks.length > 0 && (
        <div className="px-3 py-1 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto text-xs">
          {bookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => handleOpenBookmark(bm)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3 h-3 text-blue-600" />
              <span className="max-w-[160px] truncate">{bm.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden relative">
        {/* Keep Electron Webviews mounted per tab so switching tabs is instant */}
        {isDesktop &&
          tabs.map((tab) => {
            const entry = tab.history[tab.historyIndex] || tab.history[0];
            if (entry.kind !== 'web-page' || !entry.targetUrl) return null;
            const visible = tab.id === activeTab.id;
            return (
              <DesktopWebView
                key={`${tab.id}-${tab.historyIndex}`}
                tabId={tab.id}
                initialUrl={entry.targetUrl}
                visible={visible}
                registerWebview={registerWebview}
                onLoadingChange={handleWebviewLoading}
                onNavigate={handleWebviewNavigate}
                onTitleChange={handleWebviewTitle}
              />
            );
          })}

        {currentEntry.kind === 'home' && (
          <HomeView
            isDesktop={isDesktop}
            searchMode={searchMode}
            onModeChange={handleModeChange}
            onSearchSubmit={(q, mode) => navigateFromOmnibox(q, mode)}
            bookmarks={bookmarks}
            onOpenBookmark={handleOpenBookmark}
            onRemoveBookmark={(id) => setBookmarks((prev) => prev.filter((b) => b.id !== id))}
            startupMs={startupMs}
            metrics={metrics}
            openTabsCount={tabs.length}
            drives={drives}
            selectedDrives={selectedDrives}
            onToggleDrive={(drivePath) =>
              setSelectedDrives((prev) => {
                const next = new Set(prev);
                if (next.has(drivePath)) next.delete(drivePath);
                else next.add(drivePath);
                return next;
              })
            }
            onRefreshDrives={refreshDesktopDrives}
            webDocsCount={indexedFiles.length}
            onPickWebFolder={handlePickWebFolder}
            noMotion={noMotion}
            onToggleNoMotion={() => setNoMotion((v) => !v)}
            suggestions={suggestions}
            onQueryInputChange={fetchSuggestions}
          />
        )}

        {(currentEntry.kind === 'web-search' || currentEntry.kind === 'doc-search') && (
          <SearchResultsView
            isDesktop={isDesktop}
            mode={currentEntry.kind === 'doc-search' ? 'documents' : 'internet'}
            query={currentEntry.query || ''}
            loading={activeTab.loading}
            error={activeTab.error}
            webData={activeTab.webSearchResults}
            diskHits={diskSearchData[activeTab.id]?.hits || []}
            diskSearchMs={diskSearchData[activeTab.id]?.searchMs || 0}
            diskScannedFiles={diskSearchData[activeTab.id]?.scannedFiles || 0}
            drives={drives}
            selectedDrives={selectedDrives}
            onToggleDrive={(drivePath) =>
              setSelectedDrives((prev) => {
                const next = new Set(prev);
                if (next.has(drivePath)) next.delete(drivePath);
                else next.add(drivePath);
                return next;
              })
            }
            onRefreshDrives={refreshDesktopDrives}
            localHits={webLocalSearchResult.hits}
            localSearchMs={webLocalSearchResult.searchMs}
            documentsCount={indexedFiles.length}
            allLocalFiles={indexedFiles}
            onOpenWebUrl={(url) => openWebPageInTab(activeTab.id, url, true)}
            onOpenDiskDocument={handleOpenDiskDocument}
            onOpenWebLocalFile={handleOpenWebLocalFile}
            onPickFolder={handlePickWebFolder}
            onClearFolderIndex={handleClearWebFolderIndex}
            onRetryWebSearch={() =>
              currentEntry.query && runSearchInTab(activeTab.id, currentEntry.query, 'internet', false)
            }
          />
        )}

        {!isDesktop && currentEntry.kind === 'web-page' && (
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
              <WebPageView page={activeTab.webPage} />
            ) : null}
          </>
        )}

        {currentEntry.kind === 'doc-view' &&
          (openedDocData ? (
            <DocumentViewer
              doc={openedDocData}
              highlightQuery={currentEntry.query || ''}
              onBackToSearch={() => handleHistoryMove(-1)}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Документ не знайдено.
            </div>
          ))}
      </main>
    </div>
  );
}
