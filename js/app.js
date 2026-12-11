import { BOOKS_CATALOG, renderCoverMotif, localizeBook } from './books.js';
import { paginateBook } from './paginator.js';
import { BookFlipEngine } from './bookEngine.js';
import { PaperSoundEngine } from './sound.js';
import { SUPPORTED_LANGS, t, translateGenre } from './i18n.js';
import { loadSavedBooks, saveFullBook } from './storage.js';
import { importBookFile, parsePlainTextBook } from './fileImporter.js';
import {
  fetchOnlineBookClient,
  searchOnlineArchiveClient,
  translateTextsClient,
} from './clientBackend.js';

const IS_STATIC_HOST =
  window.location.hostname.endsWith('github.io') ||
  window.location.protocol === 'file:';

const STORAGE_KEYS = {
  PROGRESS: 'folio_progress_v1',
  BOOKMARKS: 'folio_bookmarks_v1',
  PREFS: 'folio_prefs_v2',
};

function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// APPLICATION STATE
// ============================================================================

const state = {
  savedFullBooks: new Map(), // id -> full book object with `.chapters` (loaded from IndexedDB)
  localFolderBooks: [], // Instant metadata for all .epub / .fb2 / .txt books in user_books/
  extraCatalogBooks: [], // 101+ pre-bundled complete public-domain books from data/books/extra-catalog.json
  onlineSearchResults: null, // Non-null when user searched 70,000+ online archive
  progress: readStore(STORAGE_KEYS.PROGRESS, {}),
  bookmarks: readStore(STORAGE_KEYS.BOOKMARKS, {}),
  prefs: {
    uiLang: 'kk',
    bookLang: 'kk',
    theme: 'parchment',
    font: 'noto',
    fontSize: 16,
    soundEnabled: true,
    ...readStore(STORAGE_KEYS.PREFS, {}),
  },
  filterGenre: 'All',
  filterBookTextLang: 'all',
  searchQuery: '',
  sortBy: 'featured',
  currentBookId: null,
  currentBook: null,
  pagination: null,
  selectedBinding: { primary: '#1b3a4b', secondary: '#0d202b' },
  pendingParsedFile: null,
};

function getCatalogEntries() {
  if (state.onlineSearchResults) {
    return state.onlineSearchResults;
  }
  const seenIds = new Set();
  const combined = [];

  // 1. Personal books in user_books/ (instant metadata + real 3D covers!)
  for (const b of state.localFolderBooks) {
    if (!seenIds.has(b.id)) {
      seenIds.add(b.id);
      combined.push(b);
    }
  }

  // 2. Any other saved/uploaded books in IndexedDB not already listed
  const catalogIds = new Set([
    ...BOOKS_CATALOG.map((b) => b.id),
    ...state.extraCatalogBooks.map((b) => b.id),
  ]);
  for (const book of state.savedFullBooks.values()) {
    if (!seenIds.has(book.id) && !catalogIds.has(book.id)) {
      seenIds.add(book.id);
      combined.push(book);
    }
  }

  // 3. Curated 20 flagship + 101 extended complete full-length public-domain classics (121 total!)
  for (const b of BOOKS_CATALOG) {
    if (!seenIds.has(b.id)) {
      seenIds.add(b.id);
      combined.push(b);
    }
  }
  for (const b of state.extraCatalogBooks) {
    if (!seenIds.has(b.id)) {
      seenIds.add(b.id);
      combined.push(b);
    }
  }

  return combined;
}

// ============================================================================
// DOM REFERENCES
// ============================================================================

const els = {
  catalogView: document.getElementById('catalog-view'),
  readerView: document.getElementById('reader-view'),
  searchInput: document.getElementById('catalog-search'),
  sortSelect: document.getElementById('catalog-sort'),
  genreFilters: document.getElementById('genre-filters'),
  bookGrid: document.getElementById('book-grid'),
  catalogCountBadge: document.getElementById('catalog-count-badge'),
  catalogEmpty: document.getElementById('catalog-empty'),
  resetFiltersBtn: document.getElementById('reset-filters-btn'),
  heroShowcase: document.getElementById('hero-showcase'),
  heroReadBtn: document.getElementById('hero-read-btn'),
  continueSection: document.getElementById('continue-section'),
  continueGrid: document.getElementById('continue-grid'),

  // Unified Online Search Toolbar
  onlineSearchForm: document.getElementById('online-search-form'),
  onlineSearchInput: document.getElementById('online-search-input'),
  clearOnlineSearchBtn: document.getElementById('clear-online-search-btn'),

  // Loading Overlay
  loadingOverlay: document.getElementById('book-loading-overlay'),
  loadingBookTitle: document.getElementById('loading-book-title'),

  // Reader chrome
  backToCatalog: document.getElementById('back-to-catalog'),
  readerBookTitle: document.getElementById('reader-book-title'),
  readerChapterLabel: document.getElementById('reader-chapter-label'),
  translatingPill: document.getElementById('translating-pill'),
  tocToggleBtn: document.getElementById('toc-toggle-btn'),
  bookmarkBtn: document.getElementById('bookmark-btn'),
  silkRibbon: document.getElementById('silk-ribbon'),
  soundToggleBtn: document.getElementById('sound-toggle-btn'),
  appearanceToggleBtn: document.getElementById('appearance-toggle-btn'),
  appearancePanel: document.getElementById('appearance-panel'),
  fullscreenBtn: document.getElementById('fullscreen-btn'),
  fontSizeSlider: document.getElementById('font-size-slider'),
  fontSizeLabel: document.getElementById('font-size-label'),
  fontDecBtn: document.getElementById('font-dec-btn'),
  fontIncBtn: document.getElementById('font-inc-btn'),

  // Book stage
  bookShell: document.getElementById('book-shell'),
  prevPageBtn: document.getElementById('prev-page-btn'),
  nextPageBtn: document.getElementById('next-page-btn'),
  mobilePrevBtn: document.getElementById('mobile-prev-btn'),
  mobileNextBtn: document.getElementById('mobile-next-btn'),
  bookSpread: document.getElementById('book-spread'),
  staticLeft: document.getElementById('static-left-content'),
  staticRight: document.getElementById('static-right-content'),
  turningLayer: document.getElementById('turning-layer'),
  castShadowLeft: document.getElementById('cast-shadow-left'),
  castShadowRight: document.getElementById('cast-shadow-right'),
  leftPageStack: document.getElementById('left-page-stack'),
  rightPageStack: document.getElementById('right-page-stack'),
  cornerPeelLeft: document.getElementById('corner-peel-left'),
  cornerPeelRight: document.getElementById('corner-peel-right'),
  dragZoneLeft: document.querySelector('.drag-zone-left'),
  dragZoneRight: document.querySelector('.drag-zone-right'),

  // Footer scrubber
  pageIndicator: document.getElementById('page-indicator'),
  pageScrubber: document.getElementById('page-scrubber'),
  progressPercent: document.getElementById('progress-percent'),

  // Drawer
  tocBackdrop: document.getElementById('toc-backdrop'),
  tocDrawer: document.getElementById('toc-drawer'),
  tocBookTitle: document.getElementById('toc-book-title'),
  closeTocBtn: document.getElementById('close-toc-btn'),
  tabChapters: document.getElementById('tab-chapters'),
  tabBookmarks: document.getElementById('tab-bookmarks'),
  bookmarkCountBadge: document.getElementById('bookmark-count-badge'),
  tocChaptersList: document.getElementById('toc-chapters-list'),
  tocBookmarksList: document.getElementById('toc-bookmarks-list'),

  // Import modal
  openImportBtn: document.getElementById('open-import-btn'),
  importBackdrop: document.getElementById('import-modal-backdrop'),
  closeImportBtn: document.getElementById('close-import-btn'),
  cancelImportBtn: document.getElementById('cancel-import-btn'),
  importForm: document.getElementById('import-book-form'),
  importTitle: document.getElementById('import-title'),
  importAuthor: document.getElementById('import-author'),
  importGenre: document.getElementById('import-genre'),
  importFile: document.getElementById('import-file'),
  importFileStatus: document.getElementById('import-file-status'),
  importText: document.getElementById('import-text'),
  bindingColorPicks: document.getElementById('binding-color-picks'),

  toast: document.getElementById('toast'),
};

