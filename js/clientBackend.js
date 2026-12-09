/**
 * Pure Browser-Side CORS Fallback Backend for Static Hosting (GitHub Pages).
 * Automatically used whenever a Node.js `/api/*` server is not present, enabling:
 * - Full Kazakh Wikibooks books (Abai's 45 Qara Soz) via native MediaWiki `&origin=*`
 * - Full Russian Wikisource classics via native MediaWiki `&origin=*`
 * - Full Project Gutenberg books & 70,000+ search via Gutendex + CORS text relays
 * - Live KK / RU / EN page translation via Google Translate / MyMemory CORS APIs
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

const clientTranslationCache = new Map();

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

function parsePlainNovelText(rawText, fallbackTitle) {
  let text = rawText.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const startMatch = text.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*/i);
  if (startMatch) text = text.slice(startMatch.index + startMatch[0].length);
  const endMatch = text.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (endMatch) text = text.slice(0, endMatch.index);
  text = text.trim();

  const rawBlocks = text
    .split(/\n{2,}/)
    .map((b) => b.replace(/[ \t]*\n[ \t]*/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((b) => b.length > 0);

  const headingRegex = /^(CHAPTER|BOOK|PART|VOLUME|LETTER|CANTO|STAVE|ACT|ГЛАВА|ЧАСТЬ|ТОМ|КНИГА|ЭПИЛОГ|ПРЕДИСЛОВИЕ|НОЧЬ)\b.{0,80}$/i;
  const romanOnlyRegex = /^[IVXLCDM]{1,7}\.?$/;
  const hasProse = (paras) => paras.some((p) => p.length >= 110) && paras.length >= 2;

  const chapters = [];
  let current = { number: 'Chapter I', title: fallbackTitle || 'Opening', paragraphs: [] };

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i];
    const isHeading = block.length <= 90 && (headingRegex.test(block) || romanOnlyRegex.test(block));
    if (isHeading) {
      if (hasProse(current.paragraphs)) chapters.push(current);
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
  if (current.paragraphs.length > 0) chapters.push(current);

  if (chapters.length <= 1 && rawBlocks.length > 60) {
    const chunked = [];
    for (let i = 0; i < rawBlocks.length; i += 40) {
      const idx = Math.floor(i / 40) + 1;
      chunked.push({
        number: `Part ${idx}`,
        title: `${fallbackTitle} — ${idx}`,
        paragraphs: rawBlocks.slice(i, i + 40),
      });
    }
    return chunked;
  }
  return chapters;
}

async function fetchMediaWikiContentsCors(baseApiUrl, titles) {
  const pageContents = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const url =
      `${baseApiUrl}?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&origin=*&titles=` +
      encodeURIComponent(batch.join('|')) +
      '&format=json';
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = await res.json();
    for (const pg of Object.values(data?.query?.pages || {})) {
      const content = pg?.revisions?.[0]?.slots?.main?.['*'];
      if (pg.title && content) {
        pageContents.set(pg.title, stripWikitext(content));
      }
    }
  }
  return pageContents;
}

async function fetchAbaiQaraSozClient() {
  const listUrl =
    'https://kk.wikibooks.org/w/api.php?action=query&list=allpages&origin=*&apprefix=' +
    encodeURIComponent('Абайдың қара сөздері/') +
    '&aplimit=60&format=json';
  const listData = await (await fetch(listUrl)).json();
  let titles = (listData?.query?.allpages || []).map((p) => p.title);

  if (titles.length < 15) {
    const catUrl =
      'https://kk.wikibooks.org/w/api.php?action=query&list=categorymembers&origin=*&cmtitle=' +
      encodeURIComponent('Санат:Абайдың қара сөздері') +
      '&cmlimit=60&format=json';
    const catData = await (await fetch(catUrl)).json();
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

  titles = titles.filter((t) => ordinalRank(t) <= 45).sort((a, b) => ordinalRank(a) - ordinalRank(b));
  const pageContents = await fetchMediaWikiContentsCors('https://kk.wikibooks.org/w/api.php', titles);

  const chapters = [];
  for (const title of titles) {
    const raw = pageContents.get(title) || '';
    const paragraphs = raw
      .split(/\n{2,}|\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 2 && !/^←|^→|^\||^!|^\*/.test(line));
    if (paragraphs.length === 0) continue;
    const cleanShort = title.includes('/') ? title.split('/').pop().trim() : title;
    chapters.push({ number: `${ordinalRank(title)}-қара сөз`, title: cleanShort, paragraphs });
  }

  const wordCount = chapters.reduce((s, c) => s + c.paragraphs.join(' ').split(/\s+/).length, 0);
  return {
    id: 'online-kk-abai-qara-soz',
    title: 'Абайдың қара сөздері',
    subtitle: 'Толық нұсқа • Уикикітап',
    author: 'Абай Құнанбайұлы',
    year: 1898,
    genre: 'Kazakh Classics',
    language: 'kk',
    wordCount,
    chapters,
  };
}

async function fetchRuWikisourceClient(pageTitle) {
  const subUrl =
    'https://ru.wikisource.org/w/api.php?action=query&list=allpages&origin=*&apprefix=' +
    encodeURIComponent(pageTitle + '/') +
    '&aplimit=100&format=json';
  const subData = await (await fetch(subUrl)).json();
  const subTitles = (subData?.query?.allpages || [])
    .map((p) => p.title)
    .filter((t) => !/\/ДО$|\/Примечания|\/Комментарии|\/19\d\d|\/18\d\d|\(СО\)|\/Варианты/i.test(t));

  const targetTitles = subTitles.length > 0 ? subTitles : [pageTitle];
  const order = (str) => {
    const tail = str.split('/').pop() || str;
    const d = tail.match(/\d+/);
    if (d) return Number(d[0]);
    const romans = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
    const rm = tail.match(/\b(XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/);
    return rm && romans[rm[1]] ? romans[rm[1]] : 500;
  };
  targetTitles.sort((a, b) => order(a) - order(b));

  const pageMap = await fetchMediaWikiContentsCors('https://ru.wikisource.org/w/api.php', targetTitles);
  const chapters = [];
  for (const tTitle of targetTitles) {
    const raw = pageMap.get(tTitle) || '';
    const paragraphs = raw
      .split(/\n+/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 2 && !/^Примечания$|^\||^!|^\*/i.test(l));
    if (paragraphs.length < 2) continue;
    const cleanName = tTitle.includes('/') ? tTitle.split('/').pop().trim() : tTitle;
    chapters.push({ number: `Глава ${chapters.length + 1}`, title: cleanName, paragraphs });
  }

  if (chapters.length === 0) {
    const mainMap = await fetchMediaWikiContentsCors('https://ru.wikisource.org/w/api.php', [pageTitle]);
    const raw = mainMap.get(pageTitle) || Array.from(mainMap.values())[0] || '';
    if (raw) chapters.push(...parsePlainNovelText(raw, pageTitle));
  }

  const wordCount = chapters.reduce((s, c) => s + c.paragraphs.join(' ').split(/\s+/).length, 0);
  const cleanTitle = pageTitle.replace(/\s*\([^)]+\)$/, '').trim();
  const authorMatch = pageTitle.match(/\(([^)]+)\)$/);

  return {
    id: `online-ruws-${encodeURIComponent(pageTitle)}`,
    title: cleanTitle,
    author: authorMatch ? authorMatch[1] : 'Русская классика',
    genre: 'World Classics',
    language: 'ru',
    wordCount,
    chapters,
  };
}

