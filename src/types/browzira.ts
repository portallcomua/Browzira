export type SearchMode = 'internet' | 'local-server' | 'documents';

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  mode: SearchMode;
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
  isSample?: boolean;
}

export interface OpenServerSite {
  name: string;
  domain: string;
  enabled: boolean;
  fileCount: number;
  totalBytes: number;
  isSample?: boolean;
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
  kind: 'home' | 'web-search' | 'web-page' | 'local-search' | 'local-page' | 'doc-search' | 'doc-view';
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
  kind: 'web' | 'search' | 'local' | 'doc';
  loadMs: number;
  rawBytes: number;
  cleanBytes: number;
  blockedScripts: number;
  timestamp: number;
}