// ============================================================================
// ENGINES
// ============================================================================

const soundEngine = new PaperSoundEngine();
soundEngine.setEnabled(state.prefs.soundEnabled);

const bookEngine = new BookFlipEngine(
  {
    bookShell: els.bookShell,
    bookSpread: els.bookSpread,
    staticLeft: els.staticLeft,
    staticRight: els.staticRight,
    turningLayer: els.turningLayer,
    castShadowLeft: els.castShadowLeft,
    castShadowRight: els.castShadowRight,
    leftPageStack: els.leftPageStack,
    rightPageStack: els.rightPageStack,
    cornerPeelLeft: els.cornerPeelLeft,
    cornerPeelRight: els.cornerPeelRight,
    dragZoneLeft: els.dragZoneLeft,
    dragZoneRight: els.dragZoneRight,
  },
  {
    onSpreadChange: handleSpreadChange,
    onTurnSound: (direction, intensity) => soundEngine.playTurn(direction, intensity),
  }
);

// ============================================================================
// TOAST & LOADING OVERLAY
// ============================================================================

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2600);
}

function showLoadingOverlay(bookTitle) {
  els.loadingBookTitle.textContent = bookTitle || t(state.prefs.uiLang, 'loadingFullBook');
  els.loadingOverlay.classList.remove('hidden');
}

function hideLoadingOverlay() {
  els.loadingOverlay.classList.add('hidden');
}

// ============================================================================
// MULTILINGUAL UI TRANSLATION
// ============================================================================

function applyUiLanguage() {
  const lang = state.prefs.uiLang;
  document.documentElement.lang = lang;

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    node.textContent = t(lang, key);
  });

  els.searchInput.placeholder = t(lang, 'searchPlaceholder');
  els.onlineSearchInput.placeholder = t(lang, 'onlineSearchPlaceholder');
  els.importTitle.placeholder = t(lang, 'placeholderTitle');
  els.importAuthor.placeholder = t(lang, 'placeholderAuthor');
  els.importText.placeholder = t(lang, 'placeholderText');

  Array.from(els.importGenre.options).forEach((opt) => {
    opt.textContent = translateGenre(lang, opt.value);
  });

  document.querySelectorAll('[data-switch-lang]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.switchLang === lang);
  });

  document.querySelectorAll('[data-set-book-lang]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setBookLang === state.prefs.bookLang);
  });
}

function switchGlobalLanguage(lang) {
  if (!['kk', 'ru', 'en'].includes(lang)) return;
  const changed = state.prefs.uiLang !== lang || state.prefs.bookLang !== lang;
  state.prefs.uiLang = lang;
  state.prefs.bookLang = lang;
  writeStore(STORAGE_KEYS.PREFS, state.prefs);

  applyUiLanguage();
  renderHero();
  renderContinueShelf();
  renderGenreFilters();
  renderCatalogGrid();

  if (state.currentBook) {
    applyBookDisplayLanguage(lang);
  }

  if (changed) {
    showToast(t(lang, 'toastLangSwitched'));
  }
}

function switchBookLanguageOnly(lang) {
  if (!['kk', 'ru', 'en'].includes(lang)) return;
  state.prefs.bookLang = lang;
  writeStore(STORAGE_KEYS.PREFS, state.prefs);

  document.querySelectorAll('[data-set-book-lang]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setBookLang === lang);
  });

  if (state.currentBook) {
    applyBookDisplayLanguage(lang);
  }

  const langObj = SUPPORTED_LANGS.find((l) => l.code === lang);
  showToast(t(state.prefs.uiLang, 'toastBookLangSwitched', { lang: langObj?.label || lang }));
}

// ============================================================================
// LIVE ON-DEMAND BOOK PAGE TRANSLATION (KK / RU / EN)
// ============================================================================

const inFlightTranslations = new Map();

function applyBookDisplayLanguage(targetLang) {
  if (!state.currentBook || !state.pagination) return;
  const origLang = state.currentBook.originalLanguage || 'en';
  const langKey = targetLang === origLang ? 'orig' : targetLang;

  for (const page of state.pagination.pages) {
    if (typeof page.setActiveLang === 'function') {
      page.setActiveLang(langKey);
    }
  }

  // Immediately update static spread & chrome labels
  bookEngine.refreshCurrentSpread();
  handleSpreadChange(bookEngine.getSpread(), bookEngine.getTotalSpreads());

  // Translate active spread (and prefetch neighbors) if reading in a different language
  if (langKey !== 'orig') {
    translateSpreadAndNeighbors(bookEngine.getSpread(), langKey);
  } else {
    els.translatingPill.classList.add('hidden');
  }
}

async function translateSinglePage(page, targetLang, sourceLang) {
  if (!page || page.type !== 'content' || typeof page.hasTranslation !== 'function') return;
  if (page.hasTranslation(targetLang)) return;

  const jobKey = `${state.currentBookId}|${page.pageNumber}|${targetLang}`;
  if (inFlightTranslations.has(jobKey)) {
    return inFlightTranslations.get(jobKey);
  }

  const texts = [
    page.bookTitle || '',
    page.chapterLabel || '',
    page.opener?.title || '',
    ...page.items.map((it) => it.text),
  ];

  const promise = (async () => {
    try {
      let tr = null;
      if (!IS_STATIC_HOST) {
        try {
          const res = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ texts, targetLang, sourceLang }),
          });
          if (res.ok) {
            const data = await res.json();
            tr = data.translations || null;
          }
        } catch {
          // Fallback to client CORS translation
        }
      }
      if (!tr) {
        tr = await translateTextsClient(texts, targetLang, sourceLang);
      }
      if (tr && tr.length >= 3) {
        page.setTranslatedContent(targetLang, {
          titleText: tr[0] || page.bookTitle,
          chapLabelText: tr[1] || page.chapterLabel,
          openerTitle: tr[2] || page.opener?.title,
          translatedParagraphs: tr.slice(3),
        });
      }
    } catch (err) {
      console.error('Page translation failed:', err);
    } finally {
      inFlightTranslations.delete(jobKey);
    }
  })();

  inFlightTranslations.set(jobKey, promise);
  return promise;
}