async function fetchGutenbergClient(id, hintTitle = '', hintAuthor = '', hintLang = 'en') {
  const targetUrl = `https://www.gutenberg.org/cache/epub/${encodeURIComponent(id)}/pg${encodeURIComponent(id)}.txt`;
  const relays = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
    targetUrl,
  ];

  let rawText = '';
  for (const url of relays) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const txt = await res.text();
        if (txt && txt.length > 500) {
          rawText = txt;
          break;
        }
      }
    } catch {
      // Try next relay
    }
  }
  if (!rawText) throw new Error('Could not download Gutenberg book text');

  const title = hintTitle || `Book #${id}`;
  const author = hintAuthor || 'Classic Author';
  const chapters = parsePlainNovelText(rawText, title);
  const wordCount = chapters.reduce((s, c) => s + c.paragraphs.join(' ').split(/\s+/).length, 0);

  return {
    id: `online-pg-${id}`,
    title,
    author,
    genre: 'World Classics',
    language: hintLang || 'en',
    wordCount,
    chapters,
  };
}

export async function fetchOnlineBookClient(source, id, hintTitle = '', hintAuthor = '', hintLang = '') {
  if (source === 'kk-abai-qara-soz') return fetchAbaiQaraSozClient();
  if (source === 'ru-wikisource') return fetchRuWikisourceClient(id);
  if (source === 'gutenberg') return fetchGutenbergClient(id, hintTitle, hintAuthor, hintLang);
  throw new Error('Unsupported source');
}

export async function searchOnlineArchiveClient(q, lang = 'all') {
  const results = [];
  const palettes = [
    { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' },
    { primary: '#16243b', secondary: '#0b1220', accent: '#7cc4e8', motif: 'compass' },
    { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'lantern' },
    { primary: '#4a2b18', secondary: '#261409', accent: '#ecc077', motif: 'keyhole' },
  ];

  if (lang !== 'kk') {
    try {
      let gUrl = `https://gutendex.com/books?search=${encodeURIComponent(q)}`;
      if (lang === 'ru' || lang === 'en') gUrl += `&languages=${encodeURIComponent(lang)}`;
      const gData = await (await fetch(gUrl)).json();
      for (const b of (gData.results || []).slice(0, 16)) {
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
    } catch {
      // ignore
    }
  }

  if (lang === 'ru' || (lang === 'all' && /[а-яё]/i.test(q))) {
    try {
      const wsUrl =
        'https://ru.wikisource.org/w/api.php?action=query&list=search&origin=*&srnamespace=0&srlimit=8&srsearch=' +
        encodeURIComponent(q) +
        '&format=json';
      const wsData = await (await fetch(wsUrl)).json();
      for (const hit of wsData?.query?.search || []) {
        if (hit.title.includes('/')) continue;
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
    } catch {
      // ignore
    }
  }

  return results;
}

async function translateOneClient(text, targetLang, sourceLang = 'auto') {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const key = `${targetLang}::${clean}`;
  if (clientTranslationCache.has(key)) return clientTranslationCache.get(key);

  let out = '';
  try {
    const sl = sourceLang && sourceLang !== 'auto' ? sourceLang : 'auto';
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}` +
      `&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        out = data[0].map((chunk) => chunk?.[0] || '').join('');
      }
    }
  } catch {
    // Fallback below
  }

  if (!out && clean.length <= 490) {
    try {
      const pair = `${sourceLang && sourceLang !== 'auto' ? sourceLang : 'en'}|${targetLang}`;
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(pair)}`
      );
      if (res.ok) {
        const mm = await res.json();
        if (mm?.responseData?.translatedText) out = mm.responseData.translatedText;
      }
    } catch {
      // ignore
    }
  }

  const final = out || clean;
  if (out) clientTranslationCache.set(key, final);
  return final;
}

export async function translateTextsClient(texts, targetLang, sourceLang = 'auto') {
  return Promise.all(texts.map((t) => translateOneClient(t, targetLang, sourceLang)));
}
