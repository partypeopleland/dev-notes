const { randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');

const site = 'https://dev.missart.net/';
const teamPaths = ['/team/', '/team/aris/', '/team/hana/'];
const playerGreetings = {
  '/room-collaboration/': 'aris：來，我帶你看 Agent 怎麼自己交接～',
  '/room-intel-or-command/': 'aris：這篇有點燒腦，我慢慢講給你聽～',
  '/facebook-og-403-robots-cache/': 'aris：這次的坑很陰險，聽我怎麼抓到它～',
  '/room-squad-radio-stuck/': 'aris：無線電又卡住了嗎？來，我陪你查線～',
  '/prism-question-the-problem/': 'aris：程式做對了嗎？來，我陪你往上追問～',
  '/publish-gate-lesson/': 'aris：那晚我搞砸了，來，我老實講給你聽～',
  '/easy-auto-assistant/': 'aris：來，我講我們怎麼輕鬆自動產圖～',
  '/room-message-no-response/': 'aris：叫不到人先別急，我陪你查是誰睡著了～',
};
const cardSelector = '#articles article';
const titleWords = new Intl.Segmenter('zh-Hant', { granularity: 'word' });
const searchable = (value) => value.trim().toLowerCase();
const searchBox = (page) => page.getByRole('searchbox', { name: '搜尋' });
const mainNav = (page) => page.getByRole('navigation', { name: '主要導覽' });

async function openPage(page, path) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
}

async function openHome(page) {
  await openPage(page, '/');
  const cards = await page.locator(cardSelector).evaluateAll((elements) => elements.map((card) => ({
    id: card.id,
    quest: card.querySelector('.quest-id').textContent,
    title: card.querySelector('h3').textContent.trim(),
    description: card.querySelector('.description').textContent.trim(),
    tags: [...card.querySelectorAll('button[data-tag]')].map((button) => button.dataset.tag),
    series: card.dataset.series,
  })));
  expect(cards.length, 'homepage cards').toBeGreaterThan(0);
  return cards;
}

function matchesQuery(card, query) {
  return searchable([card.title, card.description, ...card.tags].join(' ')).includes(searchable(query));
}

function keywords(cards) {
  return [...new Set(cards.flatMap(({ title, tags }) => [
    ...Array.from(titleWords.segment(title)).filter((word) => word.isWordLike).map((word) => word.segment),
    ...tags,
  ]))];
}

async function expectCards(page, expected) {
  const visible = page.locator(`${cardSelector}:visible`);
  await expect(visible).toHaveCount(expected.length);
  if (expected.length) await expect(visible.locator('.quest-id')).toHaveText(expected.map((card) => card.quest));
  expect(await visible.evaluateAll((cards) => cards.map((card) => card.id)))
    .toEqual(expected.map((card) => card.id));
}

async function filterButton(page, kind, value) {
  const buttons = page.locator(`#${kind === 'tag' ? 'tags' : 'series'} button[data-${kind}]`);
  const values = await buttons.evaluateAll((elements, key) => elements.map((button) => button.dataset[key]), kind);
  const index = values.indexOf(value);
  expect(index, `${kind} filter for ${value}`).toBeGreaterThanOrEqual(0);
  return buttons.nth(index);
}

async function expectLoaded(image) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
}

async function getOK(request, path) {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  return response;
}

async function articlesFromIndex(request) {
  const response = await getOK(request, '/llms.txt');
  const markdown = await response.text();
  const articles = [...markdown.matchAll(/^\s*-\s+\[([^\]\n]+)\]\(([^\s)]+\.md)\)/gm)].map(([, title, link]) => {
    const markdownPath = new URL(link, response.url()).pathname;
    const slug = markdownPath.slice(1, -3);
    const path = `/${slug}/`;
    return {
      title, markdownPath, path, aiPath: `/ai/${slug}/`,
      audioPath: `${path}audio.mp3`, scriptPath: `${path}audio-script.txt`,
    };
  });
  expect(articles.length, 'article Markdown links in /llms.txt').toBeGreaterThan(0);
  return articles;
}

async function forEachArticle(request, check) {
  for (const article of await articlesFromIndex(request)) {
    await test.step(article.path, () => check(article));
  }
}

function expectMarkdownLink(markdown, path) {
  const url = new URL(path, site).href;
  expect(markdown.includes(`](${url})`) || markdown.includes(`<${url}>`), `link to ${url}`).toBe(true);
}

test.describe('Homepage interactions', () => {
  test('search keyword shows exactly the matching cards', async ({ page }) => {
    const cards = await openHome(page);
    const queries = keywords(cards);
    const query = queries.find((word) => cards.some((card) => !matchesQuery(card, word))) ?? queries[0];
    await searchBox(page).fill(query);
    await expectCards(page, cards.filter((card) => matchesQuery(card, query)));
  });

  test('clear search restores all cards', async ({ page }) => {
    const cards = await openHome(page);
    await searchBox(page).fill(randomUUID());
    await expectCards(page, []);
    await page.getByRole('button', { name: '清除篩選' }).click();
    await expect(searchBox(page)).toBeEmpty();
    await expectCards(page, cards);
  });

  test('unmatched search shows the empty state and its sticker', async ({ page }) => {
    await openHome(page);
    await searchBox(page).fill(randomUUID());
    await expectCards(page, []);
    const empty = page.locator('#empty');
    await expect(empty.getByText('找不到符合的文章')).toBeVisible();
    await expectLoaded(empty.getByRole('img'));
  });

  test('tag filter shows matching cards and toggles off', async ({ page }) => {
    const cards = await openHome(page);
    const tags = [...new Set(cards.flatMap((card) => card.tags))];
    const tag = tags.find((value) => cards.some((card) => !card.tags.includes(value))) ?? tags[0];
    const button = await filterButton(page, 'tag', tag);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expectCards(page, cards.filter((card) => card.tags.includes(tag)));
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expectCards(page, cards);
  });

  test('series filter shows matching cards and toggles off', async ({ page }) => {
    const cards = await openHome(page);
    const series = (cards.find((card) => card.series && cards.some((other) => other.series !== card.series))
      ?? cards.find((card) => card.series))?.series;
    const button = await filterButton(page, 'series', series);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expectCards(page, cards.filter((card) => card.series === series));
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expectCards(page, cards);
  });

  test('search and tag filter show their intersection', async ({ page }) => {
    const cards = await openHome(page);
    const tags = [...new Set(cards.flatMap((card) => card.tags))];
    const queries = keywords(cards);
    const candidates = tags.flatMap((tag) => queries.map((query) => {
      const searched = cards.filter((card) => matchesQuery(card, query));
      const tagged = cards.filter((card) => card.tags.includes(tag));
      const intersection = searched.filter((card) => tagged.includes(card));
      const score = Number(searched.length > intersection.length) + Number(tagged.length > intersection.length);
      return { tag, query, intersection, score };
    }));
    const choice = candidates.filter(({ intersection }) => intersection.length > 0)
      .sort((left, right) => right.score - left.score)[0];
    expect(choice, 'search and tag with a shared card').toBeDefined();

    await searchBox(page).fill(choice.query);
    await (await filterButton(page, 'tag', choice.tag)).click();
    await expectCards(page, choice.intersection);
  });
});


