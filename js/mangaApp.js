import {
  MANGA_CATALOG,
  mt,
  mGenre,
  renderMangaCoverArt,
  renderMangaPanelPageHtml,
} from './mangaData.js';
import { PaperSoundEngine } from './sound.js';
import { translateTextsClient } from './clientBackend.js';

const PREFS_KEY = 'folio_prefs_v2';
const PROGRESS_KEY = 'folio_manga_progress_v1';
const MANGA_DB = 'folio_manga_uploads_db';
const MANGA_STORE = 'series';
const ANILIST_CACHE_KEY = 'folio_anilist_top50_v1';

const IS_STATIC_HOST =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'file:' ||
    /\.github\.io$/i.test(window.location.hostname));

function readPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrefs(patch) {
  try {
    const next = { ...readPrefs(), ...patch };
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function readAllProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getSeriesProgress(seriesId) {
  return readAllProgress()[seriesId] || null;
}

function saveSeriesProgress(seriesId, chapterIdx, pageIdx, markChapterRead = false) {
  try {
    const all = readAllProgress();
    const prev = all[seriesId] || { chapterIdx: 0, pageIdx: 0, readChapters: [] };
    const readSet = new Set(Array.isArray(prev.readChapters) ? prev.readChapters : []);
    if (markChapterRead) readSet.add(chapterIdx);
    all[seriesId] = {
      chapterIdx,
      pageIdx,
      readChapters: Array.from(readSet),
      updatedAt: Date.now(),
    };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // ignore quota
  }
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripHtmlTags(html = '') {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ============================================================================
// OPEN-LICENSE FULL-CHAPTER CATALOG (data/manga/open-catalog.json) + LOCAL user_manga/
// ============================================================================

async function fetchOpenCatalog() {
  try {
    const res = await fetch('./data/manga/open-catalog.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.series || []).map((s) => ({
      ...s,
      isOpenReadable: true,
      coverImage: s.coverUrl || s.coverImage || null,
      bannerImage: s.bannerUrl || s.coverUrl || null,
    }));
  } catch (err) {
    console.warn('Open manga catalog load skipped:', err.message);
    return [];
  }
}

async function fetchLocalFolderManga() {
  if (IS_STATIC_HOST) return [];
  try {
    const res = await fetch('/api/local-manga', { cache: 'no-cache' });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.series || []).map((s) => ({
      ...s,
      isLocalFolder: true,
      isUploaded: true,
      coverImage: s.coverUrl || null,
      bannerImage: s.coverUrl || null,
    }));
  } catch {
    return [];
  }
}

// ============================================================================
// ANILIST PUBLIC GRAPHQL API (25 Top Korean Manhwa + 25 Top Japanese Manga = 50!)
// ============================================================================

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const TOP50_QUERY = `
query {
  manhwa: Page(page: 1, perPage: 25) {
    media(type: MANGA, countryOfOrigin: KR, sort: POPULARITY_DESC, isAdult: false) {
      id
      countryOfOrigin
      status
      chapters
      averageScore
      genres
      description(asHtml: false)
      siteUrl
      title { english romaji native }
      coverImage { large color }
      bannerImage
      externalLinks { site url }
    }
  }
  manga: Page(page: 1, perPage: 25) {
    media(type: MANGA, countryOfOrigin: JP, sort: POPULARITY_DESC, isAdult: false) {
      id
      countryOfOrigin
      status
      chapters
      averageScore
      genres
      description(asHtml: false)
      siteUrl
      title { english romaji native }
      coverImage { large color }
      bannerImage
      externalLinks { site url }
    }
  }
}
`;

const SEARCH_QUERY = `
query ($search: String) {
  Page(page: 1, perPage: 30) {
    media(type: MANGA, search: $search, sort: POPULARITY_DESC, isAdult: false) {
      id
      countryOfOrigin
      status
      chapters
      averageScore
      genres
      description(asHtml: false)
      siteUrl
      title { english romaji native }
      coverImage { large color }
      bannerImage
      externalLinks { site url }
    }
  }
}
`;

function mapAniListMedia(m) {
  const isKr = m.countryOfOrigin === 'KR';
  const title = m.title?.english || m.title?.romaji || m.title?.native || 'Untitled';
  const nativeTitle =
    m.title?.native && m.title.native !== title
      ? `${m.title.romaji || ''}${m.title.romaji && m.title.native ? ' · ' : ''}${m.title.native}`
      : m.title?.romaji || '';

  return {
    id: `anilist-${m.id}`,
    isAniList: true,
    format: isKr ? 'manhwa' : 'manga',
    country: m.countryOfOrigin || 'JP',
    title,
    nativeTitle,
    author: isKr ? 'Korean Manhwa (Webtoon)' : 'Japanese Manga',
    genre: m.genres?.[0] || (isKr ? 'Action' : 'Adventure'),
    genres: m.genres || [],
    rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : null,
    status: m.status || 'RELEASING',
    totalPublishedChapters: m.chapters || null,
    synopsis: stripHtmlTags(m.description || ''),
    coverImage: m.coverImage?.large || null,
    bannerImage: m.bannerImage || null,
    accentColor: m.coverImage?.color || (isKr ? '#38bdf8' : '#f43f5e'),
    siteUrl: m.siteUrl || '',
    externalLinks: (m.externalLinks || []).slice(0, 5),
    chapters: [],
  };
}

async function fetchAniListTop50() {
  try {
    const cachedRaw = localStorage.getItem(ANILIST_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (Date.now() - cached.savedAt < 6 * 3600 * 1000 && cached.items?.length >= 40) {
        return cached.items;
      }
    }
  } catch {
    // ignore
  }

  const res = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: TOP50_QUERY }),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const data = await res.json();

  const kr = (data?.data?.manhwa?.media || []).map(mapAniListMedia);
  const jp = (data?.data?.manga?.media || []).map(mapAniListMedia);

  const interleaved = [];
  const maxLen = Math.max(kr.length, jp.length);
  for (let i = 0; i < maxLen; i++) {
    if (kr[i]) interleaved.push(kr[i]);
    if (jp[i]) interleaved.push(jp[i]);
  }

  try {
    localStorage.setItem(
      ANILIST_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), items: interleaved })
    );
  } catch {
    // ignore quota
  }

  return interleaved;
}

async function searchAniListLive(query) {
  const res = await fetch(ANILIST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: SEARCH_QUERY, variables: { search: query } }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data?.data?.Page?.media || []).map(mapAniListMedia);
}

// ============================================================================
// INDEXEDDB FOR USER-UPLOADED .CBZ / IMAGE CHAPTERS
// ============================================================================

function openMangaDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('No IndexedDB'));
    const req = indexedDB.open(MANGA_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(MANGA_STORE)) {
        req.result.createObjectStore(MANGA_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadUploadedManga() {
  try {
    const db = await openMangaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MANGA_STORE, 'readonly');
      const req = tx.objectStore(MANGA_STORE).getAll();
      req.onsuccess = () =>
        resolve((req.result || []).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function saveUploadedManga(series) {
  const db = await openMangaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MANGA_STORE, 'readwrite');
    tx.objectStore(MANGA_STORE).put({ ...series, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ============================================================================
// BROWSER-NATIVE .CBZ / .ZIP + MULTI-IMAGE PARSER
// ============================================================================

const naturalSort = (a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

async function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function extractCbzFromArrayBuffer(ab) {
  const view = new DataView(ab);
  const bytes = new Uint8Array(ab);

  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid CBZ/ZIP archive');

  const total = view.getUint16(eocd + 10, true);
  let cd = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');
  const entries = [];

  for (let n = 0; n < total; n++) {
    if (view.getUint32(cd, true) !== 0x02014b50) break;
    const comp = view.getUint16(cd + 10, true);
    const csz = view.getUint32(cd + 20, true);
    const nlen = view.getUint16(cd + 28, true);
    const elen = view.getUint16(cd + 30, true);
    const clen = view.getUint16(cd + 32, true);
    const lh = view.getUint32(cd + 42, true);
    const name = dec.decode(bytes.subarray(cd + 46, cd + 46 + nlen));
    cd += 46 + nlen + elen + clen;

    if (/\.(jpe?g|png|webp|gif)$/i.test(name) && !name.includes('__MACOSX')) {
      entries.push({ name, comp, csz, lh });
    }
  }

  entries.sort((a, b) => naturalSort(a.name, b.name));
  const pages = [];

  for (const e of entries) {
    const nlen = view.getUint16(e.lh + 26, true);
    const elen = view.getUint16(e.lh + 28, true);
    const start = e.lh + 30 + nlen + elen;
    const raw = bytes.subarray(start, start + e.csz);

    let imgBytes = raw;
    if (e.comp === 8 && typeof DecompressionStream !== 'undefined') {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      imgBytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    const mime = e.name.toLowerCase().endsWith('.png')
      ? 'image/png'
      : e.name.toLowerCase().endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    const dataUrl = await blobToDataUrl(new Blob([imgBytes], { type: mime }));
    pages.push({ imageUrl: dataUrl });
  }

  return pages;
}

async function extractCbzImages(file) {
  const ab = await file.arrayBuffer();
  return extractCbzFromArrayBuffer(ab);
}

async function parseSelectedComicFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];

  if (files.length === 1 && /\.(cbz|zip)$/i.test(files[0].name)) {
    return extractCbzImages(files[0]);
  }

  const images = files
    .filter((f) => /^image\//i.test(f.type) || /\.(jpe?g|png|webp|gif)$/i.test(f.name))
    .sort((a, b) => naturalSort(a.name, b.name));

  const pages = [];
  for (const img of images) {
    pages.push({ imageUrl: await blobToDataUrl(img) });
  }
  return pages;
}

// ============================================================================
// APP STATE & DOM
// ============================================================================

const prefs = readPrefs();
const sound = new PaperSoundEngine();
sound.setEnabled(prefs.soundEnabled !== false);

const localCbzCache = new Map();

const state = {
  lang: ['kk', 'ru', 'en'].includes(prefs.uiLang) ? prefs.uiLang : 'kk',
  filter: 'readable',
  search: '',
  openCatalog: [],
  localFolderManga: [],
  aniListTop50: [],
  aniListSearchResults: null,
  aniListLoading: true,
  uploadedSeriesMap: new Map(),
  activeDetailSeries: null,
  activeSeries: null,
  activeChapterIdx: 0,
  mode: 'page3d',
  direction: 'ltr',
  pageIdx: 0,
  isAnimating3d: false,
  pendingPages: [],
};

const els = {
  catalogView: document.getElementById('manga-catalog-view'),
  readerView: document.getElementById('manga-reader-view'),
  searchInput: document.getElementById('manga-search'),
  heroPoster: document.getElementById('m-hero-poster'),
  heroReadBtn: document.getElementById('m-hero-read-btn'),
  grid: document.getElementById('manga-grid'),
  empty: document.getElementById('manga-empty'),

  // Reader chrome
  backBtn: document.getElementById('m-back-btn'),
  readerTitle: document.getElementById('m-reader-title'),
  chapterSelect: document.getElementById('m-chapter-select'),
  chaptersDrawerBtn: document.getElementById('m-chapters-drawer-btn'),
  drawerBackdrop: document.getElementById('m-drawer-backdrop'),
  closeDrawerBtn: document.getElementById('m-close-drawer-btn'),
  drawerSeriesName: document.getElementById('m-drawer-series-name'),
  drawerList: document.getElementById('m-drawer-list'),
  modeWebtoonBtn: document.getElementById('mode-webtoon-btn'),
  modePage3dBtn: document.getElementById('mode-page3d-btn'),
  dirToggleBtn: document.getElementById('dir-toggle-btn'),

  // Stages
  webtoonStage: document.getElementById('webtoon-stage'),
  webtoonStrip: document.getElementById('webtoon-strip'),
  wtPrevCh: document.getElementById('wt-prev-ch'),
  wtNextCh: document.getElementById('wt-next-ch'),

  page3dStage: document.getElementById('page3d-stage'),
  m3dBase: document.getElementById('m3d-base-page'),
  m3dLeaf: document.getElementById('m3d-turning-leaf'),
  m3dLeftBtn: document.getElementById('m3d-left-btn'),
  m3dRightBtn: document.getElementById('m3d-right-btn'),
  m3dTapLeft: document.getElementById('m3d-tap-left'),
  m3dTapCenter: document.getElementById('m3d-tap-center'),
  m3dTapRight: document.getElementById('m3d-tap-right'),

  // Footer
  pageCounter: document.getElementById('m-page-counter'),
  pageScrubber: document.getElementById('m-page-scrubber'),
  progressPct: document.getElementById('m-progress-pct'),
  mobLeft: document.getElementById('m-mob-left'),
  mobRight: document.getElementById('m-mob-right'),

  // Upload modal
  openModalBtn: document.getElementById('open-cbz-modal-btn'),
  modalBackdrop: document.getElementById('cbz-modal-backdrop'),
  closeModalBtn: document.getElementById('close-cbz-modal'),
  cancelModalBtn: document.getElementById('cancel-cbz-modal'),
  uploadForm: document.getElementById('cbz-upload-form'),
  cbzTitle: document.getElementById('cbz-title'),
  cbzAuthor: document.getElementById('cbz-author'),
  cbzFormat: document.getElementById('cbz-format'),
  cbzFiles: document.getElementById('cbz-files'),
  cbzStatus: document.getElementById('cbz-status'),

  // Detail modal (Book-Style Chapter Sheet)
  detailBackdrop: document.getElementById('series-detail-backdrop'),
  closeDetailBtn: document.getElementById('close-detail-modal'),
  detailBanner: document.getElementById('detail-banner'),
  detailCover: document.getElementById('detail-cover'),
  detailBadges: document.getElementById('detail-badges'),
  detailTitle: document.getElementById('detail-title'),
  detailNative: document.getElementById('detail-native'),
  detailGenres: document.getElementById('detail-genres'),
  detailCtaRow: document.getElementById('detail-cta-row'),
  detailReadCta: document.getElementById('detail-read-cta'),
  detailDesc: document.getElementById('detail-desc'),
  detailTranslateBtn: document.getElementById('detail-translate-btn'),
  detailChaptersHeading: document.getElementById('detail-chapters-heading'),
  detailAddChapterWrap: document.getElementById('detail-add-chapter-wrap'),
  detailChapterFile: document.getElementById('detail-chapter-file'),
  detailChaptersList: document.getElementById('detail-chapters-list'),
  detailLinksWrap: document.getElementById('detail-links-wrap'),
  detailLinks: document.getElementById('detail-links'),

  toast: document.getElementById('m-toast'),
};

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function pickLocalized(val, fallback = '') {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  return val[state.lang] || val.kk || val.ru || val.en || fallback;
}

function locSeries(s) {
  const tr = s.translations?.[state.lang] || s.translations?.kk || s.translations?.en;
  return {
    ...s,
    title: tr?.title || pickLocalized(s.title, 'Untitled'),
    author: tr?.author || pickLocalized(s.author, 'Studio'),
    synopsis: tr?.synopsis || pickLocalized(s.synopsis, ''),
    genreLabel: typeof s.genre === 'object' ? pickLocalized(s.genre) : mGenre(state.lang, s.genre || 'Personal'),
  };
}

function getChapterTitle(ch, idx) {
  const chWord = mt(state.lang, 'chapterLabel');
  if (!ch) return `${chWord} ${idx + 1}`;
  if (typeof ch.title === 'object') {
    return pickLocalized(ch.title, `${chWord} ${ch.number || idx + 1}`);
  }
  return ch.title || `${chWord} ${ch.number || idx + 1}`;
}

function getChapterPages(ch) {
  if (!ch) return [];
  const rawList =
    ch.pagesByLang?.[state.lang] ||
    ch.pagesByLang?.ru ||
    ch.pagesByLang?.en ||
    ch.pages ||
    [];
  return rawList.map((p) => (typeof p === 'string' ? { imageUrl: p } : p));
}

function isSeriesReadable(s) {
  return Boolean(s.chapters && s.chapters.length > 0);
}

function mergeAttachedChapters(series) {
  const saved = state.uploadedSeriesMap.get(series.id);
  if (!saved || !saved.chapters?.length) return series;
  return {
    ...series,
    hasUserChapters: true,
    chapters: saved.chapters,
  };
}

function getAllCatalogSeries() {
  if (state.aniListSearchResults) {
    return state.aniListSearchResults.map(mergeAttachedChapters);
  }
  const seen = new Set();
  const list = [];

  // 1. Local user_manga/ folder series (auto-detected on localhost!)
  for (const loc of state.localFolderManga) {
    if (!seen.has(loc.id)) {
      seen.add(loc.id);
      list.push(loc);
    }
  }

  // 2. Standalone browser-uploaded .CBZ series
  for (const saved of state.uploadedSeriesMap.values()) {
    if (!saved.isAniList && !seen.has(saved.id)) {
      seen.add(saved.id);
      list.push(saved);
    }
  }

  // 3. Verified Open-License & Public Domain Full-Chapter Comics & Manga (66 chapters, 689 pages!)
  for (const open of state.openCatalog) {
    if (!seen.has(open.id)) {
      seen.add(open.id);
      list.push(open);
    }
  }

  // 4. 6 Original Illustrated Trilingual Series
  for (const orig of MANGA_CATALOG) {
    if (!seen.has(orig.id)) {
      seen.add(orig.id);
      list.push({ ...orig, isOriginal: true });
    }
  }

  // 5. AniList Top 50 Popular Manga & Manhwa
  for (const ani of state.aniListTop50) {
    if (!seen.has(ani.id)) {
      seen.add(ani.id);
      list.push(mergeAttachedChapters(ani));
    }
  }

  return list;
}

// ============================================================================
// UI TRANSLATION & CATALOG RENDERING
// ============================================================================

function applyLanguage() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-mi18n]').forEach((el) => {
    el.textContent = mt(state.lang, el.dataset.mi18n);
  });
  els.searchInput.placeholder = mt(state.lang, 'searchPlaceholder');
  document.querySelectorAll('[data-mlang]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mlang === state.lang);
  });
  updateDirButtonLabel();
}

function updateDirButtonLabel() {
  els.dirToggleBtn.textContent = mt(state.lang, state.direction === 'rtl' ? 'dirRtl' : 'dirLtr');
}

function renderHero() {
  const heroSource = state.openCatalog[0] || MANGA_CATALOG[0];
  const feat = locSeries(heroSource);
  const badgeText = heroSource.isOpenReadable
    ? `${heroSource.chapters.length} ${mt(state.lang, 'episodesShort').toUpperCase()}`
    : 'MANHWA';

  els.heroPoster.innerHTML = `
    <div class="m-hero-card-3d" title="${escapeHtml(feat.title)}">
      ${renderMangaCoverArt(feat)}
      <div class="manga-poster-grad"></div>
      <span class="manga-format-badge ${heroSource.isOpenReadable ? 'badge-open' : 'badge-manhwa'}">${escapeHtml(badgeText)}</span>
    </div>
  `;

  const openHero = () => {
    const prog = getSeriesProgress(heroSource.id);
    openSeriesReader(heroSource.id, prog?.chapterIdx || 0, prog?.pageIdx || 0);
  };
  els.heroReadBtn.onclick = openHero;
  els.heroPoster.querySelector('.m-hero-card-3d').onclick = openHero;
}

function renderCatalog() {
  if (state.aniListLoading && state.aniListTop50.length === 0 && state.filter === 'anilist') {
    els.grid.innerHTML = `<div class="m-empty" style="grid-column:1/-1;">${escapeHtml(mt(state.lang, 'loadingCatalog'))}</div>`;
    return;
  }

  const q = state.search.trim().toLowerCase();
  const list = getAllCatalogSeries()
    .filter((s) => {
      if (state.filter === 'readable' && !isSeriesReadable(s)) return false;
      if (state.filter === 'manhwa' && s.format !== 'manhwa') return false;
      if (state.filter === 'manga' && s.format !== 'manga') return false;
      if (state.filter === 'anilist' && !s.isAniList) return false;
      if (state.filter === 'uploaded' && !s.isUploaded && !s.hasUserChapters && !s.isLocalFolder) return false;
      if (!q || state.aniListSearchResults) return true;
      const loc = locSeries(s);
      return `${loc.title} ${s.nativeTitle || ''} ${loc.author} ${loc.synopsis} ${(s.genres || []).join(' ')} ${loc.genreLabel || ''}`
        .toLowerCase()
        .includes(q);
    })
    .map(locSeries);

  if (list.length === 0) {
    els.grid.innerHTML = '';
    els.empty.classList.remove('hidden');
    return;
  }

  els.empty.classList.add('hidden');
  const chWord = mt(state.lang, 'episodesShort');
  const readWord = mt(state.lang, 'readNow');
  const continueWord = mt(state.lang, 'continueRead');
  const detailsWord = mt(state.lang, 'detailOpenSeries');

  els.grid.innerHTML = list
    .map((s) => {
      const prog = getSeriesProgress(s.id);
      const readable = isSeriesReadable(s);

      let badgeCls = s.format === 'manga' ? 'badge-manga' : 'badge-manhwa';
      let badgeTxt = s.format === 'manga' ? 'MANGA · JP' : 'MANHWA · KR';

      if (s.isLocalFolder) {
        badgeCls = 'badge-local';
        badgeTxt = 'USER_MANGA';
      } else if (s.isOpenReadable) {
        badgeCls = 'badge-open';
        badgeTxt = `${s.chapters.length} ${chWord.toUpperCase()} · ${s.format === 'manga' ? 'RTL' : 'COLOR'}`;
      } else if (s.isOriginal) {
        badgeTxt = s.format === 'manga' ? 'ORIGINAL · MANGA' : 'ORIGINAL · MANHWA';
      }

      let footLeft = '';
      let footCta = `${readWord} →`;

      if (readable) {
        const totalPages = s.chapters.reduce((sum, c) => sum + getChapterPages(c).length, 0);
        footLeft =
          totalPages > 0
            ? `${s.chapters.length} ${chWord} • ${totalPages} ${mt(state.lang, 'pagesShort')}`
            : `${s.chapters.length} ${chWord}`;
        footCta = prog ? `${continueWord} →` : `${readWord} →`;
      } else {
        const pubCh = s.totalPublishedChapters
          ? `${s.totalPublishedChapters} ${chWord}`
          : mt(state.lang, s.status === 'FINISHED' ? 'statusFinished' : 'statusReleasing');
        footLeft = pubCh;
        footCta = `${detailsWord} →`;
      }

      const progressBadge =
        prog && readable
          ? `<span class="manga-progress-badge">${escapeHtml(mt(state.lang, 'progressBadge', { ch: prog.chapterIdx + 1 }))}</span>`
          : '';

      return `
        <article class="manga-card" data-card-id="${escapeHtml(s.id)}" tabindex="0" role="button">
          <div class="manga-poster-wrap">
            ${renderMangaCoverArt(s)}
            <div class="manga-poster-grad"></div>
            <span class="manga-format-badge ${badgeCls}">${escapeHtml(badgeTxt)}</span>
            ${s.rating && s.rating !== 'LOCAL' ? `<span class="manga-rating-badge">★ ${escapeHtml(s.rating)}</span>` : ''}
            ${progressBadge}
          </div>
          <div class="manga-card-body">
            <span class="manga-card-genre">${escapeHtml(s.genreLabel)}</span>
            <h3 class="manga-card-title">${escapeHtml(s.title)}</h3>
            <p class="manga-card-author">${escapeHtml(s.author)}</p>
            <p class="manga-card-synopsis">${escapeHtml(s.synopsis)}</p>
            <div class="manga-card-foot">
              <span>${escapeHtml(footLeft)}</span>
              <span class="manga-card-cta">${escapeHtml(footCta)}</span>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  els.grid.querySelectorAll('.manga-card').forEach((card) => {
    const id = card.dataset.cardId;
    const handleOpen = () => {
      const series = getAllCatalogSeries().find((x) => x.id === id);
      if (!series) return;
      openSeriesDetail(series);
    };
    card.addEventListener('click', handleOpen);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleOpen();
      }
    });
  });
}

// ============================================================================
// BOOK-STYLE SERIES SHEET & CHAPTERS MODAL (Works for ALL Series!)
// ============================================================================

function openSeriesDetail(series) {
  const merged = mergeAttachedChapters(series);
  const loc = locSeries(merged);
  state.activeDetailSeries = merged;

  const bannerSrc = merged.bannerImage || merged.bannerUrl || merged.coverImage || merged.coverUrl || '';
  const coverSrc = merged.coverImage || merged.coverUrl || '';

  els.detailBanner.style.backgroundImage = bannerSrc ? `url("${bannerSrc}")` : 'none';
  els.detailCover.referrerPolicy = 'no-referrer';
  if (coverSrc) {
    els.detailCover.src = coverSrc;
    els.detailCover.classList.remove('hidden');
  } else {
    els.detailCover.src = '';
    els.detailCover.classList.add('hidden');
  }
  els.detailCover.alt = loc.title;

  const statusText =
    typeof merged.status === 'object'
      ? pickLocalized(merged.status)
      : mt(state.lang, merged.status === 'FINISHED' ? 'statusFinished' : 'statusReleasing');

  const formatPill = merged.isOpenReadable
    ? merged.license || 'OPEN LICENSE'
    : merged.isLocalFolder
      ? 'USER_MANGA'
      : merged.format === 'manga'
        ? 'MANGA · JP'
        : 'MANHWA · KR';

  els.detailBadges.innerHTML = `
    <span class="m-badge-inline">${escapeHtml(formatPill)}</span>
    <span class="m-badge-inline">${escapeHtml(statusText)}</span>
    ${merged.rating && merged.rating !== 'LOCAL' ? `<span class="m-badge-inline m-badge-score">★ ${escapeHtml(merged.rating)}</span>` : ''}
  `;

  els.detailTitle.textContent = loc.title;
  els.detailNative.textContent = merged.nativeTitle || loc.author || '';

  const genreList =
    Array.isArray(merged.genres) && merged.genres.length > 0
      ? merged.genres.slice(0, 5)
      : String(loc.genreLabel || '')
          .split(/[·/]/)
          .map((g) => g.trim())
          .filter(Boolean);
  els.detailGenres.innerHTML = genreList
    .map((g) => `<span class="m-genre-chip">${escapeHtml(g)}</span>`)
    .join('');

  // Prominent Start / Resume Reading button when chapters exist!
  const readable = isSeriesReadable(merged);
  if (readable) {
    const prog = getSeriesProgress(merged.id);
    els.detailCtaRow.classList.remove('hidden');
    if (prog && prog.chapterIdx < merged.chapters.length) {
      els.detailReadCta.textContent = mt(state.lang, 'resumeReadingCh', {
        ch: prog.chapterIdx + 1,
        page: (prog.pageIdx || 0) + 1,
      });
      els.detailReadCta.onclick = () => {
        closeSeriesDetail();
        openSeriesReader(merged.id, prog.chapterIdx, prog.pageIdx || 0);
      };
    } else {
      els.detailReadCta.textContent = mt(state.lang, 'startReadingCh');
      els.detailReadCta.onclick = () => {
        closeSeriesDetail();
        openSeriesReader(merged.id, 0, 0);
      };
    }
  } else {
    els.detailCtaRow.classList.add('hidden');
  }

  els.detailDesc.textContent = loc.synopsis || '—';
  // Show translate button for AniList English synopses when viewing in KK or RU
  els.detailTranslateBtn.classList.toggle(
    'hidden',
    !merged.isAniList || state.lang === 'en' || !merged.synopsis
  );

  // Heading & "+ Add chapter" button visibility
  els.detailChaptersHeading.textContent = readable
    ? `${mt(state.lang, 'chaptersDrawerTitle')} (${merged.chapters.length})`
    : mt(state.lang, 'detailChaptersTitle');
  els.detailAddChapterWrap.classList.toggle('hidden', Boolean(merged.isOpenReadable || merged.isOriginal || merged.isLocalFolder));

  renderDetailChaptersList(merged);

  // Official external links (for AniList entries)
  const links = [];
  if (merged.siteUrl) links.push({ site: 'AniList', url: merged.siteUrl });
  for (const l of merged.externalLinks || []) {
    if (l.url && !links.some((x) => x.url === l.url)) links.push(l);
  }
  if (links.length > 0) {
    els.detailLinksWrap.classList.remove('hidden');
    els.detailLinks.innerHTML = links
      .slice(0, 6)
      .map(
        (l) =>
          `<a class="m-ext-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.site)} ↗</a>`
      )
      .join('');
  } else {
    els.detailLinksWrap.classList.add('hidden');
  }

  els.detailBackdrop.classList.remove('hidden');
}

function renderDetailChaptersList(series) {
  const chs = series.chapters || [];
  if (chs.length === 0) {
    els.detailChaptersList.innerHTML = `<div class="m-detail-empty-ch">${escapeHtml(mt(state.lang, 'detailNoChapters'))}</div>`;
    return;
  }

  const prog = getSeriesProgress(series.id);
  const readSet = new Set(prog?.readChapters || []);
  const pWord = mt(state.lang, 'pagesShort');
  const readCta = mt(state.lang, 'detailReadChapter');
  const readDone = mt(state.lang, 'readDoneMark');

  els.detailChaptersList.innerHTML = chs
    .map((ch, idx) => {
      const chTitle = getChapterTitle(ch, idx);
      const pageCount = getChapterPages(ch).length;
      const pageLabel = pageCount > 0 ? ` · ${pageCount} ${pWord}` : ch.cbzUrl ? ' · CBZ' : '';
      const isRead = readSet.has(idx);
      return `
      <button type="button" class="m-chapter-row ${isRead ? 'is-read' : ''}" data-read-ch-idx="${idx}">
        <span>
          <strong>${escapeHtml(chTitle)}</strong><span style="opacity:.7;font-size:.78rem;">${escapeHtml(pageLabel)}</span>
          ${isRead ? `<span class="m-read-check">✓ ${escapeHtml(readDone)}</span>` : ''}
        </span>
        <span class="manga-card-cta">${escapeHtml(readCta)}</span>
      </button>
    `;
    })
    .join('');

  els.detailChaptersList.querySelectorAll('[data-read-ch-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.readChIdx);
      closeSeriesDetail();
      openSeriesReader(series.id, idx, 0);
    });
  });
}

