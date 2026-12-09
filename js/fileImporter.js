/**
 * Native browser full-book importer supporting .EPUB (with real cover art & TOC extraction),
 * .FB2 (FictionBook XML with cover image), .TXT, and .MD.
 */

function cleanSpaces(str = '') {
  return str.replace(/\s+/g, ' ').trim();
}

/**
 * Auto-detect book text language ('kk' | 'ru' | 'en') from metadata or text sample.
 */
export function detectBookLanguage(langHint = '', sampleText = '') {
  const hint = String(langHint || '').toLowerCase();
  if (hint.startsWith('kk') || hint.startsWith('kaz')) return 'kk';
  if (hint.startsWith('ru') || hint.startsWith('rus')) return 'ru';
  if (hint.startsWith('en') || hint.startsWith('eng')) return 'en';

  const sample = String(sampleText || '').slice(0, 3000);
  if (/[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/.test(sample)) return 'kk';
  if (/[а-яёА-ЯЁ]{4,}/.test(sample)) return 'ru';
  return 'en';
}

/**
 * Resize a binary cover image Blob into a lightweight JPEG data URL (~18KB) for crisp 3D book covers.
 */
async function blobToCompactCoverDataUrl(blob) {
  try {
    const bitmapUrl = URL.createObjectURL(blob);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    URL.revokeObjectURL(bitmapUrl);

    const maxW = 280;
    const maxH = 400;
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.max(80, Math.round(img.width * scale));
    const h = Math.max(110, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  }
}

/**
 * Parse plain .TXT or .MD into chapters with smart Kazakh/Russian/English heading detection.
 */
export function parsePlainTextBook(rawText, fallbackTitle = 'Book') {
  const text = rawText.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const lines = text.split('\n');

  const headingRegex = /^(#{1,3}\s+.+|(?:CHAPTER|BOOK|PART|ГЛАВА|ЧАСТЬ|ТОМ|КНИГА|БӨЛІМ|ТАРАУ|ҚАРА СӨЗ)\b.{0,80}|[IVXLCDM]{1,6}\.?)$/i;
  const chapters = [];
  let currentTitle = fallbackTitle;
  let currentNumber = '1';
  let buffer = [];

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (!joined) return;
    const paragraphs = joined
      .split(/\n\s*\n+/)
      .map((p) => cleanSpaces(p))
      .filter(Boolean);
    if (paragraphs.length > 0) {
      chapters.push({
        number: currentNumber,
        title: currentTitle,
        paragraphs,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && trimmed.length <= 95 && headingRegex.test(trimmed)) {
      flush();
      const cleaned = trimmed.replace(/^#{1,3}\s+/, '');
      currentNumber = `${chapters.length + 1}`;
      currentTitle = cleaned;
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (chapters.length === 0) {
    const paragraphs = text
      .split(/\n\s*\n+/)
      .map((p) => cleanSpaces(p))
      .filter(Boolean);
    if (paragraphs.length > 0) {
      chapters.push({ number: '1', title: fallbackTitle, paragraphs });
    }
  }

  if (chapters.length === 1 && chapters[0].paragraphs.length > 70) {
    const all = chapters[0].paragraphs;
    const chunked = [];
    for (let i = 0; i < all.length; i += 45) {
      const idx = Math.floor(i / 45) + 1;
      chunked.push({
        number: `${idx}`,
        title: `${fallbackTitle} — ${idx}`,
        paragraphs: all.slice(i, i + 45),
      });
    }
    return {
      title: fallbackTitle,
      author: '',
      bookLanguage: detectBookLanguage('', text),
      synopsis: chunked[0]?.paragraphs[0]?.slice(0, 200) || '',
      coverImage: null,
      chapters: chunked,
    };
  }

  return {
    title: fallbackTitle,
    author: '',
    bookLanguage: detectBookLanguage('', text),
    synopsis: chapters[0]?.paragraphs[0]?.slice(0, 200) || '',
    coverImage: null,
    chapters,
  };
}

/**
 * Parse FictionBook 2.0 (.fb2) XML including embedded cover image!
 */
export async function parseFb2Book(xmlString, fallbackTitle = 'Book') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');

  const getText = (sel) => cleanSpaces(doc.querySelector(sel)?.textContent || '');
  const title = getText('description title-info book-title') || fallbackTitle;
  const firstName = getText('description title-info author first-name');
  const lastName = getText('description title-info author last-name');
  const author = cleanSpaces(`${firstName} ${lastName}`);
  const annotation = getText('description title-info annotation');
  const langTag = getText('description title-info lang');

  // Extract embedded cover binary if present
  let coverImage = null;
  const coverImgEl = doc.querySelector('description title-info coverpage image');
  const coverHref =
    coverImgEl?.getAttribute('l:href') ||
    coverImgEl?.getAttribute('xlink:href') ||
    coverImgEl?.getAttribute('href') ||
    '';
  if (coverHref) {
    const binId = coverHref.replace(/^#/, '');
    const binaryEl = Array.from(doc.querySelectorAll('binary')).find(
      (b) => b.getAttribute('id') === binId
    );
    if (binaryEl?.textContent) {
      const mime = binaryEl.getAttribute('content-type') || 'image/jpeg';
      try {
        const binStr = atob(binaryEl.textContent.replace(/\s+/g, ''));
        const arr = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) arr[i] = binStr.charCodeAt(i);
        coverImage = await blobToCompactCoverDataUrl(new Blob([arr], { type: mime }));
      } catch {
        coverImage = null;
      }
    }
  }

  const body = doc.querySelector('body');
  const chapters = [];

  function extractSection(sectionEl) {
    const childSections = Array.from(sectionEl.children).filter(
      (el) => el.localName === 'section'
    );
    const directTitleEl = Array.from(sectionEl.children).find((el) => el.localName === 'title');
    const secTitle = cleanSpaces(directTitleEl?.textContent || '');

    const directParagraphs = Array.from(sectionEl.children)
      .filter((el) => el.localName === 'p' || el.localName === 'poem' || el.localName === 'cite')
      .map((el) => cleanSpaces(el.textContent || ''))
      .filter(Boolean);

    if (directParagraphs.length > 0) {
      chapters.push({
        number: `${chapters.length + 1}`,
        title: secTitle || `${title} — ${chapters.length + 1}`,
        paragraphs: directParagraphs,
      });
    }

    for (const child of childSections) {
      extractSection(child);
    }
  }

  if (body) {
    const topSections = Array.from(body.children).filter((el) => el.localName === 'section');
    if (topSections.length > 0) {
      topSections.forEach((sec) => extractSection(sec));
    } else {
      const paras = Array.from(body.querySelectorAll('p'))
        .map((p) => cleanSpaces(p.textContent || ''))
        .filter(Boolean);
      if (paras.length > 0) {
        chapters.push({ number: '1', title, paragraphs: paras });
      }
    }
  }

  const sampleText = chapters[0]?.paragraphs?.slice(0, 6).join(' ') || title;
  return {
    title,
    author,
    bookLanguage: detectBookLanguage(langTag, sampleText),
    synopsis: (annotation || sampleText).slice(0, 220),
    coverImage,
    chapters,
  };
}

/**
 * Pure-JS ZIP reader using native DecompressionStream('deflate-raw') supporting both text & binary entries.
 */
async function readZipEntries(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid EPUB/ZIP archive');

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();

  for (let n = 0; n < totalEntries; n++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    entries.set(fileName, {
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });
  }

  async function readEntryBytes(name) {
    const info = entries.get(name);
    if (!info) return null;
    const lh = info.localHeaderOffset;
    const nameLen = view.getUint16(lh + 26, true);
    const extraLen = view.getUint16(lh + 28, true);
    const dataStart = lh + 30 + nameLen + extraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + info.compressedSize);

    if (info.compressionMethod === 0) {
      return rawSlice;
    }
    if (info.compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
      const stream = new Blob([rawSlice])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    }
    return null;
  }

  async function readEntryText(name) {
    const raw = await readEntryBytes(name);
    return raw ? decoder.decode(raw) : null;
  }

  return { entries, readEntryBytes, readEntryText };
}

function resolveRelativePath(baseFile, relPath) {
  const cleanRel = relPath.split('#')[0];
  const baseDir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/') + 1) : '';
  const combined = (baseDir + cleanRel).split('/');
  const out = [];
  for (const part of combined) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return decodeURIComponent(out.join('/'));
}

/**
 * Parse an .EPUB file directly in the browser — extracts title, author, language, synopsis,
 * embedded cover art, TOC chapter labels, and all chapters in spine reading order!
 */
export async function parseEpubBook(arrayBuffer, fallbackTitle = 'Book') {
  const { entries, readEntryBytes, readEntryText } = await readZipEntries(arrayBuffer);
  const parser = new DOMParser();

  const containerXml = await readEntryText('META-INF/container.xml');
  if (!containerXml) throw new Error('Missing META-INF/container.xml in EPUB');

  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfileEl =
    containerDoc.getElementsByTagNameNS('*', 'rootfile')[0] ||
    containerDoc.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) throw new Error('Missing OPF path in EPUB');

  const opfXml = await readEntryText(opfPath);
  if (!opfXml) throw new Error('Cannot read EPUB package OPF');

  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  const getMeta = (localName) =>
    cleanSpaces(opfDoc.getElementsByTagNameNS('*', localName)[0]?.textContent || '');

  const title = getMeta('title') || fallbackTitle;
  const author = getMeta('creator');
  const langMeta = getMeta('language');
  const description = getMeta('description');

  // Build manifest map: id -> { href, mediaType, properties }
  const manifest = new Map();
  let coverItem = null;
  let ncxHref = null;

  const coverMetaId = Array.from(opfDoc.getElementsByTagNameNS('*', 'meta'))
    .find((m) => (m.getAttribute('name') || '').toLowerCase() === 'cover')
    ?.getAttribute('content');

  Array.from(opfDoc.getElementsByTagNameNS('*', 'item')).forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href') || '';
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    const entry = { id, href, mediaType, properties };
    manifest.set(id, entry);

    if (
      id === coverMetaId ||
      properties.includes('cover-image') ||
      (/^image\//i.test(mediaType) && /cover/i.test(href))
    ) {
      coverItem = entry;
    }
    if (mediaType === 'application/x-dtbncx+xml' || href.endsWith('.ncx')) {
      ncxHref = href;
    }
  });

  // Extract real embedded cover image (resized cleanly for 3D cover display!)
  let coverImage = null;
  if (coverItem?.href) {
    const coverPath = resolveRelativePath(opfPath, coverItem.href);
    const imgBytes = await readEntryBytes(coverPath);
    if (imgBytes) {
      coverImage = await blobToCompactCoverDataUrl(
        new Blob([imgBytes], { type: coverItem.mediaType || 'image/jpeg' })
      );
    }
  } else {
    // Fallback: look for any cover.jpg/png inside the archive
    const fallbackCoverKey = Array.from(entries.keys()).find((k) =>
      /cover\.(jpe?g|png|webp)$/i.test(k)
    );
    if (fallbackCoverKey) {
      const imgBytes = await readEntryBytes(fallbackCoverKey);
      if (imgBytes) {
        coverImage = await blobToCompactCoverDataUrl(new Blob([imgBytes], { type: 'image/jpeg' }));
      }
    }
  }

  // Parse toc.ncx labels map (filePath -> chapter title)
  const tocLabels = new Map();
  if (ncxHref) {
    const ncxPath = resolveRelativePath(opfPath, ncxHref);
    const ncxXml = await readEntryText(ncxPath);
    if (ncxXml) {
      const ncxDoc = parser.parseFromString(ncxXml, 'application/xml');
      Array.from(ncxDoc.querySelectorAll('navPoint')).forEach((np) => {
        const label = cleanSpaces(np.querySelector('navLabel text')?.textContent || '');
        const src = np.querySelector('content')?.getAttribute('src') || '';
        if (label && src) {
          const targetPath = resolveRelativePath(ncxPath, src);
          if (!tocLabels.has(targetPath)) tocLabels.set(targetPath, label);
        }
      });
    }
  }

  // Read spine order
  const spineIds = Array.from(opfDoc.getElementsByTagNameNS('*', 'itemref')).map((ref) =>
    ref.getAttribute('idref')
  );

  const chapters = [];
  for (const idref of spineIds) {
    const item = manifest.get(idref);
    if (!item || !item.href) continue;
    if (!/html|xml/i.test(item.mediaType) && !/\.(x?html?|xml)$/i.test(item.href)) continue;

    const fullPath = resolveRelativePath(opfPath, item.href);
    const htmlStr = await readEntryText(fullPath);
    if (!htmlStr) continue;

    const htmlDoc = parser.parseFromString(htmlStr, 'text/html');
    const headingEl = htmlDoc.querySelector('h1, h2, h3, .title, .chapter-title');
    const headingText = cleanSpaces(headingEl?.textContent || '');
    const ncxTitle = tocLabels.get(fullPath) || '';
    const chTitle = ncxTitle || headingText || `${title} — ${chapters.length + 1}`;

    const paragraphs = Array.from(htmlDoc.querySelectorAll('p, blockquote, li'))
      .map((el) => cleanSpaces(el.textContent || ''))
      .filter((p) => p.length > 0 && p !== headingText);

    // Skip pure cover/image wrapper pages with zero prose
    if (paragraphs.length === 0) continue;

    chapters.push({
      number: `${chapters.length + 1}`,
      title: chTitle.slice(0, 95),
      paragraphs,
    });
  }

  const sampleText = chapters
    .slice(0, 3)
    .flatMap((c) => c.paragraphs.slice(0, 4))
    .join(' ');

  return {
    title,
    author,
    bookLanguage: detectBookLanguage(langMeta, sampleText),
    synopsis: (description || sampleText).slice(0, 220),
    coverImage,
    chapters,
  };
}

/**
 * Unified importer for File objects OR { name, arrayBuffer() / text() } blobs.
 */
export async function importBookFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const baseName = file.name.replace(/\.(fb2|epub|txt|md)$/i, '').replace(/[-_]+/g, ' ').trim();

  if (ext === 'epub') {
    const buf = await file.arrayBuffer();
    return parseEpubBook(buf, baseName);
  }
  if (ext === 'fb2') {
    const text = await file.text();
    return parseFb2Book(text, baseName);
  }
  const text = await file.text();
  return parsePlainTextBook(text, baseName);
}