test.describe('首頁時段問候', () => {
  const cases = [
    [5, 'morning', '早安！咖啡先喝，坑我們慢慢拆。今天想先看哪個副本？', 'aris-greeting-morning.webp'],
    [11, 'morning', '早安！咖啡先喝，坑我們慢慢拆。今天想先看哪個副本？', 'aris-greeting-morning.webp'],
    [12, 'afternoon', '午安～下午最適合來翻攻略了，挑一個任務開始吧。', 'aris-greeting-afternoon.webp'],
    [17, 'afternoon', '午安～下午最適合來翻攻略了，挑一個任務開始吧。', 'aris-greeting-afternoon.webp'],
    [18, 'evening', '晚上好，今天辛苦了。坐下來，我陪你把線索整理完。', 'aris-greeting-evening.webp'],
    [22, 'evening', '晚上好，今天辛苦了。坐下來，我陪你把線索整理完。', 'aris-greeting-evening.webp'],
    [23, 'late', '這麼晚還沒睡呀……看完這篇就去休息，好嗎？我陪你。', 'aris-greeting-late.webp'],
    [4, 'late', '這麼晚還沒睡呀……看完這篇就去休息，好嗎？我陪你。', 'aris-greeting-late.webp'],
  ];
  for (const [hour, period, line, sticker] of cases) {
    test(`${hour} 點顯示 ${period} 問候語與心情貼圖`, async ({ page }) => {
      await page.addInitScript((mockedHour) => {
        const RealDate = Date;
        class MockDate extends RealDate {
          constructor(...args) {
            super(...(args.length ? args : [2026, 11, 15, mockedHour, 0, 0]));
          }
          static now() { return new RealDate(2026, 11, 15, mockedHour, 0, 0).getTime(); }
        }
        window.Date = MockDate;
      }, hour);
      await openPage(page, '/');
      const bubble = page.locator('#aris-greeting');
      await expect(bubble).toHaveText(line);
      await expect(bubble).toHaveAttribute('data-period', period);
      const mood = page.locator('#aris-greeting-sticker');
      await expect(mood).toHaveAttribute('src', `assets/${sticker}`);
      await expect(mood).toHaveAttribute('data-period', period);
      await expectLoaded(mood);
      // The bubble reserves its height, so greeting swaps do not shift layout.
      const box = await bubble.boundingBox();
      expect(box.height, 'greeting bubble height').toBeGreaterThan(60);
    });
  }
});

test.describe('文章結尾結算', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true });

  test('每篇文章結尾有任務完成結算，下一站依首頁列表順序且連結有效', async ({ page, request }) => {
    await openPage(page, '/');
    const cards = await page.locator(`${cardSelector} h3 a`).evaluateAll((links) => links.map((link) => ({
      href: new URL(link.href).pathname,
      title: link.textContent.trim(),
    })));
    expect(cards.length, 'homepage cards').toBeGreaterThan(1);
    for (const [index, card] of cards.entries()) {
      await test.step(card.href, async () => {
        const next = cards[(index + 1) % cards.length];
        const wrap = index === cards.length - 1;
        await openPage(page, card.href);
        const settlement = page.locator('.quest-complete');
        await expect(settlement).toBeVisible();
        await expect(settlement).toHaveAttribute('data-wrap', String(wrap));
        await expect(settlement.getByRole('heading', { name: '這個副本，通關了！' })).toBeVisible();
        await expect(settlement).toContainText('QUEST COMPLETE');
        await expectLoaded(settlement.locator('.quest-complete-sticker'));
        const afterMain = await page.evaluate(() => {
          const main = document.querySelector('.wrap > main');
          const block = document.querySelector('.quest-complete');
          return !main.contains(block)
            && Boolean(main.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
        expect(afterMain, 'settlement follows the article body').toBe(true);
        const nextLink = settlement.locator('a.quest-next');
        await expect(nextLink).toHaveAttribute('href', next.href);
        await expect(nextLink).toContainText(next.title);
        await expect(nextLink).toContainText(wrap ? '繞回第一個副本' : '下一站副本');
        await getOK(request, next.href);
        const layout = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          content: document.documentElement.scrollWidth,
        }));
        expect(layout.content, `${card.href} at 390px`).toBeLessThanOrEqual(layout.viewport);
      });
    }
  });
});

test.describe('Navigation', () => {
  test('journal, QUEST cards and JSON-LD match each published page', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    await openPage(page, '/');
    const rows = page.locator('.journal li');
    await expect(rows).toHaveCount(articles.length);
    await expect(page.locator('.launch a')).toHaveAttribute('href', '/');
    const structured = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    const items = structured['@graph'][1].itemListElement;
    expect(items).toHaveLength(articles.length);
    const cards = page.locator(cardSelector);
    const numbers = await cards.locator('.quest-id').allTextContents();
    expect(new Set(numbers).size).toBe(articles.length);
    for (const [i, { title, path }] of articles.entries()) {
      const row = rows.nth(i);
      await expect(row.locator('a')).toHaveAttribute('href', path);
      await expect(row.locator('span')).toHaveText(title);
      const date = await row.locator('time').textContent();
      await expect(row.locator('time')).toHaveAttribute('datetime', date);
      await expect(cards.nth(i).locator('time')).toHaveText(date);
      await expect(cards.nth(i).locator('h3 a')).toHaveAttribute('href', path);
      expect(items[i]).toMatchObject({ position: i + 1,
        item: { headline: title, datePublished: date, url: new URL(path, site).href } });
    }
    await searchBox(page).fill(articles[0].title);
    await expect(cards.first()).toBeVisible();
    await expect(cards.locator('.quest-id')).toHaveText(numbers);
    await searchBox(page).fill('');
    for (const [i, { path, title }] of articles.entries()) {
      await rows.nth(i).locator('a').click();
      await expect(page).toHaveURL(path);
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.locator('meta[property="article:published_time"]'))
        .toHaveAttribute('content', items[i].item.datePublished);
      await page.goBack();
    }
  });

  test('brand links home and the first navigation link opens the blog', async ({ page, request }) => {
    const [article] = await articlesFromIndex(request);
    for (const path of ['/', article.path, article.path + '?view=page', ...teamPaths]) {
      await openPage(page, path);
      const brand = page.locator('.site-header .brand');
      await expect(brand).toHaveAttribute('href', '/');
      await expect(brand).toContainText('dev.missart.net');
      const firstLink = mainNav(page).getByRole('link').first();
      await expect(firstLink).toHaveAccessibleName(/art\s*的辦公桌/i);
      await expect(firstLink).toHaveAttribute('href', 'https://blog.missart.net/');
      await expectLoaded(firstLink.locator('img'));
    }
  });

  test('main navigation links to the team on the homepage, articles, and team pages', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    for (const path of ['/', ...articles.map((article) => article.path), ...teamPaths]) {
      await openPage(page, path);
      const link = mainNav(page).getByRole('link', { name: '團隊', exact: true });
      await expect(link).toBeVisible();
      if (path === '/team/') await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(mainNav(page).locator('a[href^="/ai/"]')).toHaveCount(0);
      await expect(link).toHaveAttribute('href', '/team/');
    }
  });

  test('navbar is shared, with an extra reading switch only on articles', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    const paths = ['/', articles[0].path, '/team/', '/team/aris/'];
    const seen = [];
    for (const path of paths) {
      await openPage(page, path);
      await expect(mainNav(page).locator('.page-toggle'))
        .toHaveCount(path === articles[0].path ? 1 : 0);
      seen.push(await page.locator('.site-header').evaluate((el) => {
        const common = el.cloneNode(true);
        common.querySelector('.page-toggle')?.remove();
        common.querySelector('[aria-current]')?.removeAttribute('aria-current');
        return { html: common.outerHTML.replace(/\s+/g, ' '), height: Math.round(el.getBoundingClientRect().height) };
      }));
    }
    for (const item of seen.slice(1)) expect(item).toEqual(seen[0]);
  });

  test('main navigation omits about, series, and tags links site-wide', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    for (const path of ['/', ...articles.map((article) => article.path), ...teamPaths]) {
      await openPage(page, path);
      for (const name of ['關於', '系列', '標籤']) {
        await expect(mainNav(page).getByRole('link', { name, exact: true }), `${path} ${name}`).toHaveCount(0);
      }
    }
    for (const path of ['/', ...teamPaths]) {
      await openPage(page, path);
      await expect(mainNav(page).getByRole('link', { name: '文章', exact: true })).toBeVisible();
      await expect(mainNav(page).getByRole('link', { name: '團隊', exact: true })).toHaveAttribute('href', '/team/');
      await expect(mainNav(page).getByRole('link', { name: /AI\s*版/i })).toHaveCount(0);
    }
    await openPage(page, '/');
    const footerNav = page.getByRole('navigation', { name: '頁尾導覽' });
    for (const name of ['關於', '系列', '標籤']) {
      await expect(footerNav.getByRole('link', { name, exact: true })).toHaveCount(0);
    }
  });

  test('pages and their assets do not use smooth scrolling', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    for (const path of ['/', ...articles.map((article) => article.path), ...teamPaths]) {
      await openPage(page, path);
      await expect(page.locator('html'), path).toHaveCSS('scroll-behavior', 'auto');
      expect(await page.content(), path).not.toMatch(/scroll-behavior\s*:\s*smooth|behavior\s*:\s*['"]smooth['"]/);
      const assets = await page.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"], script[src]')]
        .map((element) => element.href || element.src)
        .filter((url) => new URL(url).origin === location.origin));
      for (const url of assets) {
        const text = await (await getOK(request, url)).text();
        expect(text, url).not.toMatch(/scroll-behavior\s*:\s*smooth|behavior\s*:\s*['"]smooth['"]/);
      }
    }
  });

  test('all quest card links return HTTP 200', async ({ page, request }) => {
    await openPage(page, '/');
    const cards = page.locator(cardSelector);
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all()) {
      const links = await card.getByRole('link').evaluateAll((anchors) => anchors.map((anchor) => anchor.href));
      expect(links.length, 'links in quest card').toBeGreaterThan(0);
      for (const href of new Set(links)) {
        await getOK(request, href);
      }
    }
  });
});

