import type { IndexedLocalFile, LocalSearchHit, OpenServerSite, SearchMatchSegment } from '../types/browzira';
import { getFileExtension, isSupportedIndexableFile, readFileAsSearchableText } from './docxParser';

const DB_NAME = 'browzira_index_db';
const DB_VERSION = 1;
const STORE_FILES = 'indexed_files';

function openIndexDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        const store = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
        store.createIndex('folderType', 'folderType', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAllIndexedFiles(): Promise<IndexedLocalFile[]> {
  try {
    const db = await openIndexDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readonly');
      const store = tx.objectStore(STORE_FILES);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as IndexedLocalFile[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveIndexedFilesForFolderType(
  folderType: 'openserver' | 'documents',
  newFiles: IndexedLocalFile[]
): Promise<void> {
  const db = await openIndexDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    const index = store.index('folderType');
    const keyReq = index.getAllKeys(folderType);
    keyReq.onsuccess = () => {
      const existingKeys = keyReq.result || [];
      for (const k of existingKeys) {
        store.delete(k);
      }
      for (const file of newFiles) {
        store.put(file);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearIndexedFilesForFolderType(folderType: 'openserver' | 'documents'): Promise<void> {
  await saveIndexedFilesForFolderType(folderType, []);
}

const IGNORED_DIRS = new Set(['node_modules', '.git', 'vendor', '.idea', '.vscode', 'dist', 'build', '__pycache__']);

export async function ingestFileList(
  fileList: FileList | File[],
  folderType: 'openserver' | 'documents',
  rootLabelPrefix?: string
): Promise<IndexedLocalFile[]> {
  const files = Array.from(fileList);
  const indexed: IndexedLocalFile[] = [];

  for (const file of files) {
    const rel = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, '/');
    const parts = rel.split('/').filter(Boolean);
    if (parts.some((seg) => IGNORED_DIRS.has(seg))) continue;
    if (!isSupportedIndexableFile(file.name)) continue;
    if (indexed.length >= 1200) break;

    const content = await readFileAsSearchableText(file);
    let siteName: string | undefined;
    if (folderType === 'openserver') {
      // e.g. domains/shop.loc/index.php -> siteName = shop.loc; or shop.loc/index.php -> shop.loc
      if (parts.length >= 3 && (parts[0].toLowerCase() === 'domains' || parts[0].toLowerCase() === 'sites')) {
        siteName = parts[1];
      } else if (parts.length >= 2) {
        siteName = parts[1] && parts[0].toLowerCase() === 'ospanel' ? parts[2] || parts[1] : parts[1];
        if (parts[0].includes('.')) siteName = parts[0];
      } else {
        siteName = parts[0];
      }
    }

    const fullPathLabel = rootLabelPrefix ? `${rootLabelPrefix}/${rel}` : rel;
    indexed.push({
      id: `${folderType}:${rel}`,
      name: file.name,
      relativePath: rel,
      fullPathLabel,
      folderType,
      siteName,
      ext: getFileExtension(file.name),
      sizeBytes: file.size,
      lastModified: file.lastModified,
      content,
    });
  }

  return indexed;
}

export interface DirectoryHandleLike {
  name: string;
  values(): AsyncIterable<FileSystemHandleLike>;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<FileSystemHandleLike>;
}

export async function ingestDirectoryHandle(
  dirHandle: DirectoryHandleLike,
  folderType: 'openserver' | 'documents'
): Promise<IndexedLocalFile[]> {
  const collected: Array<{ file: File; relPath: string }> = [];

  async function walk(handle: DirectoryHandleLike, prefix: string) {
    if (collected.length >= 1200) return;
    for await (const entry of handle.values()) {
      if (collected.length >= 1200) break;
      if (entry.kind === 'directory') {
        if (!IGNORED_DIRS.has(entry.name)) {
          await walk(entry as unknown as DirectoryHandleLike, `${prefix}/${entry.name}`);
        }
      } else if (entry.kind === 'file' && entry.getFile) {
        if (isSupportedIndexableFile(entry.name)) {
          const file = await entry.getFile();
          collected.push({ file, relPath: `${prefix}/${entry.name}` });
        }
      }
    }
  }

  await walk(dirHandle, dirHandle.name);

  const indexed: IndexedLocalFile[] = [];
  for (const { file, relPath } of collected) {
    const parts = relPath.split('/').filter(Boolean);
    let siteName: string | undefined;
    if (folderType === 'openserver') {
      if (parts.length >= 3 && (parts[0].toLowerCase() === 'domains' || parts[1].toLowerCase() === 'domains')) {
        const dIdx = parts.findIndex((p) => p.toLowerCase() === 'domains');
        siteName = parts[dIdx + 1] || parts[1] || parts[0];
      } else if (parts.length >= 2) {
        siteName = parts[1];
      } else {
        siteName = parts[0];
      }
    }
    const content = await readFileAsSearchableText(file);
    indexed.push({
      id: `${folderType}:${relPath}`,
      name: file.name,
      relativePath: relPath,
      fullPathLabel: relPath,
      folderType,
      siteName,
      ext: getFileExtension(file.name),
      sizeBytes: file.size,
      lastModified: file.lastModified,
      content,
    });
  }

  return indexed;
}

export function deriveOpenServerSites(files: IndexedLocalFile[]): OpenServerSite[] {
  const map = new Map<string, OpenServerSite>();
  for (const f of files) {
    if (f.folderType !== 'openserver') continue;
    const domain = f.siteName || 'localhost';
    const existing = map.get(domain);
    if (existing) {
      existing.fileCount += 1;
      existing.totalBytes += f.sizeBytes;
    } else {
      map.set(domain, {
        name: domain,
        domain,
        enabled: true,
        fileCount: 1,
        totalBytes: f.sizeBytes,
        isSample: f.isSample,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.domain.localeCompare(b.domain));
}

export function buildHighlightedSegments(text: string, terms: string[]): SearchMatchSegment[] {
  if (!terms.length) return [{ text, highlighted: false }];
  const escaped = terms
    .filter((t) => t.length > 0)
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return [{ text, highlighted: false }];

  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const segments: SearchMatchSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), highlighted: false });
    }
    segments.push({ text: match[0], highlighted: true });
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) break;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), highlighted: false });
  }
  return segments;
}

