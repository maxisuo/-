const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PUBLIC_ROOT = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 5173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/api/analyze") {
      const site = normalizeUrl(url.searchParams.get("site"));
      const pages = Number(url.searchParams.get("pages") || 5);
      if (!site) return sendJson(res, 400, { error: "missing_site" });
      return sendJson(res, 200, await analyzeSite(site, pages));
    }

    const filePath = resolveStaticPath(url.pathname);
    if (!filePath) return notFound(res);
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Content diagnosis is running at http://localhost:${PORT}`);
});

function resolveStaticPath(pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.join(PUBLIC_ROOT, safePath);
  if (!filePath.startsWith(PUBLIC_ROOT)) return null;
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
  return filePath;
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
}

function normalizeUrl(input) {
  const value = String(input || "").trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

async function analyzeSite(site, limit) {
  const urls = buildUrls(site, limit);
  const pages = [];

  for (const url of urls) {
    try {
      const text = await fetchText(url);
      if (text) pages.push({ url, text });
    } catch {
      // Some sites block crawling or do not have these pages.
    }
  }

  const combined = pages.map((page) => page.text).join("\n");
  const hasBlog = /blog|insights|resources|articles|learn/i.test(combined);
  const hasPricing = /pricing|plans|subscription|free trial|book a demo/i.test(combined);
  const hasCases = /case study|customer story|success story|testimonial|customers/i.test(combined);
  const hasFaq = /faq|frequently asked|questions/i.test(combined);
  const language = detectLanguage(combined);
  const englishSignals = countSignals(combined);
  const contentPages = pages.filter((page) => page.text.length > 1200).length;
  const duplicateSignals = detectDuplicates(pages);
  const noEnglishContent = language !== "en" || englishSignals < 2 || contentPages < 1;
  const maturity = getMaturity({ englishSignals, contentPages, hasBlog, hasPricing, hasCases, hasFaq, noEnglishContent });
  const score = getScore({ language, englishSignals, contentPages, hasBlog, hasPricing, hasCases, hasFaq, duplicateSignals, noEnglishContent });

  return {
    site,
    checkedUrls: pages.map((page) => page.url),
    pagesChecked: pages.length,
    score,
    maturity,
    language,
    englishSignals,
    contentPages,
    hasBlog,
    hasPricing,
    hasCases,
    hasFaq,
    duplicateSignals,
    noEnglishContent,
    recommendation: buildRecommendation({ score, maturity, noEnglishContent, hasBlog, hasPricing, hasCases, duplicateSignals }),
    priorities: buildPriorities({ noEnglishContent, hasBlog, hasPricing, hasCases, duplicateSignals }),
    steps: buildSteps({ noEnglishContent, hasBlog, hasPricing, hasCases, duplicateSignals }),
  };
}

function buildUrls(site, limit) {
  const root = new URL(site);
  const candidates = ["/", "/blog", "/resources", "/pricing", "/case-studies", "/customers", "/faq", "/about"];
  return candidates.slice(0, Math.max(1, limit)).map((part) => new URL(part, root.origin).href);
}

async function fetchText(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "user-agent": "Mozilla/5.0 ContentDiagnosis/0.1",
      accept: "text/html,application/xhtml+xml",
    },
  });
  if (!response.ok) return "";
  const html = await response.text();
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectLanguage(text) {
  const chinese = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const english = (text.match(/[A-Za-z]/g) || []).length;
  if (english > 300 && chinese < english * 0.08) return "en";
  if (chinese > 80) return "zh";
  return "unknown";
}

function countSignals(text) {
  return [
    /blog|article|guide|resource/i,
    /pricing|plan|trial|demo/i,
    /case study|customer|testimonial/i,
    /faq|questions/i,
    /seo|content|marketing|traffic|leads|growth/i,
    /integration|workflow|automation|platform/i,
  ].reduce((sum, rule) => sum + (rule.test(text) ? 1 : 0), 0);
}

function detectDuplicates(pages) {
  if (pages.length < 2) return false;
  const samples = pages.map((page) => page.text.slice(0, 600).toLowerCase());
  return new Set(samples).size < samples.length;
}

function getScore(input) {
  let score = 0;
  if (input.language === "en") score += 2;
  if (input.englishSignals >= 3) score += 2;
  if (input.contentPages >= 2) score += 2;
  if (input.hasBlog) score += 1;
  if (input.hasPricing) score += 1;
  if (input.hasCases) score += 1;
  if (input.hasFaq) score += 1;
  if (input.duplicateSignals) score -= 1;
  if (input.noEnglishContent) score -= 2;
  return Math.max(0, Math.min(10, score));
}

function getMaturity(input) {
  if (input.noEnglishContent) return "startup";
  if (input.englishSignals >= 4 && input.contentPages >= 2 && input.hasBlog) return "scale";
  if (input.englishSignals >= 2) return "basic";
  return "startup";
}

function buildRecommendation(input) {
  if (input.noEnglishContent) return "先补英文基础页，不要急着批量发文章。";
  if (!input.hasBlog) return "先建立博客或资源中心，让英文内容有稳定落点。";
  if (!input.hasCases) return "补案例页或客户证明，否则内容带来的流量很难转化。";
  if (!input.hasPricing) return "把定价、试用或预约演示入口放得更明显。";
  if (input.duplicateSignals) return "减少重复页面，按不同使用场景拆内容。";
  return "基础可以，下一步适合做关键词分组和场景文章扩张。";
}

function buildPriorities(input) {
  const priorities = [];
  if (input.noEnglishContent) priorities.push("英文基础页");
  if (!input.hasBlog) priorities.push("博客/资源中心");
  if (!input.hasCases) priorities.push("案例证明");
  if (!input.hasPricing) priorities.push("定价/试用入口");
  if (input.duplicateSignals) priorities.push("页面去重复");
  if (!priorities.length) priorities.push("关键词扩张");
  return priorities;
}

function buildSteps(input) {
  const steps = ["明确首页的一句话定位：产品是什么、给谁用、解决什么问题。"];
  if (input.noEnglishContent) steps.push("先补英文首页、About、FAQ 和一个核心落地页。");
  if (!input.hasBlog) steps.push("建立博客或资源中心，准备承接英文搜索流量。");
  if (!input.hasCases) steps.push("补 1-2 个客户案例或使用场景页。");
  if (!input.hasPricing) steps.push("明确试用、定价或预约演示入口。");
  steps.push("整理 10 个最接近成交的英文关键词或问题型选题。");
  return steps;
}