test.describe('Text downloads and old bookmarks', () => {
  test('llms.txt returns HTTP 200 and lists articles', async ({ request }) => {
    await articlesFromIndex(request);
  });

  test('each article Markdown returns HTTP 200 and contains its title', async ({ request }) => {
    await forEachArticle(request, async ({ title, markdownPath }) => {
      const response = await getOK(request, markdownPath);
      expect(await response.text()).toContain(title);
    });
  });

  test('legacy directory and index URLs replace history and keep non-AI parameters', async ({ page, request }) => {
    const articles = await articlesFromIndex(request);
    const targets = [{ path: '/', aiPath: '/ai/' }, ...articles];
    for (const { path, aiPath, title } of targets) {
      for (const suffix of ['', 'index.html']) {
        const old = aiPath + suffix;
        const response = await request.get(old, { maxRedirects: 0 });
        expect(response.status(), old).toBe(200);
        const html = await response.text();
        expect(html).toContain('content="noindex"');
        expect(html).toContain('<link rel="canonical" href="' + new URL(path, site).href + '">');
        expect(html).not.toMatch(/<main|<nav|<article/);
        await openPage(page, '/team/');
        await page.goto(old + '?view=ai&x=a%20b&view=page&view=ai&view=AI&x=2#keep', { waitUntil: 'commit' });
        await expect(page).toHaveURL(path + '?x=a%20b&view=page&view=AI&x=2#keep');
        if (title) {
          await expect(page.locator('h1')).toHaveText(title);
          await expect(page.locator('.page-toggle')).toHaveAttribute('aria-pressed', 'true');
        } else await expect(page.locator('.journal')).toBeVisible();
        console.log('BOOKMARK', old, response.status(), page.url());
        await page.goBack();
        await expect(page).toHaveURL('/team/');
      }
    }
    expect((await request.get('/ai/unknown-slug/')).status()).toBe(404);
  });

  test('manual fallback links work without JavaScript', async ({ browser, request, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    try {
      const page = await context.newPage();
      for (const { path, aiPath } of [{ path: '/', aiPath: '/ai/' }, ...(await articlesFromIndex(request))]) {
        await openPage(page, aiPath);
        await expect(page.locator('a')).toHaveAttribute('href', path);
        await page.locator('a').click();
        await expect(page).toHaveURL(path);
      }
    } finally {
      await context.close();
    }
  });

  test('ordinary pages ignore view=ai and retain text alternates', async ({ page, request }) => {
    for (const { path, markdownPath, title } of [{ path: '/', markdownPath: '/llms.txt' },
      ...(await articlesFromIndex(request))]) {
      const target = path + '?x=1&view=ai#keep';
      await openPage(page, target);
      await expect(page).toHaveURL(target);
      await expect(page.locator('link[rel="alternate"]')).toHaveAttribute('href', new URL(markdownPath, site).href);
      if (title) await expect(page.locator('h1')).toHaveText(title);
      expect(await (await getOK(request, markdownPath)).text()).not.toMatch(/\/ai\/|view=ai/);
    }
  });

  test('llms.txt links to the MP3 and script for every listed article', async ({ request }) => {
    const index = await (await getOK(request, '/llms.txt')).text();
    await forEachArticle(request, async ({ audioPath, scriptPath }) => {
      expectMarkdownLink(index, audioPath);
      expectMarkdownLink(index, scriptPath);
    });
  });

  test('each article Markdown links to its MP3 and script', async ({ request }) => {
    await forEachArticle(request, async ({ markdownPath, audioPath, scriptPath }) => {
      const markdown = await (await getOK(request, markdownPath)).text();
      expectMarkdownLink(markdown, audioPath);
      expectMarkdownLink(markdown, scriptPath);
    });
  });

});

test('sitemap lists the homepage, articles, and team pages', async ({ page, request }) => {
  const articles = await articlesFromIndex(request);
  const expected = ['/', ...articles.map(({ path }) => path), ...teamPaths].map((path) => new URL(path, site).href);
  const response = await getOK(request, '/sitemap.xml');
  const sitemap = await page.evaluate((xml) => {
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    const root = document.documentElement;
    return {
      valid: !document.querySelector('parsererror'),
      name: root.localName,
      namespace: root.namespaceURI,
      urls: [...root.getElementsByTagNameNS(root.namespaceURI, 'url')].map((entry) =>
        entry.getElementsByTagNameNS(root.namespaceURI, 'loc')[0]?.textContent),
    };
  }, await response.text());
  expect(sitemap.valid).toBe(true);
  expect(sitemap.name).toBe('urlset');
  expect(sitemap.namespace).toBe('http://www.sitemaps.org/schemas/sitemap/0.9');
  expect(sitemap.urls.sort()).toEqual(expected.sort());

  const robots = await getOK(request, '/robots.txt');
  expect((await robots.text()).split(/\r?\n/)).toContain(`Sitemap: ${site}sitemap.xml`);
});

function articlePlayer(page) {
  return page.getByRole('region', { name: '文章朗讀' });
}

async function openAudio(page, request, { path, audioPath }) {
  if (!process.env.BASE_URL) {
    // Python's local server sends full files. Supply byte ranges for seeking in Chromium.
    const mp3 = await (await getOK(request, audioPath)).body();
    await page.route(`**${audioPath}`, async (route) => {
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
      if (!range) return route.continue();
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), mp3.length - 1) : mp3.length - 1;
      await route.fulfill({
        status: 206,
        contentType: 'audio/mpeg',
        headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${mp3.length}` },
        body: mp3.subarray(start, end + 1),
      });
    });
  }
  await openPage(page, path);
  const player = articlePlayer(page);
  await expect(player.getByRole('slider', { name: '播放進度' })).toBeEnabled();
  const audio = player.locator('audio');
  await audio.evaluate((media) => { media.muted = true; });
  return player;
}

function captionCues(player) {
  return player.locator('.audio-transcript button').evaluateAll((buttons) => buttons.map((button) => ({
    text: button.textContent.trim(), start: Number(button.dataset.start), end: Number(button.dataset.end),
  })));
}

test.describe('播放器版面', () => {
  test('each listed article shows the custom controls and loads the aris avatar', async ({ page, request }) => {
    await forEachArticle(request, async ({ path, audioPath }) => {
      await openPage(page, path);
      const player = articlePlayer(page);
      const play = player.getByRole('button', { name: '播放朗讀' });
      await expect(play).toBeVisible();
      const { width, height } = await play.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(40);
      await expect(player.locator('.audio-caption')).toHaveAttribute('aria-live', 'off');
      await expect(player.getByText(playerGreetings[path])).toBeVisible();
      await expect(player).not.toContainText('聽重點');
      const toggle = player.getByRole('button', { name: '朗讀稿' });
      const speed = player.getByRole('button', { name: '播放速度 1×' });
      await expect(toggle.locator('svg')).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-label', '朗讀稿');
      expect(await toggle.evaluate((button) => button.nextElementSibling?.getAttribute('aria-label')))
        .toBe(await speed.getAttribute('aria-label'));
      await expect(player.getByRole('slider', { name: '播放進度' })).toBeVisible();
      await expect(player.locator('.audio-clock')).toHaveText(/^0:00 \/ \d+:\d{2}$/);
      await expectLoaded(player.locator('img'));
      const audio = player.locator('audio');
      await expect(audio).toBeHidden();
      await expect(audio).toHaveJSProperty('controls', false);
      await expect(audio).toHaveAttribute('preload', 'metadata');
      const src = new URL(await audio.getAttribute('src'), page.url());
      expect([new URL(page.url()).origin, new URL(site).origin]).toContain(src.origin);
      expect(src.pathname).toBe(audioPath);
    });
  });

  test('each listed article shows its published tags as plain chips inside the player', async ({ page, request }) => {
    await forEachArticle(request, async ({ path }) => {
      await openPage(page, path);
      const tags = await page.locator('meta[property="article:tag"]').evaluateAll(
        (elements) => elements.map((element) => element.content),
      );
      const player = articlePlayer(page);
      const chips = player.locator('.tag');
      await expect(chips).toHaveCount(tags.length);
      if (tags.length) await expect(chips).toHaveText(tags);
      for (const chip of await chips.all()) {
        await expect(chip).toBeVisible();
        expect(await chip.evaluate((element) => element.tagName === 'SPAN' && !element.closest('a, button')))
          .toBe(true);
      }
      await expect(page.locator('.wrap > header .tag')).toHaveCount(0);
    });
  });
});

test.describe('播放器招呼語', () => {
  test('each article player greeting is topic-specific and distinct', async ({ page, request }) => {
    const seen = [];
    await forEachArticle(request, async ({ path }) => {
      await openPage(page, path);
      const greeting = articlePlayer(page).locator('.audio-greeting');
      await expect(greeting).toHaveText(playerGreetings[path]);
      seen.push(await greeting.textContent());
    });
    expect(new Set(seen).size).toBe(seen.length);
  });
});

test.describe('字幕時間軸', () => {
  test('each listed article plays, pauses, seeks by keyboard, and cycles playback speed', async ({ page, request }) => {
    await forEachArticle(request, async (article) => {
      const player = await openAudio(page, request, article);
      const audio = player.locator('audio');
      const play = player.getByRole('button', { name: '播放朗讀' });
      const pause = player.getByRole('button', { name: '暫停朗讀' });
      await play.click();
      await expect(pause).toBeVisible();
      await expect.poll(() => audio.evaluate((media) => media.currentTime)).toBeGreaterThan(0);
      await pause.click();
      await expect(play).toBeVisible();
      await expect(audio).toHaveJSProperty('paused', true);

      const seek = player.getByRole('slider', { name: '播放進度' });
      await expect(seek).toBeEnabled();
      const halfway = (Number(await seek.getAttribute('max')) / 2).toFixed(1);
      await seek.fill(String(Number(halfway)));
      await expect.poll(() => audio.evaluate((media) => media.currentTime)).toBeCloseTo(Number(halfway), 1);
      await seek.press('Home');
      await expect.poll(() => audio.evaluate((media) => media.currentTime)).toBe(0);
      await expect(seek).toHaveAttribute('aria-valuetext', /^0:00 \/ \d+:\d{2}$/);

      for (const [before, after] of [[1, 1.25], [1.25, 1.5], [1.5, 1]]) {
        await player.getByRole('button', { name: `播放速度 ${before}×` }).click();
        await expect(player.getByRole('button', { name: `播放速度 ${after}×` })).toBeVisible();
        await expect(audio).toHaveJSProperty('playbackRate', after);
      }
    });
  });

  test('subtitles follow playing, pausing, and seeking, and reset when playback ends', async ({ page, request }) => {
    await forEachArticle(request, async (article) => {
      const player = await openAudio(page, request, article);
      const audio = player.locator('audio');
      const subtitle = player.locator('.audio-subtitle');
      const play = player.getByRole('button', { name: '播放朗讀' });
      const pause = player.getByRole('button', { name: '暫停朗讀' });
      const cues = await captionCues(player);
      const later = cues[Math.floor(cues.length / 2)];
      const earlier = cues[1];
      expect(later.text).not.toBe(earlier.text);

      await play.click();
      await expect(pause).toBeVisible();
      await expect(subtitle).toHaveText(cues[0].text);
      await audio.evaluate((media, time) => {
        media.currentTime = time;
        media.dispatchEvent(new Event('timeupdate'));
      }, (later.start + later.end) / 2);
      await expect(subtitle).toHaveText(later.text);
      await pause.click();
      await expect(audio).toHaveJSProperty('paused', true);
      await expect(subtitle).toHaveText(later.text);

      await audio.evaluate((media, time) => { media.currentTime = time; }, (earlier.start + earlier.end) / 2);
      await expect(subtitle).toHaveText(earlier.text);

      await play.click();
      await audio.evaluate((media) => { media.currentTime = media.duration - 0.1; });
      await expect(audio).toHaveJSProperty('ended', true);
      await expect(play).toBeVisible();
      await expect(player.getByText(playerGreetings[article.path])).toBeVisible();
      await expect(subtitle).toBeHidden();
    });
  });
});

test.describe('朗讀稿互動', () => {
  test('the transcript preserves script text and supports seeking in all playback states', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await forEachArticle(request, async (article) => {
      const player = await openAudio(page, request, article);
      const audio = player.locator('audio');
      const toggle = player.getByRole('button', { name: '朗讀稿' });
      const transcript = player.locator(`#${await toggle.getAttribute('aria-controls')}`);
      const copy = transcript.locator('.audio-transcript-copy');
      const subtitle = player.locator('.audio-subtitle');
      const play = player.getByRole('button', { name: '播放朗讀' });
      const pause = player.getByRole('button', { name: '暫停朗讀' });
      const cues = await captionCues(player);
      const script = await (await getOK(request, article.scriptPath)).text();
      expect(cues.map(({ text }) => text).join('').replace(/\s/g, '')).toBe(script.replace(/\s/g, ''));

      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(transcript).toBeHidden();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(transcript).toBeVisible();
      await expect(copy).toHaveCSS('scroll-behavior', 'auto');
      const buttons = transcript.getByRole('button');
      const index = Math.floor(cues.length * 0.8);
      const target = cues[index];
      const pageY = await page.evaluate(() => scrollY);
      await audio.evaluate((media, time) => { media.currentTime = time; }, (target.start + target.end) / 2);
      await expect(buttons.nth(index)).toHaveAttribute('aria-current', 'true');
      await expect(subtitle).toHaveText(target.text);
      expect(await copy.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      await expect(buttons.nth(index)).toBeInViewport();
      expect(await page.evaluate(() => scrollY)).toBe(pageY);

      await buttons.nth(index - 1).focus();
      await page.keyboard.press('Enter');
      await expect(audio).toHaveJSProperty('paused', true);
      await expect.poll(() => audio.evaluate((media) => media.currentTime)).toBeCloseTo(cues[index - 1].start, 2);
      await expect(buttons.nth(index - 1)).toHaveAttribute('aria-current', 'true');
      await expect(subtitle).toHaveText(cues[index - 1].text);

      await play.click();
      await expect(player.locator('.audio-avatar')).toHaveCSS('animation-name', 'none');
      await buttons.nth(index).click();
      await expect(pause).toBeVisible();
      await expect(subtitle).toHaveText(target.text);
      await expect(buttons.nth(index)).toHaveAttribute('aria-current', 'true');

      await audio.evaluate((media) => { media.currentTime = media.duration - 0.1; });
      await expect(audio).toHaveJSProperty('ended', true);
      await expect(transcript.locator('[aria-current]')).toHaveCount(0);
      await buttons.first().click();
      await expect(pause).toBeVisible();
      await expect(subtitle).toHaveText(cues[0].text);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(transcript).toBeHidden();
    });
  });
});

