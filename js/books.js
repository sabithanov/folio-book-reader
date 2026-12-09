/**
 * Unified Catalog of 20 COMPLETE, UNABRIDGED Public-Domain Full-Length Books
 * (100 to 1,400+ pages each) fetched live from Kazakh Wikibooks, Russian Wikisource,
 * and Project Gutenberg, then cached locally in IndexedDB for instant offline reading.
 */

export const COVER_MOTIFS = {
  shanyrak: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="46" fill="none" stroke="${accent}" stroke-width="1.6"/>
      <circle cx="60" cy="60" r="37" fill="none" stroke="${accent}" stroke-width="1" opacity="0.8"/>
      <path d="M25 60 Q60 32 95 60" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <path d="M25 60 Q60 88 95 60" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <path d="M60 25 Q32 60 60 95" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <path d="M60 25 Q88 60 60 95" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <line x1="28" y1="28" x2="92" y2="92" stroke="${accent}" stroke-width="0.9" opacity="0.6"/>
      <line x1="92" y1="28" x2="28" y2="92" stroke="${accent}" stroke-width="0.9" opacity="0.6"/>
      <circle cx="60" cy="60" r="7" fill="${accent}" opacity="0.25" stroke="${accent}" stroke-width="1.2"/>
    </svg>
  `,
  compass: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="46" fill="none" stroke="${accent}" stroke-width="1.2" opacity="0.65"/>
      <circle cx="60" cy="60" r="38" fill="none" stroke="${accent}" stroke-width="0.7" stroke-dasharray="2 3" opacity="0.55"/>
      <polygon points="60,12 67,53 108,60 67,67 60,108 53,67 12,60 53,53" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <polygon points="60,24 64,56 96,60 64,64 60,96 56,64 24,60 56,56" fill="${accent}" opacity="0.22"/>
      <circle cx="60" cy="60" r="5" fill="${accent}"/>
    </svg>
  `,
  astrolabe: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="46" fill="none" stroke="${accent}" stroke-width="1.4"/>
      <ellipse cx="60" cy="60" rx="46" ry="18" fill="none" stroke="${accent}" stroke-width="1" opacity="0.75" transform="rotate(-28 60 60)"/>
      <ellipse cx="60" cy="60" rx="46" ry="18" fill="none" stroke="${accent}" stroke-width="1" opacity="0.75" transform="rotate(28 60 60)"/>
      <circle cx="60" cy="60" r="16" fill="none" stroke="${accent}" stroke-width="1.2"/>
      <circle cx="60" cy="60" r="4" fill="${accent}"/>
      <circle cx="91" cy="37" r="3.5" fill="${accent}"/>
    </svg>
  `,
  keyhole: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <rect x="26" y="14" width="68" height="92" rx="34" fill="none" stroke="${accent}" stroke-width="1.3" opacity="0.75"/>
      <rect x="33" y="21" width="54" height="78" rx="27" fill="none" stroke="${accent}" stroke-width="0.8" stroke-dasharray="2 3" opacity="0.5"/>
      <circle cx="60" cy="49" r="11" fill="none" stroke="${accent}" stroke-width="1.6"/>
      <path d="M54 58 L48 86 L72 86 L66 58" fill="${accent}" opacity="0.22" stroke="${accent}" stroke-width="1.4"/>
      <circle cx="60" cy="49" r="3.5" fill="${accent}"/>
    </svg>
  `,
  olive: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="44" fill="none" stroke="${accent}" stroke-width="1.1" opacity="0.6"/>
      <path d="M60 98 C44 82, 34 62, 36 32" fill="none" stroke="${accent}" stroke-width="1.4"/>
      <path d="M60 98 C76 82, 86 62, 84 32" fill="none" stroke="${accent}" stroke-width="1.4"/>
      <ellipse cx="42" cy="46" rx="9" ry="4" transform="rotate(-35 42 46)" fill="${accent}" opacity="0.35"/>
      <ellipse cx="38" cy="64" rx="9" ry="4" transform="rotate(-20 38 64)" fill="${accent}" opacity="0.35"/>
      <ellipse cx="46" cy="79" rx="9" ry="4" transform="rotate(-10 46 79)" fill="${accent}" opacity="0.35"/>
      <ellipse cx="78" cy="46" rx="9" ry="4" transform="rotate(35 78 46)" fill="${accent}" opacity="0.35"/>
      <ellipse cx="82" cy="64" rx="9" ry="4" transform="rotate(20 82 64)" fill="${accent}" opacity="0.35"/>
      <ellipse cx="74" cy="79" rx="9" ry="4" transform="rotate(10 74 79)" fill="${accent}" opacity="0.35"/>
      <circle cx="60" cy="24" r="4.5" fill="none" stroke="${accent}" stroke-width="1.3"/>
    </svg>
  `,
  lantern: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <path d="M60 14 L60 26" stroke="${accent}" stroke-width="1.5"/>
      <path d="M44 26 L76 26 L84 40 L36 40 Z" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <rect x="40" y="40" width="40" height="44" fill="${accent}" opacity="0.14" stroke="${accent}" stroke-width="1.3"/>
      <path d="M60 52 C65 59, 65 67, 60 72 C55 67, 55 59, 60 52 Z" fill="${accent}" opacity="0.85"/>
      <path d="M36 84 L84 84 L74 96 L46 96 Z" fill="none" stroke="${accent}" stroke-width="1.3"/>
    </svg>
  `,
  crescent: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <path d="M72 22 A38 38 0 1 0 94 82 A30 30 0 1 1 72 22 Z" fill="${accent}" opacity="0.28" stroke="${accent}" stroke-width="1.4"/>
      <polygon points="79,34 81,40 87,40 82,44 84,50 79,46 74,50 76,44 71,40 77,40" fill="${accent}" opacity="0.85"/>
      <circle cx="60" cy="60" r="47" fill="none" stroke="${accent}" stroke-width="0.8" opacity="0.45"/>
    </svg>
  `,
  waves: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="46" fill="none" stroke="${accent}" stroke-width="1.3"/>
      <path d="M20 56 Q35 42, 50 56 T80 56 T100 56" fill="none" stroke="${accent}" stroke-width="1.5"/>
      <path d="M22 69 Q37 55, 52 69 T82 69 T98 69" fill="none" stroke="${accent}" stroke-width="1.3" opacity="0.8"/>
      <path d="M28 82 Q43 70, 58 82 T88 82" fill="none" stroke="${accent}" stroke-width="1.1" opacity="0.6"/>
    </svg>
  `,
  clockwork: (accent) => `
    <svg viewBox="0 0 120 120" class="cover-emblem" aria-hidden="true">
      <circle cx="60" cy="60" r="44" fill="none" stroke="${accent}" stroke-width="1.4"/>
      <circle cx="60" cy="60" r="35" fill="none" stroke="${accent}" stroke-width="0.8" stroke-dasharray="3 4"/>
      <circle cx="60" cy="60" r="18" fill="${accent}" opacity="0.16" stroke="${accent}" stroke-width="1.2"/>
      <line x1="60" y1="60" x2="60" y2="28" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="60" y1="60" x2="82" y2="70" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/>
      <circle cx="60" cy="60" r="3.5" fill="${accent}"/>
    </svg>
  `,
};

