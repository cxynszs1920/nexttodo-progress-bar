import "./settings.css";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  safe,
  saveSettings,
  t,
  type Settings,
} from "./core";

const $ = <T extends HTMLElement = HTMLElement>(selector: string): T =>
  document.querySelector<T>(selector)!;

const PRESET_DAYS = [7, 14, 30] as const;
const MIN_DAYS = 1;
const MAX_DAYS = 30;

let current: Settings = { ...DEFAULT_SETTINGS };
let loaded = false;

/** 改动立即落盘：关掉设置弹窗（右上角 ×、点外部、Esc）时设置已经保存好，无需保存按钮 */
function persist(next: Settings) {
  current = { ...next };
  safe(saveSettings(next));
}

function applyText() {
  $("#display-title").textContent = t("显示选项", "Display");
  $("#display-desc").textContent = t(
    "选择进度页里显示哪些内容，设置保存在本机并同步到各设备。",
    "Choose what appears on the progress page. Saved on this device and synced across your devices."
  );
  $("#completed-label").textContent = t("显示已完结", "Show completed");
  $("#completed-hint").textContent = t(
    "关闭时，已完成 100% 的手动事项和文件夹不再显示。默认关闭。",
    "When off, custom items and folders at 100% are hidden. Off by default."
  );
  $("#folders-label").textContent = t("文件夹进度", "Folder progress");
  $("#trend-label").textContent = t("完成趋势", "Completion trend");
  $("#days-label").textContent = t("趋势天数", "Trend period");

  $("#about-title").textContent = t("关于", "About");
  $("#about").textContent = t(
    "进度条：手动事项可自定义名称、总量和已完成量，自动计算百分比；文件夹进度按侧边栏顺序排列，颜色跟随文件夹图标，数据来自你已有的事项。",
    "Progress: add custom items with a name, total and done count and get a percentage automatically. Folder progress follows the sidebar order and each folder's icon colour, computed from your existing tasks."
  );

  for (const n of PRESET_DAYS) {
    $<HTMLElement>(`.day-pill[data-days="${n}"]`).textContent = t(`${n} 天`, `${n}d`);
  }
  $<HTMLInputElement>("#days-custom").placeholder = t("1-30 天", "1-30d");
  $<HTMLElement>("#day-custom-pill .day-suffix").textContent = t("天", "d");
}

/** 同步天数药丸选中态：7/14/30 命中预设，其余高亮自定义药丸并显示具体天数 */
function paintDays() {
  const v = current.trendDays;
  const isPreset = (PRESET_DAYS as readonly number[]).includes(v);
  for (const n of PRESET_DAYS) {
    $<HTMLElement>(`.day-pill[data-days="${n}"]`).classList.toggle("on", v === n);
  }
  const customPill = $<HTMLElement>("#day-custom-pill");
  customPill.classList.toggle("on", !isPreset);
  customPill.classList.toggle("filled", !isPreset);
  $<HTMLInputElement>("#days-custom").value = isPreset ? "" : String(v);
}

function syncControls() {
  for (const [selector, value] of [
    ["#completed", current.showCompleted],
    ["#folders", current.showFolders],
    ["#trend", current.showTrend],
  ] as const) {
    const el = $<HTMLElement & { checked: boolean }>(selector);
    if (el.checked !== value) el.checked = value;
  }
  paintDays();
}

function bind(selector: string, key: "showCompleted" | "showFolders" | "showTrend") {
  const el = $<HTMLElement & { checked: boolean }>(selector);
  el.addEventListener("change", () => {
    persist({ ...current, [key]: el.checked });
  });
}

bind("#completed", "showCompleted");
bind("#folders", "showFolders");
bind("#trend", "showTrend");

for (const n of PRESET_DAYS) {
  $<HTMLElement>(`.day-pill[data-days="${n}"]`).addEventListener("click", () => {
    persist({ ...current, trendDays: n });
    paintDays();
  });
}

const customDaysInput = $<HTMLInputElement>("#days-custom");
customDaysInput.addEventListener("input", () => {
  // 仅保留数字，最多两位（1-30）
  customDaysInput.value = customDaysInput.value.replace(/[^\d]/g, "").slice(0, 2);
});
function commitCustomDays() {
  const raw = customDaysInput.value.trim();
  if (!raw) {
    // 未输入：保持当前设置，恢复占位范围提示
    paintDays();
    return;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < MIN_DAYS || n > MAX_DAYS) {
    customDaysInput.value = "";
    paintDays();
    safe(nt.ui.toast(t("天数须为 1-30 的整数", "Days must be an integer from 1 to 30")));
    return;
  }
  persist({ ...current, trendDays: n });
  paintDays();
}
customDaysInput.addEventListener("focus", () => {
  // 点进自定义输入框时取消前面预设药丸的亮显，避免同时亮两个
  for (const n of PRESET_DAYS) {
    $<HTMLElement>(`.day-pill[data-days="${n}"]`).classList.remove("on");
  }
  $<HTMLElement>("#day-custom-pill").classList.add("editing");
});
customDaysInput.addEventListener("blur", () => {
  $<HTMLElement>("#day-custom-pill").classList.remove("editing");
  commitCustomDays();
});
customDaysInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    customDaysInput.blur();
  }
});

// 关闭设置弹窗（右上角 × / 点外部 / Esc）时已经是最新设置，这里只在页面卸载前再确认一次
window.addEventListener("pagehide", () => {
  if (loaded) safe(saveSettings(current));
});

nt.on("context", () => {
  applyText();
  if (loaded) syncControls();
});

safe((async () => {
  current = await loadSettings();
  loaded = true;
  applyText();
  syncControls();
})());