test.describe('行動版', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true });

  test('the longest caption wraps within two lines and the player stays compact', async ({ page, request }) => {
    await forEachArticle(request, async (article) => {
      const player = await openAudio(page, request, article);
      const audio = player.locator('audio');
      const cues = await captionCues(player);
      const longest = cues.reduce((a, b) => a.text.replace(/\s/g, '').length >= b.text.replace(/\s/g, '').length ? a : b);
      const subtitle = player.locator('.audio-subtitle');
      await page.evaluate(() => document.fonts.ready);
      await audio.evaluate((media, time) => { media.currentTime = time; }, (longest.start + longest.end) / 2);
      await expect(subtitle).toHaveText(longest.text);

      const layout = await subtitle.evaluate((element) => ({
        height: element.scrollHeight,
        lineHeight: parseFloat(getComputedStyle(element).lineHeight),
      }));
      expect(layout.height).toBeLessThanOrEqual(2 * layout.lineHeight + 1);
      // Tags above the bar plus right-bottom tools stacked under a long
      // progress bar on mobile (art, 2026-12-22 player spec).
      expect((await player.boundingBox()).height).toBeLessThanOrEqual(200);
      const toggle = player.getByRole('button', { name: '朗讀稿' });
      for (const open of [false, true]) {
        if (open) await toggle.click();
        expect(await player.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          const tagsFit = [...element.querySelectorAll('.tag')].every((tag) => {
            const chip = tag.getBoundingClientRect();
            return chip.left >= bounds.left && chip.right <= bounds.right && tag.scrollWidth <= tag.clientWidth;
          });
          return bounds.left >= 0 && bounds.right <= innerWidth &&
            tagsFit && element.scrollWidth <= element.clientWidth && document.documentElement.scrollWidth <= innerWidth;
        }), article.path).toBe(true);
      }
    });
  });
});