async function translateSpreadAndNeighbors(spreadIndex, targetLang) {
  if (!state.currentBook || !state.pagination) return;
  const bookIdSnapshot = state.currentBookId;
  const origLang = state.currentBook.originalLanguage || 'auto';
  if (targetLang === 'orig' || targetLang === origLang) return;

  const pages = state.pagination.pages;
  const indices = bookEngine.getPageIndicesForStep(spreadIndex);
  const currentPages = indices.map((i) => pages[i]).filter(Boolean);

  const needsTranslate = currentPages.some(
    (pg) => pg.type === 'content' && !pg.hasTranslation(targetLang)
  );

  if (needsTranslate) {
    const labelMap = { kk: 'Аударылуда…', ru: 'Переводится…', en: 'Translating…' };
    els.translatingPill.textContent = labelMap[state.prefs.uiLang] || 'Translating…';
    els.translatingPill.classList.remove('hidden');

    await Promise.all(
      currentPages.map((pg) => translateSinglePage(pg, targetLang, origLang))
    );

    if (state.currentBookId === bookIdSnapshot && state.prefs.bookLang === targetLang) {
      els.translatingPill.classList.add('hidden');
      bookEngine.refreshCurrentSpread();
    }
  }

  const nextSpread = spreadIndex + 1;
  if (nextSpread < bookEngine.getTotalSpreads()) {
    const nextIndices = bookEngine.getPageIndicesForStep(nextSpread);
    Promise.all(
      nextIndices.map((i) => translateSinglePage(pages[i], targetLang, origLang))
    ).catch(() => {});
  }
}

// ============================================================================
// CATALOG RENDERING (100% COMPLETE FULL-LENGTH BOOKS!)
// ============================================================================