function closeSeriesDetail() {
  els.detailBackdrop.classList.add('hidden');
  state.activeDetailSeries = null;
}

// ============================================================================
// BOOK-STYLE MANGA & MANHWA READER (3D PAGE FLIP + WEBTOON + CHAPTERS DRAWER)
// ============================================================================

function renderPageMarkup(series, pageObj, isWebtoon = false) {
  if (pageObj?.imageUrl) {
    return `<img class="uploaded-comic-img" src="${pageObj.imageUrl}" alt="Manga page" referrerpolicy="no-referrer" ${isWebtoon ? 'loading="lazy"' : ''} />`;
  }
  return renderMangaPanelPageHtml(series, pageObj, state.lang);
}

async function resolveChapterPages(ch) {
  if (!ch) return [];
  const direct = getChapterPages(ch);
  if (direct.length > 0) return direct;

  // Lazy-extract local user_manga/*.cbz chapter on demand!
  if (ch.cbzUrl) {
    if (localCbzCache.has(ch.cbzUrl)) {
      return localCbzCache.get(ch.cbzUrl);
    }
    showToast(mt(state.lang, 'loadingChapter'));
    const res = await fetch(ch.cbzUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ab = await res.arrayBuffer();
    const extracted = await extractCbzFromArrayBuffer(ab);
    localCbzCache.set(ch.cbzUrl, extracted);
    ch.pages = extracted;
    return extracted;
  }
  return [];
}

async function openSeriesReader(seriesId, chapterIdx = 0, startPageIdx = 0) {
  const raw =
    state.uploadedSeriesMap.get(seriesId) ||
    getAllCatalogSeries().find((s) => s.id === seriesId);
  if (!raw || !raw.chapters?.length) return;

  state.activeSeries = raw;
  state.activeChapterIdx = Math.max(0, Math.min(chapterIdx, raw.chapters.length - 1));
  state.pageIdx = Math.max(0, startPageIdx || 0);
  // Default to tactile 3D book page-flip for book-like comics/manga, Webtoon for Pepper&Carrot/vertical manhwa
  state.mode = raw.defaultMode || (raw.format === 'manga' ? 'page3d' : 'webtoon');
  state.direction = raw.readingDirection || (raw.format === 'manga' ? 'rtl' : 'ltr');

  els.catalogView.classList.add('hidden');
  els.readerView.classList.remove('hidden');
  els.readerView.classList.remove('hud-hidden');

  populateChapterSelect();
  renderChaptersDrawer();
  await setReaderMode(state.mode);
}

function closeReader() {
  closeChaptersDrawer();
  els.readerView.classList.add('hidden');
  els.catalogView.classList.remove('hidden');
  state.activeSeries = null;
  renderHero();
  renderCatalog();
}

function populateChapterSelect() {
  const s = locSeries(state.activeSeries);
  els.readerTitle.textContent = s.title;
  els.drawerSeriesName.textContent = s.title;

  els.chapterSelect.innerHTML = s.chapters
    .map((ch, idx) => `<option value="${idx}">${escapeHtml(getChapterTitle(ch, idx))}</option>`)
    .join('');
  els.chapterSelect.value = String(state.activeChapterIdx);
}

function renderChaptersDrawer() {
  if (!state.activeSeries) return;
  const prog = getSeriesProgress(state.activeSeries.id);
  const readSet = new Set(prog?.readChapters || []);
  const pWord = mt(state.lang, 'pagesShort');

  els.drawerList.innerHTML = state.activeSeries.chapters
    .map((ch, idx) => {
      const title = getChapterTitle(ch, idx);
      const count = getChapterPages(ch).length;
      const active = idx === state.activeChapterIdx;
      const isRead = readSet.has(idx);
      return `
        <button type="button" class="m-drawer-item ${active ? 'active' : ''} ${isRead ? 'is-read' : ''}" data-drawer-ch="${idx}">
          <span>${escapeHtml(title)}</span>
          <span class="m-drawer-item-meta">${isRead ? '✓ ' : ''}${count > 0 ? `${count} ${pWord}` : ''}</span>
        </button>
      `;
    })
    .join('');

  els.drawerList.querySelectorAll('[data-drawer-ch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.activeChapterIdx = Number(btn.dataset.drawerCh);
      state.pageIdx = 0;
      closeChaptersDrawer();
      await renderActiveChapter();
    });
  });
}