test.describe('Article audio resources', () => {
  test('each article MP3 returns HTTP 200 with an MP3 content type', async ({ request }) => {
    await forEachArticle(request, async ({ audioPath }) => {
      const response = await getOK(request, audioPath);
      expect(response.headers()['content-type']).toMatch(/^audio\/(?:mpeg|mp3)(?:\s*;|$)/i);
    });
  });

  test('each article audio script returns HTTP 200 with nonempty plain text', async ({ request }) => {
    await forEachArticle(request, async ({ scriptPath }) => {
      const response = await getOK(request, scriptPath);
      expect(response.headers()['content-type']).toMatch(/^text\/plain(?:\s*;|$)/i);
      expect(await response.text()).toMatch(/\S/);
    });
  });
});

test.describe('Articles', () => {
  test('article headers omit the Art avatar and date while homepage cards show the published date', async ({ page, request }) => {
    await forEachArticle(request, async ({ markdownPath, path }) => {
      const markdown = await (await getOK(request, markdownPath)).text();
      const date = markdown.match(/^- 日期：(\d{4}-\d{2}-\d{2})$/m)?.[1];
      expect(date, `published date for ${path}`).toBeDefined();
      await openPage(page, path);
      const header = page.locator('.wrap > header');
      await expect(header).toBeVisible();
      await expect(header.locator('img[src*="art-avatar"]')).toHaveCount(0);
      await expect(header.locator('time')).toHaveCount(0);
      await expect(header).not.toContainText(date);
      await expect(page.locator('meta[property="article:published_time"]')).toHaveAttribute('content', date);
      await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/assets/art-avatar.png');
      await openPage(page, '/');
      const card = page.locator(cardSelector).filter({ has: page.locator(`h3 a[href="${path}"]`) });
      await expect(card.locator('time')).toHaveText(date);
      await expect(card.locator('time')).toHaveAttribute('datetime', date);
      await expect(page.locator('.journal a[href="' + path + '"] time')).toHaveText(date);
    });
  });

  test('each article tab shows its panel and hides the other panels', async ({ page, request }) => {
    await forEachArticle(request, async ({ path }) => {
      await openPage(page, path);
      const tabs = page.getByRole('tab', { includeHidden: true });
      if (await page.locator('[data-tabs], button[data-tab]').count()) {
        await expect(page.getByRole('tablist')).toBeVisible();
        expect(await tabs.count(), `tab controls on ${path}`).toBeGreaterThan(0);
      }
      if (await tabs.count() === 0) {
        console.log(`No tabs on ${path}`);
        return;
      }
      const panels = page.getByRole('tabpanel', { includeHidden: true });
      await expect(panels).toHaveCount(await tabs.count());
      for (const tab of await tabs.all()) {
        const panelId = await tab.getAttribute('aria-controls') ?? `tab-${await tab.getAttribute('data-tab')}`;
        const panel = page.locator(`[id=${JSON.stringify(panelId)}]`).and(panels);
        await expect(panel).toBeAttached();
        await tab.click();
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(panel).toBeVisible();
        await expect(page.getByRole('tabpanel')).toHaveCount(1);
        await expect(page.getByRole('tab', { selected: true })).toHaveCount(1);
      }
    });
  });

  test('each article exposes its Open Graph title, description, and raw image URL', async ({ page, request }) => {
    await forEachArticle(request, async ({ path, title }) => {
      await openPage(page, path);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /\S/);
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(new URL(image).hostname).toBe('raw.githubusercontent.com');
      const alt = await page.locator('meta[property="og:image:alt"]').getAttribute('content');
      expect(alt).toMatch(/art 頭像|hana|aris/);
      expect(alt).toContain('dev.missart.net');
      await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', alt);
    });
  });
});

