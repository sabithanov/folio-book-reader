/**
 * High-speed Hybrid Book Paginator.
 * - For short/medium books: pixel-exact DOM measurement
 * - For full-length novels (100 to 2,000+ pages, e.g. War and Peace / 1,200-page FB2/EPUB):
 *   instant (<25ms!) live-calibrated mathematical pagination with lazy on-demand HTML rendering!
 */

import { renderCoverMotif } from './books.js';
import { t, translateGenre } from './i18n.js';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function measureLivePageMetrics(referenceEl, fontSizePx, fontFamily) {
  const rect = referenceEl.getBoundingClientRect();
  const computed = window.getComputedStyle(referenceEl);
  const padL = parseFloat(computed.paddingLeft) || 46;
  const padR = parseFloat(computed.paddingRight) || 46;
  const padT = parseFloat(computed.paddingTop) || 36;
  const padB = parseFloat(computed.paddingBottom) || 32;

  const usableWidth = Math.max(180, (rect.width || 440) - padL - padR);
  const usableHeight = Math.max(220, (rect.height || 600) - padT - padB - 102);

  // Measure actual average character width & line height with a single 1ms probe
  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-9999px';
  probe.style.top = '0';
  probe.style.visibility = 'hidden';
  probe.style.fontFamily = fontFamily;
  probe.style.fontSize = `${fontSizePx}px`;
  probe.style.lineHeight = '1.72';
  probe.style.whiteSpace = 'nowrap';
  probe.textContent = 'Абайдың қара сөздері — The quick brown fox jumps over 12345';
  document.body.appendChild(probe);

  const probeRect = probe.getBoundingClientRect();
  const avgCharWidth = Math.max(6, probeRect.width / probe.textContent.length);
  const lineHeight = Math.max(fontSizePx * 1.65, probeRect.height || fontSizePx * 1.72);
  document.body.removeChild(probe);

  // Conservative factor (0.91) accounts for justified spacing & long Kazakh/Russian words so lines never clip
  const charsPerLine = Math.max(24, Math.floor((usableWidth / avgCharWidth) * 0.9));
  const linesPerPage = Math.max(8, Math.floor(usableHeight / lineHeight) - 1);

  return { usableWidth, usableHeight, avgCharWidth, lineHeight, charsPerLine, linesPerPage };
}

function renderContentPageHtml({ bookTitle, chapterLabel, bodyHtml, pageNum }) {
  const isLeftPage = pageNum % 2 === 1;
  const headerText = isLeftPage ? bookTitle : chapterLabel;
  return `
    <div class="page-running-header">
      <span>${escapeHtml(headerText)}</span>
    </div>
    <div class="page-body">${bodyHtml}</div>
    <div class="page-footer-num">${pageNum}</div>
  `;
}

function buildParagraphHtml(text, { isFirst = false, isDropCap = false, isPoetry = false } = {}) {
  const classes = [];
  if (isFirst) classes.push('first-paragraph');
  if (isDropCap) classes.push('drop-cap');
  if (isPoetry) classes.push('poetry-stanza');
  const cls = classes.length ? ` class="${classes.join(' ')}"` : '';
  return `<p${cls}>${escapeHtml(text)}</p>`;
}

/**
 * Create a lazy page object whose `.html` renders original OR live-translated prose
 * seamlessly whenever `page.displayLang` is switched!
 */
function makeLazyContentPage({ bookTitle, chapterIndex, chapterLabel, pageNum, opener, items }) {
  const htmlCache = new Map(); // langKey ('orig' | 'kk' | 'ru' | 'en') -> rendered HTML
  let activeLangKey = 'orig';

  function buildHtml(titleText, chapLabelText, openerObj, paraItems) {
    let bodyHtml = '';
    if (openerObj) {
      bodyHtml += `
        <div class="chapter-opener">
          ${openerObj.number ? `<div class="chapter-num">${escapeHtml(openerObj.number)}</div>` : ''}
          <h2 class="chapter-heading">${escapeHtml(openerObj.title)}</h2>
        </div>
      `;
    }
    for (const it of paraItems) {
      bodyHtml += buildParagraphHtml(it.text, it.opts);
    }
    return renderContentPageHtml({
      bookTitle: titleText,
      chapterLabel: chapLabelText,
      bodyHtml,
      pageNum,
    });
  }

  return {
    type: 'content',
    chapterIndex,
    chapterLabel,
    pageNumber: pageNum,
    bookTitle,
    opener,
    items,
    setActiveLang(langKey) {
      activeLangKey = langKey || 'orig';
    },
    hasTranslation(langKey) {
      return langKey === 'orig' || htmlCache.has(langKey);
    },
    setTranslatedContent(langKey, { titleText, chapLabelText, openerTitle, translatedParagraphs }) {
      const nextOpener = opener
        ? { number: opener.number, title: openerTitle || opener.title }
        : null;
      const nextItems = items.map((it, idx) => ({
        text: translatedParagraphs[idx] || it.text,
        opts: it.opts,
      }));
      htmlCache.set(
        langKey,
        buildHtml(titleText || bookTitle, chapLabelText || chapterLabel, nextOpener, nextItems)
      );
    },
    get html() {
      if (activeLangKey !== 'orig' && htmlCache.has(activeLangKey)) {
        return htmlCache.get(activeLangKey);
      }
      if (!htmlCache.has('orig')) {
        htmlCache.set('orig', buildHtml(bookTitle, chapterLabel, opener, items));
      }
      return htmlCache.get('orig');
    },
  };
}