function openChaptersDrawer() {
  renderChaptersDrawer();
  els.drawerBackdrop.classList.remove('hidden');
}

function closeChaptersDrawer() {
  els.drawerBackdrop.classList.add('hidden');
}

function getCurrentChapter() {
  return state.activeSeries?.chapters?.[state.activeChapterIdx] || null;
}

async function setReaderMode(mode) {
  state.mode = mode;
  els.modeWebtoonBtn.classList.toggle('active', mode === 'webtoon');
  els.modePage3dBtn.classList.toggle('active', mode === 'page3d');
  els.dirToggleBtn.classList.toggle('hidden', mode !== 'page3d');
  updateDirButtonLabel();

  els.webtoonStage.classList.toggle('hidden', mode !== 'webtoon');
  els.page3dStage.classList.toggle('hidden', mode !== 'page3d');

  await renderActiveChapter();
}

function preloadAdjacentPages(pages, idx) {
  for (const offset of [1, 2, -1]) {
    const p = pages[idx + offset];
    if (p?.imageUrl) {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = p.imageUrl;
    }
  }
}

async function renderActiveChapter() {
  const ch = getCurrentChapter();
  if (!ch || !state.activeSeries) return;

  els.chapterSelect.value = String(state.activeChapterIdx);
  let pages = [];
  try {
    pages = await resolveChapterPages(ch);
  } catch (err) {
    console.error('Chapter load error:', err);
    showToast('Failed to load chapter');
    return;
  }
  if (!pages.length) return;

  const total = pages.length;
  state.pageIdx = Math.max(0, Math.min(state.pageIdx, total - 1));
  els.pageScrubber.max = String(Math.max(0, total - 1));

  saveSeriesProgress(
    state.activeSeries.id,
    state.activeChapterIdx,
    state.pageIdx,
    state.pageIdx >= total - 1 || state.mode === 'webtoon'
  );

  if (state.mode === 'webtoon') {
    els.webtoonStrip.innerHTML = pages
      .map((pg) => renderPageMarkup(state.activeSeries, pg, true))
      .join('');
    els.webtoonStage.scrollTop = 0;
    els.wtPrevCh.disabled = state.activeChapterIdx <= 0;
    els.wtNextCh.disabled = state.activeChapterIdx >= state.activeSeries.chapters.length - 1;
    updateFooterProgress(0, total);
  } else {
    els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, pages[state.pageIdx], false);
    preloadAdjacentPages(pages, state.pageIdx);
    update3dNavState(pages);
  }
  renderChaptersDrawer();
}

