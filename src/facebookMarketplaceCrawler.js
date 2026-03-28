const readline = require("readline/promises");
const { stdin: input, stdout: output } = require("process");
const { chromium } = require("playwright");
const { parsePriceText } = require("./price");
const { ensureDirectory, sleep } = require("./utils");

function sanitizeLines(text) {
  return String(text || "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function stripAccents(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function dedupePreservingOrder(values) {
  const seen = new Set();
  return values.filter((value) => {
    if (seen.has(value)) {
      return false;
    }
    seen.add(value);
    return true;
  });
}

function extractListingDetails(rawItem) {
  const lines = dedupePreservingOrder(sanitizeLines(rawItem.text));
  const firstMeaningfulLine = lines.find(
    (line) => !/^(sponsored|duoc tai tro|new listing|tin moi)$/i.test(stripAccents(line))
  );
  const priceLine = lines.find((line) => parsePriceText(line) !== null);
  const priceValue = parsePriceText(priceLine);
  const priceIndex = priceLine ? lines.indexOf(priceLine) : -1;

  let title = "";
  for (let i = priceIndex + 1; i < lines.length; i += 1) {
    const candidate = lines[i];
    if (candidate && parsePriceText(candidate) === null) {
      title = candidate;
      break;
    }
  }

  if (!title && firstMeaningfulLine && firstMeaningfulLine !== priceLine) {
    title = firstMeaningfulLine;
  }

  const locationCandidates = lines.filter(
    (line) => line !== priceLine && line !== title && !/^hide$|^an$/i.test(stripAccents(line))
  );
  const location = locationCandidates.length > 0 ? locationCandidates[locationCandidates.length - 1] : "";

  return {
    title,
    priceText: priceLine || "",
    priceValue,
    location,
    rawText: lines.join(" | "),
  };
}

function normalizeMarketplaceUrl(url) {
  if (!url) {
    return "";
  }

  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  return `https://www.facebook.com${url}`;
}

function normalizeHost(url) {
  return url.replace("://www.facebook.com", "://web.facebook.com");
}

async function createContext({ userDataDir, headless }) {
  ensureDirectory(userDataDir);
  return chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless,
    viewport: { width: 1440, height: 1200 },
    locale: "vi-VN",
  });
}

async function waitForManualLogin(page, homeUrl) {
  await page.goto(homeUrl, { waitUntil: "domcontentloaded" });
  const rl = readline.createInterface({ input, output });
  await rl.question(
    "Dang nhap Facebook/Marketplace trong cua so Chromium, sau do nhan Enter de luu session..."
  );
  rl.close();
}

function buildSearchUrl({ searchUrlTemplate, query }) {
  if (!searchUrlTemplate.includes("{query}")) {
    throw new Error('FB_SEARCH_URL_TEMPLATE phai chua "{query}" de chen tu khoa tim kiem.');
  }

  return normalizeHost(searchUrlTemplate.replace("{query}", encodeURIComponent(query)));
}

function resolveSearchUrl({ query, searchUrl, searchUrlTemplate }) {
  if (searchUrl) {
    const url = new URL(normalizeHost(searchUrl));

    if (query) {
      url.searchParams.set("query", query);
    }

    return url.toString();
  }

  if (!query) {
    throw new Error("Can cung cap --query hoac --search-url.");
  }

  return buildSearchUrl({ searchUrlTemplate, query });
}

function deriveQueryLabel({ query, searchUrl }) {
  if (query) {
    return query;
  }

  if (!searchUrl) {
    return "marketplace-results";
  }

  try {
    const url = new URL(searchUrl);
    return url.searchParams.get("query") || "marketplace-results";
  } catch {
    return "marketplace-results";
  }
}

async function collectListingAnchors(page) {
  return page.$$eval('a[href*="/marketplace/item/"]', (anchors) =>
    anchors.map((anchor) => ({
      href: anchor.getAttribute("href") || "",
      text: anchor.innerText || anchor.textContent || "",
    }))
  );
}