function renderHardcoverMarkup(book, lang) {
  const cover = book.cover || { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' };
  if (book.coverImage) {
    return `
      <div class="hardcover-3d has-cover-image" style="--c-primary:${cover.primary}; --c-secondary:${cover.secondary}; --c-accent:${cover.accent};">
        <img class="cover-photo" src="${book.coverImage}" alt="${escapeHtml(book.title)}" loading="lazy" />
        <div class="cover-photo-sheen" aria-hidden="true"></div>
      </div>
    `;
  }
  return `
    <div class="hardcover-3d" style="--c-primary:${cover.primary}; --c-secondary:${cover.secondary}; --c-accent:${cover.accent};">
      <div class="cover-frame">
        <span class="cover-genre-tag">${escapeHtml(translateGenre(lang, book.genre || 'World Classics'))}</span>
        ${renderCoverMotif(cover.motif, cover.accent)}
        <div>
          <h3 class="cover-title">${escapeHtml(book.title)}</h3>
          <p class="cover-author">${escapeHtml(book.author)}</p>
        </div>
      </div>
    </div>
  `;
}

function renderHero() {
  const lang = state.prefs.uiLang;
  const featured = localizeBook(BOOKS_CATALOG[0], lang);
  els.heroShowcase.innerHTML = `
    <div class="hero-book-preview" data-open-book="${featured.id}" title="${escapeHtml(featured.title)}">
      ${renderHardcoverMarkup(featured, lang)}
    </div>
  `;
  els.heroReadBtn.onclick = () => openCatalogBook(featured.id);
  els.heroShowcase.querySelector('.hero-book-preview').onclick = () => openCatalogBook(featured.id);
}

function renderContinueShelf() {
  const lang = state.prefs.uiLang;
  const allEntries = getCatalogEntries();
  const started = Object.entries(state.progress)
    .filter(([, info]) => info && info.spread > 0)
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .map(([bookId, info]) => {
      const raw = allEntries.find((b) => b.id === bookId) || state.savedFullBooks.get(bookId);
      return { book: raw ? localizeBook(raw, lang) : null, info };
    })
    .filter((entry) => Boolean(entry.book))
    .slice(0, 3);

  if (started.length === 0) {
    els.continueSection.classList.add('hidden');
    return;
  }

  els.continueSection.classList.remove('hidden');
  els.continueGrid.innerHTML = started
    .map(({ book, info }) => {
      const pct = Math.min(
        100,
        Math.round((info.spread / Math.max(1, (info.totalSpreads || 2) - 1)) * 100)
      );
      const cover = book.cover || { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' };
      return `
        <article class="continue-card" data-open-book="${book.id}" tabindex="0" role="button">
          <div class="continue-mini-cover" style="background:linear-gradient(145deg, ${cover.primary}, ${cover.secondary});">
            ${renderCoverMotif(cover.motif, cover.accent)}
          </div>
          <div class="continue-info">
            <h3 class="continue-title">${escapeHtml(book.title)}</h3>
            <div class="continue-meta">${escapeHtml(book.author)} • ${pct}% ${escapeHtml(t(lang, 'readPercent'))}</div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  els.continueGrid.querySelectorAll('.continue-card').forEach((card) => {
    const id = card.dataset.openBook;
    card.addEventListener('click', () => openCatalogBook(id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCatalogBook(id);
      }
    });
  });
}

function renderGenreFilters() {
  const lang = state.prefs.uiLang;
  const genres = ['All', ...new Set(getCatalogEntries().map((b) => b.genre || 'World Classics'))];
  els.genreFilters.innerHTML = genres
    .map((genre) => {
      const label = genre === 'All' ? t(lang, 'allGenres') : translateGenre(lang, genre);
      return `
        <button
          type="button"
          class="genre-pill ${state.filterGenre === genre ? 'active' : ''}"
          data-genre="${escapeHtml(genre)}"
          role="tab"
          aria-selected="${state.filterGenre === genre}"
        >${escapeHtml(label)}</button>
      `;
    })
    .join('');

  els.genreFilters.querySelectorAll('.genre-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filterGenre = btn.dataset.genre;
      renderGenreFilters();
      renderCatalogGrid();
    });
  });
}

function matchesSearchAcrossLanguages(rawBook, query) {
  if (!query) return true;
  const parts = [rawBook.genre || '', translateGenre('kk', rawBook.genre), translateGenre('ru', rawBook.genre)];
  if (rawBook.translations) {
    Object.values(rawBook.translations).forEach((loc) => {
      parts.push(loc.title, loc.subtitle || '', loc.author, loc.synopsis);
    });
  } else {
    parts.push(rawBook.title || '', rawBook.subtitle || '', rawBook.author || '', rawBook.synopsis || '');
  }
  return parts.join(' ').toLowerCase().includes(query);
}

function renderCatalogGrid() {
  const lang = state.prefs.uiLang;
  const query = state.searchQuery.trim().toLowerCase();
  const langBadgeMap = { kk: 'ҚАЗ', ru: 'РУС', en: 'ENG' };

  let books = getCatalogEntries()
    .filter((raw) => {
      const bLang = raw.bookLanguage || raw.language || 'en';
      if (state.filterBookTextLang !== 'all' && bLang !== state.filterBookTextLang) return false;
      const matchesGenre = state.filterGenre === 'All' || (raw.genre || 'World Classics') === state.filterGenre;
      if (!matchesGenre) return false;
      return matchesSearchAcrossLanguages(raw, query);
    })
    .map((raw) => localizeBook(raw, lang));

  if (state.sortBy === 'title') {
    books.sort((a, b) => (a.title || '').localeCompare(b.title || '', lang));
  } else if (state.sortBy === 'author') {
    books.sort((a, b) => (a.author || '').localeCompare(b.author || '', lang));
  } else if (state.sortBy === 'year') {
    books.sort((a, b) => (a.year || 0) - (b.year || 0));
  } else if (state.sortBy === 'length') {
    books.sort((a, b) => (b.pagesEstimate || b.readMinutes || 0) - (a.pagesEstimate || a.readMinutes || 0));
  } else {
    books.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }

  if (els.catalogCountBadge) {
    els.catalogCountBadge.textContent = String(books.length);
  }

  if (books.length === 0) {
    els.bookGrid.innerHTML = '';
    els.catalogEmpty.classList.remove('hidden');
    return;
  }

  els.catalogEmpty.classList.add('hidden');
  const byPrefix = t(lang, 'byAuthor');
  const pagesWord = t(lang, 'pagesShort');

  els.bookGrid.innerHTML = books
    .map((book) => {
      const isSaved = state.savedFullBooks.has(book.id) || Boolean(book.chapters?.length);
      const savedObj = state.savedFullBooks.get(book.id);
      const prog = state.progress[book.id];
      const pct =
        prog && prog.totalSpreads > 1
          ? Math.round((prog.spread / (prog.totalSpreads - 1)) * 100)
          : 0;

      let ctaText = t(lang, 'readFullBook');
      if (pct > 0 && pct < 100) {
        ctaText = `${t(lang, 'resumeBook')} (${pct}%)`;
      } else if (isSaved) {
        ctaText = t(lang, 'openCachedBook');
      }

      const bLangCode = (book.bookLanguage || book.language || 'en').toLowerCase();
      const bLangPill = langBadgeMap[bLangCode] || bLangCode.toUpperCase();

      const estPages = savedObj?.wordCount
        ? Math.max(20, Math.round(savedObj.wordCount / 200))
        : book.pagesEstimate || null;
      const pagesLabel =
        typeof estPages === 'number'
          ? `~${estPages.toLocaleString()} ${pagesWord}`
          : estPages
            ? String(estPages)
            : '100% Full';

      return `
        <article class="book-card" data-open-book="${book.id}" tabindex="0" role="button" aria-label="${escapeHtml(book.title)}">
          <div class="book-cover-stage">
            ${renderHardcoverMarkup(book, lang)}
          </div>
          <div class="book-card-meta">
            <span class="book-genre-badge">${escapeHtml(translateGenre(lang, book.genre || 'World Classics'))}</span>
            <span class="book-full-badge">${escapeHtml(bLangPill)} • ${escapeHtml(pagesLabel)}</span>
          </div>
          <h3 class="book-card-title">${escapeHtml(book.title)}</h3>
          <p class="book-card-author">${escapeHtml(byPrefix)}${escapeHtml(book.author)}</p>
          <p class="book-card-synopsis">${escapeHtml(book.synopsis || book.subtitle || '')}</p>
          <div class="book-card-footer">
            <span>${escapeHtml(book.year ? String(book.year) : 'Full Edition')}</span>
            <span class="card-read-cta">${escapeHtml(ctaText)} →</span>
          </div>
        </article>
      `;
    })
    .join('');

  els.bookGrid.querySelectorAll('.book-card').forEach((card) => {
    const id = card.dataset.openBook;
    card.addEventListener('click', () => openCatalogBook(id));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCatalogBook(id);
      }
    });
  });
}

// ============================================================================
// LIVE 70,000+ ONLINE ARCHIVE SEARCH INSIDE THE UNIFIED CATALOG
// ============================================================================

async function searchOnlineArchive(query) {
  const cleanQ = query.trim();
  if (!cleanQ) {
    clearOnlineSearch();
    return;
  }

  els.clearOnlineSearchBtn.classList.remove('hidden');
  els.bookGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:36px;">${escapeHtml(t(state.prefs.uiLang, 'onlineLoadingBtn'))}</div>`;

  try {
    let rawResults = null;
    if (!IS_STATIC_HOST) {
      try {
        const res = await fetch(
          `/api/online/search?q=${encodeURIComponent(cleanQ)}&lang=${encodeURIComponent(state.filterBookTextLang)}`
        );
        if (res.ok) {
          const data = await res.json();
          rawResults = data.results || [];
        }
      } catch {
        // Fallback to client CORS search
      }
    }
    if (!rawResults) {
      rawResults = await searchOnlineArchiveClient(cleanQ, state.filterBookTextLang);
    }

    const mapped = rawResults.map((item) => {
      const id =
        item.source === 'kk-abai-qara-soz'
          ? 'online-kk-abai-qara-soz'
          : item.source === 'ru-wikisource'
            ? `online-ruws-${encodeURIComponent(item.externalId)}`
            : `online-pg-${item.externalId}`;
      return {
        id,
        source: item.source,
        externalId: item.externalId,
        bookLanguage: item.language || 'en',
        genre: item.genre || 'World Classics',
        title: item.title,
        author: item.author,
        pagesEstimate: item.pagesEstimate || '',
        synopsis: `${item.author} — ${item.title} (${item.source === 'ru-wikisource' ? 'Викитека' : 'Project Gutenberg'}).`,
        cover: item.cover || { primary: '#233329', secondary: '#141e18', accent: '#d8b46c', motif: 'olive' },
      };
    });

    state.onlineSearchResults = mapped;
    state.filterGenre = 'All';
    renderGenreFilters();
    renderCatalogGrid();
  } catch {
    showToast(t(state.prefs.uiLang, 'onlineErrorToast'));
    clearOnlineSearch();
  }
}

function clearOnlineSearch() {
  state.onlineSearchResults = null;
  els.onlineSearchInput.value = '';
  els.clearOnlineSearchBtn.classList.add('hidden');
  state.filterGenre = 'All';
  renderGenreFilters();
  renderCatalogGrid();
}

// ============================================================================
// OPEN ANY FULL BOOK (AUTO-FETCH FROM ARCHIVE IF NOT YET CACHED IN INDEXEDDB)
// ============================================================================

async function openCatalogBook(bookId) {
  const uiLang = state.prefs.uiLang;

  // 1. Check if full book with all chapters is already cached in IndexedDB
  let fullBook = state.savedFullBooks.get(bookId);
  const catalogMeta =
    getCatalogEntries().find((b) => b.id === bookId) ||
    BOOKS_CATALOG.find((b) => b.id === bookId) ||
    state.extraCatalogBooks.find((b) => b.id === bookId);

  if (!fullBook && catalogMeta && catalogMeta.chapters?.length) {
    fullBook = catalogMeta;
  }

  // 2. If not yet cached locally, download complete unabridged text live from our archive server!
  if (!fullBook && catalogMeta && catalogMeta.source) {
    const locMeta = localizeBook(catalogMeta, uiLang);
    showLoadingOverlay(locMeta.title);

    try {
      let fetchedBook = null;

      // 1. Try instant pre-bundled public-domain JSON archive first (works 100% reliably on GitHub Pages & localhost!)
      const safeSlug = catalogMeta.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      try {
        const staticRes = await fetch(`./data/books/${safeSlug}.json`);
        if (staticRes.ok) {
          const staticData = await staticRes.json();
          if (staticData?.chapters?.length) {
            fetchedBook = staticData;
          }
        }
      } catch {
        // Not pre-bundled (e.g., a book from 70,000+ live search); continue to live fetch below
      }

      // 2. If running with local/cloud Node server, try `/api/online/fetch`
      if (!fetchedBook && !IS_STATIC_HOST) {
        try {
          const fetchUrl =
            `/api/online/fetch?source=${encodeURIComponent(catalogMeta.source)}` +
            `&id=${encodeURIComponent(catalogMeta.externalId)}` +
            `&title=${encodeURIComponent(locMeta.title)}` +
            `&author=${encodeURIComponent(locMeta.author)}` +
            `&lang=${encodeURIComponent(catalogMeta.bookLanguage || 'en')}`;

          const res = await fetch(fetchUrl);
          if (res.ok) {
            const data = await res.json();
            if (data.book?.chapters?.length) fetchedBook = data.book;
          }
        } catch {
          // Fallback to direct client CORS archive fetch
        }
      }

      // 3. Fallback: direct browser CORS fetch for any of 70,000+ live-searched books
      if (!fetchedBook) {
        fetchedBook = await fetchOnlineBookClient(
          catalogMeta.source,
          catalogMeta.externalId,
          locMeta.title,
          locMeta.author,
          catalogMeta.bookLanguage || 'en'
        );
      }

      if (!fetchedBook || !fetchedBook.chapters?.length) {
        throw new Error('Book content unavailable');
      }

      // Preserve our rich curated cover, genre, and localized metadata alongside the complete chapters!
      fullBook = {
        ...fetchedBook,
        id: catalogMeta.id,
        genre: catalogMeta.genre || fetchedBook.genre,
        cover: catalogMeta.cover || fetchedBook.cover,
        year: catalogMeta.year || fetchedBook.year,
        bookLanguage: catalogMeta.bookLanguage || fetchedBook.language,
        translations: catalogMeta.translations || undefined,
      };

      await saveFullBook(fullBook);
      state.savedFullBooks.set(fullBook.id, fullBook);

      const estPages = Math.max(20, Math.round((fullBook.wordCount || 2000) / 200));
      showToast(t(uiLang, 'onlineDownloadedToast', { pages: estPages }));
    } catch (err) {
      console.error('Failed to load full book:', err);
      hideLoadingOverlay();
      showToast(t(uiLang, 'onlineErrorToast'));
      return;
    } finally {
      hideLoadingOverlay();
    }
  }

  if (!fullBook) return;

  // Open the full book in the 3D reader!
  const displayBook = localizeBook(fullBook, uiLang);
  const originalLanguage = fullBook.bookLanguage || fullBook.language || 'en';
  state.currentBookId = fullBook.id;
  state.currentBook = {
    ...displayBook,
    chapters: fullBook.chapters,
    originalLanguage,
    bookLanguage: originalLanguage,
  };

  const cover = state.currentBook.cover || { primary: '#233329', secondary: '#141e18', accent: '#d8b46c' };
  els.readerView.style.setProperty('--book-cover-primary', cover.primary);
  els.readerView.style.setProperty('--book-cover-secondary', cover.secondary);
  els.readerView.style.setProperty('--book-cover-accent', cover.accent);

  els.readerBookTitle.textContent = state.currentBook.title;
  els.tocBookTitle.textContent = state.currentBook.title;

  els.catalogView.classList.add('hidden');
  els.readerView.classList.remove('hidden');

  applyPreferences();

  requestAnimationFrame(() => {
    const saved = state.progress[fullBook.id];
    const startSpread = saved ? saved.spread : 0;
    repaginateCurrentBook(startSpread);
  });
}

function applyPreferences() {
  els.readerView.dataset.theme = state.prefs.theme;
  els.readerView.dataset.font = state.prefs.font;
  els.readerView.style.setProperty('--reading-font-size', `${state.prefs.fontSize}px`);

  els.fontSizeSlider.value = String(state.prefs.fontSize);
  els.fontSizeLabel.textContent = `${state.prefs.fontSize}px`;

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setTheme === state.prefs.theme);
  });
  document.querySelectorAll('[data-set-font]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setFont === state.prefs.font);
  });
  document.querySelectorAll('[data-set-book-lang]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.setBookLang === state.prefs.bookLang);
  });

  soundEngine.setEnabled(state.prefs.soundEnabled);
  els.soundToggleBtn.classList.toggle('active', state.prefs.soundEnabled);
  els.soundToggleBtn.querySelector('.sound-on-icon').classList.toggle('hidden', !state.prefs.soundEnabled);
  els.soundToggleBtn.querySelector('.sound-off-icon').classList.toggle('hidden', state.prefs.soundEnabled);

  writeStore(STORAGE_KEYS.PREFS, state.prefs);
}

