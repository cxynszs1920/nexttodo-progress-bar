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

const DAY_OPTIONS = [7, 14, 30];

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

  const days = $<HTMLElement & { value: string }>("#days");
  days.replaceChildren(
    ...DAY_OPTIONS.map((n) => {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = t(`近 ${n} 天`, `Last ${n} days`);
      return opt;
    })
  );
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
  $<HTMLElement & { value: string }>("#days").value = String(current.trendDays);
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

$<HTMLElement & { value: string }>("#days").addEventListener("change", (e) => {
  const value = Number((e.currentTarget as HTMLElement & { value: string }).value);
  persist({
    ...current,
    trendDays: DAY_OPTIONS.includes(value) ? value : DEFAULT_SETTINGS.trendDays,
  });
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