test.describe('一致體驗', () => {
  test('one content width line, sticky TAB/step bars, prev/next, player shape', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await forEachArticle(request, async ({ path }) => {
      await openPage(page, path);
      await expect(page.locator('[data-bottom-scenario]')).toHaveCount(0);
      await expect(page.locator('.dn-tabs')).toHaveCount(1);
      await expect(page.locator('.dn-steps').first()).toBeVisible();

      const widths = await page.evaluate(() => {
        const wrap = document.querySelector('.wrap');
        const style = getComputedStyle(wrap);
        const content = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const widthOf = (selector) => document.querySelector(selector)?.getBoundingClientRect().width;
        return {
          content,
          player: widthOf('.article-audio'),
          bar: widthOf('.audio-bar'),
          tabs: widthOf('.dn-tabs'),
          footer: widthOf('.wrap > footer'),
          navbar: widthOf('.site-header .frame'),
        };
      });
      for (const [name, width] of Object.entries(widths)) {
        expect(Math.abs(width - widths.content), `${path} ${name} width`).toBeLessThanOrEqual(1);
      }

      // Player geometry: chips above the bar at the left, tools right.
      const player = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const tags = rect('.article-audio .article-tags');
        const bar = rect('.audio-bar');
        const tools = rect('.audio-tools');
        const timeline = rect('.audio-timeline');
        return { tags, bar, tools, timeline };
      });
      expect(player.tags.bottom).toBeLessThanOrEqual(player.bar.top + 1);
      expect(Math.abs(player.tags.left - player.bar.left)).toBeLessThanOrEqual(1);
      expect(player.tools.right).toBeGreaterThan(player.timeline.right);
      expect(player.timeline.width).toBeGreaterThan(200);

      // Scroll deep into the first panel: both bars stick, step under TAB.
      await page.evaluate(() => {
        const tabs = document.querySelector('.dn-tabs');
        window.scrollTo(0, tabs.getBoundingClientRect().top + window.scrollY + 700);
      });
      await page.waitForTimeout(100);
      const stuck = await page.evaluate(() => ({
        tabsTop: document.querySelector('.dn-tabs').getBoundingClientRect().top,
        tabsHeight: document.querySelector('.dn-tabs').getBoundingClientRect().height,
        stepsTop: document.querySelector('.dn-steps').getBoundingClientRect().top,
        scrollY: window.scrollY,
      }));
      expect(stuck.scrollY).toBeGreaterThan(300);
      expect(Math.abs(stuck.tabsTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(stuck.stepsTop - stuck.tabsHeight)).toBeLessThanOrEqual(2);

      // Clicking a sticky step button scrolls back to the changed diagram.
      const stepButtons = page.locator('.dn-steps button, .dn-steps label').filter({ hasNotText: '全螢幕' });
      if (await stepButtons.count() > 1) {
        await stepButtons.nth(1).click();
        await page.waitForTimeout(150);
        const afterStep = await page.evaluate(() => {
          const change = document.querySelector(
            'figure.panorama, .diagram-box, .flow-stage, .swap, .diagram');
          const bars = document.querySelector('.dn-tabs').getBoundingClientRect().height +
            document.querySelector('.dn-steps').getBoundingClientRect().height;
          return { changeTop: change.getBoundingClientRect().top, bars };
        });
        expect(afterStep.changeTop).toBeGreaterThanOrEqual(afterStep.bars - 2);
        expect(afterStep.changeTop).toBeLessThan(afterStep.bars + 80);
      }

      // Prev/next from the first panel, then back.
      const navs = page.locator('.dn-panel-nav');
      expect(await navs.count()).toBeGreaterThan(1);
      await navs.first().getByRole('button', { name: /下一頁/ }).click();
      await page.waitForTimeout(150);
      const secondNav = page.locator('.dn-panel-nav:visible').first();
      await expect(secondNav.getByRole('button', { name: /上一頁/ })).toBeVisible();
      await secondNav.getByRole('button', { name: /上一頁/ }).click();
      await page.waitForTimeout(150);
      await expect(page.locator('.dn-steps').first()).toBeVisible();
    });
  });
});

