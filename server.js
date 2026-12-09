const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 3456;
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.epub': 'application/epub+zip',
  '.fb2': 'application/xml; charset=utf-8',
};

const USER_AGENT = 'FolioBookReader/1.0 (Local Educational Reader)';

// Curated public-domain full-length classics (hundreds to 1,400+ pages!)
const FEATURED_ONLINE_BOOKS = [
  {
    source: 'kk-abai-qara-soz',
    externalId: 'abai-45-qara-soz',
    title: 'Абайдың қара сөздері (Толық 45 қара сөз)',
    author: 'Абай Құнанбайұлы',
    language: 'kk',
    genre: 'Kazakh Classics',
    pagesEstimate: '~110 б.',
    cover: { primary: '#1b3a4b', secondary: '#0d202b', accent: '#e2bd6b', motif: 'shanyrak' },
  },
  {
    source: 'ru-wikisource',
    externalId: 'Капитанская дочка (Пушкин)',
    title: 'Капитанская дочка (Полный текст)',
    author: 'Александр Пушкин',
    language: 'ru',
    genre: 'World Classics',
    pagesEstimate: '~220 с.',
    cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'compass' },
  },
  {
    source: 'ru-wikisource',
    externalId: 'Герой нашего времени (Лермонтов)',
    title: 'Герой нашего времени (Полный текст)',
    author: 'Михаил Лермонтов',
    language: 'ru',
    genre: 'World Classics',
    pagesEstimate: '~280 с.',
    cover: { primary: '#16243b', secondary: '#0b1220', accent: '#d8b46c', motif: 'lantern' },
  },
  {
    source: 'ru-wikisource',
    externalId: 'Белые ночи (Достоевский)',
    title: 'Белые ночи (Полный текст)',
    author: 'Фёдор Достоевский',
    language: 'ru',
    genre: 'World Classics',
    pagesEstimate: '~110 с.',
    cover: { primary: '#1f2d3d', secondary: '#0f1822', accent: '#a8cbe8', motif: 'crescent' },
  },
  {
    source: 'ru-wikisource',
    externalId: 'Отцы и дети (Тургенев)',
    title: 'Отцы и дети (Полный текст)',
    author: 'Иван Тургенев',
    language: 'ru',
    genre: 'World Classics',
    pagesEstimate: '~320 с.',
    cover: { primary: '#26202b', secondary: '#120e15', accent: '#d9a46c', motif: 'keyhole' },
  },
  {
    source: 'gutenberg',
    externalId: '2600',
    title: 'War and Peace (Complete Epic)',
    author: 'Leo Tolstoy',
    language: 'en',
    genre: 'World Classics',
    pagesEstimate: '~1,400 p.',
    cover: { primary: '#233329', secondary: '#141e18', accent: '#e2bd6b', motif: 'olive' },
  },
  {
    source: 'gutenberg',
    externalId: '2554',
    title: 'Crime and Punishment (Complete Novel)',
    author: 'Fyodor Dostoevsky',
    language: 'en',
    genre: 'World Classics',
    pagesEstimate: '~620 p.',
    cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#d9a46c', motif: 'lantern' },
  },
  {
    source: 'gutenberg',
    externalId: '1184',
    title: 'The Count of Monte Cristo (Complete)',
    author: 'Alexandre Dumas',
    language: 'en',
    genre: 'Literary Fiction',
    pagesEstimate: '~1,250 p.',
    cover: { primary: '#163844', secondary: '#0b1e26', accent: '#f0c75e', motif: 'compass' },
  },
  {
    source: 'gutenberg',
    externalId: '1399',
    title: 'Anna Karenina (Complete Novel)',
    author: 'Leo Tolstoy',
    language: 'en',
    genre: 'World Classics',
    pagesEstimate: '~950 p.',
    cover: { primary: '#3d1c45', secondary: '#1d0b22', accent: '#e7c68c', motif: 'crescent' },
  },
  {
    source: 'gutenberg',
    externalId: '1661',
    title: 'The Adventures of Sherlock Holmes',
    author: 'Arthur Conan Doyle',
    language: 'en',
    genre: 'Mystery & Noir',
    pagesEstimate: '~320 p.',
    cover: { primary: '#4a2b18', secondary: '#261409', accent: '#ecc077', motif: 'keyhole' },
  },
  {
    source: 'gutenberg',
    externalId: '164',
    title: 'Twenty Thousand Leagues Under the Sea',
    author: 'Jules Verne',
    language: 'en',
    genre: 'Science Fiction',
    pagesEstimate: '~410 p.',
    cover: { primary: '#16243b', secondary: '#0b1220', accent: '#7cc4e8', motif: 'waves' },
  },
  {
    source: 'gutenberg',
    externalId: '2680',
    title: 'Meditations (Complete Edition)',
    author: 'Marcus Aurelius',
    language: 'en',
    genre: 'Philosophy',
    pagesEstimate: '~240 p.',
    cover: { primary: '#2c3531', secondary: '#171d1a', accent: '#c8b88a', motif: 'olive' },
  },
];

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return response.text();
}

/**
 * Strip Project Gutenberg header/footer boilerplate and split raw novel text into clean chapters.
 */