function closeReader() {
  closeTocDrawer();
  els.appearancePanel.classList.add('hidden');
  els.readerView.classList.add('hidden');
  els.catalogView.classList.remove('hidden');
  state.currentBookId = null;
  state.currentBook = null;
  renderContinueShelf();
  renderCatalogGrid();
}

function repaginateCurrentBook(targetSpreadOrRatio = 0, isRatio = false) {
  if (!state.currentBook) return;
  const isMobile = window.innerWidth <= 820;
  bookEngine.setSinglePageMode(isMobile);

  const result = paginateBook(
    state.currentBook,
    els.staticRight,
    state.prefs.fontSize,
    state.prefs.uiLang
  );
  state.pagination = result;

  const totalSteps = isMobile ? result.pages.length : result.totalSpreads;

  let spread = 0;
  if (isRatio) {
    spread = Math.round(targetSpreadOrRatio * Math.max(0, totalSteps - 1));
  } else {
    // On mobile, start directly on Title Page (index 1) rather than Frontispiece (index 0) if fresh
    const initial = isMobile && targetSpreadOrRatio === 0 ? 1 : targetSpreadOrRatio;
    spread = Math.max(0, Math.min(initial, totalSteps - 1));
  }

  els.pageScrubber.max = String(Math.max(0, totalSteps - 1));

  // Set active translation display language before rendering spread
  const targetLang = state.prefs.bookLang;
  const origLang = state.currentBook.originalLanguage || 'en';
  const langKey = targetLang === origLang ? 'orig' : targetLang;
  for (const page of result.pages) {
    if (typeof page.setActiveLang === 'function') {
      page.setActiveLang(langKey);
    }
  }

  bookEngine.loadPages(result.pages, spread);
  renderTocDrawer();

  if (langKey !== 'orig') {
    translateSpreadAndNeighbors(spread, langKey);
  } else {
    els.translatingPill.classList.add('hidden');
  }
}

