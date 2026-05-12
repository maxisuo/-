chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "ANALYZE_SITE") return;
  analyzeSite(message.payload)
    .then((report) => sendResponse(report))
    .catch((error) =>
      sendResponse({
        site: message.payload?.site || "",
        error: error.message,
        recommendation: "Unable to generate diagnosis.",
        pagesChecked: 0,
        englishSignals: 0,
        contentPages: 0,
        hasBlog: false,
        hasPricing: false,
        hasCases: false,
        hasEnglishFaq: false,
        languageDetected: "",
        heroKeywordDensity: 0,
        duplicateSignals: false,
        noEnglishContent: true,
        tags: ["error"],
      })
    );
  return true;
});

async function analyzeSite(payload) {
  const site = payload.site;
  const urls = buildUrls(site, payload.pageLimit);
  const pages = [];

  for (const url of urls) {
    try {
      const page = await fetchPage(url);
      if (page) {
        pages.push(page);
      }
    } catch {
      // ignore unreachable pages
    }
  }

  const combined = pages.join("\n");
  const title = extractTitle(combined);
  const metaDescription = extractMetaDescription(combined);
  const languageDetected = detectLanguage(combined);
  const englishSignals = countEnglishSignals(combined);
  const contentPages = pages.filter((page) => page.length > 1000).length;
  const pageTypes = detectPageTypes(combined);
  const hasBlog = /blog|insights|resources|articles/i.test(combined);
  const hasPricing = /pricing|plan|subscription/i.test(combined);
  const hasCases = /case study|customer story|success story|testimonial/i.test(combined);
  const hasEnglishFaq = /faq|frequently asked/i.test(combined);
  const heroKeywordDensity = calcHeroDensity(combined);
  const duplicateSignals = detectDuplicateSignals(pages);
  const noEnglishContent = englishSignals < 2 && contentPages < 2;
  const maturity = scoreMaturity({
    englishSignals,
    contentPages,
    hasBlog,
    hasPricing,
    hasCases,
    hasEnglishFaq,
    duplicateSignals,
    noEnglishContent,
  });
  const recommendation = buildRecommendation({
    englishSignals,
    contentPages,
    hasBlog,
    hasPricing,
    hasCases,
    hasEnglishFaq,
    duplicateSignals,
    noEnglishContent,
  });
  const competitorAngle = inferCompetitorAngle({ hasBlog, hasPricing, hasCases, hasEnglishFaq, pageTypes });

  return {
    site,
    pagesChecked: pages.length,
    title,
    metaDescription,
    languageDetected,
    englishSignals,
    contentPages,
    hasBlog,
    hasPricing,
    hasCases,
    hasEnglishFaq,
    heroKeywordDensity,
    duplicateSignals,
    noEnglishContent,
    maturity,
    pageTypes,
    competitorAngle,
    recommendation,
    tags: buildTags({ hasBlog, hasPricing, hasCases, hasEnglishFaq, duplicateSignals, noEnglishContent }),
  };
}

function buildUrls(site, limit) {
  const root = new URL(site);
  const urls = [root.href];
  const candidates = ["/blog", "/blogs", "/pricing", "/case-studies", "/cases", "/customers", "/faq", "/resources"];
  for (const path of candidates) {
    if (urls.length >= limit) break;
    urls.push(new URL(path, root.href).href);
  }
  return urls.slice(0, limit);
}

async function fetchPage(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) return "";
  const html = await res.text();
  return stripHtml(html);
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTitle(text) {
  const match = text.match(/([^|]{2,120})/);
  return match ? match[1].trim() : "";
}

function extractMetaDescription(text) {
  const match = text.match(/(solutions|platform|tool|software|help|grow|automate)[^.]{20,180}/i);
  return match ? match[0].trim() : "";
}

function detectLanguage(text) {
  const chineseCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const englishCount = (text.match(/[A-Za-z]/g) || []).length;
  if (chineseCount > englishCount * 0.1) return "zh";
  if (englishCount > 200) return "en";
  return "unknown";
}

function countEnglishSignals(text) {
  const signals = [
    /blog/i,
    /pricing/i,
    /case study/i,
    /faq/i,
    /resources/i,
    /customer/i,
    /testimonial/i,
    /guide/i,
    /template/i,
  ];
  return signals.reduce((count, re) => count + (re.test(text) ? 1 : 0), 0);
}

function calcHeroDensity(text) {
  const firstPart = text.slice(0, 1200);
  const words = (firstPart.match(/[A-Za-z]+/g) || []).length;
  if (!words) return 0;
  const dense = (firstPart.match(/(grow|automate|content|seo|marketing|ai|traffic|leads|blog)/gi) || []).length;
  return dense / words;
}

function detectDuplicateSignals(pages) {
  if (pages.length < 2) return false;
  const normalized = pages.map((p) => p.slice(0, 500).toLowerCase());
  return new Set(normalized).size < normalized.length;
}

function buildRecommendation(input) {
  if (input.noEnglishContent) return "English content is too thin. Start with homepage rewrite, blog structure, and one proof page.";
  if (!input.hasBlog) return "Build a blog or resource hub first. Content distribution has nowhere to land.";
  if (!input.hasCases) return "Add customer stories or case studies. That will help content convert.";
  if (!input.hasPricing) return "Make pricing or plan framing more discoverable.";
  if (input.duplicateSignals) return "Reduce page duplication and create distinct landing pages for each use case.";
  return "Content foundation looks usable. Focus next on keyword groups, use-case pages, and proof-driven articles.";
}

function buildTags(input) {
  const tags = [];
  if (input.hasBlog) tags.push("blog");
  if (input.hasPricing) tags.push("pricing");
  if (input.hasCases) tags.push("cases");
  if (input.hasEnglishFaq) tags.push("faq");
  if (input.duplicateSignals) tags.push("duplicate");
  if (input.noEnglishContent) tags.push("thin-content");
  return tags;
}

function detectPageTypes(text) {
  const types = [];
  if (/about/i.test(text)) types.push("about");
  if (/blog|insights|resources|articles/i.test(text)) types.push("content");
  if (/pricing|plan|subscription/i.test(text)) types.push("pricing");
  if (/case study|customer story|success story|testimonial/i.test(text)) types.push("proof");
  if (/faq|frequently asked/i.test(text)) types.push("faq");
  if (/contact|book a demo|schedule a demo/i.test(text)) types.push("conversion");
  return [...new Set(types)];
}

function scoreMaturity(input) {
  let points = 0;
  if (input.englishSignals >= 4) points += 2;
  if (input.contentPages >= 2) points += 2;
  if (input.hasBlog) points += 1;
  if (input.hasPricing) points += 1;
  if (input.hasCases) points += 1;
  if (input.hasEnglishFaq) points += 1;
  if (!input.duplicateSignals) points += 1;
  if (input.noEnglishContent) points -= 3;
  if (points >= 6) return "可扩张";
  if (points >= 3) return "有基础";
  return "待起盘";
}

function inferCompetitorAngle(input) {
  if (input.hasBlog && input.hasPricing && input.hasCases) return "更适合做内容型获客";
  if (input.hasPricing && input.pageTypes.includes("conversion")) return "更适合做转化型落地页";
  if (input.hasBlog) return "更适合做内容中心";
  return "更适合先补基础信任页";
}