export function searchIndexedFiles(
  files: IndexedLocalFile[],
  query: string,
  options?: { enabledSites?: Set<string> }
): { hits: LocalSearchHit[]; searchMs: number } {
  const started = performance.now();
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { hits: [], searchMs: 0 };
  }

  const lowerQuery = cleanQuery.toLowerCase();
  const words = lowerQuery.split(/\s+/).filter((w) => w.length >= 2);
  const terms = words.length > 1 ? [cleanQuery, ...words] : [cleanQuery];

  const hits: LocalSearchHit[] = [];

  for (const file of files) {
    if (options?.enabledSites && file.siteName && !options.enabledSites.has(file.siteName)) {
      continue;
    }

    const lowerName = file.name.toLowerCase();
    const lowerPath = file.relativePath.toLowerCase();
    const lowerContent = file.content.toLowerCase();

    let score = 0;
    let matchCount = 0;
    let firstMatchIndex = -1;

    // Exact phrase match in content
    let pos = lowerContent.indexOf(lowerQuery);
    if (pos !== -1) {
      score += 50;
      firstMatchIndex = pos;
      let countPos = pos;
      while (countPos !== -1 && matchCount < 200) {
        matchCount++;
        countPos = lowerContent.indexOf(lowerQuery, countPos + lowerQuery.length);
      }
    }

    // Phrase match in filename or path
    if (lowerName.includes(lowerQuery)) score += 35;
    if (lowerPath.includes(lowerQuery)) score += 15;

    // Individual words match if multi-word
    if (words.length > 1) {
      let matchedWords = 0;
      for (const w of words) {
        const idx = lowerContent.indexOf(w);
        if (idx !== -1) {
          matchedWords++;
          if (firstMatchIndex === -1 || idx < firstMatchIndex) {
            firstMatchIndex = idx;
          }
        } else if (lowerName.includes(w)) {
          matchedWords++;
        }
      }
      if (matchedWords === words.length) {
        score += 25;
        if (matchCount === 0) matchCount = matchedWords;
      } else if (matchedWords > 0 && score === 0) {
        score += matchedWords * 6;
        matchCount = matchedWords;
      }
    }

    if (score === 0) continue;

    // Build KWIC context snippet around first match
    let snippetText = '';
    if (firstMatchIndex !== -1) {
      const radiusBefore = 75;
      const radiusAfter = 125;
      const start = Math.max(0, firstMatchIndex - radiusBefore);
      const end = Math.min(file.content.length, firstMatchIndex + lowerQuery.length + radiusAfter);
      const rawSlice = file.content.slice(start, end).replace(/\s+/g, ' ').trim();
      snippetText = `${start > 0 ? '...' : ''}${rawSlice}${end < file.content.length ? '...' : ''}`;
    } else {
      const preview = file.content.slice(0, 180).replace(/\s+/g, ' ').trim();
      snippetText = preview + (file.content.length > 180 ? '...' : '');
    }

    hits.push({
      file,
      score,
      matchCount: Math.max(1, matchCount),
      snippetSegments: buildHighlightedSegments(snippetText, terms),
    });
  }

  hits.sort((a, b) => b.score - a.score || b.matchCount - a.matchCount);
  const searchMs = Number(Math.max(0.1, performance.now() - started).toFixed(2));
  return { hits: hits.slice(0, 80), searchMs };
}