function handleSpreadChange(spreadIndex, totalSpreads) {
  if (!state.currentBook || !state.pagination) return;
  const lang = state.prefs.uiLang;
  const isSingle = bookEngine.isSinglePageMode();

  const indices = bookEngine.getPageIndicesForStep(spreadIndex);
  const firstPage = state.pagination.pages[indices[0]];
  const lastPage = state.pagination.pages[indices[indices.length - 1]];

  const chapterText =
    lastPage?.chapterLabel || firstPage?.chapterLabel || state.currentBook.author;
  els.readerChapterLabel.textContent = chapterText;

  const pct = totalSpreads <= 1 ? 100 : Math.round((spreadIndex / (totalSpreads - 1)) * 100);
  els.progressPercent.textContent = `${pct}%`;
  els.pageScrubber.value = String(spreadIndex);

  if (isSingle) {
    if (firstPage?.pageNumber) {
      els.pageIndicator.textContent = `${t(lang, 'pageSingle')} ${firstPage.pageNumber}`;
    } else if (spreadIndex <= 1) {
      els.pageIndicator.textContent = t(lang, 'titleSpread');
    } else {
      els.pageIndicator.textContent = t(lang, 'finis');
    }
  } else if (spreadIndex === 0) {
    els.pageIndicator.textContent = t(lang, 'titleSpread');
  } else if (firstPage?.pageNumber && lastPage?.pageNumber) {
    els.pageIndicator.textContent = `${t(lang, 'pagesRange')} ${firstPage.pageNumber}–${lastPage.pageNumber}`;
  } else if (firstPage?.pageNumber) {
    els.pageIndicator.textContent = `${t(lang, 'pageSingle')} ${firstPage.pageNumber}`;
  } else {
    els.pageIndicator.textContent = t(lang, 'finis');
  }

  const atStart = spreadIndex <= 0;
  const atEnd = spreadIndex >= totalSpreads - 1;
  els.prevPageBtn.disabled = atStart;
  els.nextPageBtn.disabled = atEnd;
  if (els.mobilePrevBtn) els.mobilePrevBtn.disabled = atStart;
  if (els.mobileNextBtn) els.mobileNextBtn.disabled = atEnd;

  state.progress[state.currentBook.id] = {
    spread: spreadIndex,
    totalSpreads,
    updatedAt: Date.now(),
  };
  writeStore(STORAGE_KEYS.PROGRESS, state.progress);

  updateBookmarkVisuals();
  renderTocDrawer();

  const origLang = state.currentBook.originalLanguage || 'en';
  if (state.prefs.bookLang && state.prefs.bookLang !== origLang) {
    translateSpreadAndNeighbors(spreadIndex, state.prefs.bookLang);
  }
}

// ============================================================================
// BOOKMARKS & TABLE OF CONTENTS DRAWER
// ============================================================================

function getBookBookmarks(bookId) {
  return state.bookmarks[bookId] || [];
}

function toggleCurrentBookmark() {
  if (!state.currentBook) return;
  const lang = state.prefs.uiLang;
  const bookId = state.currentBook.id;
  const spread = bookEngine.getSpread();
  const list = [...getBookBookmarks(bookId)];
  const idx = list.indexOf(spread);

  if (idx >= 0) {
    list.splice(idx, 1);
    showToast(t(lang, 'toastBookmarkRemoved'));
  } else {
    list.push(spread);
    list.sort((a, b) => a - b);
    showToast(t(lang, 'toastBookmarkAdded'));
  }

  state.bookmarks[bookId] = list;
  writeStore(STORAGE_KEYS.BOOKMARKS, state.bookmarks);
  updateBookmarkVisuals();
  renderTocDrawer();

  // Trigger live translation for the newly opened spread if reading in a translated language
  const origLang = state.currentBook.originalLanguage || 'en';
  if (state.prefs.bookLang && state.prefs.bookLang !== origLang) {
    translateSpreadAndNeighbors(spreadIndex, state.prefs.bookLang);
  }
}

function updateBookmarkVisuals() {
  if (!state.currentBook) return;
  const list = getBookBookmarks(state.currentBook.id);
  const isMarked = list.includes(bookEngine.getSpread());
  els.silkRibbon.classList.toggle('bookmarked', isMarked);
  els.bookmarkBtn.classList.toggle('active', isMarked);
  els.bookmarkCountBadge.textContent = String(list.length);
}

function openTocDrawer() {
  els.appearancePanel.classList.add('hidden');
  els.tocBackdrop.classList.remove('hidden');
  els.tocDrawer.classList.add('open');
}

function closeTocDrawer() {
  els.tocBackdrop.classList.add('hidden');
  els.tocDrawer.classList.remove('open');
}