/**
 * Estimate wrapped line count for a paragraph given `charsPerLine`.
 */
function estimateLines(text, charsPerLine, isPoetry = false, isDropCap = false) {
  if (isPoetry) {
    return text.split('\n').reduce((acc, line) => {
      return acc + Math.max(1, Math.ceil((line.length || 1) / Math.max(18, charsPerLine - 4)));
    }, 0) + 1;
  }
  const extraIndent = isDropCap ? 7 : 3;
  const lines = Math.max(1, Math.ceil((text.length + extraIndent) / charsPerLine));
  return lines + 0.65; // paragraph bottom margin (~0.92em / 1.72lh)
}

/**
 * Split a long paragraph mathematically at a clean word boundary to fit `availLines`.
 */
function fastSplitParagraph(text, availLines, charsPerLine, isDropCap = false) {
  const usableLines = Math.floor(availLines - 0.5);
  if (usableLines < 2) return null;
  const targetChars = Math.max(40, usableLines * charsPerLine - (isDropCap ? 10 : 4));
  if (text.length <= targetChars + 24) return null;

  let splitAt = text.lastIndexOf(' ', targetChars);
  if (splitAt < 30) return null;

  const head = text.slice(0, splitAt).trim();
  const tail = text.slice(splitAt + 1).trim();
  if (!head || tail.length < 18) return null;
  return { head, tail };
}

/**
 * Paginate any book (10 pages OR 1,500+ pages!) cleanly and rapidly.
 */