export const BOOKS_CATALOG = [
  {
    id: 'online-kk-abai-qara-soz',
    source: 'kk-abai-qara-soz',
    externalId: 'abai-45-qara-soz',
    bookLanguage: 'kk',
    genre: 'Kazakh Classics',
    year: 1898,
    pagesEstimate: 160,
    readMinutes: 85,
    featured: true,
    cover: { primary: '#1b3a4b', secondary: '#0d202b', accent: '#e2bd6b', motif: 'shanyrak' },
    translations: {
      kk: {
        title: 'Абайдың қара сөздері',
        subtitle: 'Толық нұсқа (Ғақлия)',
        author: 'Абай Құнанбайұлы',
        synopsis: 'Ұлы қазақ ойшылы Абай Құнанбайұлының өмір, ғылым, еңбек, ар-ождан және адамгершілік туралы толық қара сөздер жинағы.',
        epigraph: '«Ғылым таппай мақтанба, орын таппай баптанба…»',
      },
      ru: {
        title: 'Слова назидания (Қара сөздер)',
        subtitle: 'Полное издание на казахском языке',
        author: 'Абай Кунанбаев',
        synopsis: 'Полное собрание философских «Слов назидания» великого казахского мыслителя Абая Кунанбаева (оригинал на казахском языке).',
        epigraph: '«Не хвались, пока не обретёшь знание…»',
      },
      en: {
        title: 'The Book of Words (Qara Sözder)',
        subtitle: 'Complete Original Kazakh Edition',
        author: 'Abai Qunanbaiuly',
        synopsis: 'The complete philosophical prose masterpiece of Abai Qunanbaiuly on wisdom, education, ethics, and humanity (in original Kazakh).',
        epigraph: '“Do not boast before you have gained true knowledge…”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Капитанская дочка (Пушкин)'),
    source: 'ru-wikisource',
    externalId: 'Капитанская дочка (Пушкин)',
    bookLanguage: 'ru',
    genre: 'World Classics',
    year: 1836,
    pagesEstimate: 440,
    readMinutes: 210,
    featured: true,
    cover: { primary: '#3c1820', secondary: '#1e0b10', accent: '#e2b574', motif: 'compass' },
    translations: {
      kk: {
        title: 'Капитан қызы (Капитанская дочка)',
        subtitle: 'Толық тарихи роман (орыс тілінде)',
        author: 'Александр Пушкин',
        synopsis: 'Пугачёв көтерілісі дәуіріндегі ар-намыс, махаббат пен адалдық туралы А. С. Пушкиннің толық тарихи романы.',
        epigraph: '«Береги честь смолоду.»',
      },
      ru: {
        title: 'Капитанская дочка',
        subtitle: 'Полный текст романа',
        author: 'Александр Пушкин',
        synopsis: 'Полный текст бессмертного исторического романа А. С. Пушкина о чести, любви и испытаниях в эпоху пугачёвского восстания.',
        epigraph: '«Береги честь смолоду.»',
      },
      en: {
        title: 'The Captain’s Daughter',
        subtitle: 'Complete Russian Edition',
        author: 'Alexander Pushkin',
        synopsis: 'Pushkin’s complete historical novel of honor, loyalty, and love during the Pugachev Rebellion (complete text in Russian).',
        epigraph: '“Guard your honor from your youth.”',
      },
    },
  },
  {
    id: 'online-pg-2600',
    source: 'gutenberg',
    externalId: '2600',
    bookLanguage: 'en',
    genre: 'World Classics',
    year: 1869,
    pagesEstimate: 1400,
    readMinutes: 1800,
    featured: true,
    cover: { primary: '#233329', secondary: '#141e18', accent: '#e2bd6b', motif: 'olive' },
    translations: {
      kk: {
        title: 'Соғыс және бейбітшілік (War and Peace)',
        subtitle: 'Толық роман-эпопея (~1400 бет, ағылшынша)',
        author: 'Лев Толстой',
        synopsis: 'Лев Толстойдың 560 000+ сөзден тұратын әйгілі толық роман-эпопеясы — махаббат, тарих және адам тағдырының ұлы панорамасы.',
        epigraph: '«Nothing is stronger than patience and time.»',
      },
      ru: {
        title: 'Война и мир (War and Peace)',
        subtitle: 'Полная эпопея (~1400 стр., на английском)',
        author: 'Лев Толстой',
        synopsis: 'Полный несокращённый текст великой эпопеи Льва Толстого (более 560 000 слов, 4 тома и эпилог).',
        epigraph: '«Сильнее всех воинов — терпение и время.»',
      },
      en: {
        title: 'War and Peace',
        subtitle: 'Complete Unabridged Epic (~1,400 Pages)',
        author: 'Leo Tolstoy',
        synopsis: 'Leo Tolstoy’s complete 560,000-word historical epic following aristocratic families through the Napoleonic Wars, love, and destiny.',
        epigraph: '“The two most powerful warriors are patience and time.”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Герой нашего времени (Лермонтов)'),
    source: 'ru-wikisource',
    externalId: 'Герой нашего времени (Лермонтов)',
    bookLanguage: 'ru',
    genre: 'World Classics',
    year: 1840,
    pagesEstimate: 300,
    readMinutes: 190,
    featured: true,
    cover: { primary: '#16243b', secondary: '#0b1220', accent: '#d8b46c', motif: 'lantern' },
    translations: {
      kk: {
        title: 'Біздің заманның кейіпкері',
        subtitle: 'Толық психологиялық роман (орыс тілінде)',
        author: 'Михаил Лермонтов',
        synopsis: 'Кавказ таулары аясындағы Григорий Печориннің күрделі тағдыры мен жан дүниесі туралы толық классикалық роман.',
        epigraph: '«История души человеческой едва ли не любопытнее истории целого народа.»',
      },
      ru: {
        title: 'Герой нашего времени',
        subtitle: 'Полный текст романа',
        author: 'Михаил Лермонтов',
        synopsis: 'Первый русский психологический роман в полном объёме: «Бэла», «Максим Максимыч», «Тамань», «Княжна Мери» и «Фаталист».',
        epigraph: '«История души человеческой едва ли не любопытнее истории целого народа.»',
      },
      en: {
        title: 'A Hero of Our Time',
        subtitle: 'Complete Russian Edition',
        author: 'Mikhail Lermontov',
        synopsis: 'Lermontov’s complete psychological masterpiece set in the Caucasus mountains following the enigmatic Pechorin (in Russian).',
        epigraph: '“The history of a human soul is scarcely less fascinating than that of a nation.”',
      },
    },
  },
  {
    id: 'online-pg-1184',
    source: 'gutenberg',
    externalId: '1184',
    bookLanguage: 'en',
    genre: 'Adventure',
    year: 1844,
    pagesEstimate: 1250,
    readMinutes: 1500,
    featured: true,
    cover: { primary: '#163844', secondary: '#0b1e26', accent: '#f0c75e', motif: 'compass' },
    translations: {
      kk: {
        title: 'Граф Монте-Кристо (Count of Monte Cristo)',
        subtitle: 'Толық шытырман роман (~1250 бет)',
        author: 'Александр Дюма',
        synopsis: 'Жазықсыз қамауға түскен Эдмон Дантестің Иф қамалынан қашып, қазына тауып, әділет жолында қайта оралуы туралы толық роман.',
        epigraph: '«All human wisdom is summed up in two words: Wait and Hope.»',
      },
      ru: {
        title: 'Граф Монте-Кристо (Count of Monte Cristo)',
        subtitle: 'Полный приключенческий роман (~1250 стр.)',
        author: 'Александр Дюма',
        synopsis: 'Полное издание величайшего приключенческого романа о предательстве, побеге из замка Иф, сокровищах и возмездии.',
        epigraph: '«Вся человеческая мудрость заключена в двух словах: ждать и надеяться.»',
      },
      en: {
        title: 'The Count of Monte Cristo',
        subtitle: 'Complete Unabridged Edition (~1,250 Pages)',
        author: 'Alexandre Dumas',
        synopsis: 'Edmond Dantès’ complete sprawling epic of betrayal, imprisonment in the Château d’If, hidden treasure, and calculated justice.',
        epigraph: '“All human wisdom is contained in these two words—Wait and Hope.”',
      },
    },
  },
  {
    id: 'online-pg-2554',
    source: 'gutenberg',
    externalId: '2554',
    bookLanguage: 'en',
    genre: 'World Classics',
    year: 1866,
    pagesEstimate: 620,
    readMinutes: 750,
    featured: false,
    cover: { primary: '#26202b', secondary: '#120e15', accent: '#d9a46c', motif: 'lantern' },
    translations: {
      kk: {
        title: 'Қылмыс пен жаза (Crime and Punishment)',
        subtitle: 'Толық роман (~620 бет)',
        author: 'Фёдор Достоевский',
        synopsis: 'Родион Раскольниковтың ар-ождан азабы, моральдық сынақ пен рухани жаңғыру туралы Достоевскийдің толық романы.',
        epigraph: '«Pain and suffering are always inevitable for a large intelligence and a deep heart.»',
      },
      ru: {
        title: 'Преступление и наказание (Crime & Punishment)',
        subtitle: 'Полный роман (~620 стр., на английском)',
        author: 'Фёдор Достоевский',
        synopsis: 'Полное издание бессмертного психологического романа Достоевского о Раскольникове, вине и искуплении.',
        epigraph: '«Страдание и боль всегда обязательны для широкого сознания и глубокого сердца.»',
      },
      en: {
        title: 'Crime and Punishment',
        subtitle: 'Complete Unabridged Novel (~620 Pages)',
        author: 'Fyodor Dostoevsky',
        synopsis: 'Dostoevsky’s complete psychological masterpiece following impoverished student Raskolnikov through guilt, conscience, and redemption.',
        epigraph: '“Pain and suffering are always inevitable for a large intelligence and a deep heart.”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Отцы и дети (Тургенев)'),
    source: 'ru-wikisource',
    externalId: 'Отцы и дети (Тургенев)',
    bookLanguage: 'ru',
    genre: 'World Classics',
    year: 1862,
    pagesEstimate: 320,
    readMinutes: 220,
    featured: false,
    cover: { primary: '#2c3531', secondary: '#171d1a', accent: '#c8b88a', motif: 'olive' },
    translations: {
      kk: {
        title: 'Әкелер мен балалар (Отцы и дети)',
        subtitle: 'Толық роман (орыс тілінде)',
        author: 'Иван Тургенев',
        synopsis: 'Екі ұрпақтың көзқарас қақтығысы мен Евгений Базаровтың тағдыры жайлы Иван Тургеневтің толық романы.',
        epigraph: '«Природа не храм, а мастерская, и человек в ней работник.»',
      },
      ru: {
        title: 'Отцы и дети',
        subtitle: 'Полный текст романа',
        author: 'Иван Тургенев',
        synopsis: 'Полное издание знаменитого романа о конфликте поколений, нигилизме и судьбе Евгения Базарова.',
        epigraph: '«Природа не храм, а мастерская, и человек в ней работник.»',
      },
      en: {
        title: 'Fathers and Sons',
        subtitle: 'Complete Russian Edition',
        author: 'Ivan Turgenev',
        synopsis: 'Turgenev’s complete classic exploring generational conflict and the sharp-minded nihilist Bazarov (in Russian).',
        epigraph: '“Nature is not a temple, but a workshop.”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Белые ночи (Достоевский)'),
    source: 'ru-wikisource',
    externalId: 'Белые ночи (Достоевский)',
    bookLanguage: 'ru',
    genre: 'Literary Fiction',
    year: 1848,
    pagesEstimate: 110,
    readMinutes: 90,
    featured: false,
    cover: { primary: '#1f2d3d', secondary: '#0f1822', accent: '#a8cbe8', motif: 'crescent' },
    translations: {
      kk: {
        title: 'Ақ түндер (Белые ночи)',
        subtitle: 'Толық повесть (орыс тілінде)',
        author: 'Фёдор Достоевский',
        synopsis: 'Петербургтің ақ түндеріндегі жалғыз арманшыл мен Настеньканың төрт түндік сырлы кездесуі жайлы толық повесть.',
        epigraph: '«Целая минута блаженства! Да разве этого мало хоть бы и на всю жизнь человеческую?»',
      },
      ru: {
        title: 'Белые ночи',
        subtitle: 'Полный текст сентиментального романа',
        author: 'Фёдор Достоевский',
        synopsis: 'Четыре светлые петербургские ночи, встреча одинокого Мечтателя с Настенькой и трогательная история первой любви.',
        epigraph: '«Целая минута блаженства! Да разве этого мало хоть бы и на всю жизнь человеческую?»',
      },
      en: {
        title: 'White Nights',
        subtitle: 'Complete Russian Edition',
        author: 'Fyodor Dostoevsky',
        synopsis: 'Four luminous nights in St. Petersburg where a solitary dreamer meets Nastenka beside the canals (complete text in Russian).',
        epigraph: '“A whole moment of bliss—is that not enough for a whole lifetime?”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Дубровский (Пушкин)'),
    source: 'ru-wikisource',
    externalId: 'Дубровский (Пушкин)',
    bookLanguage: 'ru',
    genre: 'Adventure',
    year: 1841,
    pagesEstimate: 160,
    readMinutes: 115,
    featured: false,
    cover: { primary: '#4a2b18', secondary: '#261409', accent: '#ecc077', motif: 'keyhole' },
    translations: {
      kk: {
        title: 'Дубровский',
        subtitle: 'Толық роман (орыс тілінде)',
        author: 'Александр Пушкин',
        synopsis: 'Әділетсіздікке қарсы шыққан жас дворян Владимир Дубровский мен Маша Троекурованың драмалық хикаясы.',
        epigraph: '«Честь и достоинство дороже богатства.»',
      },
      ru: {
        title: 'Дубровский',
        subtitle: 'Полный текст романа',
        author: 'Александр Пушкин',
        synopsis: 'Захватывающий полный текст романа о благородном разбойнике Владимире Дубровском, несправедливости и любви.',
        epigraph: '«Честь и достоинство дороже богатства.»',
      },
      en: {
        title: 'Dubrovsky',
        subtitle: 'Complete Russian Edition',
        author: 'Alexander Pushkin',
        synopsis: 'Pushkin’s complete dramatic adventure of a dispossessed nobleman turned outlaw and forbidden love (in Russian).',
        epigraph: '“Honor and dignity outweigh fortune.”',
      },
    },
  },
  {
    id: 'online-pg-1399',
    source: 'gutenberg',
    externalId: '1399',
    bookLanguage: 'en',
    genre: 'World Classics',
    year: 1878,
    pagesEstimate: 950,
    readMinutes: 1100,
    featured: false,
    cover: { primary: '#3d1c45', secondary: '#1d0b22', accent: '#e7c68c', motif: 'crescent' },
    translations: {
      kk: {
        title: 'Анна Каренина (Anna Karenina)',
        subtitle: 'Толық роман (~950 бет)',
        author: 'Лев Толстой',
        synopsis: 'Отбасы, махаббат, қоғамдық мораль және ішкі еркіндік туралы Лев Толстойдың толық классикалық романы.',
        epigraph: '«All happy families are alike; each unhappy family is unhappy in its own way.»',
      },
      ru: {
        title: 'Анна Каренина (Anna Karenina)',
        subtitle: 'Полный роман (~950 стр., на английском)',
        author: 'Лев Толстой',
        synopsis: 'Полный текст одного из величайших романов мировой литературы о любви, страсти и поиске смысла жизни.',
        epigraph: '«Все счастливые семьи похожи друг на друга…»',
      },
      en: {
        title: 'Anna Karenina',
        subtitle: 'Complete Unabridged Novel (~950 Pages)',
        author: 'Leo Tolstoy',
        synopsis: 'Tolstoy’s complete panoramic novel weaving together Anna’s fateful passion and Levin’s search for honest meaning.',
        epigraph: '“All happy families are alike; each unhappy family is unhappy in its own way.”',
      },
    },
  },
  {
    id: 'online-pg-28054',
    source: 'gutenberg',
    externalId: '28054',
    bookLanguage: 'en',
    genre: 'World Classics',
    year: 1880,
    pagesEstimate: 920,
    readMinutes: 1150,
    featured: false,
    cover: { primary: '#2d2219', secondary: '#140f0b', accent: '#e2bd6b', motif: 'lantern' },
    translations: {
      kk: {
        title: 'Ағайынды Карамазовтар',
        subtitle: 'Толық философиялық роман (~920 бет)',
        author: 'Фёдор Достоевский',
        synopsis: 'Сенім, күмән, еркіндік және моральдық таңдау туралы Фёдор Достоевскийдің ең терең толық романы.',
        epigraph: '«The mystery of human existence lies not in just staying alive, but in finding something to live for.»',
      },
      ru: {
        title: 'Братья Карамазовы (Brothers Karamazov)',
        subtitle: 'Полный роман (~920 стр., на английском)',
        author: 'Фёдор Достоевский',
        synopsis: 'Итоговый философский роман Достоевского в полном объёме о вере, свободе воли и человеческой душе.',
        epigraph: '«Тайна бытия человеческого не в том, чтобы только жить, а в том, для чего жить.»',
      },
      en: {
        title: 'The Brothers Karamazov',
        subtitle: 'Complete Unabridged Edition (~920 Pages)',
        author: 'Fyodor Dostoevsky',
        synopsis: 'Dostoevsky’s crowning philosophical drama exploring faith, doubt, free will, and family tragedy in complete unabridged form.',
        epigraph: '“The mystery of human existence lies not in just staying alive, but in finding something to live for.”',
      },
    },
  },
  {
    id: 'online-pg-1661',
    source: 'gutenberg',
    externalId: '1661',
    bookLanguage: 'en',
    genre: 'Mystery & Noir',
    year: 1892,
    pagesEstimate: 340,
    readMinutes: 360,
    featured: false,
    cover: { primary: '#4a2518', secondary: '#241009', accent: '#eab863', motif: 'keyhole' },
    translations: {
      kk: {
        title: 'Шерлок Холмс шытырман оқиғалары',
        subtitle: 'Толық 12 детектив хикаясы (~340 бет)',
        author: 'Артур Конан Дойл',
        synopsis: 'Бейкер-стриттегі әйгілі тергеуші Шерлок Холмс пен доктор Ватсонның ең танымал 12 толық детектив тергеуі.',
        epigraph: '«When you have eliminated the impossible, whatever remains must be the truth.»',
      },
      ru: {
        title: 'Приключения Шерлока Холмса',
        subtitle: 'Полный сборник из 12 рассказов (~340 стр.)',
        author: 'Артур Конан Дойл',
        synopsis: 'Полное издание классического сборника детективных расследований Шерлока Холмса и доктора Ватсона.',
        epigraph: '«Отбросьте всё невозможное — то, что останется, и будет истиной.»',
      },
      en: {
        title: 'The Adventures of Sherlock Holmes',
        subtitle: 'Complete 12-Story Collection (~340 Pages)',
        author: 'Arthur Conan Doyle',
        synopsis: 'All twelve classic mysteries of Baker Street—from A Scandal in Bohemia to The Speckled Band—in complete unabridged text.',
        epigraph: '“When you have eliminated the impossible, whatever remains must be the truth.”',
      },
    },
  },
  {
    id: 'online-pg-164',
    source: 'gutenberg',
    externalId: '164',
    bookLanguage: 'en',
    genre: 'Science Fiction',
    year: 1870,
    pagesEstimate: 420,
    readMinutes: 460,
    featured: false,
    cover: { primary: '#16243b', secondary: '#0b1220', accent: '#7cc4e8', motif: 'waves' },
    translations: {
      kk: {
        title: 'Теңіз астында 20 000 лье',
        subtitle: 'Толық ғылыми-фантастикалық роман (~420 бет)',
        author: 'Жюль Верн',
        synopsis: 'Капитан Немо мен «Наутилус» сүңгуір кемесінің мұхит түбіндегі ғажайып саяхаты туралы Жюль Верннің толық романы.',
        epigraph: '«The sea is everything. It covers seven tenths of the terrestrial globe.»',
      },
      ru: {
        title: '20 000 льё под водой',
        subtitle: 'Полный роман (~420 стр., на английском)',
        author: 'Жюль Верн',
        synopsis: 'Полное кругосветное подводное путешествие на борту легендарного «Наутилуса» под командованием капитана Немо.',
        epigraph: '«Море — это всё. Оно покрывает семь десятых земного шара.»',
      },
      en: {
        title: 'Twenty Thousand Leagues Under the Sea',
        subtitle: 'Complete Unabridged Novel (~420 Pages)',
        author: 'Jules Verne',
        synopsis: 'Embark aboard Captain Nemo’s extraordinary submarine Nautilus across every ocean depth in Verne’s complete classic.',
        epigraph: '“The sea is everything. It covers seven tenths of the terrestrial globe.”',
      },
    },
  },
  {
    id: 'online-pg-1342',
    source: 'gutenberg',
    externalId: '1342',
    bookLanguage: 'en',
    genre: 'Literary Fiction',
    year: 1813,
    pagesEstimate: 390,
    readMinutes: 420,
    featured: false,
    cover: { primary: '#3d1f2e', secondary: '#1e0e16', accent: '#e7c1c9', motif: 'olive' },
    translations: {
      kk: {
        title: 'Тәкаппарлық пен сыңаржақтық',
        subtitle: 'Толық роман (~390 бет)',
        author: 'Джейн Остин',
        synopsis: 'Элизабет Беннет пен мистер Дарсидің тапқыр диалогтары мен махаббат хикаясы жайлы толық әлемдік классика.',
        epigraph: '«There is a stubbornness about me that never can bear to be frightened at the will of others.»',
      },
      ru: {
        title: 'Гордость и предубеждение (Pride & Prejudice)',
        subtitle: 'Полный роман (~390 стр., на английском)',
        author: 'Джейн Остин',
        synopsis: 'Полный текст блестящего романа Джейн Остин об Элизабет Беннет, мистере Дарси и остроумной игре характеров.',
        epigraph: '«Гордость часто мешает увидеть истинное сердце.»',
      },
      en: {
        title: 'Pride and Prejudice',
        subtitle: 'Complete Unabridged Novel (~390 Pages)',
        author: 'Jane Austen',
        synopsis: 'Jane Austen’s sparkling complete classic of wit, manners, first impressions, and enduring affection between Elizabeth Bennet and Mr. Darcy.',
        epigraph: '“I could easily forgive his pride, if he had not mortified mine.”',
      },
    },
  },
  {
    id: 'online-pg-2680',
    source: 'gutenberg',
    externalId: '2680',
    bookLanguage: 'en',
    genre: 'Philosophy',
    year: 180,
    pagesEstimate: 240,
    readMinutes: 250,
    featured: false,
    cover: { primary: '#2b342c', secondary: '#141915', accent: '#d8b46c', motif: 'olive' },
    translations: {
      kk: {
        title: 'Ой-толғамдар (Meditations)',
        subtitle: 'Стоицизмнің толық кітабы (~240 бет)',
        author: 'Марк Аврелий',
        synopsis: 'Рим императоры Марк Аврелийдің ішкі сабыр, ақыл-парасат, міндет пен өмір мәні туралы толық жеке күнделігі.',
        epigraph: '«You have power over your mind—not outside events. Realize this, and you will find strength.»',
      },
      ru: {
        title: 'Наедине с собой (Meditations)',
        subtitle: 'Полное издание (~240 стр., на английском)',
        author: 'Марк Аврелий',
        synopsis: 'Полный текст бессмертных философских размышлений римского императора о стойкости, ясности ума и внутренней свободе.',
        epigraph: '«Ты властен над своим разумом, но не над внешними событиями.»',
      },
      en: {
        title: 'Meditations',
        subtitle: 'Complete 12 Books (~240 Pages)',
        author: 'Marcus Aurelius',
        synopsis: 'The complete private Stoic journal of Roman Emperor Marcus Aurelius on resilience, clarity, duty, and quiet strength.',
        epigraph: '“You have power over your mind—not outside events. Realize this, and you will find strength.”',
      },
    },
  },
  {
    id: 'online-pg-132',
    source: 'gutenberg',
    externalId: '132',
    bookLanguage: 'en',
    genre: 'Philosophy',
    year: -500,
    pagesEstimate: 120,
    readMinutes: 110,
    featured: false,
    cover: { primary: '#47281a', secondary: '#24120b', accent: '#f0cf7b', motif: 'compass' },
    translations: {
      kk: {
        title: 'Соғыс өнері (The Art of War)',
        subtitle: 'Толық стратегия трактаты (~120 бет)',
        author: 'Сунь-цзы',
        synopsis: 'Стратегия, көшбасшылық, тәртіп пен ақылмен жеңіске жету өнері туралы Сунь-цзының толық 13 тараулық еңбегі.',
        epigraph: '«Supreme excellence consists of breaking the enemy’s resistance without fighting.»',
      },
      ru: {
        title: 'Искусство войны (The Art of War)',
        subtitle: 'Полный трактат из 13 глав (~120 стр.)',
        author: 'Сунь-цзы',
        synopsis: 'Полное издание древнейшего трактата о стратегии, лидерстве, дисциплине и искусстве побеждать умом.',
        epigraph: '«Высшее искусство — победить без сражения.»',
      },
      en: {
        title: 'The Art of War',
        subtitle: 'Complete 13 Chapters & Commentary (~120 Pages)',
        author: 'Sun Tzu',
        synopsis: 'Sun Tzu’s complete foundational treatise on strategy, foresight, adaptability, and calm leadership.',
        epigraph: '“Supreme excellence consists of breaking the enemy’s resistance without fighting.”',
      },
    },
  },
  {
    id: 'online-pg-174',
    source: 'gutenberg',
    externalId: '174',
    bookLanguage: 'en',
    genre: 'Literary Fiction',
    year: 1890,
    pagesEstimate: 270,
    readMinutes: 280,
    featured: false,
    cover: { primary: '#2c223b', secondary: '#171121', accent: '#d8b7e8', motif: 'clockwork' },
    translations: {
      kk: {
        title: 'Дориан Грейдің портреті',
        subtitle: 'Толық роман (~270 бет)',
        author: 'Оскар Уайльд',
        synopsis: 'Мәңгі жастық пен сұлулыққа қызыққан Дориан Грейдің орнына оның портреті қартаятын мистикалық толық роман.',
        epigraph: '«All art is at once surface and symbol.»',
      },
      ru: {
        title: 'Портрет Дориана Грея',
        subtitle: 'Полный роман (~270 стр., на английском)',
        author: 'Оскар Уайльд',
        synopsis: 'Полный текст знаменитого готического романа о красоте, искушении, совести и роковом портрете.',
        epigraph: '«Всякое искусство одновременно и поверхность, и символ.»',
      },
      en: {
        title: 'The Picture of Dorian Gray',
        subtitle: 'Complete Unabridged Novel (~270 Pages)',
        author: 'Oscar Wilde',
        synopsis: 'Wilde’s razor-sharp complete Gothic novel of beauty, vanity, temptation, and a portrait that bears every hidden sin.',
        epigraph: '“All art is at once surface and symbol.”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Ревизор (Гоголь)'),
    source: 'ru-wikisource',
    externalId: 'Ревизор (Гоголь)',
    bookLanguage: 'ru',
    genre: 'World Classics',
    year: 1836,
    pagesEstimate: 140,
    readMinutes: 105,
    featured: false,
    cover: { primary: '#3d2c1b', secondary: '#1e150c', accent: '#eab863', motif: 'keyhole' },
    translations: {
      kk: {
        title: 'Ревизор',
        subtitle: 'Толық комедия (орыс тілінде)',
        author: 'Николай Гоголь',
        synopsis: 'Уездік қала шенеуніктерінің жалған ревизор Хлестаковтың алдындағы күлкілі әбігері туралы Н. В. Гогольдің толық пьесасы.',
        epigraph: '«На зеркало неча пенять, коли рожа крива.»',
      },
      ru: {
        title: 'Ревизор',
        subtitle: 'Полный текст комедии в 5 действиях',
        author: 'Николай Гоголь',
        synopsis: 'Бессмертная сатирическая комедия Н. В. Гоголя в полном объёме о переполохе в уездном городе и Хлестакове.',
        epigraph: '«На зеркало неча пенять, коли рожа крива.»',
      },
      en: {
        title: 'The Government Inspector (Revizor)',
        subtitle: 'Complete Russian Edition',
        author: 'Nikolai Gogol',
        synopsis: 'Gogol’s razor-sharp complete 5-act satirical comedy of mistaken identity and provincial corruption (in Russian).',
        epigraph: '“Do not blame the mirror if your face is crooked.”',
      },
    },
  },
  {
    id: 'online-ruws-' + encodeURIComponent('Вишнёвый сад (Чехов)'),
    source: 'ru-wikisource',
    externalId: 'Вишнёвый сад (Чехов)',
    bookLanguage: 'ru',
    genre: 'World Classics',
    year: 1904,
    pagesEstimate: 105,
    readMinutes: 80,
    featured: false,
    cover: { primary: '#2d3b2d', secondary: '#141e15', accent: '#e5b8c5', motif: 'olive' },
    translations: {
      kk: {
        title: 'Шие бағы (Вишнёвый сад)',
        subtitle: 'Толық пьеса (орыс тілінде)',
        author: 'Антон Чехов',
        synopsis: 'Өткен дәуір мен жаңа өмір тоғысындағы Раневская отбасы мен шие бағының тағдыры жайлы Чеховтың толық туындысы.',
        epigraph: '«Вся Россия — наш сад.»',
      },
      ru: {
        title: 'Вишнёвый сад',
        subtitle: 'Полный текст пьесы в 4 действиях',
        author: 'Антон Чехов',
        synopsis: 'Полное издание последней лирической комедии А. П. Чехова о прощании с прошлым, памяти и надежде.',
        epigraph: '«Вся Россия — наш сад.»',
      },
      en: {
        title: 'The Cherry Orchard',
        subtitle: 'Complete Russian Edition',
        author: 'Anton Chekhov',
        synopsis: 'Chekhov’s complete poignant four-act masterwork on memory, change, and farewell to an old estate (in Russian).',
        epigraph: '“All the world is our orchard.”',
      },
    },
  },
  {
    id: 'online-pg-11',
    source: 'gutenberg',
    externalId: '11',
    bookLanguage: 'en',
    genre: 'Adventure',
    year: 1865,
    pagesEstimate: 120,
    readMinutes: 110,
    featured: false,
    cover: { primary: '#1b3b36', secondary: '#0d201d', accent: '#7cd9c4', motif: 'astrolabe' },
    translations: {
      kk: {
        title: 'Алиса ғажайыптар елінде',
        subtitle: 'Толық ертегі-роман (~120 бет)',
        author: 'Льюис Кэрролл',
        synopsis: 'Ақ қоянның соңынан еріп ғажайып әлемге түскен Алисаның толық 12 тараулық сиқырлы саяхаты.',
        epigraph: '«Curiouser and curiouser!»',
      },
      ru: {
        title: 'Алиса в Стране чудес',
        subtitle: 'Полный текст (~120 стр., на английском)',
        author: 'Льюис Кэрролл',
        synopsis: 'Полное издание знаменитой сказки Льюиса Кэрролла о Белом Кролике, Чеширском Коте и Безумном Чаепитии.',
        epigraph: '«Всё чудесатее и чудесатее!»',
      },
      en: {
        title: 'Alice’s Adventures in Wonderland',
        subtitle: 'Complete 12 Chapters (~120 Pages)',
        author: 'Lewis Carroll',
        synopsis: 'Follow the White Rabbit down the burrow through all twelve complete chapters of Wonderland’s timeless whimsy.',
        epigraph: '“Curiouser and curiouser!”',
      },
    },
  },
];

export function renderCoverMotif(motifKey, accentColor) {
  const generator = COVER_MOTIFS[motifKey] || COVER_MOTIFS.compass;
  return generator(accentColor || '#d8b46c');
}

/**
 * Resolves a book's display metadata to the requested UI language ('kk' | 'ru' | 'en').
 */
export function localizeBook(book, lang = 'kk') {
  if (!book) return null;
  if (!book.translations) {
    return {
      ...book,
      activeLang: book.bookLanguage || book.language || lang,
    };
  }

  const chosenLang = book.translations[lang]
    ? lang
    : book.translations.kk
      ? 'kk'
      : Object.keys(book.translations)[0];

  const loc = book.translations[chosenLang];
  return {
    ...book,
    title: loc.title,
    subtitle: loc.subtitle || '',
    author: loc.author,
    synopsis: loc.synopsis,
    epigraph: loc.epigraph,
    activeLang: chosenLang,
  };
}