function renderTocDrawer() {
  if (!state.currentBook || !state.pagination) return;
  const lang = state.prefs.uiLang;
  const currentSpread = bookEngine.getSpread();

  const isSingle = bookEngine.isSinglePageMode();
  const chapterItems = [
    {
      number: t(lang, 'openingSection'),
      title: t(lang, 'openingTitle'),
      spreadIndex: isSingle ? 1 : 0,
      printedPage: t(lang, 'coverShort'),
    },
    ...state.pagination.chapterSpreads.map((ch) => ({
      ...ch,
      spreadIndex: isSingle ? ch.spreadIndex * 2 : ch.spreadIndex,
    })),
  ];

  els.tocChaptersList.innerHTML = chapterItems
    .map((ch, idx) => {
      const nextStart = chapterItems[idx + 1]?.spreadIndex ?? Infinity;
      const isCurrent = currentSpread >= ch.spreadIndex && currentSpread < nextStart;
      const pageStr =
        typeof ch.printedPage === 'number'
          ? `${t(lang, 'pageShort')} ${ch.printedPage}`
          : ch.printedPage;
      return `
        <button class="drawer-item ${isCurrent ? 'current' : ''}" data-jump-spread="${ch.spreadIndex}" type="button">
          <div>
            <span class="drawer-item-num">${escapeHtml(ch.number)}</span>
            <span class="drawer-item-title">${escapeHtml(ch.title)}</span>
          </div>
          <span class="drawer-item-page">${escapeHtml(pageStr)}</span>
        </button>
      `;
    })
    .join('');

  els.tocChaptersList.querySelectorAll('[data-jump-spread]').forEach((btn) => {
    btn.addEventListener('click', () => {
      bookEngine.jumpToSpread(Number(btn.dataset.jumpSpread));
      closeTocDrawer();
    });
  });

  const marks = getBookBookmarks(state.currentBook.id);
  if (marks.length === 0) {
    els.tocBookmarksList.innerHTML = `
      <div class="drawer-empty">${escapeHtml(t(lang, 'noBookmarks')).replace(/\n/g, '<br />')}</div>
    `;
  } else {
    els.tocBookmarksList.innerHTML = marks
      .map((spread) => {
        const left = state.pagination.pages[spread * 2];
        const right = state.pagination.pages[spread * 2 + 1];
        const label = right?.chapterLabel || left?.chapterLabel || t(lang, 'titleSpread');
        const pg = left?.pageNumber
          ? `${t(lang, 'pagesRange')} ${left.pageNumber}–${right?.pageNumber || left.pageNumber}`
          : t(lang, 'titleSpread');
        return `
          <button class="drawer-item ${spread === currentSpread ? 'current' : ''}" data-jump-spread="${spread}" type="button">
            <div>
              <span class="drawer-item-num">${escapeHtml(pg)}</span>
              <span class="drawer-item-title">${escapeHtml(label)}</span>
            </div>
            <span class="drawer-item-page">${escapeHtml(t(lang, 'jumpTo'))}</span>
          </button>
        `;
      })
      .join('');

    els.tocBookmarksList.querySelectorAll('[data-jump-spread]').forEach((btn) => {
      btn.addEventListener('click', () => {
        bookEngine.jumpToSpread(Number(btn.dataset.jumpSpread));
        closeTocDrawer();
      });
    });
  }
}

// ============================================================================
// BIND YOUR OWN BOOK (.FB2, .EPUB, .TXT, .MD)
// ============================================================================

function openImportModal() {
  state.pendingParsedFile = null;
  els.importFileStatus.classList.add('hidden');
  els.importBackdrop.classList.remove('hidden');
  els.importTitle.focus();
}

function closeImportModal() {
  state.pendingParsedFile = null;
  els.importBackdrop.classList.add('hidden');
}

// ============================================================================
// EVENT LISTENERS
// ============================================================================

