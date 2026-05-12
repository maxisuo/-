const els = {
  analyzeBtn: document.getElementById("analyzeBtn"),
  copyBtn: document.getElementById("copyBtn"),
  downloadBtn: document.getElementById("downloadBtn"),
  siteInput: document.getElementById("siteInput"),
  langInput: document.getElementById("langInput"),
  depthInput: document.getElementById("depthInput"),
  pageLimit: document.getElementById("pageLimit"),
  results: document.getElementById("results"),
  summary: document.getElementById("summary"),
};

let lastReport = null;

function normalizeUrl(input) {
  const value = String(input || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

function scoreReport(data, settings) {
  let score = 0;
  const reasons = [];

  if (data.title) score += 1;
  if (data.metaDescription) score += 1;
  if (data.languageDetected === settings.langInput) score += 1;
  if (data.englishSignals >= 3) score += 2;
  if (data.contentPages >= Number(settings.pageLimit)) score += 2;
  if (data.hasBlog) score += 1;
  if (data.hasPricing) score += 1;
  if (data.hasCases) score += 1;
  if (data.hasEnglishFaq) score += 1;
  if (data.heroKeywordDensity > 0.02) score += 1;
  if (data.duplicateSignals) score -= 2;
  if (data.noEnglishContent) score -= 3;

  if (data.noEnglishContent) reasons.push("英文内容太少，先补首页和基础页。");
  if (!data.hasBlog) reasons.push("缺少博客或内容中心。");
  if (!data.hasPricing) reasons.push("定价页不够明显。");
  if (!data.hasCases) reasons.push("缺少案例页或客户证明。");
  if (data.heroKeywordDensity <= 0.02) reasons.push("首页主标题偏泛，搜索意图不够明确。");
  if (data.duplicateSignals) reasons.push("页面内容有重复感，模板化偏重。");

  return { score, reasons };
}

function getConclusion(report, score) {
  if (report.noEnglishContent) return "这类站点先别急着发文章，应该先补英文首页、导航和基础信任页。";
  if (score >= 8) return "内容基础还可以，适合继续做关键词扩展和案例驱动内容。";
  if (score >= 5) return "有基础，但还缺内容结构，建议先做博客、案例和定价说明。";
  return "当前更像一个待起盘项目，先把内容骨架补齐再谈增长。";
}

function buildPriorityTags(report) {
  const tags = [];
  if (report.noEnglishContent) tags.push("先补英文基础页");
  if (!report.hasBlog) tags.push("先做博客");
  if (!report.hasCases) tags.push("先补案例");
  if (!report.hasPricing) tags.push("先理清定价");
  if (report.duplicateSignals) tags.push("先去重复化");
  if (report.hasBlog && report.hasCases && report.hasPricing) tags.push("可进入内容扩张");
  return tags;
}

function buildActionSteps(report) {
  const steps = [];
  steps.push("1. 先检查首页是否明确写出产品是什么、给谁用、解决什么问题。");
  if (!report.hasBlog) steps.push("2. 建一个博客或资源中心，给英文内容找落点。");
  if (!report.hasCases) steps.push("3. 补 1-2 个案例页，作为内容转化支撑。");
  if (!report.hasPricing) steps.push("4. 把定价或试用方式放得更明显。");
  if (report.noEnglishContent) steps.push("5. 优先补英文首页、About、FAQ 和一个落地页，再谈文章扩展。");
  if (report.duplicateSignals) steps.push("6. 把重复页面拆成不同场景页，避免内容撞车。");
  if (steps.length < 6) steps.push("6. 再按关键词方向做 10-20 篇围绕场景的英文文章。");
  return steps;
}

function render(report, settings) {
  lastReport = report;
  const scorePack = scoreReport(report, settings);
  const items = [
    ["总分", `${scorePack.score}/10`],
    ["英文信号", String(report.englishSignals)],
    ["内容页数量", String(report.contentPages)],
    ["博客", report.hasBlog ? "有" : "无"],
    ["定价页", report.hasPricing ? "有" : "无"],
    ["案例页", report.hasCases ? "有" : "无"],
    ["FAQ", report.hasEnglishFaq ? "有" : "无"],
    ["识别语言", report.languageDetected || "未知"],
    ["成熟度", report.maturity || "未知"],
    ["页面类型", report.pageTypes?.join("、") || "未知"],
    ["对标方向", report.competitorAngle || "未知"],
  ];

  els.summary.textContent = report.error
    ? `诊断失败：${report.error}`
    : `已扫描 ${report.pagesChecked} 个页面：${report.site}`;

  const actionSteps = buildActionSteps(report);

  els.results.innerHTML = `
    <article class="item">
      <header>
        <h2>${escapeHtml(report.site || "Untitled site")}</h2>
        <div class="score">${scorePack.score}/10</div>
      </header>
      <div class="meta">${escapeHtml(report.recommendation)}</div>
      <div class="kv">
        ${items.map(([k, v]) => `<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join("")}
      </div>
      <div class="sectionTitle">结论</div>
      <div class="meta">${escapeHtml(getConclusion(report, scorePack.score))}</div>
      <div class="sectionTitle">优先级建议</div>
      <div class="tags">
        ${buildPriorityTags(report).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}
      </div>
      <div class="sectionTitle">下一步动作</div>
      <div class="reasons">
        ${actionSteps.map((step) => `<p>${escapeHtml(step)}</p>`).join("")}
      </div>
      <div class="sectionTitle">标签</div>
      <div class="tags">
        ${report.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}
      </div>
      <div class="sectionTitle">问题点</div>
      <div class="reasons">
        ${scorePack.reasons.length ? scorePack.reasons.map((reason) => `<p>${escapeHtml(reason)}</p>`).join("") : "<p>没有明显大问题。</p>"}
      </div>
    </article>
  `;

  els.copyBtn.disabled = false;
  els.downloadBtn.disabled = false;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function saveSettings() {
  await chrome.storage.sync.set({
    siteInput: els.siteInput.value,
    langInput: els.langInput.value,
    depthInput: els.depthInput.value,
    pageLimit: Number(els.pageLimit.value),
  });
}

async function loadSettings() {
  const saved = await chrome.storage.sync.get({
    siteInput: "",
    langInput: "en",
    depthInput: "fast",
    pageLimit: 3,
  });
  els.siteInput.value = saved.siteInput;
  els.langInput.value = saved.langInput;
  els.depthInput.value = saved.depthInput;
  els.pageLimit.value = saved.pageLimit;
}

async function analyzeSite() {
  await saveSettings();
  const site = normalizeUrl(els.siteInput.value);
  if (!site) {
    els.summary.textContent = "请先输入网站地址。";
    return;
  }

  const payload = {
    site,
    lang: els.langInput.value,
    depth: els.depthInput.value,
    pageLimit: Number(els.pageLimit.value),
  };

  const response = await chrome.runtime.sendMessage({
    type: "ANALYZE_SITE",
    payload,
  });

  render(response, payload);
}

els.analyzeBtn.addEventListener("click", () => {
  analyzeSite().catch((error) => {
    els.summary.textContent = `诊断失败：${error.message}`;
  });
});

els.copyBtn.addEventListener("click", async () => {
  if (!lastReport) return;
  const scorePack = scoreReport(lastReport, {
    langInput: els.langInput.value,
    pageLimit: els.pageLimit.value,
  });
  await navigator.clipboard.writeText(
    JSON.stringify(
      {
        ...lastReport,
        score: scorePack.score,
        reasons: scorePack.reasons,
        conclusion: getConclusion(lastReport, scorePack.score),
        priority: buildPriorityTags(lastReport),
      },
      null,
      2
    )
  );
  els.summary.textContent = "报告已复制。";
});

els.downloadBtn.addEventListener("click", () => {
  if (!lastReport) return;
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "content-diagnosis.json";
  a.click();
  URL.revokeObjectURL(url);
});

loadSettings();