test.describe('Layout and images', () => {
  for (const [name, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]]) {
    test.describe(`${name} ${width}px`, () => {
      test.use({ viewport: { width, height }, isMobile: name === 'mobile' });

      test('has no horizontal overflow on the homepage, an article, or team pages', async ({ page, request }) => {
        const [article] = await articlesFromIndex(request);
        for (const path of ['/', article.path, ...teamPaths]) {
          await openPage(page, path);
          const layout = await page.evaluate(async () => {
            await document.fonts.ready;
            return {
              viewport: document.documentElement.clientWidth,
              content: document.documentElement.scrollWidth,
            };
          });
          expect(layout.viewport, path).toBe(width);
          expect(layout.content, path).toBeLessThanOrEqual(width);
        }
      });
    });
  }

  test('the homepage mascot and quest sticker load', async ({ page }) => {
    await openPage(page, '/');
    const portrait = page.locator('.quest-portrait');
    await expectLoaded(portrait.getByRole('img', { name: /aris/i }));
    await expectLoaded(portrait.locator('img.sticker'));
  });

  test.describe('sprite mascots', () => {
    // Quiet companion: at most one small character, seated on the hero
    // frame bottom line, mostly still. Tests drive it through the
    // __quietCompanion surface instead of waiting out the director.
    async function companion(page) {
      return page.evaluate(() => window.__quietCompanion.info());
    }
    async function frameLineGap(page) {
      // Distance between the seat/feet anchor and the hero frame bottom
      // border line, measured from the DOM.
      return page.evaluate(() => {
        const hero = document.querySelector('.quest-hero').getBoundingClientRect();
        const sprite = document.querySelector('.sprite').getBoundingClientRect();
        const info = window.__quietCompanion.info();
        const anchorY = sprite.top + 59 * info.scale;
        return Math.abs(hero.bottom - 0.5 - anchorY);
      });
    }

    test('at most one quiet companion, 58px, seated on the frame line', async ({ page }) => {
      await openPage(page, '/');
      await expect(page.locator('.sprite')).toHaveCount(1);
      const initial = await companion(page);
      expect(initial.visible ? 1 : 0).toBeLessThanOrEqual(1);
      await page.evaluate(() => window.__quietCompanion.show('aris', 'sit', 0.2));
      const info = await companion(page);
      expect(info.visible).toBe(true);
      expect(info.char).toBe('aris');
      expect(info.state).toBe('sit');
      expect(info.standingPx).toBe(58);
      expect(await frameLineGap(page)).toBeLessThanOrEqual(2);
      const dom = await page.evaluate(() => {
        const el = document.querySelector('.sprite');
        const frame = document.querySelector('.sprite-frame');
        return {
          pointerEvents: getComputedStyle(el).pointerEvents,
          layerPointerEvents: getComputedStyle(document.querySelector('.sprite-layer')).pointerEvents,
          bg: getComputedStyle(frame).backgroundImage,
          noisy: [...document.querySelector('.sprite-layer').querySelectorAll('*')]
            .filter((n) => !['sprite', 'sprite-breath', 'sprite-frame'].includes(n.className)).length,
          width: el.getBoundingClientRect().width,
          height: el.getBoundingClientRect().height,
        };
      });
      expect(dom.pointerEvents).toBe('none');
      expect(dom.layerPointerEvents).toBe('none');
      expect(dom.bg).toContain('aris-quiet.webp');
      expect(dom.noisy).toBe(0);
      expect(dom.width).toBeCloseTo(60, 1);
      expect(dom.height).toBeCloseTo(80, 1);
    });

    test('route entry walks slowly along the line, then sits', async ({ page }) => {
      await openPage(page, '/');
      const samples = await page.evaluate(async () => {
        const seen = [];
        const entering = window.__quietCompanion.enter('hana', 'left');
        const t0 = performance.now();
        while (performance.now() - t0 < 20000) {
          const info = window.__quietCompanion.info();
          seen.push({ t: performance.now() - t0, x: info.seatX, state: info.state, frame: info.frame });
          if (info.state === 'sit' && seen.some((s) => s.state === 'route-in')) break;
          await new Promise((r) => setTimeout(r, 250));
        }
        await entering;
        return seen;
      });
      const walking = samples.filter((s) => s.state === 'route-in');
      expect(walking.length).toBeGreaterThan(4);
      expect(new Set(walking.map((s) => s.frame)).size).toBeGreaterThanOrEqual(4);
      const first = walking[0], last = walking[walking.length - 1];
      const speed = (last.x - first.x) / ((last.t - first.t) / 1000);
      expect(last.x).toBeGreaterThan(first.x);
      expect(speed).toBeLessThanOrEqual(55);
      const info = await companion(page);
      expect(info.char).toBe('hana');
      expect(info.state).toBe('sit');
      expect(await frameLineGap(page)).toBeLessThanOrEqual(2);
    });

    test('quiet states change in place without moving the seat', async ({ page }) => {
      await openPage(page, '/');
      await page.evaluate(() => window.__quietCompanion.show('aris', 'sit', 0.3));
      const before = await companion(page);
      await page.evaluate(() => window.__quietCompanion.setState('read'));
      let info = await companion(page);
      expect(info.state).toBe('read');
      expect(info.seatX).toBe(before.seatX);
      await page.evaluate(() => window.__quietCompanion.setState('sleep'));
      info = await companion(page);
      expect(info.state).toBe('sleep');
      expect(info.seatX).toBe(before.seatX);
      expect(info.visible).toBe(true);
      expect(await frameLineGap(page)).toBeLessThanOrEqual(2);
      // Still means still: seat and frame do not drift while asleep.
      await page.waitForTimeout(1500);
      const later = await companion(page);
      expect(later.seatX).toBe(info.seatX);
      expect(later.frame).toBe(info.frame);
    });

    test('tea-table scene: aris reads, sips and pours on the frame line', async ({ page }) => {
      await openPage(page, '/');
      await page.evaluate(() => window.__quietCompanion.show('aris', 'tea', 0.4));
      let info = await companion(page);
      expect(info.teaMode).toBe(true);
      expect(info.state).toBe('tea-read');
      expect(info.visible).toBe(true);
      const dom = await page.evaluate(() => {
        const el = document.querySelector('.sprite');
        const hero = document.querySelector('.quest-hero').getBoundingClientRect();
        const r = el.getBoundingClientRect();
        return {
          bg: getComputedStyle(document.querySelector('.sprite-frame')).backgroundImage,
          width: r.width, height: r.height,
          anchorGap: Math.abs(hero.bottom - 0.5 - (r.top + 62.5)),
        };
      });
      expect(dom.bg).toContain('aris-tea.webp');
      expect(dom.width).toBeCloseTo(115, 1);
      expect(dom.height).toBeCloseTo(75, 1);
      expect(dom.anchorGap).toBeLessThanOrEqual(2);
      await page.evaluate(() => window.__quietCompanion.setState('sip'));
      info = await companion(page);
      expect(info.state).toBe('tea-read');
      await page.evaluate(() => window.__quietCompanion.setState('pour'));
      info = await companion(page);
      expect(info.state).toBe('tea-read');
      expect(info.teaMode).toBe(true);
    });

    test('navbar toggle persists across reloads', async ({ page }) => {
      await openPage(page, '/');
      await page.evaluate(() => window.__quietCompanion.show('aris', 'sit', 0.2));
      const toggle = mainNav(page).getByRole('button', { name: '✦小人' });
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.sprite-layer')).toBeVisible();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.sprite-layer')).toBeHidden();
      await page.reload();
      await expect(mainNav(page).getByRole('button', { name: '✦小人' }))
        .toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.sprite-layer')).toBeHidden();
      await mainNav(page).getByRole('button', { name: '✦小人' }).click();
      await expect(page.locator('.sprite-layer')).toBeVisible();
    });

    test('reduced motion is a single static sit on the frame line', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openPage(page, '/');
      const before = await companion(page);
      expect(before.visible).toBe(true);
      expect(before.state).toBe('sit');
      await page.waitForTimeout(1500);
      const after = await companion(page);
      expect(after.seatX).toBe(before.seatX);
      expect(after.frame).toBe(before.frame);
      expect(after.state).toBe('sit');
      expect(await frameLineGap(page)).toBeLessThanOrEqual(2);
      const animation = await page.evaluate(() =>
        getComputedStyle(document.querySelector('.sprite-breath')).animationName);
      expect(animation).toBe('none');
    });

    test('mobile companion is smaller and causes no overflow', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openPage(page, '/');
      await page.evaluate(() => window.__quietCompanion.show('hana', 'sit', 0.8));
      const info = await companion(page);
      expect(info.visible).toBe(true);
      expect(info.standingPx).toBeGreaterThanOrEqual(46);
      expect(info.standingPx).toBeLessThanOrEqual(52);
      expect(await frameLineGap(page)).toBeLessThanOrEqual(2);
      const layout = await page.evaluate(() => {
        const sprite = document.querySelector('.sprite').getBoundingClientRect();
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          spriteLeft: sprite.left,
          spriteRight: sprite.right,
        };
      });
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.spriteLeft).toBeGreaterThanOrEqual(0);
      expect(layout.spriteRight).toBeLessThanOrEqual(layout.clientWidth);
    });
  });
});

