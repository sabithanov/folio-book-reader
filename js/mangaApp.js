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
const MANGA_DB = 'folio_manga_uploads_db';
const MANGA_STORE = 'series';
const ANILIST_CACHE_KEY = 'folio_anilist_top50_v1';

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
  // Use 6-hour localStorage cache for instant reload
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

  // Interleave Manhwa (KR) & Manga (JP) nicely so both shine immediately!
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
// INDEXEDDB FOR USER-UPLOADED .CBZ / IMAGE CHAPTERS (STANDALONE OR PER-SERIES)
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

async function extractCbzImages(file) {
  const ab = await file.arrayBuffer();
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

const state = {
  lang: ['kk', 'ru', 'en'].includes(prefs.uiLang) ? prefs.uiLang : 'kk',
  filter: 'all',
  search: '',
  aniListTop50: [],
  aniListSearchResults: null,
  aniListLoading: true,
  uploadedSeriesMap: new Map(), // seriesId -> saved series with `.chapters`
  activeDetailSeries: null,
  activeSeries: null,
  activeChapterIdx: 0,
  mode: 'webtoon',
  direction: 'rtl',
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

  // Detail modal
  detailBackdrop: document.getElementById('series-detail-backdrop'),
  closeDetailBtn: document.getElementById('close-detail-modal'),
  detailBanner: document.getElementById('detail-banner'),
  detailCover: document.getElementById('detail-cover'),
  detailBadges: document.getElementById('detail-badges'),
  detailTitle: document.getElementById('detail-title'),
  detailNative: document.getElementById('detail-native'),
  detailGenres: document.getElementById('detail-genres'),
  detailDesc: document.getElementById('detail-desc'),
  detailTranslateBtn: document.getElementById('detail-translate-btn'),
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

function getAllCatalogSeries() {
  if (state.aniListSearchResults) {
    return state.aniListSearchResults.map(mergeAttachedChapters);
  }
  const seen = new Set();
  const list = [];

  // 1. Standalone user-uploaded series first
  for (const saved of state.uploadedSeriesMap.values()) {
    if (!saved.isAniList && !seen.has(saved.id)) {
      seen.add(saved.id);
      list.push(saved);
    }
  }

  // 2. Our 6 immediately readable Original Illustrated Series (flagship ready-to-read!)
  for (const orig of MANGA_CATALOG) {
    seen.add(orig.id);
    list.push({ ...orig, isOriginal: true });
  }

  // 3. AniList Top 50 Popular Manga & Manhwa (merged with any user-attached chapters!)
  for (const ani of state.aniListTop50) {
    if (!seen.has(ani.id)) {
      seen.add(ani.id);
      list.push(mergeAttachedChapters(ani));
    }
  }

  return list;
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

function locSeries(s) {
  const tr = s.translations?.[state.lang] || s.translations?.kk || s.translations?.en;
  return {
    ...s,
    title: tr?.title || s.title,
    author: tr?.author || s.author || 'Studio',
    synopsis: tr?.synopsis || s.synopsis || '',
  };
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
  const feat = locSeries(MANGA_CATALOG[0]);
  els.heroPoster.innerHTML = `
    <div class="m-hero-card-3d" title="${escapeHtml(feat.title)}">
      ${renderMangaCoverArt(feat)}
      <div class="manga-poster-grad"></div>
      <span class="manga-format-badge badge-manhwa">MANHWA</span>
    </div>
  `;
  els.heroReadBtn.onclick = () => openSeriesReader(feat.id);
  els.heroPoster.querySelector('.m-hero-card-3d').onclick = () => openSeriesReader(feat.id);
}

function renderCatalog() {
  if (state.aniListLoading && state.aniListTop50.length === 0 && state.filter === 'all') {
    els.grid.innerHTML = `<div class="m-empty" style="grid-column:1/-1;">${escapeHtml(mt(state.lang, 'loadingCatalog'))}</div>`;
    return;
  }

  const q = state.search.trim().toLowerCase();
  const list = getAllCatalogSeries()
    .filter((s) => {
      if (state.filter === 'manhwa' && s.format !== 'manhwa') return false;
      if (state.filter === 'manga' && s.format !== 'manga') return false;
      if (state.filter === 'originals' && !s.isOriginal) return false;
      if (state.filter === 'uploaded' && !s.isUploaded && !s.hasUserChapters) return false;
      if (!q || state.aniListSearchResults) return true;
      const loc = locSeries(s);
      return `${loc.title} ${s.nativeTitle || ''} ${loc.author} ${loc.synopsis} ${(s.genres || []).join(' ')} ${s.genre || ''}`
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
  const detailsWord = mt(state.lang, 'detailOpenSeries');

  els.grid.innerHTML = list
    .map((s) => {
      const badgeCls = s.format === 'manga' ? 'badge-manga' : 'badge-manhwa';
      const badgeTxt = s.isOriginal
        ? s.format === 'manga'
          ? 'ORIGINAL · MANGA'
          : 'ORIGINAL · MANHWA'
        : s.format === 'manga'
          ? 'MANGA · JP'
          : 'MANHWA · KR';

      let footLeft = '';
      let footCta = `${readWord} →`;

      if (s.isOriginal || s.isUploaded) {
        const totalPages = (s.chapters || []).reduce((sum, c) => sum + c.pages.length, 0);
        footLeft = `${s.chapters.length} ${chWord} • ${totalPages} ${mt(state.lang, 'pagesShort')}`;
      } else if (s.hasUserChapters) {
        footLeft = `${s.chapters.length} ${mt(state.lang, 'detailChaptersCount')}`;
      } else {
        const pubCh = s.totalPublishedChapters ? `${s.totalPublishedChapters} ${chWord}` : mt(state.lang, s.status === 'FINISHED' ? 'statusFinished' : 'statusReleasing');
        footLeft = pubCh;
        footCta = `${detailsWord} →`;
      }

      return `
        <article class="manga-card" data-card-id="${s.id}" tabindex="0" role="button">
          <div class="manga-poster-wrap">
            ${renderMangaCoverArt(s)}
            <div class="manga-poster-grad"></div>
            <span class="manga-format-badge ${badgeCls}">${badgeTxt}</span>
            ${s.rating ? `<span class="manga-rating-badge">★ ${s.rating}</span>` : ''}
          </div>
          <div class="manga-card-body">
            <span class="manga-card-genre">${escapeHtml(mGenre(state.lang, s.genre || 'Personal'))}</span>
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
      if (series.isOriginal || series.isUploaded) {
        openSeriesReader(id);
      } else {
        openSeriesDetail(series);
      }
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
// SERIES DETAIL MODAL (AniList Metadata + Per-Series .CBZ Chapter Manager)
// ============================================================================

function openSeriesDetail(series) {
  const merged = mergeAttachedChapters(series);
  state.activeDetailSeries = merged;

  els.detailBanner.style.backgroundImage = merged.bannerImage
    ? `url("${merged.bannerImage}")`
    : merged.coverImage
      ? `url("${merged.coverImage}")`
      : 'none';

  els.detailCover.src = merged.coverImage || '';
  els.detailCover.alt = merged.title;

  const statusLabel = mt(
    state.lang,
    merged.status === 'FINISHED' ? 'statusFinished' : 'statusReleasing'
  );
  els.detailBadges.innerHTML = `
    <span class="m-badge-inline">${merged.format === 'manhwa' ? 'MANHWA · KR' : 'MANGA · JP'}</span>
    <span class="m-badge-inline">${escapeHtml(statusLabel)}</span>
    ${merged.rating ? `<span class="m-badge-inline m-badge-score">★ ${merged.rating}</span>` : ''}
  `;

  els.detailTitle.textContent = merged.title;
  els.detailNative.textContent = merged.nativeTitle || '';
  els.detailGenres.innerHTML = (merged.genres || [])
    .slice(0, 5)
    .map((g) => `<span class="m-genre-chip">${escapeHtml(g)}</span>`)
    .join('');

  els.detailDesc.textContent = merged.synopsis || '—';
  els.detailTranslateBtn.classList.toggle('hidden', state.lang === 'en' || !merged.synopsis);

  renderDetailChaptersList(merged);

  // Official legal links (WEBTOON, MANGA Plus, AniList, etc.)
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

  const chWord = mt(state.lang, 'chapterLabel');
  const pWord = mt(state.lang, 'pagesShort');
  const readCta = mt(state.lang, 'detailReadChapter');

  els.detailChaptersList.innerHTML = chs
    .map(
      (ch, idx) => `
      <button type="button" class="m-chapter-row" data-read-ch-idx="${idx}">
        <span><strong>${escapeHtml(`${chWord} ${ch.number || idx + 1}`)}</strong> — ${escapeHtml(ch.title || '')} (${ch.pages.length} ${escapeHtml(pWord)})</span>
        <span class="manga-card-cta">${escapeHtml(readCta)}</span>
      </button>
    `
    )
    .join('');

  els.detailChaptersList.querySelectorAll('[data-read-ch-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.readChIdx);
      closeSeriesDetail();
      openSeriesReader(series.id, idx);
    });
  });
}

function closeSeriesDetail() {
  els.detailBackdrop.classList.add('hidden');
  state.activeDetailSeries = null;
}

// ============================================================================
// READER ENGINE (WEBTOON SCROLL + 3D RTL/LTR MANGA FLIP)
// ============================================================================

function renderPageMarkup(series, pageObj) {
  if (pageObj.imageUrl) {
    return `<img class="uploaded-comic-img" src="${pageObj.imageUrl}" alt="Manga page" />`;
  }
  return renderMangaPanelPageHtml(series, pageObj, state.lang);
}

function openSeriesReader(seriesId, chapterIdx = 0) {
  const raw =
    state.uploadedSeriesMap.get(seriesId) ||
    getAllCatalogSeries().find((s) => s.id === seriesId);
  if (!raw || !raw.chapters?.length) return;

  state.activeSeries = raw;
  state.activeChapterIdx = Math.max(0, Math.min(chapterIdx, raw.chapters.length - 1));
  state.pageIdx = 0;
  state.mode = raw.format === 'manga' ? 'page3d' : 'webtoon';
  state.direction = raw.format === 'manga' ? 'rtl' : 'ltr';

  els.catalogView.classList.add('hidden');
  els.readerView.classList.remove('hidden');
  els.readerView.classList.remove('hud-hidden');

  populateChapterSelect();
  setReaderMode(state.mode);
}

function closeReader() {
  els.readerView.classList.add('hidden');
  els.catalogView.classList.remove('hidden');
  state.activeSeries = null;
}

function populateChapterSelect() {
  const s = locSeries(state.activeSeries);
  els.readerTitle.textContent = s.title;
  const chWord = mt(state.lang, 'chapterLabel');

  els.chapterSelect.innerHTML = s.chapters
    .map((ch, idx) => {
      const chTitle =
        typeof ch.title === 'object'
          ? ch.title[state.lang] || ch.title.kk || ch.title.en
          : ch.title || `${chWord} ${ch.number || idx + 1}`;
      return `<option value="${idx}">${escapeHtml(`${chWord} ${ch.number || idx + 1}: ${chTitle}`)}</option>`;
    })
    .join('');
  els.chapterSelect.value = String(state.activeChapterIdx);
}

function getCurrentChapter() {
  return state.activeSeries?.chapters?.[state.activeChapterIdx] || null;
}

function setReaderMode(mode) {
  state.mode = mode;
  els.modeWebtoonBtn.classList.toggle('active', mode === 'webtoon');
  els.modePage3dBtn.classList.toggle('active', mode === 'page3d');
  els.dirToggleBtn.classList.toggle('hidden', mode !== 'page3d');
  updateDirButtonLabel();

  els.webtoonStage.classList.toggle('hidden', mode !== 'webtoon');
  els.page3dStage.classList.toggle('hidden', mode !== 'page3d');

  renderActiveChapter();
}

function renderActiveChapter() {
  const ch = getCurrentChapter();
  if (!ch) return;

  els.chapterSelect.value = String(state.activeChapterIdx);
  const total = ch.pages.length;
  state.pageIdx = Math.max(0, Math.min(state.pageIdx, total - 1));
  els.pageScrubber.max = String(Math.max(0, total - 1));

  if (state.mode === 'webtoon') {
    els.webtoonStrip.innerHTML = ch.pages
      .map((pg) => renderPageMarkup(state.activeSeries, pg))
      .join('');
    els.webtoonStage.scrollTop = 0;
    els.wtPrevCh.disabled = state.activeChapterIdx <= 0;
    els.wtNextCh.disabled = state.activeChapterIdx >= state.activeSeries.chapters.length - 1;
    updateFooterProgress(0, total);
  } else {
    els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[state.pageIdx]);
    update3dNavState();
  }
}

function updateFooterProgress(idx, total) {
  const safeTotal = Math.max(1, total);
  const pct = Math.round(((idx + 1) / safeTotal) * 100);
  els.pageCounter.textContent = `${mt(state.lang, 'pageLabel')} ${idx + 1} / ${safeTotal}`;
  els.progressPct.textContent = `${pct}%`;
  els.pageScrubber.value = String(idx);
}

function update3dNavState() {
  const ch = getCurrentChapter();
  if (!ch) return;
  const total = ch.pages.length;
  updateFooterProgress(state.pageIdx, total);

  const canNext = state.pageIdx < total - 1;
  const canPrev = state.pageIdx > 0;
  const leftEnabled = state.direction === 'rtl' ? canNext : canPrev;
  const rightEnabled = state.direction === 'rtl' ? canPrev : canNext;

  els.m3dLeftBtn.disabled = !leftEnabled;
  els.m3dRightBtn.disabled = !rightEnabled;
  els.mobLeft.disabled = !leftEnabled;
  els.mobRight.disabled = !rightEnabled;
}

function flip3dPage(delta) {
  const ch = getCurrentChapter();
  if (!ch || state.isAnimating3d) return;
  const nextIdx = state.pageIdx + delta;
  if (nextIdx < 0 || nextIdx >= ch.pages.length) return;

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
    leaf.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[state.pageIdx]);
    els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[nextIdx]);
  } else {
    leaf.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[nextIdx]);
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
      els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[state.pageIdx]);
      state.isAnimating3d = false;
      update3dNavState();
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
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.mlang;
      savePrefs({ uiLang: state.lang, bookLang: state.lang });
      applyLanguage();
      renderHero();
      renderCatalog();
      if (state.activeSeries) {
        populateChapterSelect();
        renderActiveChapter();
      }
      if (state.activeDetailSeries) {
        openSeriesDetail(state.activeDetailSeries);
      }
      showToast(mt(state.lang, 'toastLang'));
    });
  });

  // Search (live filter + Enter queries AniList across thousands of titles!)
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

  // Attach .CBZ / Images directly as a chapter inside the open AniList series!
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

      renderDetailChaptersList(updatedSeries);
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
  els.modeWebtoonBtn.addEventListener('click', () => setReaderMode('webtoon'));
  els.modePage3dBtn.addEventListener('click', () => setReaderMode('page3d'));

  els.dirToggleBtn.addEventListener('click', () => {
    state.direction = state.direction === 'rtl' ? 'ltr' : 'rtl';
    updateDirButtonLabel();
    update3dNavState();
  });

  els.chapterSelect.addEventListener('change', (e) => {
    state.activeChapterIdx = Number(e.target.value);
    state.pageIdx = 0;
    renderActiveChapter();
  });

  els.wtPrevCh.addEventListener('click', () => {
    if (state.activeChapterIdx > 0) {
      state.activeChapterIdx--;
      state.pageIdx = 0;
      renderActiveChapter();
    }
  });

  els.wtNextCh.addEventListener('click', () => {
    if (state.activeSeries && state.activeChapterIdx < state.activeSeries.chapters.length - 1) {
      state.activeChapterIdx++;
      state.pageIdx = 0;
      renderActiveChapter();
    }
  });

  els.webtoonStage.addEventListener('scroll', () => {
    if (state.mode !== 'webtoon') return;
    const ch = getCurrentChapter();
    if (!ch) return;
    const maxScroll = Math.max(1, els.webtoonStage.scrollHeight - els.webtoonStage.clientHeight);
    const ratio = Math.max(0, Math.min(1, els.webtoonStage.scrollTop / maxScroll));
    const estIdx = Math.min(ch.pages.length - 1, Math.floor(ratio * ch.pages.length));
    updateFooterProgress(estIdx, ch.pages.length);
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
    const idx = Number(e.target.value);
    state.pageIdx = idx;
    if (state.mode === 'webtoon') {
      els.webtoonStrip.children[idx]?.scrollIntoView({ behavior: 'smooth' });
    } else {
      els.m3dBase.innerHTML = renderPageMarkup(state.activeSeries, ch.pages[idx]);
      update3dNavState();
    }
  });

  document.addEventListener('keydown', (e) => {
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
  const saved = await loadUploadedManga();
  for (const s of saved) {
    state.uploadedSeriesMap.set(s.id, s);
  }

  applyLanguage();
  renderHero();
  bindEvents();
  renderCatalog();

  // Load Top 50 Popular Manga & Manhwa live from AniList GraphQL API (CORS-enabled!)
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
