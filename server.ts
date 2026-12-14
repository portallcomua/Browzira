import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import express from 'express';

dotenv.config();

const resolvedDir =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = process.env.BROWZIRA_DIST_DIR || path.join(resolvedDir, 'dist');
const IS_PROD =
  process.env.NODE_ENV === 'production' || !fs.existsSync(path.join(resolvedDir, 'src'));

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const searchCache = new Map<string, CacheEntry<WebSearchResponse>>();
const suggestCache = new Map<string, CacheEntry<string[]>>();

interface SearchResultItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  source: string;
}

interface WebSearchResponse {
  query: string;
  results: SearchResultItem[];
  searchMs: number;
  engine: string;
}

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  if (map.size > 150) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

function isPrivateOrReservedIp(ip: string): boolean {
  let target = ip.trim().toLowerCase();
  if (target.startsWith('::ffff:')) {
    target = target.slice(7);
  }

  if (net.isIPv4(target)) {
    const parts = target.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(target)) {
    if (target === '::' || target === '::1') return true;
    if (target.startsWith('fe80:') || target.startsWith('fc') || target.startsWith('fd')) return true;
    if (target.startsWith('ff')) return true;
    return false;
  }

  return true;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Некоректний формат URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Дозволені лише протоколи HTTP та HTTPS');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Облікові дані в URL не підтримуються');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Локальні адреси недоступні через зовнішній проксі');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Доступ до приватних IP-мереж заблоковано');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) {
    throw new Error('Не вдалося знайти домен');
  }
  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Домен вказує на приватну або службову IP-адресу');
    }
  }
  return parsed;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  timeoutMs = 8000,
  maxBytes = 2_500_000
): Promise<{ finalUrl: string; status: number; contentType: string; text: string }> {
  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    for (let hop = 0; hop <= 4; hop++) {
      const validUrl = await validatePublicHttpUrl(currentUrl);
      const response = await fetch(validUrl.toString(), {
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Порожнє перенаправлення');
        }
        currentUrl = new URL(location, validUrl).toString();
        continue;
      }

      const contentType = response.headers.get('content-type') || 'text/html';
      const reader = response.body?.getReader();
      if (!reader) {
        return {
          finalUrl: validUrl.toString(),
          status: response.status,
          contentType,
          text: '',
        };
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            chunks.push(value.subarray(0, Math.max(0, maxBytes - (totalBytes - value.byteLength))));
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }

      const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      const text = merged.toString('utf-8');
      return {
        finalUrl: validUrl.toString(),
        status: response.status,
        contentType,
        text,
      };
    }
    throw new Error('Забагато перенаправлень');
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeAndPrepareHtml(
  rawHtml: string,
  baseUrl: string,
  turboMode: boolean
): { title: string; html: string; blockedScriptsCount: number } {
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : new URL(baseUrl).hostname;

  let blockedScriptsCount = 0;
  let cleaned = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, () => {
      blockedScriptsCount++;
      return '';
    })
    .replace(/<script\b[^>]*\/>/gi, () => {
      blockedScriptsCount++;
      return '';
    })
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, () => {
      blockedScriptsCount++;
      return '';
    })
    .replace(/<(object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');

  if (turboMode) {
    // Strip heavy tracking/ad elements & video autoplay to preserve CPU/GPU on weak PCs
    cleaned = cleaned
      .replace(/<video\b[^>]*>[\s\S]*?<\/video>/gi, '')
      .replace(/\s+autoplay(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
  }

  // Ensure relative assets resolve against target site & links stay inside Browzira
  const safeBaseHref = baseUrl.replace(/"/g, '&quot;').replace(/</g, '%3C').replace(/>/g, '%3E');
  const baseTag = `<base href="${safeBaseHref}" target="_self">`;
  const bridgeStyle = `
    <style data-browzira="true">
      html { scroll-behavior: auto !important; }
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; line-height: 1.55; }
      img { max-width: 100%; height: auto; }
      * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
    </style>
  `;
  const bridgeScript = `
    <script data-browzira-bridge="true">
      (function() {
        document.addEventListener('click', function(e) {
          var a = e.target && e.target.closest ? e.target.closest('a') : null;
          if (!a) return;
          var href = a.getAttribute('href');
          if (!href || href.startsWith('#')) return;
          if (href.startsWith('mailto:') || href.startsWith('tel:')) return;
          e.preventDefault();
          try {
            var resolved = new URL(href, document.baseURI).toString();
            if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
              var openNew = e.ctrlKey || e.metaKey || a.getAttribute('target') === '_blank';
              window.parent.postMessage({
                type: openNew ? 'browzira:open-tab' : 'browzira:navigate',
                url: resolved,
                activate: !(e.ctrlKey || e.metaKey)
              }, '*');
            }
          } catch (_) {}
        }, true);
        document.addEventListener('auxclick', function(e) {
          if (e.button !== 1) return;
          var a = e.target && e.target.closest ? e.target.closest('a') : null;
          if (!a) return;
          var href = a.getAttribute('href');
          if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
          e.preventDefault();
          try {
            var resolved = new URL(href, document.baseURI).toString();
            if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
              window.parent.postMessage({ type: 'browzira:open-tab', url: resolved, activate: false }, '*');
            }
          } catch (_) {}
        }, true);
        document.addEventListener('submit', function(e) {
          var form = e.target;
          if (!form || !form.getAttribute) return;
          var method = (form.getAttribute('method') || 'get').toLowerCase();
          if (method !== 'get') return;
          e.preventDefault();
          try {
            var action = form.getAttribute('action') || document.baseURI;
            var targetUrl = new URL(action, document.baseURI);
            var fd = new FormData(form);
            fd.forEach(function(val, key) {
              if (typeof val === 'string') targetUrl.searchParams.set(key, val);
            });
            window.parent.postMessage({ type: 'browzira:navigate', url: targetUrl.toString() }, '*');
          } catch (_) {}
        }, true);
      })();
    </script>
  `;

  if (/<head[^>]*>/i.test(cleaned)) {
    cleaned = cleaned.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}\n${bridgeStyle}`);
  } else {
    cleaned = `<head>${baseTag}${bridgeStyle}</head>${cleaned}`;
  }

  if (/<\/body>/i.test(cleaned)) {
    cleaned = cleaned.replace(/<\/body>/i, `${bridgeScript}</body>`);
  } else {
    cleaned = `${cleaned}${bridgeScript}`;
  }

  return { title, html: cleaned, blockedScriptsCount };
}

async function searchDuckDuckGoHtml(query: string): Promise<SearchResultItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3800);
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=ua-uk`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      signal: controller.signal,
    });
    if (res.status !== 200) return [];
    const html = await res.text();
    if (!html || html.includes('anomaly-modal') || html.includes('g-recaptcha')) {
      return [];
    }

    const results: SearchResultItem[] = [];
    const blockRegex =
      /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)?/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && results.length < 10) {
      let targetUrl = decodeHtmlEntities(match[1]);
      if (targetUrl.includes('uddg=')) {
        try {
          const parsed = new URL(targetUrl, 'https://duckduckgo.com');
          const uddg = parsed.searchParams.get('uddg');
          if (uddg) targetUrl = uddg;
        } catch {
          // ignore
        }
      }
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) continue;
      const title = stripTags(match[2]);
      const snippet = stripTags(match[3] || match[4] || '');
      let domain = '';
      try {
        domain = new URL(targetUrl).hostname.replace(/^www\./, '');
      } catch {
        domain = targetUrl;
      }
      if (title) {
        results.push({
          title,
          url: targetUrl,
          domain,
          snippet: snippet || title,
          source: 'Web',
        });
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikipediaAndWebApis(query: string): Promise<SearchResultItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const fetchWiki = async (lang: 'uk' | 'en') => {
      try {
        const apiUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&utf8=&format=json&srlimit=6`;
        const res = await fetch(apiUrl, {
          headers: { 'User-Agent': 'Browzira/1.0 (https://github.com/portallcomua/Browzira)' },
          signal: controller.signal,
        });
        if (!res.ok) return [] as SearchResultItem[];
        const data = (await res.json()) as {
          query?: { search?: Array<{ title: string; snippet: string }> };
        };
        return (data.query?.search || []).map((item) => {
          const slug = encodeURIComponent(item.title.replace(/ /g, '_'));
          return {
            title: `${item.title} — Вікіпедія`,
            url: `https://${lang}.wikipedia.org/wiki/${slug}`,
            domain: `${lang}.wikipedia.org`,
            snippet: stripTags(item.snippet),
            source: 'Wikipedia',
          };
        });
      } catch {
        return [] as SearchResultItem[];
      }
    };

    const fetchHackerNews = async () => {
      try {
        const res = await fetch(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`,
          { signal: controller.signal }
        );
        if (!res.ok) return [] as SearchResultItem[];
        const data = (await res.json()) as {
          hits?: Array<{ title?: string; url?: string; story_text?: string; objectID: string }>;
        };
        return (data.hits || [])
          .filter((h) => h.title && h.url)
          .map((h) => {
            let domain = 'news.ycombinator.com';
            try {
              domain = new URL(h.url!).hostname.replace(/^www\./, '');
            } catch {
              // ignore
            }
            return {
              title: h.title!,
              url: h.url!,
              domain,
              snippet: stripTags(h.story_text || `${h.title} (${domain})`),
              source: 'Tech Index',
            };
          });
      } catch {
        return [] as SearchResultItem[];
      }
    };

    const settled = await Promise.allSettled([fetchWiki('uk'), fetchWiki('en'), fetchHackerNews()]);
    const allItems = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const combined: SearchResultItem[] = [];
    const seen = new Set<string>();
    for (const item of allItems) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        combined.push(item);
      }
    }
    return combined.slice(0, 10);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function crc32Bytes(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  // Valid MS-DOS time/date (2026-12-09 12:00:00) so WinRAR and Windows Explorer accept headers
  const dosTime = (12 << 11) | (0 << 5) | 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 9;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf-8');
    const crc = crc32Bytes(entry.data);
    const compressed = zlib.deflateRawSync(entry.data);
    const useDeflate = compressed.length < entry.data.length;
    const payload = useDeflate ? compressed : entry.data;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0x20, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

function collectExportableFiles(rootDir: string): Array<{ name: string; data: Buffer }> {
  const skipDirs = new Set(['node_modules', 'dist', '.git', 'release', 'build', 'coverage']);
  const results: Array<{ name: string; data: Buffer }> = [];
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : `${rootDir}${path.sep}`;

  function walk(dir: string) {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.resolve(dir, dirent.name);
      if (!fullPath.startsWith(rootPrefix)) continue;
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');

      if (dirent.isDirectory()) {
        if (
          skipDirs.has(dirent.name) ||
          rel === 'public/assets/aistudio' ||
          rel === 'desktop/dist' ||
          rel === 'desktop-lite/dist'
        ) {
          continue;
        }
        walk(fullPath);
      } else if (dirent.isFile()) {
        if (dirent.name.startsWith('.env') && dirent.name !== '.env.example') continue;
        if (rel === 'desktop/server.cjs' || dirent.name === 'bun.lock' || dirent.name.endsWith('.log')) continue;
        results.push({ name: rel, data: fs.readFileSync(fullPath) });
      }
    }
  }

  walk(rootDir);
  return results;
}

export async function startServer(
  port = DEFAULT_PORT,
  host = '0.0.0.0'
): Promise<{ port: number; close: () => Promise<void> }> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'Browzira Engine' });
  });

  app.get('/api/export-project', (_req, res) => {
    try {
      const entries = collectExportableFiles(resolvedDir);
      const zipBuffer = buildZipArchive(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="Browzira-GitHub.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.send(zipBuffer);
    } catch {
      res.status(500).json({ error: 'Не вдалося сформувати архів проєкту' });
    }
  });

  app.get('/api/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 160) {
      res.json({ suggestions: [] });
      return;
    }

    const cached = getCached(suggestCache, q.toLowerCase());
    if (cached) {
      res.json({ suggestions: cached });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(
        `https://suggestqueries.google.com/complete/search?client=firefox&hl=uk&q=${encodeURIComponent(q)}`,
        { signal: controller.signal }
      );
      if (!response.ok) {
        res.json({ suggestions: [] });
        return;
      }
      const data = (await response.json()) as unknown[];
      const list = Array.isArray(data[1])
        ? data[1].filter((item): item is string => typeof item === 'string').slice(0, 7)
        : [];
      setCached(suggestCache, q.toLowerCase(), list, 120_000);
      res.json({ suggestions: list });
    } catch {
      res.json({ suggestions: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/search/web', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Введіть пошуковий запит' });
      return;
    }
    if (q.length > 300) {
      res.status(400).json({ error: 'Занадто довгий пошуковий запит' });
      return;
    }

    const cacheKey = q.toLowerCase();
    const cached = getCached(searchCache, cacheKey);
    if (cached) {
      res.json({ ...cached, searchMs: 1 });
      return;
    }

    const started = performance.now();
    let results = await searchDuckDuckGoHtml(q);
    let engine = 'Google / Web Index';

    if (results.length === 0) {
      results = await searchWikipediaAndWebApis(q);
      engine = 'Web Knowledge Index';
    }

    const searchMs = Math.max(1, Math.round(performance.now() - started));
    const payload: WebSearchResponse = {
      query: q,
      results,
      searchMs,
      engine,
    };

    if (results.length > 0) {
      setCached(searchCache, cacheKey, payload, 60_000);
    }
    res.json(payload);
  });

  app.get('/api/browse', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const turbo = req.query.mode !== 'standard';
    if (!rawUrl) {
      res.status(400).json({ error: 'Не вказано URL сторінки' });
      return;
    }

    const started = performance.now();
    try {
      const fetched = await fetchWithSafeRedirects(rawUrl, {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Browzira/1.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
      });

      const rawBytes = Buffer.byteLength(fetched.text, 'utf-8');
      let title = fetched.finalUrl;
      let html = '';
      let blockedScriptsCount = 0;

      if (fetched.contentType.includes('text/html') || fetched.contentType.includes('application/xhtml+xml')) {
        const prepared = sanitizeAndPrepareHtml(fetched.text, fetched.finalUrl, turbo);
        title = prepared.title || new URL(fetched.finalUrl).hostname;
        html = prepared.html;
        blockedScriptsCount = prepared.blockedScriptsCount;
      } else {
        const safeText = fetched.text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        html = `<!doctype html><html><body style="font-family:monospace;padding:24px;white-space:pre-wrap;line-height:1.5;background:#fff;color:#0f172a;">${safeText}</body></html>`;
      }

      const cleanBytes = Buffer.byteLength(html, 'utf-8');
      const fetchMs = Math.max(1, Math.round(performance.now() - started));

      res.json({
        url: rawUrl,
        finalUrl: fetched.finalUrl,
        title,
        html,
        fetchMs,
        rawBytes,
        cleanBytes,
        blockedScriptsCount,
        statusCode: fetched.status,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Помилка завантаження сторінки';
      res.status(400).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  return await new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`Browzira server listening on http://${host}:${boundPort}`);
      resolve({
        port: boundPort,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
          }),
      });
    });
    server.once('error', (err) => reject(err));
  });
}

if (process.env.BROWZIRA_EMBEDDED !== '1') {
  startServer();
}