function updateFooterProgress(idx, total) {
  const safeTotal = Math.max(1, total);
  const pct = Math.round(((idx + 1) / safeTotal) * 100);
  els.pageCounter.textContent = `${mt(state.lang, 'pageLabel')} ${idx + 1} / ${safeTotal}`;
  els.progressPct.textContent = `${pct}%`;
  els.pageScrubber.value = String(idx);
}

function update3dNavState(pagesOverride = null) {
  const ch = getCurrentChapter();
  if (!ch || !state.activeSeries) return;
  const pages = pagesOverride || getChapterPages(ch);
  const total = pages.length;
  updateFooterProgress(state.pageIdx, total);

  const canNext =
    state.pageIdx < total - 1 || state.activeChapterIdx < state.activeSeries.chapters.length - 1;
  const canPrev = state.pageIdx > 0 || state.activeChapterIdx > 0;
  const leftEnabled = state.direction === 'rtl' ? canNext : canPrev;
  const rightEnabled = state.direction === 'rtl' ? canPrev : canNext;

  els.m3dLeftBtn.disabled = !leftEnabled;
  els.m3dRightBtn.disabled = !rightEnabled;
  els.mobLeft.disabled = !leftEnabled;
  els.mobRight.disabled = !rightEnabled;
}

async function flip3dPage(delta) {
  const ch = getCurrentChapter();
  if (!ch || !state.activeSeries || state.isAnimating3d) return;
  const pages = getChapterPages(ch);
  const nextIdx = state.pageIdx + delta;

  // Seamless Book-Style chapter transition when flipping past end/start of chapter!
  if (nextIdx >= pages.length) {
    if (state.activeChapterIdx < state.activeSeries.chapters.length - 1) {
      saveSeriesProgress(state.activeSeries.id, state.activeChapterIdx, pages.length - 1, true);
      state.activeChapterIdx++;
      state.pageIdx = 0;
      sound.playTurn('forward', 0.9);
      await renderActiveChapter();
      showToast(
        mt(state.lang, 'nextChToast', {
          title: getChapterTitle(getCurrentChapter(), state.activeChapterIdx),
        })
      );
    }
    return;
  }

  if (nextIdx < 0) {
    if (state.activeChapterIdx > 0) {
      state.activeChapterIdx--;
      const prevPages = await resolveChapterPages(getCurrentChapter());
      state.pageIdx = Math.max(0, prevPages.length - 1);
      sound.playTurn('reverse', 0.9);
      await renderActiveChapter();
      showToast(
        mt(state.lang, 'prevChToast', {
          title: getChapterTitle(getCurrentChapter(), state.activeChapterIdx),
        })
      );
    }
    return;
  }

  state.isAnimating3d = true;
  const isAdvancing = delta > 0;
  const isRtl = state.direction === 'rtl';

  const hingeSide = isRtl ? 'right center' : 'left center';
  const openAngle = isRtl ? 112 : -112;

  sound.playTurn(isAdvancing ? 'forward' : 'reverse', 0.85);

  const leaf = els.m3dLeaf;
  leaf.style.transformOrigin = hingeSide;
  leaf.classList.remove('hidden');

  if (isAdvancing) {
    leaf.innerHTML = renderPageMarkup(state.activeSeries, pages[state.pageIdx], false);
    els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, pages[nextIdx], false);
  } else {
    leaf.innerHTML = renderPageMarkup(state.activeSeries, pages[nextIdx], false);
  }

  const startTime = performance.now();
  const duration = 420;

  const step = (now) => {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const progress = isAdvancing ? eased : 1 - eased;
    const angle = openAngle * progress;
    const fade = progress > 0.78 ? Math.max(0, 1 - (progress - 0.78) / 0.22) : 1;

    leaf.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
    leaf.style.opacity = fade.toFixed(3);

    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      state.pageIdx = nextIdx;
      leaf.classList.add('hidden');
      leaf.style.transform = '';
      leaf.style.opacity = '1';
      els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, pages[state.pageIdx], false);
      state.isAnimating3d = false;
      saveSeriesProgress(
        state.activeSeries.id,
        state.activeChapterIdx,
        state.pageIdx,
        state.pageIdx >= pages.length - 1
      );
      preloadAdjacentPages(pages, state.pageIdx);
      update3dNavState(pages);
    }
  };

  requestAnimationFrame(step);
}