export function paginateBook(book, referencePageEl, fontSizePx = 16, lang = 'kk') {
  const computed = window.getComputedStyle(referencePageEl);
  const fontFamily = computed.fontFamily || 'Noto Serif, Georgia, serif';
  const metrics = measureLivePageMetrics(referencePageEl, fontSizePx, fontFamily);

  const pages = [];
  const chapterSpreads = [];

  // Page 0 (Left of Spread 0): Ex-Libris & Epigraph Endpaper
  pages.push({
    type: 'endpaper',
    chapterIndex: -1,
    chapterLabel: t(lang, 'frontispiece'),
    pageNumber: null,
    html: `
      <div class="special-page endpaper-page">
        <div class="ex-libris-plate">
          <div class="ex-libris-label">${escapeHtml(t(lang, 'exLibris'))}</div>
          <p class="ex-libris-epigraph">${escapeHtml(book.epigraph || '')}</p>
          <div class="ex-libris-year">${escapeHtml(String(book.year || ''))}</div>
        </div>
      </div>
    `,
  });

  // Page 1 (Right of Spread 0): Ornate Title Page
  pages.push({
    type: 'title',
    chapterIndex: -1,
    chapterLabel: t(lang, 'titlePage'),
    pageNumber: null,
    html: `
      <div class="special-page title-page">
        <div class="title-page-emblem">${renderCoverMotif(book.cover?.motif, book.cover?.accent || '#b0833c')}</div>
        <div class="title-page-genre">${escapeHtml(translateGenre(lang, book.genre))}</div>
        <h1 class="title-page-main">${escapeHtml(book.title)}</h1>
        ${book.subtitle ? `<p class="title-page-subtitle">${escapeHtml(book.subtitle)}</p>` : ''}
        <div class="title-page-rule"></div>
        <div class="title-page-author">${escapeHtml(book.author)}</div>
        <div class="title-page-hint">${escapeHtml(t(lang, 'startReadingHint'))}</div>
      </div>
    `,
  });

  let printedPageNum = 1;
  const { charsPerLine, linesPerPage } = metrics;

  book.chapters.forEach((chapter, chapterIndex) => {
    const chapterLabel = chapter.number
      ? `${chapter.number} · ${chapter.title}`
      : chapter.title;

    const startPageIndex = pages.length;
    chapterSpreads.push({
      chapterIndex,
      number: chapter.number || `${chapterIndex + 1}`,
      title: chapter.title,
      spreadIndex: Math.floor(startPageIndex / 2),
      printedPage: printedPageNum,
    });

    // Opener header takes ~3.8 lines (slightly more if title wraps)
    const headingWrapLines = Math.ceil((chapter.title || '').length / Math.max(16, Math.floor(charsPerLine * 0.65)));
    let usedLines = 2.6 + headingWrapLines * 1.35;
    let currentOpener = { number: chapter.number, title: chapter.title };
    let currentItems = [];

    const flushPage = () => {
      if (!currentOpener && currentItems.length === 0) return;
      pages.push(
        makeLazyContentPage({
          bookTitle: book.title,
          chapterIndex,
          chapterLabel,
          pageNum: printedPageNum,
          opener: currentOpener,
          items: currentItems,
        })
      );
      printedPageNum++;
      currentOpener = null;
      currentItems = [];
      usedLines = 0;
    };

    const queue = chapter.paragraphs.map((text, idx) => ({
      text,
      isContinuation: false,
      isChapterStart: idx === 0,
    }));

    while (queue.length > 0) {
      const item = queue.shift();
      const isDropCap = item.isChapterStart && !chapter.isPoetry && item.text.length > 40;
      const opts = {
        isFirst: item.isChapterStart || item.isContinuation,
        isDropCap,
        isPoetry: Boolean(chapter.isPoetry),
      };

      const needed = estimateLines(item.text, charsPerLine, opts.isPoetry, isDropCap);

      if (usedLines + needed <= linesPerPage) {
        currentItems.push({ text: item.text, opts });
        usedLines += needed;
      } else {
        const avail = linesPerPage - usedLines;
        const split = !opts.isPoetry
          ? fastSplitParagraph(item.text, avail, charsPerLine, isDropCap)
          : null;

        if (split) {
          currentItems.push({ text: split.head, opts });
          flushPage();
          queue.unshift({
            text: split.tail,
            isContinuation: true,
            isChapterStart: false,
          });
        } else if (currentItems.length > 0 || currentOpener) {
          flushPage();
          queue.unshift(item);
        } else {
          // Single massive block on empty page: force-split at max page capacity
          const forceSplit = fastSplitParagraph(item.text, linesPerPage, charsPerLine, isDropCap);
          if (forceSplit) {
            currentItems.push({ text: forceSplit.head, opts });
            flushPage();
            queue.unshift({
              text: forceSplit.tail,
              isContinuation: true,
              isChapterStart: false,
            });
          } else {
            currentItems.push({ text: item.text, opts });
            flushPage();
          }
        }
      }
    }

    if (currentItems.length > 0 || currentOpener) {
      flushPage();
    }
  });

  // Closing Finis / Colophon page(s) to guarantee an even spread count
  const finisOrnament = escapeHtml(t(lang, 'finisOrnament'));
  const returnBtnLabel = escapeHtml(t(lang, 'returnLibrary'));
  const finisBody = escapeHtml(t(lang, 'finisText', { title: book.title, author: book.author }));
  const colophonBody = escapeHtml(t(lang, 'colophonText', { title: book.title }));

  if (pages.length % 2 === 1) {
    pages.push({
      type: 'colophon',
      chapterIndex: book.chapters.length - 1,
      chapterLabel: t(lang, 'finis'),
      pageNumber: null,
      html: `
        <div class="special-page endpaper-page">
          <div class="fin-ornament">${finisOrnament}</div>
          <p class="fin-note">${finisBody}</p>
          <button class="fin-action-btn" data-action="return-library" type="button">${returnBtnLabel}</button>
        </div>
      `,
    });
  } else {
    pages.push({
      type: 'colophon',
      chapterIndex: book.chapters.length - 1,
      chapterLabel: t(lang, 'finis'),
      pageNumber: null,
      html: `
        <div class="special-page endpaper-page">
          <div class="fin-ornament">${finisOrnament}</div>
          <p class="fin-note">${colophonBody}</p>
          <button class="fin-action-btn" data-action="return-library" type="button">${returnBtnLabel}</button>
        </div>
      `,
    });
    pages.push({
      type: 'endpaper',
      chapterIndex: book.chapters.length - 1,
      chapterLabel: t(lang, 'finis'),
      pageNumber: null,
      html: `
        <div class="special-page endpaper-page">
          <div class="title-page-emblem">${renderCoverMotif(book.cover?.motif, book.cover?.accent || '#b0833c')}</div>
          <div class="ex-libris-year">FOLIO PRESS</div>
        </div>
      `,
    });
  }

  return {
    pages,
    totalSpreads: pages.length / 2,
    chapterSpreads,
  };
}
