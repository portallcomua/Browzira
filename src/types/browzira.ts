export type SearchMode = 'internet' | 'documents';

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface WebSearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: string;
}

export interface WebPagePayload {
  url: string;
  finalUrl: string;
  title: string;
  html: string;
  fetchMs: number;
  rawBytes: number;
  cleanBytes: number;
  blockedScriptsCount: number;
  statusCode: number;
}

export interface DiskDriveInfo {
  letter: string;
  path: string;
  label: string;
  driveType: string;
}

export interface DiskSearchHit {
  id: string;
  name: string;
  fullPath: string;
  ext: string;
  sizeBytes: number;
  lastModified: number;
  score: number;
  matchCount: number;
  snippet: string;
}

export interface IndexedLocalFile {
  id: string;
  name: string;
  relativePath: string;
  fullPathLabel: string;
  folderType: 'openserver' | 'documents';
  siteName?: string;
  ext: string;
  sizeBytes: number;
  lastModified: number;
  content: string;
}

export interface OpenServerSite {
  name: string;
  domain: string;
  enabled: boolean;
  fileCount: number;
  totalBytes: number;
}

export interface SearchMatchSegment {
  text: string;
  highlighted: boolean;
}

export interface LocalSearchHit {
  file: IndexedLocalFile;
  score: number;
  matchCount: number;
  snippetSegments: SearchMatchSegment[];
}

export interface TabHistoryEntry {
  kind: 'home' | 'web-search' | 'web-page' | 'doc-search' | 'doc-view';
  title: string;
  address: string;
  query?: string;
  targetUrl?: string;
  fileId?: string;
  searchMode: SearchMode;
}

export interface BrowserTab {
  id: string;
  history: TabHistoryEntry[];
  historyIndex: number;
  loading: boolean;
  error: string | null;
  canGoBackDesktop?: boolean;
  canGoForwardDesktop?: boolean;
  webSearchResults?: {
    query: string;
    results: WebSearchResult[];
    searchMs: number;
    engine: string;
  };
  webPage?: WebPagePayload;
}

export interface SpeedMetricRecord {
  id: string;
  title: string;
  address: string;
  kind: 'web' | 'search' | 'doc';
  loadMs: number;
  timestamp: number;
}

export interface BrowziraDesktopBridge {
  isDesktop: boolean;
  isLite?: boolean;
  listDrives: () => Promise<DiskDriveInfo[]>;
  searchDisk: (params: { drives: string[]; query: string }) => Promise<{
    hits: DiskSearchHit[];
    searchMs: number;
    scannedFiles: number;
  }>;
  readDocument: (filePath: string) => Promise<{
    name: string;
    fullPath: string;
    ext: string;
    sizeBytes: number;
    content: string;
  }>;
  onOpenTab: (callback: (payload: { url: string; activate?: boolean }) => void) => () => void;
}

declare global {
  interface Window {
    browziraDesktop?: BrowziraDesktopBridge;
  }
}