function shouldKeepListing(details) {
  return Boolean(details.title || details.priceText);
}

function listingPassesPrice(details, maxPrice) {
  return typeof details.priceValue === "number";
}

function listingPassesPriceRange(details, minPrice, maxPrice) {
  if (typeof details.priceValue !== "number") {
    return false;
  }

  if (typeof minPrice === "number" && details.priceValue < minPrice) {
    return false;
  }

  if (typeof maxPrice === "number" && details.priceValue > maxPrice) {
    return false;
  }

  return true;
}

function collectNewListings(rawItems, listings, minPrice, maxPrice) {
  let addedCount = 0;

  rawItems.forEach((rawItem) => {
    const url = normalizeMarketplaceUrl(rawItem.href);
    if (!url || listings.has(url)) {
      return;
    }

    const details = extractListingDetails(rawItem);
    if (!shouldKeepListing(details) || !listingPassesPrice(details)) {
      return;
    }

    if (!listingPassesPriceRange(details, minPrice, maxPrice)) {
      return;
    }

    listings.set(url, {
      ...details,
      url,
    });
    addedCount += 1;
  });

  return addedCount;
}

async function clickLoadMoreControls(page) {
  const labels = [
    "See more",
    "See more results",
    "Load more",
    "Xem them",
    "Xem them ket qua",
    "Tai them",
  ];

  for (const label of labels) {
    const button = page.getByRole("button", { name: new RegExp(label, "i") }).first();
    if ((await button.count().catch(() => 0)) > 0) {
      await button.click({ timeout: 1000 }).catch(() => {});
    }
  }
}

async function clickExpandControls(page) {
  const labels = [
    "See more",
    "Show more",
    "Xem them",
    "Xem thêm",
  ];

  for (const label of labels) {
    const button = page.getByRole("button", { name: new RegExp(label, "i") }).first();
    if ((await button.count().catch(() => 0)) > 0) {
      await button.click({ timeout: 1000 }).catch(() => {});
    }
  }
}

async function getPageMetrics(page) {
  return page.evaluate(() => ({
    scrollY: window.scrollY,
    scrollHeight: document.body.scrollHeight,
    innerHeight: window.innerHeight,
  }));
}

async function triggerLazyLoad(page, previousAnchorCount, scrollPauseMs) {
  const anchors = page.locator('a[href*="/marketplace/item/"]');
  const anchorCount = await anchors.count().catch(() => 0);
  const before = await getPageMetrics(page);

  if (anchorCount > 0) {
    await anchors
      .nth(Math.max(anchorCount - 1, 0))
      .scrollIntoViewIfNeeded()
      .catch(() => {});
  }

  await page.mouse.wheel(0, Math.max(before.innerHeight * 3, 2400)).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
  await page.keyboard.press("End").catch(() => {});
  await clickLoadMoreControls(page);

  const deadline = Date.now() + scrollPauseMs;
  while (Date.now() < deadline) {
    await sleep(400);

    const currentCount = await anchors.count().catch(() => 0);
    const currentMetrics = await getPageMetrics(page).catch(() => before);
    const progressed =
      currentCount > previousAnchorCount ||
      currentMetrics.scrollHeight > before.scrollHeight ||
      currentMetrics.scrollY > before.scrollY;

    if (progressed) {
      return {
        anchorCount: currentCount,
        progressed: true,
      };
    }
  }

  return {
    anchorCount: await anchors.count().catch(() => 0),
    progressed: false,
  };
}

function normalizeTextForMatch(value) {
  return stripAccents(String(value || "")).replace(/\s+/g, " ").trim();
}

function findFirstLine(lines, matcher, startIndex = 0) {
  for (let index = startIndex; index < lines.length; index += 1) {
    if (matcher(lines[index], index)) {
      return { line: lines[index], index };
    }
  }

  return { line: "", index: -1 };
}