function handleSideAction(side) {
  if (state.mode !== 'page3d') return;
  if (state.direction === 'rtl') {
    flip3dPage(side === 'left' ? 1 : -1);
  } else {
    flip3dPage(side === 'right' ? 1 : -1);
  }
}

// ============================================================================
// EVENTS
// ============================================================================

function bindEvents() {
  document.querySelectorAll('[data-mlang]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.lang = btn.dataset.mlang;
      savePrefs({ uiLang: state.lang, bookLang: state.lang });
      applyLanguage();
      renderHero();
      renderCatalog();
      if (state.activeSeries) {
        populateChapterSelect();
        await renderActiveChapter();
      }
      if (state.activeDetailSeries) {
        openSeriesDetail(state.activeDetailSeries);
      }
      showToast(mt(state.lang, 'toastLang'));
    });
  });

  // Search (instant filter across local/open series + live AniList search)
  let searchDebounce = null;
  els.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    if (!state.search.trim()) {
      state.aniListSearchResults = null;
      renderCatalog();
      return;
    }
    renderCatalog();
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(async () => {
      const q = state.search.trim();
      if (q.length < 3) return;
      // Only switch to AniList live search if user isn't purely finding a local/open title
      const localMatches = getAllCatalogSeries().filter((s) => {
        const loc = locSeries(s);
        return isSeriesReadable(s) && `${loc.title} ${loc.author}`.toLowerCase().includes(q.toLowerCase());
      });
      if (localMatches.length > 0 && state.filter === 'readable') return;
      try {
        const hits = await searchAniListLive(q);
        if (state.search.trim() === q && hits.length > 0) {
          state.aniListSearchResults = hits;
          renderCatalog();
        }
      } catch {
        // Keep local filter results
      }
    }, 550);
  });

  document.querySelectorAll('[data-mfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mfilter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.mfilter;
      state.aniListSearchResults = null;
      renderCatalog();
    });
  });

  // Detail modal events
  els.closeDetailBtn.addEventListener('click', closeSeriesDetail);
  els.detailBackdrop.addEventListener('click', (e) => {
    if (e.target === els.detailBackdrop) closeSeriesDetail();
  });

  els.detailTranslateBtn.addEventListener('click', async () => {
    const s = state.activeDetailSeries;
    if (!s || !s.synopsis) return;
    els.detailTranslateBtn.disabled = true;
    try {
      const [tr] = await translateTextsClient([s.synopsis], state.lang, 'en');
      if (tr) els.detailDesc.textContent = tr;
    } finally {
      els.detailTranslateBtn.disabled = false;
    }
  });

  // Attach .CBZ / Images directly as a chapter inside an AniList series
  els.detailChapterFile.addEventListener('change', async (e) => {
    const target = state.activeDetailSeries;
    if (!target || !e.target.files?.length) return;
    try {
      const pages = await parseSelectedComicFiles(e.target.files);
      if (pages.length === 0) return;

      const existing = state.uploadedSeriesMap.get(target.id);
      const prevChapters = existing?.chapters || [];
      const nextNum = prevChapters.length + 1;
      const fileTitle = e.target.files[0].name
        .replace(/\.(cbz|zip|jpe?g|png|webp)$/i, '')
        .replace(/[-_]+/g, ' ');

      const updatedSeries = {
        ...target,
        hasUserChapters: true,
        chapters: [
          ...prevChapters,
          { number: nextNum, title: fileTitle || `${nextNum}`, pages },
        ],
      };

      await saveUploadedManga(updatedSeries);
      state.uploadedSeriesMap.set(updatedSeries.id, updatedSeries);
      state.activeDetailSeries = updatedSeries;
      e.target.value = '';

      openSeriesDetail(updatedSeries);
      renderCatalog();
      showToast(
        mt(state.lang, 'chapterAddedToast', {
          title: updatedSeries.title,
          num: nextNum,
          pages: pages.length,
        })
      );
    } catch (err) {
      console.error('Chapter attach error:', err);
    }
  });

  // Reader controls
  els.backBtn.addEventListener('click', closeReader);
  els.chaptersDrawerBtn.addEventListener('click', openChaptersDrawer);
  els.closeDrawerBtn.addEventListener('click', closeChaptersDrawer);
  els.drawerBackdrop.addEventListener('click', (e) => {
    if (e.target === els.drawerBackdrop) closeChaptersDrawer();
  });

  els.modeWebtoonBtn.addEventListener('click', () => setReaderMode('webtoon'));
  els.modePage3dBtn.addEventListener('click', () => setReaderMode('page3d'));

  els.dirToggleBtn.addEventListener('click', () => {
    state.direction = state.direction === 'rtl' ? 'ltr' : 'rtl';
    updateDirButtonLabel();
    update3dNavState();
  });

  els.chapterSelect.addEventListener('change', async (e) => {
    state.activeChapterIdx = Number(e.target.value);
    state.pageIdx = 0;
    await renderActiveChapter();
  });

  els.wtPrevCh.addEventListener('click', async () => {
    if (state.activeChapterIdx > 0) {
      state.activeChapterIdx--;
      state.pageIdx = 0;
      await renderActiveChapter();
    }
  });

  els.wtNextCh.addEventListener('click', async () => {
    if (state.activeSeries && state.activeChapterIdx < state.activeSeries.chapters.length - 1) {
      state.activeChapterIdx++;
      state.pageIdx = 0;
      await renderActiveChapter();
    }
  });

  els.webtoonStage.addEventListener('scroll', () => {
    if (state.mode !== 'webtoon') return;
    const ch = getCurrentChapter();
    if (!ch) return;
    const pages = getChapterPages(ch);
    const maxScroll = Math.max(1, els.webtoonStage.scrollHeight - els.webtoonStage.clientHeight);
    const ratio = Math.max(0, Math.min(1, els.webtoonStage.scrollTop / maxScroll));
    const estIdx = Math.min(pages.length - 1, Math.floor(ratio * pages.length));
    updateFooterProgress(estIdx, pages.length);
  });

  els.webtoonStrip.addEventListener('click', () => {
    els.readerView.classList.toggle('hud-hidden');
  });

  els.m3dLeftBtn.addEventListener('click', () => handleSideAction('left'));
  els.m3dRightBtn.addEventListener('click', () => handleSideAction('right'));
  els.mobLeft.addEventListener('click', () => handleSideAction('left'));
  els.mobRight.addEventListener('click', () => handleSideAction('right'));
  els.m3dTapLeft.addEventListener('click', () => handleSideAction('left'));
  els.m3dTapRight.addEventListener('click', () => handleSideAction('right'));
  els.m3dTapCenter.addEventListener('click', () => els.readerView.classList.toggle('hud-hidden'));

  let touchStartX = null;
  els.page3dStage.addEventListener(
    'touchstart',
    (e) => {
      touchStartX = e.touches[0]?.clientX ?? null;
    },
    { passive: true }
  );
  els.page3dStage.addEventListener(
    'touchend',
    (e) => {
      if (touchStartX === null) return;
      const endX = e.changedTouches[0]?.clientX ?? touchStartX;
      const dx = endX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) > 42) {
        handleSideAction(dx < 0 ? 'right' : 'left');
      }
    },
    { passive: true }
  );

  els.pageScrubber.addEventListener('input', (e) => {
    const ch = getCurrentChapter();
    if (!ch) return;
    const pages = getChapterPages(ch);
    const idx = Number(e.target.value);
    state.pageIdx = idx;
    if (state.mode === 'webtoon') {
      els.webtoonStrip.children[idx]?.scrollIntoView({ behavior: 'smooth' });
    } else {
      els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, pages[idx], false);
      update3dNavState(pages);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!els.drawerBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeChaptersDrawer();
      return;
    }
    if (!els.detailBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeSeriesDetail();
      return;
    }
    if (!state.activeSeries) return;
    if (e.key === 'Escape') closeReader();
    if (state.mode === 'page3d') {
      if (e.key === 'ArrowLeft') handleSideAction('left');
      if (e.key === 'ArrowRight') handleSideAction('right');
    }
  });

  // Standalone Upload .CBZ / Images Modal
  els.openModalBtn.addEventListener('click', () => {
    state.pendingPages = [];
    els.cbzStatus.classList.add('hidden');
    els.modalBackdrop.classList.remove('hidden');
  });
  const closeModal = () => els.modalBackdrop.classList.add('hidden');
  els.closeModalBtn.addEventListener('click', closeModal);
  els.cancelModalBtn.addEventListener('click', closeModal);
  els.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.modalBackdrop) closeModal();
  });

  els.cbzFiles.addEventListener('change', async (e) => {
    try {
      const pages = await parseSelectedComicFiles(e.target.files);
      state.pendingPages = pages;
      if (pages.length > 0) {
        els.cbzStatus.textContent = mt(state.lang, 'filesReady', { count: pages.length });
        els.cbzStatus.classList.remove('hidden');
        if (!els.cbzTitle.value.trim() && e.target.files[0]) {
          els.cbzTitle.value = e.target.files[0].name
            .replace(/\.(cbz|zip|jpe?g|png|webp)$/i, '')
            .replace(/[-_]+/g, ' ');
        }
      }
    } catch (err) {
      console.error('CBZ parse error:', err);
    }
  });

  els.uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = els.cbzTitle.value.trim();
    if (!title || state.pendingPages.length === 0) return;

    const format = els.cbzFormat.value || 'manhwa';
    const newSeries = {
      id: `uploaded-manga-${Date.now()}`,
      isUploaded: true,
      format,
      genre: 'Personal',
      title,
      author: els.cbzAuthor.value.trim() || 'My Shelf',
      synopsis: `${state.pendingPages.length} ${mt(state.lang, 'pagesShort')}`,
      coverImage: state.pendingPages[0]?.imageUrl || null,
      palette: { bg1: '#111', bg2: '#222', accent: '#f43f5e', glow: '#38bdf8' },
      chapters: [{ number: 1, title, pages: state.pendingPages }],
    };

    await saveUploadedManga(newSeries).catch(() => {});
    state.uploadedSeriesMap.set(newSeries.id, newSeries);
    els.uploadForm.reset();
    closeModal();
    renderCatalog();
    showToast(mt(state.lang, 'toastAdded', { title }));
    openSeriesReader(newSeries.id);
  });
}

async function init() {
  const [saved, openSeries, localSeries] = await Promise.all([
    loadUploadedManga(),
    fetchOpenCatalog(),
    fetchLocalFolderManga(),
  ]);

  for (const s of saved) {
    state.uploadedSeriesMap.set(s.id, s);
  }
  state.openCatalog = openSeries;
  state.localFolderManga = localSeries;

  applyLanguage();
  renderHero();
  bindEvents();
  renderCatalog();

  // Load Top 50 Popular Manga & Manhwa in background (for AniList Top 50 tab & live search)
  try {
    state.aniListTop50 = await fetchAniListTop50();
  } catch (err) {
    console.error('AniList Top 50 load error:', err);
  } finally {
    state.aniListLoading = false;
    renderCatalog();
  }
}

init();
