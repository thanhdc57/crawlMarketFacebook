#!/usr/bin/env node
const path = require("path");
const dotenv = require("dotenv");
const { Command } = require("commander");
const { crawlMarketplace, loginToMarketplace } = require("./facebookMarketplaceCrawler");
const { exportListingsToExcel } = require("./excelExporter");
const { formatVnd } = require("./price");
const { resolveProjectPath } = require("./utils");

dotenv.config({ quiet: true });

function parseInteger(value, optionName) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${optionName} phai la so nguyen khong am.`);
  }

  return parsed;
}

function parseHeadless(value) {
  return String(value).toLowerCase() === "true";
}

function parseBoolean(value) {
  return String(value).toLowerCase() === "true";
}

function defaultUserDataDir() {
  return resolveProjectPath(process.env.FB_USER_DATA_DIR || ".browser/facebook-profile");
}

function defaultSearchTemplate() {
  return (
    process.env.FB_SEARCH_URL_TEMPLATE ||
    "https://web.facebook.com/marketplace/106388046062960/search?query={query}"
  );
}

function defaultHomeUrl() {
  return process.env.FB_MARKETPLACE_HOME_URL || "https://web.facebook.com/marketplace/106388046062960/";
}

function defaultCrawlHeadless() {
  return parseHeadless(process.env.FB_CRAWL_HEADLESS || process.env.FB_HEADLESS || "true");
}

function defaultLoginHeadless() {
  return parseHeadless(process.env.FB_LOGIN_HEADLESS || "false");
}

const program = new Command();

program
  .name("crawl-marketplace")
  .description("Crawler Facebook Marketplace Viet Nam voi loc gia va xuat Excel.")
  .version("1.0.0");

program
  .command("login")
  .description("Mo Chromium de dang nhap Facebook va luu session.")
  .option("--user-data-dir <path>", "Thu muc luu session Chromium", defaultUserDataDir())
  .option("--home-url <url>", "Marketplace home URL", defaultHomeUrl())
  .option("--headless <true|false>", "Chay an browser hay hien browser", defaultLoginHeadless())
  .action(async (options) => {
    await loginToMarketplace({
      userDataDir: path.resolve(options.userDataDir),
      homeUrl: options.homeUrl,
      headless: parseHeadless(options.headless),
    });

    console.log(`Da luu session vao: ${path.resolve(options.userDataDir)}`);
  });

program
  .command("crawl")
  .description("Tim listing tren Facebook Marketplace va xuat file Excel.")
  .option("-q, --query <keyword>", "Ten san pham can tim, vi du: iphone 13")
  .option("--search-url <url>", "Full URL Marketplace search. Neu co --query, se ghi de query trong URL.")
  .option("--min-price <number>", "Loc gia >= so tien VND, vi du: 500000")
  .option("--max-price <number>", "Loc gia <= so tien VND, vi du: 1000000")
  .option("--limit <number>", "So ket qua toi da", "50")
  .option("--max-scrolls <number>", "Muc tran an toan cho so vong tai them", "100")
  .option("--max-stagnant-rounds <number>", "Dung sau N vong khong thay item moi", "5")
  .option("--scroll-pause-ms <number>", "Thoi gian doi sau moi lan tai them", "2000")
  .option("--include-details <true|false>", "Mo tung item de lay them thong tin chi tiet", "true")
  .option("--detail-delay-ms <number>", "Thoi gian nghi giua cac lan mo trang chi tiet", "800")
  .option("--search-url-template <url>", "URL template co chua {query}", defaultSearchTemplate())
  .option("--home-url <url>", "Marketplace home URL", defaultHomeUrl())
  .option("--user-data-dir <path>", "Thu muc luu session Chromium", defaultUserDataDir())
  .option("--headless <true|false>", "Chay an browser hay hien browser", defaultCrawlHeadless())
  .option("--output <path>", "Duong dan file .xlsx dau ra")
  .action(async (options) => {
    if (!options.query && !options.searchUrl) {
      throw new Error("Can cung cap --query hoac --search-url.");
    }

    const minPrice =
      options.minPrice === undefined ? undefined : parseInteger(options.minPrice, "--min-price");
    const maxPrice =
      options.maxPrice === undefined ? undefined : parseInteger(options.maxPrice, "--max-price");
    if (typeof minPrice === "number" && typeof maxPrice === "number" && minPrice > maxPrice) {
      throw new Error("--min-price khong duoc lon hon --max-price.");
    }

    const crawlResult = await crawlMarketplace({
      query: options.query,
      searchUrl: options.searchUrl,
      minPrice,
      maxPrice,
      limit: parseInteger(options.limit, "--limit"),
      maxScrolls: parseInteger(options.maxScrolls, "--max-scrolls"),
      maxStagnantRounds: parseInteger(options.maxStagnantRounds, "--max-stagnant-rounds"),
      scrollPauseMs: parseInteger(options.scrollPauseMs, "--scroll-pause-ms"),
      includeDetails: parseBoolean(options.includeDetails),
      detailDelayMs: parseInteger(options.detailDelayMs, "--detail-delay-ms"),
      userDataDir: path.resolve(options.userDataDir),
      homeUrl: options.homeUrl,
      searchUrlTemplate: options.searchUrlTemplate,
      headless: parseHeadless(options.headless),
    });

    const outputFile = exportListingsToExcel({
      listings: crawlResult.results,
      query: crawlResult.query,
      outputPath: options.output ? path.resolve(options.output) : undefined,
    });

    console.log(`Search URL: ${crawlResult.searchUrl}`);
    console.log(`Da thu thap ${crawlResult.totalCollected} listing.`);
    if (typeof minPrice === "number") {
      console.log(`Da loc theo gia >= ${formatVnd(minPrice)}.`);
    }
    if (typeof maxPrice === "number") {
      console.log(`Da loc theo gia <= ${formatVnd(maxPrice)}.`);
    }
    if (crawlResult.detailIncluded) {
      console.log("Da crawl them trang chi tiet cho tung listing.");
    }
    console.log(`File Excel: ${outputFile}`);
  });

program.parseAsync(process.argv).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