function cleanDescriptionText(value) {
  return String(value || "")
    .replace(/\s*Xem them$/i, "")
    .replace(/\s*Xem thêm$/i, "")
    .replace(/\s*See less$/i, "")
    .replace(/\s*See more$/i, "")
    .trim();
}

async function extractMetaMap(page) {
  const entries = await page.locator("meta").evaluateAll((elements) =>
    elements
      .map((element) => {
        const key = element.getAttribute("property") || element.getAttribute("name");
        const value = element.getAttribute("content");
        return key && value ? [key, value] : null;
      })
      .filter(Boolean)
  );

  return Object.fromEntries(entries);
}

function extractDetailDataFromLines(lines, fallbackTitle) {
  const normalizedFallbackTitle = normalizeTextForMatch(fallbackTitle);
  const titleMatch = findFirstLine(lines, (line) => normalizeTextForMatch(line) === normalizedFallbackTitle);
  const recommendationMatch = findFirstLine(lines, (line) =>
    /^(lua chon hom nay|more picks for you|today's picks)$/i.test(normalizeTextForMatch(line))
  );
  const detailMatch = findFirstLine(lines, (line) =>
    /^(chi tiet|details)$/i.test(normalizeTextForMatch(line))
  );
  const actionMatch = findFirstLine(lines, (line) =>
    /^(nhan tin|message|message again|luu|save|chia se|share)$/i.test(normalizeTextForMatch(line)),
    Math.max(titleMatch.index, 0)
  );

  const rangeEndCandidates = [recommendationMatch.index, detailMatch.index, actionMatch.index].filter(
    (index) => index >= 0
  );
  const primaryEnd = rangeEndCandidates.length > 0 ? Math.min(...rangeEndCandidates) : lines.length;
  const titleStart = titleMatch.index >= 0 ? titleMatch.index : 0;
  const primaryLines = lines.slice(titleStart, primaryEnd);

  const priceEntry = findFirstLine(primaryLines, (line, index) => index > 0 && parsePriceText(line) !== null);
  const availabilityEntry = findFirstLine(
    primaryLines,
    (line, index) =>
      index > priceEntry.index &&
      /^(·\s*)?(con hang|in stock|available|het hang|sold)$/i.test(normalizeTextForMatch(line))
  );
  const listedAtEntry = findFirstLine(primaryLines, (line) =>
    /^(da niem yet tai |listed(?:\s+.+?)?\s+in )/i.test(normalizeTextForMatch(line))
  );
  const categoryStartIndex =
    availabilityEntry.index >= 0 ? availabilityEntry.index + 1 : Math.max(priceEntry.index + 1, 0);
  const categoryCandidates =
    listedAtEntry.index > 0
      ? primaryLines
          .slice(categoryStartIndex, listedAtEntry.index)
          .filter((line) => {
            const normalized = normalizeTextForMatch(line);
            return (
              !/^[·›]+$/.test(line.trim()) &&
              !/^(con hang|in stock|available|het hang|sold)$/.test(normalized)
            );
          })
      : [];
  const category = categoryCandidates[0] || "";
  const subcategory = categoryCandidates[categoryCandidates.length - 1] || "";

  const conditionLabelEntry = findFirstLine(lines, (line) =>
    /^(tinh trang|condition)$/i.test(normalizeTextForMatch(line))
  );
  const conditionValue = conditionLabelEntry.index >= 0 ? lines[conditionLabelEntry.index + 1] || "" : "";

  let locationText = "";
  let locationNote = "";
  let descriptionLines = [];

  if (conditionLabelEntry.index >= 0) {
    for (let index = conditionLabelEntry.index + 2; index < lines.length; index += 1) {
      const current = lines[index];
      const normalized = normalizeTextForMatch(current);

      if (/^(lua chon hom nay|more picks for you|today's picks)$/i.test(normalized)) {
        break;
      }

      if (!locationText && lines[index + 1] && normalized !== "day chi la vi tri gan dung") {
        const nextNormalized = normalizeTextForMatch(lines[index + 1]);
        if (nextNormalized === "day chi la vi tri gan dung" || nextNormalized === "location is approximate") {
          locationText = current;
          locationNote = lines[index + 1];
          index += 1;
          continue;
        }
      }

      if (
        /^(nhan tin|message|message again|send seller a message|send|luu|save|chia se|share)$/i.test(
          normalized
        )
      ) {
        continue;
      }

      if (/^(seller information|seller details|thong tin nguoi ban|chi tiet nguoi ban)$/i.test(normalized)) {
        break;
      }

      descriptionLines.push(current);
    }
  }

  const description = descriptionLines.map(cleanDescriptionText).filter(Boolean).join("\n").trim();
  const listedNormalized = normalizeTextForMatch(listedAtEntry.line);
  let listedAtText = "";
  let listedTime = "";

  if (/^da niem yet tai /i.test(listedNormalized)) {
    listedAtText = listedAtEntry.line.replace(/^Đã niêm yết tại\s*/i, "").trim();
  } else {
    const englishMatch = listedAtEntry.line.match(/^Listed(?:\s+(.+?))?\s+in\s+(.+)$/i);
    if (englishMatch) {
      listedTime = (englishMatch[1] || "").trim();
      listedAtText = (englishMatch[2] || "").trim();
    }
  }

  const listedTimeEntry = findFirstLine(primaryLines, (line) =>
    /^(moi niem yet|vua niem yet|\d+\s*(phut|gio|ngay|tuan|thang|nam)\s*truoc)$/i.test(
      normalizeTextForMatch(line)
    )
  );
  const sellerDetailsEntry = findFirstLine(lines, (line) =>
    /^(seller details|chi tiet nguoi ban)$/i.test(normalizeTextForMatch(line))
  );
  const sellerName =
    sellerDetailsEntry.index >= 0
      ? (lines
          .slice(sellerDetailsEntry.index + 1)
          .find((line) => {
            const normalized = normalizeTextForMatch(line);
            return (
              normalized &&
              !/^\(\d+\)$/.test(normalized) &&
              !/^(highly rated on marketplace|joined facebook in \d{4}|tham gia facebook nam \d{4}|seller information|message|message again|send|nhan tin)$/i.test(
                normalized
              )
            );
          }) || "")
      : "";

  return {
    priceText: priceEntry.line || "",
    priceValue: parsePriceText(priceEntry.line),
    availability: availabilityEntry.line.replace(/^·\s*/, "").trim(),
    category,
    subcategory: subcategory !== category ? subcategory : "",
    listedAt: listedAtText,
    listedTime: listedTime || listedTimeEntry.line || "",
    condition: conditionValue,
    description,
    locationDetail: locationText,
    locationNote,
    sellerName,
  };
}

async function fetchListingDetails(page, listingUrl, fallbackListing = {}) {
  await page.goto(listingUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await clickExpandControls(page);
  await page.waitForTimeout(500);

  const metaMap = await extractMetaMap(page);
  const title =
    metaMap["og:title"] ||
    fallbackListing.title ||
    (await page.locator("h1").first().innerText().catch(() => "")) ||
    fallbackListing.title ||
    "";
  const bodyText = await page.locator("body").innerText().catch(() => "");
  const lines = sanitizeLines(bodyText);
  const parsed = extractDetailDataFromLines(lines, title);
  const description = metaMap["og:description"] || metaMap.description || parsed.description || "";

  return {
    title,
    priceText: parsed.priceText || fallbackListing.priceText || "",
    priceValue:
      typeof parsed.priceValue === "number" ? parsed.priceValue : fallbackListing.priceValue ?? null,
    availability: parsed.availability || "",
    category: parsed.category || "",
    subcategory: parsed.subcategory || "",
    listedAt: parsed.listedAt || fallbackListing.location || "",
    listedTime: parsed.listedTime || "",
    condition: parsed.condition || "",
    description: cleanDescriptionText(description),
    locationDetail: parsed.locationDetail || "",
    locationNote: parsed.locationNote || "",
    sellerName: parsed.sellerName || "",
    imageUrl: metaMap["og:image"] || "",
    detailFetched: true,
    detailRawText: lines
      .slice(0, Math.max(findFirstLine(lines, (line) => /^(lua chon hom nay|more picks for you)$/i.test(normalizeTextForMatch(line))).index, 60))
      .join(" | "),
  };
}

async function enrichListingsWithDetails(context, listings, detailDelayMs) {
  const detailPage = await context.newPage();

  try {
    const enriched = [];

    for (const listing of listings) {
      try {
        const details = await fetchListingDetails(detailPage, listing.url, listing);
        enriched.push({
          ...listing,
          ...details,
        });
      } catch (error) {
        enriched.push({
          ...listing,
          detailFetched: false,
          detailError: error.message,
        });
      }

      await sleep(detailDelayMs);
    }

    return enriched;
  } finally {
    await detailPage.close().catch(() => {});
  }
}

async function crawlMarketplace({
  query,
  searchUrl,
  minPrice,
  maxPrice,
  limit,
  maxScrolls,
  scrollPauseMs,
  maxStagnantRounds,
  includeDetails,
  detailDelayMs,
  userDataDir,
  homeUrl,
  searchUrlTemplate,
  headless,
}) {
  const context = await createContext({ userDataDir, headless });
  const page = await context.newPage();

  try {
    const resolvedSearchUrl = resolveSearchUrl({ query, searchUrl, searchUrlTemplate });
    const queryLabel = deriveQueryLabel({ query, searchUrl: resolvedSearchUrl });

    await page.goto(resolvedSearchUrl, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
    await page.waitForSelector('a[href*="/marketplace/item/"]', { timeout: 20_000 });

    const listings = new Map();
    let stagnantRounds = 0;
    let previousAnchorCount = 0;

    for (let scrollIndex = 0; scrollIndex < maxScrolls; scrollIndex += 1) {
      const rawItems = await collectListingAnchors(page);
      const addedCount = collectNewListings(rawItems, listings, minPrice, maxPrice);
      const anchorCount = rawItems.length;
      const hadNewVisibleItems = anchorCount > previousAnchorCount;
      previousAnchorCount = Math.max(previousAnchorCount, anchorCount);

      if (listings.size >= limit) {
        break;
      }

      const loadResult = await triggerLazyLoad(page, previousAnchorCount, scrollPauseMs);
      previousAnchorCount = Math.max(previousAnchorCount, loadResult.anchorCount);

      if (addedCount === 0 && !hadNewVisibleItems && !loadResult.progressed) {
        stagnantRounds += 1;
      } else {
        stagnantRounds = 0;
      }

      if (stagnantRounds >= maxStagnantRounds) {
        break;
      }
    }

    const results = Array.from(listings.values()).slice(0, limit);
    const finalResults = includeDetails
      ? await enrichListingsWithDetails(context, results, detailDelayMs)
      : results;

    return {
      query: queryLabel,
      searchUrl: resolvedSearchUrl,
      totalCollected: listings.size,
      detailIncluded: includeDetails,
      results: finalResults,
    };
  } catch (error) {
    const currentUrl = page.url();
    const loginHint = currentUrl.includes("/login") || currentUrl.includes("checkpoint");
    const detail = loginHint
      ? " Facebook co the yeu cau dang nhap lai. Hay chay `npm run login` truoc."
      : "";
    throw new Error(`Khong the crawl Marketplace.${detail} ${error.message}`.trim());
  } finally {
    await context.close();
  }
}

async function loginToMarketplace({ userDataDir, homeUrl, headless }) {
  const context = await createContext({ userDataDir, headless });
  const page = context.pages()[0] || (await context.newPage());

  try {
    await waitForManualLogin(page, homeUrl);
  } finally {
    await context.close();
  }
}

module.exports = {
  crawlMarketplace,
  loginToMarketplace,
};
