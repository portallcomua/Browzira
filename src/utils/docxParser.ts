const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'html',
  'htm',
  'php',
  'js',
  'jsx',
  'ts',
  'tsx',
  'css',
  'scss',
  'json',
  'xml',
  'csv',
  'tsv',
  'sql',
  'log',
  'ini',
  'conf',
  'yml',
  'yaml',
  'env',
  'htaccess',
  'svg',
]);

export function getFileExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower === '.htaccess') return 'htaccess';
  const idx = lower.lastIndexOf('.');
  return idx >= 0 ? lower.slice(idx + 1) : '';
}

export function isSupportedIndexableFile(filename: string): boolean {
  const ext = getFileExtension(filename);
  return ext === 'docx' || TEXT_EXTENSIONS.has(ext);
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTextFromWordXml(xml: string): string {
  const withParagraphs = xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<[^>]+>/g, '');
  return decodeXmlEntities(withParagraphs)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  writer.write(safeCopy);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  let offset = 0;
  while (offset + 30 < bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) {
      break;
    }

    const flags = view.getUint16(offset + 6, true);
    const compressionMethod = view.getUint16(offset + 8, true);
    let compressedSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);

    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) break;

    const entryName = decoder.decode(bytes.subarray(nameStart, nameEnd));
    const dataStart = nameEnd + extraLen;

    // If data descriptor bit (bit 3) is set and size is 0, scan until next PK signature
    if ((flags & 0x08) !== 0 && compressedSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= bytes.length) {
        if (view.getUint32(scan, true) === 0x08074b50) {
          compressedSize = view.getUint32(scan + 8, true);
          break;
        }
        if (view.getUint32(scan, true) === 0x04034b50 || view.getUint32(scan, true) === 0x02014b50) {
          compressedSize = scan - dataStart;
          break;
        }
        scan++;
      }
    }

    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) break;

    if (entryName === 'word/document.xml') {
      const payload = bytes.subarray(dataStart, dataEnd);
      let xmlBytes: Uint8Array;
      if (compressionMethod === 0) {
        xmlBytes = payload;
      } else if (compressionMethod === 8) {
        xmlBytes = await inflateRawBytes(payload);
      } else {
        return '';
      }
      const xmlText = decoder.decode(xmlBytes);
      return extractTextFromWordXml(xmlText);
    }

    offset = dataEnd;
    if ((flags & 0x08) !== 0 && offset + 16 <= bytes.length && view.getUint32(offset, true) === 0x08074b50) {
      offset += 16;
    }
  }

  return '';
}

export async function readFileAsSearchableText(file: File): Promise<string> {
  const ext = getFileExtension(file.name);
  if (ext === 'docx') {
    try {
      const buf = await file.arrayBuffer();
      return await extractDocxText(buf);
    } catch {
      return '';
    }
  }
  // Skip huge binary-like files (> 1.5 MB text cap for instant search speed)
  if (file.size > 1_500_000) {
    const slice = file.slice(0, 1_500_000);
    return await slice.text();
  }
  return await file.text();
}
