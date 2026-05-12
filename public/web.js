const form = document.getElementById("form");
const siteInput = document.getElementById("site");
const statusEl = document.getElementById("status");
const reportEl = document.getElementById("report");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const site = siteInput.value.trim();
  if (!site) return;

  statusEl.textContent = "正在诊断，通常需要几秒钟...";
  reportEl.classList.add("hidden");

  try {
    const response = await fetch(`/api/analyze?site=${encodeURIComponent(site)}&pages=8`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "诊断失败");
    renderReport(data);
    statusEl.textContent = `已完成：扫描 ${data.pagesChecked} 个页面`;
  } catch (error) {
    statusEl.textContent = `诊断失败：${error.message}`;
  }
});

function renderReport(data) {
  reportEl.classList.remove("hidden");
  reportEl.innerHTML = `
    <div class="scoreLine">
      <div>
        <div class="muted">${escapeHtml(data.site)}</div>
        <h2>诊断结论</h2>
        <p>${escapeHtml(data.recommendation)}</p>
      </div>
      <div class="score">${data.score}/10</div>
    </div>

    <div class="tags">
      ${data.priorities.map((item) => `<span class="tag">${escapeHtml(item)}</span>`).join("")}
    </div>

    <div class="grid">
      ${metric("成熟度", labelMaturity(data.maturity))}
      ${metric("识别语言", labelLanguage(data.language))}
      ${metric("英文信号", data.englishSignals)}
      ${metric("内容页数量", data.contentPages)}
      ${metric("博客/资源中心", data.hasBlog ? "有" : "无")}
      ${metric("案例证明", data.hasCases ? "有" : "无")}
      ${metric("定价/试用", data.hasPricing ? "有" : "无")}
      ${metric("FAQ", data.hasFaq ? "有" : "无")}
    </div>

    <h2>下一步动作</h2>
    <ol>
      ${data.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}
    </ol>

    <h2>已检查页面</h2>
    <ol>
      ${data.checkedUrls.map((url) => `<li>${escapeHtml(url)}</li>`).join("")}
    </ol>
  `;
}

function metric(name, value) {
  return `<div class="metric"><strong>${escapeHtml(name)}</strong><span>${escapeHtml(value)}</span></div>`;
}

function labelMaturity(value) {
  if (value === "scale") return "可扩张";
  if (value === "basic") return "有基础";
  return "待起盘";
}

function labelLanguage(value) {
  if (value === "en") return "英文";
  if (value === "zh") return "中文";
  return "未知";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