function parseGutenbergPlainText(rawText, fallbackTitle) {
  let text = rawText.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');

  const startMatch = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*/i);
  if (startMatch) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (endMatch) {
    text = text.slice(0, endMatch.index);
  }

  text = text.trim();

  // Split into paragraphs separated by blank lines
  const rawBlocks = text
    .split(/\n{2,}/)
    .map((b) => b.replace(/[ \t]*\n[ \t]*/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((b) => b.length > 0);

  // Detect chapter headings (English, Russian, Roman numerals)
  const headingRegex = /^(CHAPTER|BOOK|PART|VOLUME|LETTER|CANTO|STAVE|ACT|ГЛАВА|ЧАСТЬ|ТОМ|КНИГА|ЭПИЛОГ|ПРЕДИСЛОВИЕ|НОЧЬ)\b.{0,80}$/i;
  const romanOnlyRegex = /^[IVXLCDM]{1,7}\.?$/;

  const chapters = [];
  let current = { number: 'Chapter I', title: fallbackTitle || 'Opening', paragraphs: [] };

  const hasSubstantialProse = (paras) =>
    paras.some((p) => p.length >= 110) && paras.length >= 2;

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i];
    const isHeading =
      block.length <= 90 &&
      (headingRegex.test(block) || romanOnlyRegex.test(block));

    if (isHeading) {
      // Only flush previous chapter if it contained actual narrative prose (skips Gutenberg front-matter TOC lists!)
      if (hasSubstantialProse(current.paragraphs)) {
        chapters.push(current);
      }
      let chTitle = block;
      if (
        i + 1 < rawBlocks.length &&
        rawBlocks[i + 1].length > 2 &&
        rawBlocks[i + 1].length < 85 &&
        !rawBlocks[i + 1].endsWith('.') &&
        !headingRegex.test(rawBlocks[i + 1])
      ) {
        chTitle = rawBlocks[i + 1];
        i++;
      }
      current = {
        number: block.length <= 28 ? block : `Section ${chapters.length + 1}`,
        title: chTitle,
        paragraphs: [],
      };
    } else {
      current.paragraphs.push(block);
    }
  }

  if (current.paragraphs.length > 0) {
    chapters.push(current);
  }

  // If no headings were detected (or 1 giant chapter), slice cleanly into readable ~35-paragraph sections
  if (chapters.length <= 1 && rawBlocks.length > 60) {
    const chunked = [];
    const perSection = 40;
    for (let i = 0; i < rawBlocks.length; i += perSection) {
      const idx = Math.floor(i / perSection) + 1;
      chunked.push({
        number: `Part ${idx}`,
        title: `${fallbackTitle} — ${idx}`,
        paragraphs: rawBlocks.slice(i, i + perSection),
      });
    }
    return chunked;
  }

  return chapters;
}

/**
 * Fetch ALL 45 complete "Қара сөздер" of Abai Qunanbaiuly from Kazakh Wikibooks (Public Domain).
 */
const KAZAKH_ORDINALS = [
  'Бірінші', 'Екінші', 'Үшінші', 'Төртінші', 'Бесінші',
  'Алтыншы', 'Жетінші', 'Сегізінші', 'Тоғызыншы', 'Оныншы',
  'Он бірінші', 'Он екінші', 'Он үшінші', 'Он төртінші', 'Он бесінші',
  'Он алтыншы', 'Он жетінші', 'Он сегізінші', 'Он тоғызыншы', 'Жиырмасыншы',
  'Жиырма бірінші', 'Жиырма екінші', 'Жиырма үшінші', 'Жиырма төртінші', 'Жиырма бесінші',
  'Жиырма алтыншы', 'Жиырма жетінші', 'Жиырма сегізінші', 'Жиырма тоғызыншы', 'Отызыншы',
  'Отыз бірінші', 'Отыз екінші', 'Отыз үшінші', 'Отыз төртінші', 'Отыз бесінші',
  'Отыз алтыншы', 'Отыз жетінші', 'Отыз сегізінші', 'Отыз тоғызыншы', 'Қырқыншы',
  'Қырық бірінші', 'Қырық екінші', 'Қырық үшінші', 'Қырық төртінші', 'Қырық бесінші',
];

/**
 * Clean MediaWiki wikitext into readable plain prose paragraphs.
 */