function bindEvents() {
  // Global UI language switcher
  document.querySelectorAll('[data-switch-lang]').forEach((btn) => {
    btn.addEventListener('click', () => switchGlobalLanguage(btn.dataset.switchLang));
  });

  document.querySelectorAll('[data-set-book-lang]').forEach((btn) => {
    btn.addEventListener('click', () => switchBookLanguageOnly(btn.dataset.setBookLang));
  });

  // Online Archive Search inside Unified Catalog
  els.onlineSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    searchOnlineArchive(els.onlineSearchInput.value);
  });

  els.clearOnlineSearchBtn.addEventListener('click', clearOnlineSearch);

  document.querySelectorAll('[data-book-text-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-book-text-lang]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filterBookTextLang = btn.dataset.bookTextLang;
      if (state.onlineSearchResults && els.onlineSearchInput.value.trim()) {
        searchOnlineArchive(els.onlineSearchInput.value);
      } else {
        renderCatalogGrid();
      }
    });
  });

  // Local instant catalog search & sort
  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderCatalogGrid();
  });

  els.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderCatalogGrid();
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    state.filterGenre = 'All';
    state.filterBookTextLang = 'all';
    state.searchQuery = '';
    els.searchInput.value = '';
    document.querySelectorAll('[data-book-text-lang]').forEach((b) =>
      b.classList.toggle('active', b.dataset.bookTextLang === 'all')
    );
    clearOnlineSearch();
  });

  // Reader navigation
  els.backToCatalog.addEventListener('click', closeReader);
  els.prevPageBtn.addEventListener('click', () => bookEngine.turnReverse());
  els.nextPageBtn.addEventListener('click', () => bookEngine.turnForward());
  els.mobilePrevBtn?.addEventListener('click', () => bookEngine.turnReverse());
  els.mobileNextBtn?.addEventListener('click', () => bookEngine.turnForward());

  els.bookSpread.addEventListener('click', (e) => {
    if (e.target.closest('[data-action="return-library"]')) {
      closeReader();
    }
  });

  els.pageScrubber.addEventListener('change', (e) => {
    bookEngine.jumpToSpread(Number(e.target.value));
  });

  els.bookmarkBtn.addEventListener('click', toggleCurrentBookmark);
  els.silkRibbon.addEventListener('click', toggleCurrentBookmark);

  els.soundToggleBtn.addEventListener('click', () => {
    state.prefs.soundEnabled = !state.prefs.soundEnabled;
    applyPreferences();
    showToast(t(state.prefs.uiLang, state.prefs.soundEnabled ? 'toastSoundOn' : 'toastSoundOff'));
  });

  // Appearance popover
  els.appearanceToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    els.appearancePanel.classList.toggle('hidden');
  });

  document.addEventListener('click', (e) => {
    if (
      !els.appearancePanel.classList.contains('hidden') &&
      !els.appearancePanel.contains(e.target) &&
      !els.appearanceToggleBtn.contains(e.target)
    ) {
      els.appearancePanel.classList.add('hidden');
    }
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.theme = btn.dataset.setTheme;
      applyPreferences();
    });
  });

  document.querySelectorAll('[data-set-font]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ratio =
        bookEngine.getTotalSpreads() > 1
          ? bookEngine.getSpread() / (bookEngine.getTotalSpreads() - 1)
          : 0;
      state.prefs.font = btn.dataset.setFont;
      applyPreferences();
      requestAnimationFrame(() => repaginateCurrentBook(ratio, true));
    });
  });

  const updateFontSize = (nextSize) => {
    const clamped = Math.max(13, Math.min(20, nextSize));
    if (clamped === state.prefs.fontSize) return;
    const ratio =
      bookEngine.getTotalSpreads() > 1
        ? bookEngine.getSpread() / (bookEngine.getTotalSpreads() - 1)
        : 0;
    state.prefs.fontSize = clamped;
    applyPreferences();
    requestAnimationFrame(() => repaginateCurrentBook(ratio, true));
  };

  els.fontSizeSlider.addEventListener('input', (e) => updateFontSize(Number(e.target.value)));
  els.fontDecBtn.addEventListener('click', () => updateFontSize(state.prefs.fontSize - 1));
  els.fontIncBtn.addEventListener('click', () => updateFontSize(state.prefs.fontSize + 1));

  els.fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // TOC Drawer
  els.tocToggleBtn.addEventListener('click', openTocDrawer);
  els.closeTocBtn.addEventListener('click', closeTocDrawer);
  els.tocBackdrop.addEventListener('click', closeTocDrawer);

  els.tabChapters.addEventListener('click', () => {
    els.tabChapters.classList.add('active');
    els.tabBookmarks.classList.remove('active');
    els.tocChaptersList.classList.remove('hidden');
    els.tocBookmarksList.classList.add('hidden');
  });

  els.tabBookmarks.addEventListener('click', () => {
    els.tabBookmarks.classList.add('active');
    els.tabChapters.classList.remove('active');
    els.tocBookmarksList.classList.remove('hidden');
    els.tocChaptersList.classList.add('hidden');
  });

  // Import Modal (.FB2, .EPUB, .TXT, .MD)
  els.openImportBtn.addEventListener('click', openImportModal);
  els.closeImportBtn.addEventListener('click', closeImportModal);
  els.cancelImportBtn.addEventListener('click', closeImportModal);
  els.importBackdrop.addEventListener('click', (e) => {
    if (e.target === els.importBackdrop) closeImportModal();
  });

  els.bindingColorPicks.querySelectorAll('.color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      els.bindingColorPicks.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      state.selectedBinding = {
        primary: dot.dataset.primary,
        secondary: dot.dataset.secondary,
      };
    });
  });

  els.importFile.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let parsed = null;
      // Prefer fast server-side Node parser when running with local/cloud server; skip cleanly on GitHub Pages
      if (!IS_STATIC_HOST) {
        try {
          const upRes = await fetch(`/api/upload-book?name=${encodeURIComponent(file.name)}`, {
            method: 'POST',
            body: file,
          });
          if (upRes.ok) {
            const upData = await upRes.json();
            if (upData.book?.chapters?.length) {
              parsed = upData.book;
            }
          }
        } catch {
          // Fallback to browser parser
        }
      }

      if (!parsed) {
        parsed = await importBookFile(file);
      }

      state.pendingParsedFile = parsed;
      if (parsed.title) {
        els.importTitle.value = parsed.title;
      }
      if (parsed.author) {
        els.importAuthor.value = parsed.author;
      }
      const words = parsed.chapters.reduce(
        (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
        0
      );
      els.importFileStatus.textContent = t(state.prefs.uiLang, 'fileParsedInfo', {
        title: parsed.title,
        chapters: parsed.chapters.length,
        words: words.toLocaleString(),
      });
      els.importFileStatus.classList.remove('hidden');
    } catch (err) {
      console.error('File parse failed:', err);
      showToast(t(state.prefs.uiLang, 'onlineErrorToast'));
    }
  });

  els.importForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = els.importTitle.value.trim();
    const rawText = els.importText.value.trim();
    if (!title) return;
    if (!state.pendingParsedFile && !rawText) return;

    const lang = state.prefs.uiLang;
    const parsed = state.pendingParsedFile || parsePlainTextBook(rawText, title);
    const chapters = parsed.chapters;
    const wordCount = chapters.reduce(
      (sum, ch) => sum + ch.paragraphs.join(' ').split(/\s+/).length,
      0
    );

    const newBook = {
      id: parsed.id || `custom-${Date.now()}`,
      source: parsed.source || undefined,
      externalId: parsed.externalId || undefined,
      title,
      subtitle: t(lang, 'customEditionSubtitle'),
      author: els.importAuthor.value.trim() || parsed.author || 'Folio',
      year: parsed.year || new Date().getFullYear(),
      genre: els.importGenre.value || 'Personal Edition',
      bookLanguage: parsed.bookLanguage || lang,
      wordCount,
      pagesEstimate: Math.max(10, Math.round(wordCount / 200)),
      readMinutes: Math.max(2, Math.round(wordCount / 220)),
      featured: true,
      coverImage: parsed.coverImage || null,
      cover: {
        primary: state.selectedBinding.primary,
        secondary: state.selectedBinding.secondary,
        accent: '#d8b46c',
        motif: 'shanyrak',
      },
      synopsis: parsed.synopsis || chapters[0]?.paragraphs[0]?.slice(0, 160) || '',
      epigraph: `«${title}»`,
      chapters,
    };

    try {
      await saveFullBook(newBook);
    } catch {
      // Fallback
    }

    state.savedFullBooks.set(newBook.id, newBook);
    state.localFolderBooks = [
      newBook,
      ...state.localFolderBooks.filter((b) => b.id !== newBook.id),
    ];
    els.importForm.reset();
    closeImportModal();
    renderGenreFilters();
    renderCatalogGrid();
    showToast(t(lang, 'toastBookBound', { title }));
    openCatalogBook(newBook.id);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (!els.importBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeImportModal();
      return;
    }

    if (!state.currentBook) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      bookEngine.turnForward();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      bookEngine.turnReverse();
    } else if (e.key === 'Escape') {
      if (els.tocDrawer.classList.contains('open')) {
        closeTocDrawer();
      } else if (!els.appearancePanel.classList.contains('hidden')) {
        els.appearancePanel.classList.add('hidden');
      } else {
        closeReader();
      }
    } else if (e.key.toLowerCase() === 'b') {
      toggleCurrentBookmark();
    } else if (e.key.toLowerCase() === 't') {
      if (els.tocDrawer.classList.contains('open')) closeTocDrawer();
      else openTocDrawer();
    } else if (e.key.toLowerCase() === 'm') {
      els.soundToggleBtn.click();
    } else if (e.key.toLowerCase() === 'f') {
      els.fullscreenBtn.click();
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!state.currentBook) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const ratio =
        bookEngine.getTotalSpreads() > 1
          ? bookEngine.getSpread() / (bookEngine.getTotalSpreads() - 1)
          : 0;
      repaginateCurrentBook(ratio, true);
    }, 220);
  });
}

// ============================================================================
// INIT
// ============================================================================

async function loadLocalUserBooksFolder() {
  if (IS_STATIC_HOST) return;
  try {
    const res = await fetch('/api/local-books');
    if (!res.ok) return;
    const data = await res.json();
    const books = data.books || [];
    if (books.length > 0) {
      state.localFolderBooks = books;
      renderHero();
      renderGenreFilters();
      renderCatalogGrid();
    }
  } catch (err) {
    console.error('Failed loading user_books folder:', err);
  }
}

async function loadExtraCatalogBooks() {
  try {
    const res = await fetch('./data/books/extra-catalog.json');
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn('Extra catalog load skipped:', err.message);
    return [];
  }
}

async function init() {
  applyPreferences();
  applyUiLanguage();
  bindEvents();

  const [savedDbBooks, extraBooks] = await Promise.all([
    loadSavedBooks(),
    loadExtraCatalogBooks(),
  ]);
  for (const book of savedDbBooks) {
    state.savedFullBooks.set(book.id, book);
  }
  state.extraCatalogBooks = extraBooks;

  renderHero();
  renderContinueShelf();
  renderGenreFilters();
  renderCatalogGrid();

  // Auto-load any personal .epub / .fb2 books placed in user_books/
  await loadLocalUserBooksFolder();
}

init();