test.describe('Team', () => {
  test('team index shows aris, hana, and vera in equal cards and loads their images', async ({ page }) => {
    await openPage(page, '/team/');
    await expect(page.getByRole('heading', { name: '團隊', level: 1 })).toBeVisible();
    await expect(page.locator('.team-card')).toHaveCount(3);
    await expect(page.locator('.team-card h2')).toHaveText(['aris ↗', 'hana ↗', 'vera']);
    const boxes = [];
    for (const name of ['aris', 'hana', 'vera']) {
      const card = page.getByRole('article', { name, exact: true });
      await expect(card).toBeVisible();
      boxes.push(await card.boundingBox());
      if (name === 'vera') {
        await expect(card.getByText('製作中').first()).toBeVisible();
        await expect(card.getByRole('link')).toHaveCount(0);
      } else {
        const images = card.locator('img');
        await expect(images).toHaveCount(2);
        for (const image of await images.all()) await expectLoaded(image);
      }
    }
    for (const box of boxes.slice(1)) {
      expect(Math.abs(box.width - boxes[0].width)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.height - boxes[0].height)).toBeLessThanOrEqual(1);
    }
    const photos = await page.locator('.team-photo').evaluateAll((elements) =>
      elements.map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { width, height };
      }));
    expect(photos).toHaveLength(3);
    for (const photo of photos) {
      expect(Math.abs(photo.width - photos[0].width)).toBeLessThanOrEqual(1);
      expect(Math.abs(photo.height - photos[0].height)).toBeLessThanOrEqual(1);
      expect(photo.width / photo.height).toBeCloseTo(4 / 5, 2);
    }
  });

  test('team cards respect reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, '/team/');
    const motion = await page.locator('.team-card').first().evaluate((card) => {
      const figure = card.querySelector('.team-figure');
      return {
        cardAnimation: getComputedStyle(card.parentElement).animationName,
        figureAnimation: getComputedStyle(figure).animationName,
        cardTransition: getComputedStyle(card).transitionDuration,
      };
    });
    expect(motion.cardAnimation).toBe('none');
    expect(motion.figureAnimation).toBe('none');
    expect(motion.cardTransition).toBe('0s');
  });

  for (const name of ['aris', 'hana']) {
    test(`${name} card opens the member page and loads the portrait`, async ({ page }) => {
      await openPage(page, '/team/');
      const link = page.getByRole('link', { name, exact: true });
      await expect(link).toHaveAttribute('href', `/team/${name}/`);
      const [response] = await Promise.all([page.waitForNavigation(), link.click()]);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
      const images = page.getByRole('main').locator('img');
      await expect(images).toHaveCount(3);
      for (const image of await images.all()) await expectLoaded(image);
      const photo = await page.locator('.team-member-photo').boundingBox();
      expect(photo.width / photo.height).toBeCloseTo(4 / 5, 2);
    });
  }

  for (const [name, line] of [
    ['aris', 'aris：來，今天想先處理哪一件？我陪你慢慢做完～'],
    ['hana', 'hana：東西先給我看一遍，問題我會一項一項標出來，別想混過去喔。'],
  ]) {
    test(`${name} greeting voice button plays and pauses without a player`, async ({ page, request }) => {
      await openPage(page, `/team/${name}/`);
      await expect(page.locator('.team-speech-large')).toHaveText(line);
      const button = page.locator('[data-team-voice]');
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute('aria-label', `播放 ${name} 的招呼語音`);
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await expect(button).toHaveAttribute('data-src', `/assets/${name}-voice.mp3`);
      await expect(page.locator('audio')).toHaveCount(0);
      const voiceFile = await request.get(`/assets/${name}-voice.mp3`);
      expect(voiceFile.status()).toBe(200);
      expect((await voiceFile.body()).length).toBeGreaterThan(10_000);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(button).toHaveClass(/is-playing/);
      await expect(button).toHaveAttribute('aria-label', `暫停 ${name} 的招呼語音`);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await expect(button).not.toHaveClass(/is-playing/);
    });
  }

  test('voice button animation respects reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, '/team/aris/');
    const button = page.locator('[data-team-voice]');
    await button.evaluate((element) => element.classList.add('is-playing'));
    const animation = await button.evaluate((element) => ({
      pulse: getComputedStyle(element, '::after').animationName,
      wave: getComputedStyle(element.querySelector('.team-voice-wave-1')).animationName,
    }));
    expect(animation.pulse).toBe('none');
    expect(animation.wave).toBe('none');
  });

  test('team pages expose canonical and share metadata and are discoverable from llms.txt', async ({ page, request }) => {
    const llms = await (await getOK(request, '/llms.txt')).text();
    expect([...llms.matchAll(/\]\(https:\/\/dev\.missart\.net(\/team\/[^)]*)\)/g)].map(([, path]) => path).sort())
      .toEqual([...teamPaths].sort());
    for (const path of teamPaths) {
      const canonical = new URL(path, site).href;
      expectMarkdownLink(llms, path);
      await openPage(page, path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /\S/);
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /\S/);
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(new URL(image).hostname).toBe('raw.githubusercontent.com');
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    }
  });

  test('the retired OG test page returns HTTP 404 with or without a cache-busting query', async ({ request }) => {
    for (const path of ['/og-test/', `/og-test/?check=${randomUUID()}`]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });
});

test.describe('Article reading mode', () => {
  for (const width of [1280, 390]) {
    test('all chapters and step text in order at ' + width, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 844 });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await forEachArticle(request, async ({ path }) => {
        await openPage(page, path);
        const toggle = mainNav(page).locator('.page-toggle');
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        const chapters = await page.locator('.dn-tabs button').allTextContents();
        const second = page.locator('[data-dn-step]').nth(1);
        await second.click();
        await expect(second).toHaveAttribute('aria-pressed', 'true');
        await toggle.click();
        expect(new URL(page.url()).searchParams.get('view')).toBe('page');
        await expect(page.locator('.dn-tabs:visible, .dn-steps:visible, .dn-panel-nav:visible')).toHaveCount(0);
        await expect(page.locator('.dn-chapter-title:visible')).toHaveText(chapters);
        await expect(page.locator('[data-dn-panel]:visible')).toHaveCount(chapters.length);
        await expect(page.locator('[data-dn-step][aria-pressed=true], .df-dim, .gnode.dim, .edge.dim')).toHaveCount(0);
        await expect(page.locator('[data-dn-copy], .mud, .tool-detail').filter({ visible: false })).toHaveCount(0);
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          clipped: [...document.querySelectorAll('.panorama-scroll, .deployment-scroll')]
            .some(el => el.scrollWidth > el.clientWidth + 1),
          steps: [...document.querySelectorAll('[data-dn-step]')].map(e => e.dataset.dnStep),
          copy: [...document.querySelectorAll('[data-dn-copy]')].map(e => e.dataset.dnCopy),
          footer: document.querySelector('.wrap > footer').offsetTop > document.querySelector('main').offsetTop,
        }));
        expect(layout.overflow).toBeLessThanOrEqual(0);
        expect(layout.clipped).toBe(false);
        expect(layout.footer).toBe(true);
        if (layout.copy.length) expect(layout.copy).toEqual(layout.steps);
        else await expect(page.locator('.dn-routes li')).toHaveCount(layout.steps.length - 1);
        await toggle.click();
        await expect(second).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByRole('tabpanel')).toHaveCount(1);
        await expect(page.locator('.dn-step-title:visible, .dn-routes:visible')).toHaveCount(0);
      });
      expect(errors).toEqual([]);
    });
  }

  test('share URL preserves anchors and other parameters without storing a preference', async ({ page, request }) => {
    const storage = () => page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage), document.cookie]);
    await forEachArticle(request, async ({ path }) => {
      await openPage(page, path);
      const initial = await storage();
      const id = await page.locator('[data-dn-panel]').last().getAttribute('id');
      const base = path + '?src=test';
      await openPage(page, base + '&view=page#' + id);
      const toggle = page.locator('.page-toggle');
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-dn-panel]').filter({ visible: false })).toHaveCount(0);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new URL(path, site).href);
      await toggle.click();
      await expect(page).toHaveURL(base + '#' + id);
      await expect(page.getByRole('tabpanel')).toHaveAttribute('id', id);
      await toggle.click();
      expect(await storage()).toEqual(initial);
      await openPage(page, path);
      await expect(page.locator('.page-toggle')).toHaveAttribute('aria-pressed', 'false');
    });
  });

  test('switching both ways keeps the same narration running', async ({ page }) => {
    await openPage(page, '/room-collaboration/');
    const audio = await page.locator('.article-audio audio').elementHandle();
    await page.locator('.audio-play').click();
    await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeGreaterThan(0);
    await audio.evaluate(el => {
      el.dataset.interruptions = '';
      for (const event of ['pause', 'emptied', 'seeking']) {
        el.addEventListener(event, () => { el.dataset.interruptions += event; });
      }
    });
    for (const state of ['true', 'false']) {
      const before = await audio.evaluate(el => el.currentTime);
      await page.locator('.page-toggle').click();
      await expect(page.locator('.page-toggle')).toHaveAttribute('aria-pressed', state);
      await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeGreaterThan(before);
      expect(await audio.evaluate(el => el.isConnected && !el.paused && !el.dataset.interruptions)).toBe(true);
    }
  });
});