function stripWikitext(wikitext = '') {
  let s = wikitext
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/__[A-Z_]+__/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '')
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<\/?(?:poem|center|small|big|span|div|section|br|p|i|b|u|em|strong|blockquote|sub)[^>]*>/gi, '\n')
    .replace(/\[\[(?:Category|Санат|Категория|File|Файл|Image):[^\]]+\]\]/gi, '')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/'''?/g, '');

  // Strip nested templates {{...}} safely up to 3 passes
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\{\{[^{}]*\}\}/g, '');
  }

  return s
    .replace(/^=+\s*.*?\s*=+$/gm, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&quot;/g, '"');
}

async function fetchMediaWikiContents(baseApiUrl, titles) {
  const pageContents = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const url =
      `${baseApiUrl}?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&titles=` +
      encodeURIComponent(batch.join('|')) +
      '&format=json';
    const data = await fetchJson(url);
    const pages = Object.values(data?.query?.pages || {});
    for (const pg of pages) {
      const content = pg?.revisions?.[0]?.slots?.main?.['*'];
      if (pg.title && content) {
        pageContents.set(pg.title, stripWikitext(content));
      }
    }
  }
  return pageContents;
}

async function fetchAbaiQaraSoz() {
  // Discover actual page titles in Kazakh Wikibooks prefix/category
  const listUrl =
    'https://kk.wikibooks.org/w/api.php?action=query&list=allpages&apprefix=' +
    encodeURIComponent('Абайдың қара сөздері/') +
    '&aplimit=60&format=json';
  const listData = await fetchJson(listUrl);
  let titles = (listData?.query?.allpages || []).map((p) => p.title);

  if (titles.length < 15) {
    const catUrl =
      'https://kk.wikibooks.org/w/api.php?action=query&list=categorymembers&cmtitle=' +
      encodeURIComponent('Санат:Абайдың қара сөздері') +
      '&cmlimit=60&format=json';
    const catData = await fetchJson(catUrl);
    titles = (catData?.query?.categorymembers || [])
      .map((p) => p.title)
      .filter((t) => !t.startsWith('Санат:'));
  }

  const ordinalRank = (title) => {
    const lower = title.toLowerCase();
    for (let i = KAZAKH_ORDINALS.length - 1; i >= 0; i--) {
      if (lower.includes(KAZAKH_ORDINALS[i].toLowerCase())) return i + 1;
    }
    const numMatch = title.match(/\d+/);
    return numMatch ? Number(numMatch[0]) : 999;
  };

  titles = titles
    .filter((t) => ordinalRank(t) <= 45)
    .sort((a, b) => ordinalRank(a) - ordinalRank(b));

  // Use rvprop=content so ALL 45 chapters are fetched in full without TextExtracts truncation!
  const pageContents = await fetchMediaWikiContents('https://kk.wikibooks.org/w/api.php', titles);

  const chapters = [];
  for (const title of titles) {
    const raw = pageContents.get(title) || '';
    const paragraphs = raw
      .split(/\n{2,}|\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 2 && !/^←|^→|^\||^!|^\*/.test(line));
    if (paragraphs.length === 0) continue;

    const cleanShortTitle = title.includes('/') ? title.split('/').pop().trim() : title;
    const rank = ordinalRank(title);
    chapters.push({
      number: `${rank}-қара сөз`,
      title: cleanShortTitle,
      paragraphs,
    });
  }

  const wordCount = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
    0
  );

  return {
    id: 'online-kk-abai-qara-soz',
    title: 'Абайдың қара сөздері (Толық 45 қара сөз)',
    subtitle: 'Толық нұсқа • Уикикітап ашық мұрағаты',
    author: 'Абай Құнанбайұлы',
    year: 1898,
    genre: 'Kazakh Classics',
    language: 'kk',
    wordCount,
    readMinutes: Math.max(15, Math.round(wordCount / 200)),
    cover: { primary: '#1b3a4b', secondary: '#0d202b', accent: '#e2bd6b', motif: 'shanyrak' },
    synopsis: 'Абай Құнанбайұлының 45 қара сөзінің толық түпнұсқа мәтіні (Қазақша Уикикітап ашық қорынан жүктелген).',
    epigraph: '«Ғылым таппай мақтанба, орын таппай баптанба...»',
    chapters,
    isOnlineFullBook: true,
  };
}

/**
 * Fetch a full Russian public-domain work from ru.wikisource.org (supports multi-chapter subpages!).
 */
async function fetchRuWikisourceBook(pageTitle) {
  const subUrl =
    'https://ru.wikisource.org/w/api.php?action=query&list=allpages&apprefix=' +
    encodeURIComponent(pageTitle + '/') +
    '&aplimit=100&format=json';
  const subData = await fetchJson(subUrl);
  let subTitles = (subData?.query?.allpages || [])
    .map((p) => p.title)
    .filter(
      (t) =>
        !/\/ДО$|\/Примечания|\/Комментарии|\/19\d\d|\/18\d\d|\(СО\)|\/Варианты/i.test(t)
    );

  // If subpages are nested (e.g. Part/Chapter), keep actual leaf/chapter pages
  const targetTitles = subTitles.length > 0 ? subTitles : [pageTitle];

  // Natural sort for Roman/numeric chapters
  const chapterOrder = (str) => {
    const tail = str.split('/').pop() || str;
    const digit = tail.match(/\d+/);
    if (digit) return Number(digit[0]);
    const romans = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
    const rm = tail.match(/\b(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/);
    if (rm && romans[rm[1]]) return romans[rm[1]];
    return 500;
  };
  targetTitles.sort((a, b) => chapterOrder(a) - chapterOrder(b));

  const pageMap = await fetchMediaWikiContents('https://ru.wikisource.org/w/api.php', targetTitles);

  const chapters = [];
  for (const tTitle of targetTitles) {
    const raw = pageMap.get(tTitle) || '';
    const paragraphs = raw
      .split(/\n+/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 2 && !/^Примечания$|^\||^!|^\*/i.test(l));
    if (paragraphs.length < 2) continue;

    const cleanName = tTitle.includes('/') ? tTitle.split('/').pop().trim() : tTitle;
    chapters.push({
      number: `Глава ${chapters.length + 1}`,
      title: cleanName,
      paragraphs,
    });
  }

  if (chapters.length === 0) {
    const mainMap = await fetchMediaWikiContents('https://ru.wikisource.org/w/api.php', [pageTitle]);
    const raw = mainMap.get(pageTitle) || Array.from(mainMap.values())[0] || '';
    if (raw) {
      chapters.push(...parseGutenbergPlainText(raw, pageTitle));
    }
  }

  const wordCount = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
    0
  );

  // Extract author from parentheses if present, e.g. "Капитанская дочка (Пушкин)"
  const authorMatch = pageTitle.match(/\(([^)]+)\)$/);
  const cleanTitle = pageTitle.replace(/\s*\([^)]+\)$/, '').trim();
  const author = authorMatch ? authorMatch[1] : 'Русская классика';

  return {
    id: `online-ruws-${encodeURIComponent(pageTitle)}`,
    title: cleanTitle,
    subtitle: 'Полный текст • Викитека (Общественное достояние)',
    author,
    year: 1840,
    genre: 'World Classics',
    language: 'ru',
    wordCount,
    readMinutes: Math.max(15, Math.round(wordCount / 200)),
    cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'compass' },
    synopsis: `Полный открытый текст произведения «${cleanTitle}» из электронной библиотеки Викитека.`,
    epigraph: '«Классика — это книга, которая никогда не заканчивает говорить то, что должна сказать.»',
    chapters,
    isOnlineFullBook: true,
  };
}

/**
 * Fetch a full public-domain book directly from Project Gutenberg mirror (fast!)
 * with optional Gutendex metadata fallback for unknown search IDs.
 */
async function fetchGutenbergBook(id, hintTitle = '', hintAuthor = '', hintLang = '') {
  const directTxtUrl = `https://www.gutenberg.org/cache/epub/${encodeURIComponent(id)}/pg${encodeURIComponent(id)}.txt`;

  let rawText = '';
  let meta = null;

  // Fetch plain text directly in parallel with a quick timeout metadata lookup when needed
  const metaPromise =
    hintTitle && hintAuthor
      ? Promise.resolve(null)
      : Promise.race([
          fetchJson(`https://gutendex.com/books/${encodeURIComponent(id)}`).catch(() => null),
          new Promise((resolve) => setTimeout(() => resolve(null), 5000)),
        ]);

  try {
    rawText = await fetchText(directTxtUrl);
  } catch {
    meta = await fetchJson(`https://gutendex.com/books/${encodeURIComponent(id)}`);
    const formats = meta.formats || {};
    const fallbackUrl =
      formats['text/plain; charset=utf-8'] ||
      formats['text/plain; charset=us-ascii'] ||
      formats['text/plain'];
    if (!fallbackUrl) throw new Error('No plain text format available for this book');
    rawText = await fetchText(fallbackUrl);
  }

  if (!meta) {
    meta = await metaPromise;
  }

  const title =
    hintTitle ||
    (meta?.title || `Book #${id}`).split(';')[0].trim();
  const author =
    hintAuthor ||
    (meta?.authors?.[0]?.name
      ? meta.authors[0].name.split(',').reverse().map((s) => s.trim()).join(' ')
      : 'Classic Author');
  const language = hintLang || meta?.languages?.[0] || 'en';

  const chapters = parseGutenbergPlainText(rawText, title);
  const wordCount = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
    0
  );

  const palettes = [
    { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' },
    { primary: '#16243b', secondary: '#0b1220', accent: '#7cc4e8', motif: 'compass' },
    { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'lantern' },
    { primary: '#2c223b', secondary: '#171121', accent: '#d8b7e8', motif: 'crescent' },
    { primary: '#4a2b18', secondary: '#261409', accent: '#ecc077', motif: 'keyhole' },
  ];
  const palette = palettes[Number(id) % palettes.length];

  return {
    id: `online-pg-${id}`,
    title,
    subtitle: 'Complete Unabridged Edition • Project Gutenberg',
    author,
    year: meta?.authors?.[0]?.death_year ? meta.authors[0].death_year - 20 : '',
    genre: 'World Classics',
    language,
    wordCount,
    readMinutes: Math.max(20, Math.round(wordCount / 220)),
    cover: palette,
    synopsis: `Complete unabridged public-domain edition of "${title}" by ${author} (${wordCount.toLocaleString()} words).`,
    epigraph: '“A classic is a book that has never finished saying what it has to say.”',
    chapters,
    isOnlineFullBook: true,
  };
}

/**
 * Search across curated full books + live Gutendex (70,000+ books) + Russian Wikisource.
 */
async function handleOnlineSearch(urlObj, res) {
  const q = (urlObj.searchParams.get('q') || '').trim();
  const lang = (urlObj.searchParams.get('lang') || 'all').trim();

  // No query: return our verified instant-open curated full-length classics
  if (!q) {
    const filtered =
      lang === 'all'
        ? FEATURED_ONLINE_BOOKS
        : FEATURED_ONLINE_BOOKS.filter((b) => b.language === lang);
    return sendJson(res, 200, { results: filtered, featured: true });
  }

  const results = [];

  // Match curated classics first
  const lowerQ = q.toLowerCase();
  for (const item of FEATURED_ONLINE_BOOKS) {
    if (lang !== 'all' && item.language !== lang) continue;
    if (
      item.title.toLowerCase().includes(lowerQ) ||
      item.author.toLowerCase().includes(lowerQ)
    ) {
      results.push(item);
    }
  }

  // Live Gutendex search (70,000+ full books!)
  if (lang !== 'kk') {
    try {
      let gUrl = `https://gutendex.com/books?search=${encodeURIComponent(q)}`;
      if (lang === 'ru' || lang === 'en') {
        gUrl += `&languages=${encodeURIComponent(lang)}`;
      }
      const gData = await fetchJson(gUrl);
      const palettes = [
        { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' },
        { primary: '#16243b', secondary: '#0b1220', accent: '#7cc4e8', motif: 'compass' },
        { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'lantern' },
        { primary: '#4a2b18', secondary: '#261409', accent: '#ecc077', motif: 'keyhole' },
      ];

      for (const b of (gData.results || []).slice(0, 16)) {
        if (results.some((r) => r.source === 'gutenberg' && r.externalId === String(b.id))) {
          continue;
        }
        const author = b.authors?.[0]?.name
          ? b.authors[0].name.split(',').reverse().map((s) => s.trim()).join(' ')
          : 'Classic Author';
        results.push({
          source: 'gutenberg',
          externalId: String(b.id),
          title: (b.title || '').split(';')[0].trim(),
          author,
          language: b.languages?.[0] || 'en',
          genre: 'World Classics',
          pagesEstimate: `${(b.download_count || 0).toLocaleString()} ↓`,
          cover: palettes[b.id % palettes.length],
        });
      }
    } catch (err) {
      console.error('Gutendex search error:', err.message);
    }
  }

  // Live Russian Wikisource search when searching in Cyrillic or Russian
  if (lang === 'ru' || (lang === 'all' && /[а-яё]/i.test(q))) {
    try {
      const wsUrl =
        'https://ru.wikisource.org/w/api.php?action=query&list=search&srnamespace=0&srlimit=8&srsearch=' +
        encodeURIComponent(q) +
        '&format=json';
      const wsData = await fetchJson(wsUrl);
      for (const hit of wsData?.query?.search || []) {
        if (hit.title.includes('/')) continue;
        if (results.some((r) => r.source === 'ru-wikisource' && r.externalId === hit.title)) continue;
        const authorMatch = hit.title.match(/\(([^)]+)\)$/);
        results.push({
          source: 'ru-wikisource',
          externalId: hit.title,
          title: hit.title.replace(/\s*\([^)]+\)$/, '').trim(),
          author: authorMatch ? authorMatch[1] : 'Викитека',
          language: 'ru',
          genre: 'World Classics',
          pagesEstimate: 'Полный текст',
          cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'compass' },
        });
      }
    } catch (err) {
      console.error('Wikisource search error:', err.message);
    }
  }

  return sendJson(res, 200, { results, featured: false });
}

async function handleOnlineFetch(urlObj, res) {
  const source = urlObj.searchParams.get('source') || '';
  const id = urlObj.searchParams.get('id') || '';
  const hintTitle = urlObj.searchParams.get('title') || '';
  const hintAuthor = urlObj.searchParams.get('author') || '';
  const hintLang = urlObj.searchParams.get('lang') || '';

  try {
    if (source === 'local-file' && id) {
      const book = parseLocalUserBookFile(id, true);
      delete book._coverBuf;
      delete book._coverMime;
      return sendJson(res, 200, { book });
    }
    if (source === 'kk-abai-qara-soz') {
      const book = await fetchAbaiQaraSoz();
      return sendJson(res, 200, { book });
    }
    if (source === 'ru-wikisource' && id) {
      const book = await fetchRuWikisourceBook(id);
      return sendJson(res, 200, { book });
    }
    if (source === 'gutenberg' && id) {
      const book = await fetchGutenbergBook(id, hintTitle, hintAuthor, hintLang);
      return sendJson(res, 200, { book });
    }
    return sendJson(res, 400, { error: 'Invalid source or id' });
  } catch (err) {
    console.error('Online book fetch error:', err.message);
    return sendJson(res, 502, { error: `Failed to fetch book: ${err.message}` });
  }
}

// ============================================================================
// LIVE ON-DEMAND TRANSLATION ENGINE (KK / RU / EN) WITH IN-MEMORY CACHE
// ============================================================================

const translationCache = new Map();
const MAX_TRANSLATION_CACHE = 5000;

async function translateSingleText(text, targetLang, sourceLang = 'auto') {
  const clean = String(text || '').trim();
  if (!clean) return '';

  const cacheKey = `${targetLang}::${clean}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  let translated = '';

  // Primary: Google Translate public endpoint (excellent Kazakh, Russian & English quality)
  try {
    const sl = sourceLang && sourceLang !== 'auto' ? sourceLang : 'auto';
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}` +
      `&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(clean)}`;
    const data = await fetchJson(url);
    if (Array.isArray(data?.[0])) {
      translated = data[0].map((chunk) => chunk?.[0] || '').join('');
    }
  } catch (err) {
    console.error('Primary translate error:', err.message);
  }

  // Fallback: MyMemory public translation API
  if (!translated && clean.length <= 490) {
    try {
      const pair = `${sourceLang && sourceLang !== 'auto' ? sourceLang : 'en'}|${targetLang}`;
      const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(pair)}`;
      const mmData = await fetchJson(mmUrl);
      if (mmData?.responseData?.translatedText) {
        translated = mmData.responseData.translatedText;
      }
    } catch (err) {
      console.error('Fallback translate error:', err.message);
    }
  }

  const result = translated || clean;
  if (translated) {
    if (translationCache.size >= MAX_TRANSLATION_CACHE) {
      const firstKey = translationCache.keys().next().value;
      translationCache.delete(firstKey);
    }
    translationCache.set(cacheKey, result);
  }
  return result;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 2_000_000) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleTranslate(req, res) {
  try {
    const raw = await readRequestBody(req);
    const body = JSON.parse(raw || '{}');
    const texts = Array.isArray(body.texts) ? body.texts.slice(0, 40) : [];
    const targetLang = ['kk', 'ru', 'en'].includes(body.targetLang) ? body.targetLang : 'ru';
    const sourceLang = ['kk', 'ru', 'en', 'auto'].includes(body.sourceLang) ? body.sourceLang : 'auto';

    if (texts.length === 0) {
      return sendJson(res, 200, { translations: [] });
    }

    const translations = await Promise.all(
      texts.map((txt) => translateSingleText(txt, targetLang, sourceLang))
    );
    return sendJson(res, 200, { translations });
  } catch (err) {
    console.error('Translate endpoint error:', err.message);
    return sendJson(res, 500, { error: err.message });
  }
}

// ============================================================================
// SERVER-SIDE EPUB & FB2 PARSER (Native Node zlib — instant & 100% reliable!)
// ============================================================================

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTagsClean(html = '') {
  return decodeXmlEntities(String(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLangSimple(hint = '', sample = '') {
  const h = String(hint || '').toLowerCase();
  if (h.startsWith('kk') || h.startsWith('kaz')) return 'kk';
  if (h.startsWith('ru') || h.startsWith('rus')) return 'ru';
  if (h.startsWith('en') || h.startsWith('eng')) return 'en';
  const s = String(sample || '').slice(0, 3000);
  if (/[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/.test(s)) return 'kk';
  if (/[а-яёА-ЯЁ]{4,}/.test(s)) return 'ru';
  return 'en';
}

function readZipMapNode(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid EPUB ZIP');

  const total = buf.readUInt16LE(eocd + 10);
  let cd = buf.readUInt32LE(eocd + 16);
  const entries = new Map();

  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(cd) !== 0x02014b50) break;
    const comp = buf.readUInt16LE(cd + 10);
    const csz = buf.readUInt32LE(cd + 20);
    const nlen = buf.readUInt16LE(cd + 28);
    const elen = buf.readUInt16LE(cd + 30);
    const clen = buf.readUInt16LE(cd + 32);
    const lh = buf.readUInt32LE(cd + 42);
    const name = buf.subarray(cd + 46, cd + 46 + nlen).toString('utf8');
    entries.set(name, { comp, csz, lh });
    cd += 46 + nlen + elen + clen;
  }

  function readBuf(name) {
    const info = entries.get(name);
    if (!info) return null;
    const nlen = buf.readUInt16LE(info.lh + 26);
    const elen = buf.readUInt16LE(info.lh + 28);
    const start = info.lh + 30 + nlen + elen;
    const raw = buf.subarray(start, start + info.csz);
    if (info.comp === 0) return raw;
    if (info.comp === 8) return zlib.inflateRawSync(raw);
    return null;
  }

  function readStr(name) {
    const b = readBuf(name);
    return b ? b.toString('utf8') : null;
  }

  return { entries, readBuf, readStr };
}

function resolveEpubPath(baseFile, relPath) {
  const cleanRel = String(relPath || '').split('#')[0];
  const baseDir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/') + 1) : '';
  const parts = (baseDir + cleanRel).split('/');
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return decodeURIComponent(out.join('/'));
}

function parseEpubNode(buf, fallbackTitle = 'Book', includeChapters = true) {
  const { entries, readBuf, readStr } = readZipMapNode(buf);
  const containerXml = readStr('META-INF/container.xml') || '';
  const opfMatch = containerXml.match(/full-path=["']([^"']+)["']/i);
  const opfPath = opfMatch ? opfMatch[1] : Array.from(entries.keys()).find((k) => k.endsWith('.opf'));
  if (!opfPath) throw new Error('OPF not found');

  const opfXml = readStr(opfPath) || '';
  const tagVal = (tag) => {
    const m = opfXml.match(new RegExp(`<(?:[a-z0-9_-]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9_-]+:)?${tag}>`, 'i'));
    return m ? stripTagsClean(m[1]) : '';
  };

  const title = tagVal('title') || fallbackTitle;
  const author = tagVal('creator') || 'Personal Library';
  const langMeta = tagVal('language');
  const description = tagVal('description');
  const dateVal = (tagVal('date').match(/\d{4}/) || [''])[0];

  // Parse manifest items
  const manifest = new Map();
  let coverItem = null;
  let ncxHref = '';
  const coverMetaMatch = opfXml.match(/<meta[^>]*name=["']cover["'][^>]*content=["']([^"']+)["']/i)
    || opfXml.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']cover["']/i);
  const coverMetaId = coverMetaMatch ? coverMetaMatch[1] : '';

  const itemRegex = /<item\b([^>]+)\/?>/gi;
  let m;
  while ((m = itemRegex.exec(opfXml)) !== null) {
    const attrs = m[1];
    const id = (attrs.match(/id=["']([^"']+)["']/i) || [])[1] || '';
    const href = (attrs.match(/href=["']([^"']+)["']/i) || [])[1] || '';
    const mediaType = (attrs.match(/media-type=["']([^"']+)["']/i) || [])[1] || '';
    const props = (attrs.match(/properties=["']([^"']+)["']/i) || [])[1] || '';
    const entry = { id, href, mediaType, props };
    if (id) manifest.set(id, entry);

    if (
      (coverMetaId && id === coverMetaId) ||
      props.includes('cover-image') ||
      (/^image\//i.test(mediaType) && /cover/i.test(href))
    ) {
      coverItem = entry;
    }
    if (mediaType === 'application/x-dtbncx+xml' || href.endsWith('.ncx')) {
      ncxHref = href;
    }
  }

  // Locate cover bytes
  let coverBuf = null;
  let coverMime = 'image/jpeg';
  if (coverItem?.href) {
    const cPath = resolveEpubPath(opfPath, coverItem.href);
    coverBuf = readBuf(cPath);
    coverMime = coverItem.mediaType || 'image/jpeg';
  }
  if (!coverBuf) {
    const fallbackKey = Array.from(entries.keys()).find((k) => /cover\.(jpe?g|png|webp)$/i.test(k));
    if (fallbackKey) {
      coverBuf = readBuf(fallbackKey);
      coverMime = fallbackKey.endsWith('.png') ? 'image/png' : 'image/jpeg';
    }
  }

  if (!includeChapters) {
    return {
      title,
      author,
      year: dateVal,
      bookLanguage: detectLangSimple(langMeta, title + ' ' + description),
      synopsis: description.slice(0, 220),
      hasCover: Boolean(coverBuf),
      coverBuf,
      coverMime,
    };
  }

  // Parse toc.ncx labels
  const tocLabels = new Map();
  if (ncxHref) {
    const ncxPath = resolveEpubPath(opfPath, ncxHref);
    const ncxXml = readStr(ncxPath) || '';
    const navRegex = /<navPoint\b[^>]*>[\s\S]*?<navLabel[^>]*>[\s\S]*?<text[^>]*>([\s\S]*?)<\/text>[\s\S]*?<content[^>]*src=["']([^"']+)["']/gi;
    let nm;
    while ((nm = navRegex.exec(ncxXml)) !== null) {
      const lbl = stripTagsClean(nm[1]);
      const src = resolveEpubPath(ncxPath, nm[2]);
      if (lbl && src && !tocLabels.has(src)) tocLabels.set(src, lbl);
    }
  }

  // Read spine order
  const spineIds = [];
  const spineMatch = opfXml.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/i);
  if (spineMatch) {
    const refRegex = /<itemref\b[^>]*idref=["']([^"']+)["']/gi;
    let rm;
    while ((rm = refRegex.exec(spineMatch[1])) !== null) {
      spineIds.push(rm[1]);
    }
  }

  const chapters = [];
  for (const idref of spineIds) {
    const item = manifest.get(idref);
    if (!item || !item.href) continue;
    if (!/html|xml/i.test(item.mediaType) && !/\.(x?html?|xml)$/i.test(item.href)) continue;

    const fullPath = resolveEpubPath(opfPath, item.href);
    const xhtml = readStr(fullPath);
    if (!xhtml) continue;

    const bodyMatch = xhtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[1] : xhtml;

    const hMatch = bodyHtml.match(/<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/i);
    const headingText = hMatch ? stripTagsClean(hMatch[2]) : '';
    const ncxTitle = tocLabels.get(fullPath) || '';
    const chTitle = ncxTitle || headingText || `${title} — ${chapters.length + 1}`;

    const paragraphs = [];
    const pRegex = /<(p|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let pm;
    while ((pm = pRegex.exec(bodyHtml)) !== null) {
      const txt = stripTagsClean(pm[2]);
      if (txt.length > 0 && txt !== headingText) {
        paragraphs.push(txt);
      }
    }

    if (paragraphs.length === 0) continue;
    chapters.push({
      number: `${chapters.length + 1}`,
      title: chTitle.slice(0, 95),
      paragraphs,
    });
  }

  const wordCount = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
    0
  );
  const sample = chapters.slice(0, 2).flatMap((c) => c.paragraphs.slice(0, 3)).join(' ');

  return {
    title,
    author,
    year: dateVal,
    bookLanguage: detectLangSimple(langMeta, sample || title),
    synopsis: (description || sample).slice(0, 220),
    hasCover: Boolean(coverBuf),
    coverBuf,
    coverMime,
    wordCount,
    chapters,
  };
}

function parseFb2Node(xml, fallbackTitle = 'Book', includeChapters = true) {
  const tagVal = (tag, src = xml) => {
    const m = src.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return m ? stripTagsClean(m[1]) : '';
  };
  const titleInfo = (xml.match(/<title-info>([\s\S]*?)<\/title-info>/i) || [])[1] || '';
  const title = tagVal('book-title', titleInfo) || fallbackTitle;
  const first = tagVal('first-name', titleInfo);
  const last = tagVal('last-name', titleInfo);
  const author = `${first} ${last}`.trim() || 'Personal Library';
  const langMeta = tagVal('lang', titleInfo);
  const annotation = tagVal('annotation', titleInfo);

  // Extract cover binary
  let coverBuf = null;
  let coverMime = 'image/jpeg';
  const covHref = (titleInfo.match(/<coverpage>[\s\S]*?href=["']#([^"']+)["']/i) || [])[1];
  if (covHref) {
    const binRe = new RegExp(`<binary[^>]*id=["']${covHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>([\\s\\S]*?)<\\/binary>`, 'i');
    const bm = xml.match(binRe);
    if (bm) {
      coverBuf = Buffer.from(bm[1].replace(/\s+/g, ''), 'base64');
      coverMime = /png/i.test(bm[0]) ? 'image/png' : 'image/jpeg';
    }
  }

  if (!includeChapters) {
    return {
      title,
      author,
      year: '',
      bookLanguage: detectLangSimple(langMeta, title + ' ' + annotation),
      synopsis: annotation.slice(0, 220),
      hasCover: Boolean(coverBuf),
      coverBuf,
      coverMime,
    };
  }

  const body = (xml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] || xml;
  const chapters = [];
  const secRegex = /<section\b[^>]*>([\s\S]*?)<\/section>/gi;
  let sm;
  while ((sm = secRegex.exec(body)) !== null) {
    const inner = sm[1];
    if (/<section\b/i.test(inner)) continue; // skip outer wrappers
    const tMatch = inner.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const chTitle = tMatch ? stripTagsClean(tMatch[1]) : `${title} — ${chapters.length + 1}`;
    const paragraphs = [];
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm;
    while ((pm = pRe.exec(inner.replace(/<title[^>]*>[\s\S]*?<\/title>/i, ''))) !== null) {
      const txt = stripTagsClean(pm[1]);
      if (txt) paragraphs.push(txt);
    }
    if (paragraphs.length > 0) {
      chapters.push({ number: `${chapters.length + 1}`, title: chTitle.slice(0, 95), paragraphs });
    }
  }

  const wordCount = chapters.reduce(
    (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
    0
  );
  const sample = chapters.slice(0, 2).flatMap((c) => c.paragraphs.slice(0, 3)).join(' ');

  return {
    title,
    author,
    year: '',
    bookLanguage: detectLangSimple(langMeta, sample || title),
    synopsis: (annotation || sample).slice(0, 220),
    hasCover: Boolean(coverBuf),
    coverBuf,
    coverMime,
    wordCount,
    chapters,
  };
}

function parseLocalUserBookFile(fileName, includeChapters = true) {
  const safeName = path.basename(fileName);
  const fullPath = path.join(ROOT, 'user_books', safeName);
  if (!fs.existsSync(fullPath)) throw new Error('Local book not found');

  const ext = path.extname(safeName).toLowerCase();
  const baseName = safeName.replace(/\.(epub|fb2|txt|md)$/i, '').replace(/[-_]+/g, ' ').trim();
  const buf = fs.readFileSync(fullPath);

  let parsed;
  if (ext === '.epub') {
    parsed = parseEpubNode(buf, baseName, includeChapters);
  } else if (ext === '.fb2') {
    parsed = parseFb2Node(buf.toString('utf8'), baseName, includeChapters);
  } else {
    const raw = buf.toString('utf8');
    const chapters = includeChapters ? parseGutenbergPlainText(raw, baseName) : [];
    const wordCount = raw.split(/\s+/).length;
    parsed = {
      title: baseName,
      author: 'Personal Library',
      year: '',
      bookLanguage: detectLangSimple('', raw),
      synopsis: raw.slice(0, 200),
      hasCover: false,
      coverBuf: null,
      coverMime: null,
      wordCount,
      chapters,
    };
  }

  const estWords = parsed.wordCount || Math.max(8000, Math.round(buf.length / 18));
  return {
    id: `local-${safeName}`,
    source: 'local-file',
    externalId: safeName,
    title: parsed.title,
    subtitle: parsed.author,
    author: parsed.author,
    year: parsed.year || '',
    genre: 'Personal Edition',
    bookLanguage: parsed.bookLanguage || 'ru',
    language: parsed.bookLanguage || 'ru',
    wordCount: parsed.wordCount || estWords,
    pagesEstimate: Math.max(30, Math.round(estWords / 200)),
    readMinutes: Math.max(15, Math.round(estWords / 220)),
    featured: true,
    coverImage: parsed.hasCover ? `/api/local-books/cover?name=${encodeURIComponent(safeName)}` : null,
    cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'keyhole' },
    synopsis: parsed.synopsis || '',
    epigraph: `«${parsed.title}»`,
    chapters: parsed.chapters,
    _coverBuf: parsed.coverBuf,
    _coverMime: parsed.coverMime,
  };
}

function handleLocalBooksList(res) {
  const dir = path.join(ROOT, 'user_books');
  fs.readdir(dir, (err, files) => {
    if (err || !Array.isArray(files)) {
      return sendJson(res, 200, { books: [] });
    }
    const books = [];
    for (const name of files) {
      if (!/\.(epub|fb2|txt|md)$/i.test(name)) continue;
      try {
        const meta = parseLocalUserBookFile(name, false);
        delete meta._coverBuf;
        delete meta._coverMime;
        delete meta.chapters;
        books.push(meta);
      } catch (e) {
        console.error('Error reading local book', name, e.message);
      }
    }
    return sendJson(res, 200, { books });
  });
}

function handleLocalBookCover(urlObj, res) {
  const name = urlObj.searchParams.get('name') || '';
  try {
    const meta = parseLocalUserBookFile(name, false);
    if (!meta._coverBuf) {
      res.writeHead(404);
      res.end('No cover');
      return;
    }
    res.writeHead(200, {
      'Content-Type': meta._coverMime || 'image/jpeg',
      'Cache-Control': 'public, max-age=86400',
    });
    res.end(meta._coverBuf);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

function readRawBufferBody(req, maxBytes = 40_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('File too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleUploadBook(req, urlObj, res) {
  try {
    const rawName = urlObj.searchParams.get('name') || `book-${Date.now()}.epub`;
    const safeName = path.basename(rawName).replace(/[^\w.\-\u0400-\u04FF ]+/g, '_');
    const dir = path.join(ROOT, 'user_books');
    fs.mkdirSync(dir, { recursive: true });

    const buf = await readRawBufferBody(req);
    fs.writeFileSync(path.join(dir, safeName), buf);

    const book = parseLocalUserBookFile(safeName, true);
    if (book._coverBuf && book._coverBuf.length <= 900_000) {
      const mime = book._coverMime || 'image/jpeg';
      book.coverImage = `data:${mime};base64,${book._coverBuf.toString('base64')}`;
    }
    delete book._coverBuf;
    delete book._coverMime;
    return sendJson(res, 200, { book });
  } catch (err) {
    console.error('Upload book error:', err.message);
    return sendJson(res, 400, { error: err.message });
  }
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif)$/i;
const CBZ_EXT_RE = /\.(cbz|zip)$/i;

function naturalSort(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function handleLocalMangaList(res) {
  const mangaRoot = path.join(ROOT, 'user_manga');
  if (!fs.existsSync(mangaRoot)) {
    return sendJson(res, 200, { series: [] });
  }

  const series = [];
  let entries = [];
  try {
    entries = fs.readdirSync(mangaRoot, { withFileTypes: true }).sort((a, b) => naturalSort(a.name, b.name));
  } catch {
    return sendJson(res, 200, { series: [] });
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;

    // Case 1: Top-level .cbz/.zip file -> single-chapter series
    if (entry.isFile() && CBZ_EXT_RE.test(entry.name)) {
      const title = entry.name.replace(CBZ_EXT_RE, '').replace(/[_]+/g, ' ').trim();
      const rel = entry.name;
      series.push({
        id: `local-manga-${encodeURIComponent(rel)}`,
        source: 'local-folder',
        format: 'manhwa',
        readingDirection: 'ltr',
        defaultMode: 'page3d',
        country: 'LOCAL',
        rating: 'LOCAL',
        author: 'user_manga/',
        title: { kk: title, ru: title, en: title },
        genre: { kk: 'Жеке кітапхана · CBZ', ru: 'Личная библиотека · CBZ', en: 'My Folder · CBZ' },
        synopsis: {
          kk: `Компьютеріңіздегі user_manga/${rel} файлынан автоматты жүктелді.`,
          ru: `Загружено автоматически из вашей папки user_manga/${rel}.`,
          en: `Loaded automatically from your local user_manga/${rel} folder.`,
        },
        status: { kk: '1 ГЛАВА · ЛОКАЛДЫ', ru: '1 ГЛАВА · ЛОКАЛЬНО', en: '1 CH · LOCAL' },
        coverUrl: '',
        chapters: [
          {
            id: `lch-${encodeURIComponent(rel)}`,
            number: 1,
            title: { kk: `1-тарау · ${title}`, ru: `Глава 1 · ${title}`, en: `Chapter 1 · ${title}` },
            cbzUrl: `/api/local-manga/cbz?path=${encodeURIComponent(rel)}`,
          },
        ],
      });
      continue;
    }

    // Case 2: Series directory containing chapter subfolders, .cbz files, or direct images
    if (entry.isDirectory()) {
      const seriesDir = path.join(mangaRoot, entry.name);
      let children = [];
      try {
        children = fs.readdirSync(seriesDir, { withFileTypes: true }).sort((a, b) => naturalSort(a.name, b.name));
      } catch {
        continue;
      }

      const chapters = [];
      let coverUrl = '';
      const directImages = [];

      for (const ch of children) {
        if (ch.name.startsWith('.')) continue;
        if (ch.isFile() && IMAGE_EXT_RE.test(ch.name)) {
          const relPath = `${entry.name}/${ch.name}`;
          const imgUrl = `/api/local-manga/image?path=${encodeURIComponent(relPath)}`;
          if (/^cover\./i.test(ch.name)) {
            coverUrl = imgUrl;
          } else {
            directImages.push(imgUrl);
          }
        } else if (ch.isFile() && CBZ_EXT_RE.test(ch.name)) {
          const chName = ch.name.replace(CBZ_EXT_RE, '').replace(/[_]+/g, ' ').trim();
          const relPath = `${entry.name}/${ch.name}`;
          chapters.push({
            id: `lch-${encodeURIComponent(relPath)}`,
            number: chapters.length + 1,
            title: { kk: chName, ru: chName, en: chName },
            cbzUrl: `/api/local-manga/cbz?path=${encodeURIComponent(relPath)}`,
          });
        } else if (ch.isDirectory()) {
          const chDir = path.join(seriesDir, ch.name);
          let imgs = [];
          try {
            imgs = fs
              .readdirSync(chDir)
              .filter((f) => IMAGE_EXT_RE.test(f))
              .sort(naturalSort)
              .map((f) => `/api/local-manga/image?path=${encodeURIComponent(`${entry.name}/${ch.name}/${f}`)}`);
          } catch {
            imgs = [];
          }
          if (imgs.length > 0) {
            if (!coverUrl) coverUrl = imgs[0];
            chapters.push({
              id: `lch-${encodeURIComponent(`${entry.name}/${ch.name}`)}`,
              number: chapters.length + 1,
              title: { kk: `${ch.name} (${imgs.length} бет)`, ru: `${ch.name} (${imgs.length} стр.)`, en: `${ch.name} (${imgs.length} p.)` },
              pages: imgs,
            });
          }
        }
      }

      if (directImages.length > 0) {
        if (!coverUrl) coverUrl = directImages[0];
        chapters.unshift({
          id: `lch-${encodeURIComponent(entry.name)}-root`,
          number: 1,
          title: { kk: `1-тарау (${directImages.length} бет)`, ru: `Глава 1 (${directImages.length} стр.)`, en: `Chapter 1 (${directImages.length} p.)` },
          pages: directImages,
        });
      }

      if (chapters.length > 0) {
        const title = entry.name.replace(/[_]+/g, ' ').trim();
        series.push({
          id: `local-manga-${encodeURIComponent(entry.name)}`,
          source: 'local-folder',
          format: 'manhwa',
          readingDirection: 'ltr',
          defaultMode: 'page3d',
          country: 'LOCAL',
          rating: 'LOCAL',
          author: `user_manga/${entry.name}`,
          title: { kk: title, ru: title, en: title },
          genre: { kk: 'Менің папкаларым · Толық главалар', ru: 'Мои папки · Полные главы', en: 'My Local Folder · Full Chapters' },
          synopsis: {
            kk: `user_manga/${entry.name} папкасынан автоматты табылған ${chapters.length} тарау.`,
            ru: `Найдено ${chapters.length} глав в локальной папке user_manga/${entry.name}.`,
            en: `Auto-detected ${chapters.length} chapter(s) from user_manga/${entry.name}.`,
          },
          status: {
            kk: `${chapters.length} ГЛАВА · ЛОКАЛДЫ`,
            ru: `${chapters.length} ГЛАВ · ЛОКАЛЬНО`,
            en: `${chapters.length} CHS · LOCAL`,
          },
          coverUrl,
          chapters,
        });
      }
    }
  }

  return sendJson(res, 200, { series });
}

function handleLocalMangaFile(urlObj, res, expectedRe) {
  const rel = urlObj.searchParams.get('path') || '';
  const mangaRoot = path.resolve(ROOT, 'user_manga');
  const fullPath = path.resolve(mangaRoot, rel);
  if (!fullPath.startsWith(mangaRoot + path.sep) || !expectedRe.test(fullPath)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime = MIME_TYPES[ext] || (CBZ_EXT_RE.test(ext) ? 'application/zip' : 'application/octet-stream');
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'public, max-age=3600',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  // Health check endpoint for cloud hosts (Render, Railway, Fly.io)
  if (pathname === '/health') {
    return sendJson(res, 200, { status: 'ok' });
  }

  // Live Translation API
  if (pathname === '/api/translate' && req.method === 'POST') {
    return handleTranslate(req, res);
  }

  // Local user_books/ folder discovery, cover streaming & file upload APIs
  if (pathname === '/api/local-books') {
    return handleLocalBooksList(res);
  }
  if (pathname === '/api/local-books/cover') {
    return handleLocalBookCover(urlObj, res);
  }
  if (pathname === '/api/upload-book' && req.method === 'POST') {
    return handleUploadBook(req, urlObj, res);
  }

  // Local user_manga/ folder discovery & chapter streaming APIs
  if (pathname === '/api/local-manga') {
    return handleLocalMangaList(res);
  }
  if (pathname === '/api/local-manga/image') {
    return handleLocalMangaFile(urlObj, res, IMAGE_EXT_RE);
  }
  if (pathname === '/api/local-manga/cbz') {
    return handleLocalMangaFile(urlObj, res, CBZ_EXT_RE);
  }

  // Online Public-Domain Library API routes
  if (pathname === '/api/online/search') {
    return handleOnlineSearch(urlObj, res);
  }
  if (pathname === '/api/online/fetch') {
    return handleOnlineFetch(urlObj, res);
  }

  // Static files
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(ROOT, safePath === '/' || safePath === '\\' ? 'index.html' : safePath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

server.listen(PORT, HOST, () => {
  console.log(`Folio Reading Room running at http://${HOST}:${PORT}`);
});
