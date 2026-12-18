import "./style.css";
import {
  activeFolders,
  cascadeVisibility,
  computeStats,
  folderHex,
  folderLayout,
  listManual,
  loadSettings,
  loadVisibility,
  manualPct,
  normalizeVisibility,
  removeManual,
  reorderManual,
  rootFolder,
  safe,
  saveManual,
  saveVisibility,
  t,
  type FolderLike,
  type ManualChange,
  type ManualItem,
  type Settings,
  type Stats,
} from "./core";
import { folderIconHtml } from "./folder-icons";
import { SYMBOL_ORDER, symbolHtml } from "./symbols";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;
/** 进度条统一色 = 添加按钮色 = 主题主色，自动跟随深浅色 */
const BAR_COLOR = "var(--nt-primary)";

/** 是否手机/窄屏布局（用于占位文案、增量记录条数等） */
const MOBILE_QUERY = "(max-width: 560px)";
function isMobileLayout(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches;
}

/* ---------------- 文案 ---------------- */
function applyI18n(settings: Settings) {
  $("manual-title").textContent = t("事项", "Items");
  $("manual-title").title = t(
    "左划删除\n事项布局内空白处点击为保存并返回上一级\n事项布局外点击为不保存并退出所有层级",
    "Swipe left to delete\nClick blank area inside the item layout to save and return to previous level\nClick outside the item layout to discard and exit all levels"
  );
  // 手机端输入框宽度有限，占位文案只显示「添加」
  $<HTMLInputElement>("m-name").placeholder = isMobileLayout()
    ? t("添加", "Add")
    : t("添加进度事项", "Add a progress item");
  $<HTMLInputElement>("m-done").placeholder = t("增量", "Add");
  $<HTMLInputElement>("m-total").placeholder = t("总量", "Total");
  $("m-add").setAttribute("aria-label", t("添加", "Add"));
  $("m-icon").setAttribute("aria-label", t("选择图标", "Choose an icon"));
  $("m-icon").title = t("选择图标", "Choose an icon");
  $("folders-title").textContent = t("各文件夹进度", "By folder");
  $("folder-settings-label").textContent = t("文件夹显示设置", "Folder display");
  $("folder-settings").setAttribute("aria-label", t("文件夹显示设置", "Folder display settings"));
  $("dlg-title").textContent = t("文件夹显示设置", "Folder display settings");
  $("dlg-close").textContent = t("关闭", "Close");
  $("trend-label").textContent = t("近 {{n}} 天完成", "Last {{n}} days").replace(
    "{{n}}",
    String(settings.trendDays)
  );
}

/* ---------------- 文件夹图标（内联 SVG，兼容不支持 nt-glyph 的旧客户端） ---------------- */
function glyphEl(icon: string | null | undefined, color: string | null, size = 16): HTMLElement {
  const span = document.createElement("span");
  span.className = "folder-glyph";
  if (color) span.style.color = color;
  span.innerHTML = folderIconHtml(icon, size);
  return span;
}

/** 事项标题前的图标（与每日打卡插件同一套图标） */
function symbolEl(name: string, size = 16): HTMLElement {
  const span = document.createElement("span");
  span.className = "symbol-glyph";
  span.innerHTML = symbolHtml(name, size);
  return span;
}

/* ---------------- 进度条组件 ---------------- */
function progressRow(
  name: string,
  done: number,
  total: number,
  pct: number,
  color: string,
  indent = 0,
  textColor?: string | null,
  icon?: string | null,
  symbol?: string | null,
  glyphColor?: string | null,
  boldPct = false
): HTMLElement {
  const row = document.createElement("div");
  row.className = "item";
  if (indent > 0) row.style.paddingLeft = `${indent * 14}px`;

  const main = document.createElement("div");
  main.className = "item-main";

  const head = document.createElement("div");
  head.className = "item-head";
  const titleWrap = document.createElement("span");
  titleWrap.className = "item-title";
  if (icon !== undefined) titleWrap.append(glyphEl(icon, glyphColor ?? null));
  if (symbol) titleWrap.append(symbolEl(symbol));
  const title = document.createElement("span");
  title.className = "item-name";
  title.textContent = name;
  if (textColor) title.style.color = textColor;
  titleWrap.append(title);
  const value = document.createElement("span");
  value.className = "item-value";
  value.append(`${done}/${total} · `);
  const pctEl = document.createElement("span");
  pctEl.className = "pct" + (boldPct ? " strong" : "");
  pctEl.textContent = `${pctLabel(done, total)}%`;
  value.append(pctEl);
  head.append(titleWrap, value);

  const bar = document.createElement("div");
  bar.className = "bar";
  const fill = document.createElement("div");
  fill.className = "bar-fill";
  fill.style.width = `${Math.min(pct, 100)}%`;
  fill.style.background = color;
  bar.append(fill);

  main.append(head, bar);
  row.append(main);
  return row;
}

/* ---------------- 增量记录工具 ---------------- */
interface HistoryEntry {
  idx: number;
  /** 本条修改前的完成量（= 上一条的 after），淡显 */
  before: number;
  delta: number;
  pct: number;
  at?: number;
  /** 本条修改后的完成量；最后一条的 after 恒等于事项 done */
  after: number;
  /** 淡显片段：时间 + 修改前完成量 */
  whenText: string;
  beforeText: string;
  /** 强调片段：+增量 (百分比) */
  deltaText: string;
  pctText: string;
  text: string;
}

/** 本地时间 MM-DD HH:mm */
function formatWhen(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 从输入框文本里解析日期时间（宽容分隔符，只要数字够 YYYYMMDDHHmm 就更新） */
function parseDateTimeText(raw: string): number | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 12) return null;
  const y = Number(digits.slice(0, 4));
  const mo = Number(digits.slice(4, 6));
  const da = Number(digits.slice(6, 8));
  const h = Number(digits.slice(8, 10));
  const mi = Number(digits.slice(10, 12));
  if (y < 1900 || y > 3000 || mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) return null;
  const dt = new Date(y, mo - 1, da, h, mi, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== da) return null;
  return dt.getTime();
}

/** 本地时间 YYYY-MM-DD HH:mm */
function formatDateTime(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 事项 / 文件夹百分比文案：>90% 时保留两位小数（截断而非四舍五入，避免 99.99% 被显示成 100%），
 * ≤90% 时沿用原来的整数百分比。
 */
function pctLabel(done: number, total: number): string {
  if (!(total > 0)) return "0";
  const raw = (done / total) * 100;
  if (raw > 90) return (Math.floor(raw * 100 + 1e-9) / 100).toFixed(2);
  return String(Math.round(raw));
}

/** 事项初始完成量：优先显式 baseline；旧数据没有则用当前 done 减去全部增量倒推（保证首次显示不跳变）。 */
function historyBase(history: ManualChange[], done: number, baseline?: number): number {
  if (typeof baseline === "number" && Number.isFinite(baseline)) return baseline;
  return done - history.reduce((s, h) => s + h.delta, 0);
}

/** 由固定基准正向推导每条记录的 before/after —— 链式联动的核心。 */
function historyChain(base: number, deltas: number[]): { befores: number[]; afters: number[]; done: number } {
  let running = base;
  const befores: number[] = [];
  const afters: number[] = [];
  for (const d of deltas) {
    befores.push(running);
    running += d;
    afters.push(running);
  }
  return { befores, afters, done: running };
}

/**
 * 增量记录条目。before[i] = after[i-1]，after[i] = before[i] + delta[i]，
 * 最后一条的 after 恒等于事项 done。改/删任一条增量后重算整条链，数字全部联动。
 * 括号百分比 = 本条修改前完成量 before 占总量的比例。
 */
function historyEntries(history: ManualChange[], base: number, total: number): HistoryEntry[] {
  const { befores, afters } = historyChain(base, history.map((h) => h.delta));
  return history.map((h, idx) => {
    const before = befores[idx];
    const after = afters[idx];
    // 百分比 = 本次增量 delta 占总量 B 的比例（不是修改前完成量 before）
    const pct = total > 0 ? Math.round((h.delta / total) * 10000) / 100 : 0;
    const sign = h.delta > 0 ? "+" : "";
    const whenText = typeof h.at === "number" ? `${formatWhen(h.at)} ` : "";
    // 淡显：时间 + 修改前完成量（0 也显示，让第一条记录更直观）
    const beforeText = `${before} `;
    // 强调：+本次增量 (百分比)
    const deltaText = `${sign}${h.delta}`;
    const pctText = `(${pct.toFixed(2)}%)`;
    return {
      idx,
      before,
      delta: h.delta,
      pct,
      at: h.at,
      after,
      whenText,
      beforeText,
      deltaText,
      pctText,
      text: `${whenText}${beforeText}${deltaText} ${pctText}`,
    };
  });
}

/**
 * 校准增量链：以当前事项的 A(done) 为锚，按顺序核实并修正每条记录之间的和关联。
 * 用「倒推基准」保证最后一条的 after 恒等于 done，再正向回填每条的 after/pct，
 * 使 +号前后值、每条百分比都与 A 和总量 B 严格自洽。总量编辑退出时调用。
 */
function reconcileManual(item: ManualItem): ManualItem {
  const hist = item.history ?? [];
  // 没有增量记录就不应残留完成量：A 与基准一并归零，百分比随 done/total 归零
  if (!hist.length) return { ...item, done: 0, baseline: 0, history: [] };
  // 以 A 为锚倒推基准：base + Σdelta = done
  const base = historyBase(hist, item.done, undefined);
  let running = base;
  const nextHist = hist.map((h) => {
    running += h.delta;
    const pct = item.total > 0 ? Math.round((h.delta / item.total) * 10000) / 100 : 0;
    return { ...h, after: running, pct };
  });
  return { ...item, history: nextHist, baseline: base, done: running };
}

/** 把一条增量记录渲染为「淡显时间+基数 / 强调本次增量」两段 */
function paintHistoryChip(chip: HTMLElement, e: HistoryEntry) {
  const dim = document.createElement("span");
  dim.className = "hc-dim";
  dim.textContent = `${e.whenText}${e.beforeText}`;
  const strong = document.createElement("span");
  strong.className = "hc-strong";
  strong.textContent = `${e.deltaText} ${e.pctText}`;
  chip.append(dim, strong);
}

/** 增量记录一行横向排布：PC 按宽度多显示几条；任何宽度下至少显示两条，放不下就缩小字号，不换行 */
function trimHistoryRows() {
  for (const box of Array.from(document.querySelectorAll<HTMLElement>(".history"))) {
    const chips = Array.from(box.children) as HTMLElement[];
    if (!chips.length) continue;
    for (const c of chips) {
      c.style.display = "";
      c.style.removeProperty("font-size");
      c.style.removeProperty("padding-left");
      c.style.removeProperty("padding-right");
    }
    const width = box.clientWidth;
    if (!width) continue;
    const gap = 6;
    const base = parseFloat(getComputedStyle(chips[0]).fontSize) || 11;
    // 预留边框与亚像素取整余量：每条 chip 左右各 1px 边框，两条共 4px，再留 1px 保险。
    // 用小数精度测量（含 padding + border），避免 offsetWidth 取整把「刚好放不下」误判为放得下、裁掉右边框。
    const avail = Math.max(0, width - 5);
    const chipWidth = (c: HTMLElement) => c.getBoundingClientRect().width;
    const spanWidth = (n: number) => {
      let w = 0;
      for (let i = 0; i < n; i++) w += chipWidth(chips[i]) + (i ? gap : 0);
      return w;
    };
    // 按基准字号贪心计算能完整放下的条数
    let fit = 0;
    let used = 0;
    for (const chip of chips) {
      const w = chipWidth(chip);
      const next = fit === 0 ? w : used + gap + w;
      if (next <= avail) {
        used = next;
        fit++;
      } else break;
    }
    // 至少显示两条；两条放不下时按宽度缩小字号并压缩左右内边距，保证单行不换行且不裁边框
    const show = Math.max(fit, Math.min(chips.length, 2));
    if (spanWidth(show) > avail) {
      const need = spanWidth(show);
      let fs = Math.max(5.5, Math.min(base, (base * avail) / need));
      const paint = () => {
        const pad = Math.max(1, Math.round((7 * fs) / base));
        for (let i = 0; i < show; i++) {
          chips[i].style.fontSize = `${fs}px`;
          chips[i].style.paddingLeft = `${pad}px`;
          chips[i].style.paddingRight = `${pad}px`;
        }
      };
      paint();
      let guard = 0;
      while (spanWidth(show) > avail && fs > 5.5 && guard++ < 80) {
        fs = Math.max(5.5, Math.round((fs - 0.2) * 100) / 100);
        paint();
      }
    }
    for (let i = show; i < chips.length; i++) chips[i].style.display = "none";
  }
}

let trimRaf = 0;
function scheduleHistoryTrim() {
  if (trimRaf) return;
  trimRaf = requestAnimationFrame(() => {
    trimRaf = 0;
    trimHistoryRows();
  });
}

/* ---------------- 图标选择器（添加栏 & 编辑态共用） ---------------- */
let iconPicker: HTMLElement | null = null;
let pickerAnchor: HTMLElement | null = null;

function closeIconPicker() {
  if (iconPicker) iconPicker.remove();
  iconPicker = null;
  pickerAnchor = null;
}

function toggleIconPicker(anchor: HTMLElement, current: string | null, onPick: (name: string) => void) {
  if (iconPicker && pickerAnchor === anchor) {
    closeIconPicker();
    return;
  }
  closeIconPicker();
  const panel = document.createElement("div");
  panel.id = "icon-picker";
  panel.className = "icon-picker";

  const head = document.createElement("div");
  head.className = "icon-picker-head";
  const title = document.createElement("span");
  title.textContent = t("选择图标", "Choose an icon");
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "icon-clear";
  clear.textContent = t("不显示图标", "No icon");
  clear.addEventListener("click", (e) => {
    e.stopPropagation();
    onPick("");
    closeIconPicker();
  });
  head.append(title, clear);

  const grid = document.createElement("div");
  grid.className = "icon-grid";
  for (const name of SYMBOL_ORDER) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "icon-opt" + (name === current ? " on" : "");
    b.dataset.symbol = name;
    b.title = name;
    b.setAttribute("aria-label", name);
    b.setAttribute("aria-pressed", String(name === current));
    b.innerHTML = symbolHtml(name, 20);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onPick(name);
      closeIconPicker();
    });
    grid.append(b);
  }
  panel.append(head, grid);
  document.body.append(panel);

  const rect = anchor.getBoundingClientRect();
  const width = Math.min(348, window.innerWidth - 16);
  panel.style.width = `${width}px`;
  const height = panel.getBoundingClientRect().height;
  const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;

  iconPicker = panel;
  pickerAnchor = anchor;
}

/* ---------------- 日历时间选择器（替代原生 datetime-local 弹层） ---------------- */
interface CalendarHandle {
  close: () => void;
  /** 外部（直接输入日期时间）改动时同步面板高亮与所选时间显示 */
  setMs: (ms: number) => void;
  /** 视口变化（如手机软键盘弹出/收起）后重新定位面板，不关闭 */
  reposition: () => void;
}
let activeCalendar: CalendarHandle | null = null;
let calEl: HTMLElement | null = null;
let calAnchor: HTMLElement | null = null;
/** 打开三级后的短暂保护窗口：期间只跟随定位，不因滚动边界误判关闭 */
let calendarFollowGuardUntil = 0;
let calMs = 0;
let calChange: ((ms: number) => void) | null = null;
let calYear = 0;
let calMonth = 0;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function setCalDate(y: number, m: number, d: number) {
  const cur = new Date(calMs);
  const next = new Date(y, m, d, cur.getHours(), cur.getMinutes(), 0, 0);
  calMs = next.getTime();
  calChange?.(calMs);
  renderCalendar();
}

function setCalTime(h: number, min: number) {
  const cur = new Date(calMs);
  const next = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), h, min, 0, 0);
  calMs = next.getTime();
  calChange?.(calMs);
}

function renderCalendar() {
  if (!calEl) return;
  calEl.replaceChildren();

  const head = document.createElement("div");
  head.className = "cal-head";
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "cal-nav";
  prev.setAttribute("aria-label", t("上个月", "Previous month"));
  prev.textContent = "‹";
  prev.addEventListener("click", (e) => {
    e.stopPropagation();
    calMonth--;
    if (calMonth < 0) {
      calMonth = 11;
      calYear--;
    }
    renderCalendar();
  });
  const title = document.createElement("button");
  title.type = "button";
  title.className = "cal-title";
  title.setAttribute("aria-label", t("回到今天", "Back to today"));
  title.title = t("点击回到今天", "Click to go to today");
  const zh = nt.context.language === "zh";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  title.textContent = zh ? `${calYear}年${calMonth + 1}月` : `${MONTHS[calMonth]} ${calYear}`;
  // 点年月文字回到今天（保留当前选中的时/分）；区域仅文字本身，不覆盖左右翻月按钮
  title.addEventListener("click", (e) => {
    e.stopPropagation();
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    setCalDate(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const next = document.createElement("button");
  next.type = "button";
  next.className = "cal-nav";
  next.setAttribute("aria-label", t("下个月", "Next month"));
  next.textContent = "›";
  next.addEventListener("click", (e) => {
    e.stopPropagation();
    calMonth++;
    if (calMonth > 11) {
      calMonth = 0;
      calYear++;
    }
    renderCalendar();
  });
  head.append(prev, title, next);

  const grid = document.createElement("div");
  grid.className = "cal-grid";
  const wds = zh ? ["日", "一", "二", "三", "四", "五", "六"] : ["S", "M", "T", "W", "T", "F", "S"];
  for (const w of wds) {
    const span = document.createElement("span");
    span.className = "cal-wd";
    span.textContent = w;
    grid.append(span);
  }
  const first = new Date(calYear, calMonth, 1);
  const startWd = first.getDay();
  const days = new Date(calYear, calMonth + 1, 0).getDate();
  for (let i = 0; i < startWd; i++) {
    const span = document.createElement("span");
    span.className = "cal-blank";
    grid.append(span);
  }
  const sel = new Date(calMs);
  const today = new Date();
  for (let d = 1; d <= days; d++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cal-day";
    b.dataset.day = String(d);
    b.textContent = String(d);
    if (sel.getFullYear() === calYear && sel.getMonth() === calMonth && sel.getDate() === d) {
      b.classList.add("selected");
    }
    if (
      today.getFullYear() === calYear &&
      today.getMonth() === calMonth &&
      today.getDate() === d
    ) {
      b.classList.add("today");
    }
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      setCalDate(calYear, calMonth, d);
    });
    grid.append(b);
  }

  // 时间选择：时/分两列数字内嵌在日历面板里，与日期同一面板点选；每列上下各有箭头滑动候选数字
  const timePicker = document.createElement("div");
  timePicker.className = "cal-time-picker";
  /** 构造一列可滚动数字 + 上下箭头；箭头只滚动候选列表，不改变选中值 */
  const buildNumCol = (
    count: number,
    selectedIndex: number,
    label: (v: number) => string,
    onPick: (v: number) => void
  ): HTMLElement => {
    const wrap = document.createElement("div");
    wrap.className = "cal-num-wrap";
    const up = document.createElement("button");
    up.type = "button";
    up.className = "cal-num-arrow";
    up.textContent = "▲";
    up.setAttribute("aria-label", t("向上", "Scroll up"));
    const col = document.createElement("div");
    col.className = "cal-num-col";
    const down = document.createElement("button");
    down.type = "button";
    down.className = "cal-num-arrow";
    down.textContent = "▼";
    down.setAttribute("aria-label", t("向下", "Scroll down"));
    for (let v = 0; v < count; v++) {
      const n = document.createElement("button");
      n.type = "button";
      n.className = "cal-num" + (v === selectedIndex ? " selected" : "");
      n.textContent = pad2(v);
      n.setAttribute("aria-label", label(v));
      n.addEventListener("click", (e) => {
        e.stopPropagation();
        col.querySelectorAll(".cal-num.selected").forEach((x) => x.classList.remove("selected"));
        n.classList.add("selected");
        onPick(v);
      });
      col.append(n);
    }
    const step = 90; // 每次点箭头滚动 3 行
    /** 到顶/到底后循环回绕到另一端，避免点箭头无反应 */
    const scrollWrap = (dir: -1 | 1) => {
      const max = col.scrollHeight - col.clientHeight;
      if (max <= 0) return;
      const next = col.scrollTop + dir * step;
      if (next < 0) col.scrollTo({ top: max, behavior: "smooth" });
      else if (next > max) col.scrollTo({ top: 0, behavior: "smooth" });
      else col.scrollBy({ top: dir * step, behavior: "smooth" });
    };
    up.addEventListener("click", (e) => {
      e.stopPropagation();
      scrollWrap(-1);
    });
    down.addEventListener("click", (e) => {
      e.stopPropagation();
      scrollWrap(1);
    });
    wrap.append(up, col, down);
    // 供打开面板时把选中值滚到可视区中间
    (wrap as HTMLElement & { _col?: HTMLElement })._col = col;
    return wrap;
  };
  const hourWrap = buildNumCol(24, sel.getHours(), (h) => t(`${h}时`, `${h} hour`), (h) =>
    setCalTime(h, new Date(calMs).getMinutes())
  );
  const minWrap = buildNumCol(60, sel.getMinutes(), (m) => t(`${m}分`, `${m} minute`), (m) =>
    setCalTime(new Date(calMs).getHours(), m)
  );
  timePicker.append(hourWrap, minWrap);

  const calMain = document.createElement("div");
  calMain.className = "cal-main";
  calMain.append(grid, timePicker);
  // 打开/换月重绘后，把选中时刻滚动到两列可视区中间
  requestAnimationFrame(() => {
    const hc = (hourWrap as HTMLElement & { _col?: HTMLElement })._col;
    const mc = (minWrap as HTMLElement & { _col?: HTMLElement })._col;
    if (hc) hc.scrollTop = sel.getHours() * 30 - hc.clientHeight / 2 + 15;
    if (mc) mc.scrollTop = sel.getMinutes() * 30 - mc.clientHeight / 2 + 15;
  });

  const foot = document.createElement("div");
  foot.className = "cal-foot";
  // 确定按钮：日期 + 时间就在这一个面板里选好，一次确认（改动已实时同步到草稿，这里只关闭面板）
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "cal-ok";
  okBtn.textContent = t("确定", "OK");
  okBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    calendarCloseAndBack(); // 保存时间返回二级，并开启连点屏蔽
  });
  foot.append(okBtn);

  calEl.append(head, calMain, foot);
}

function closeCalendar() {
  if (calEl) calEl.hidden = true;
  activeCalendar = null;
  calChange = null;
  calAnchor = null;
}

/** 把日历面板定位到锚点（日历图标）附近，视口变化时可重复调用 */
function positionCalendar() {
  if (!calEl || calEl.hidden || !calAnchor) return;
  const rect = calAnchor.getBoundingClientRect();
  const width = calEl.offsetWidth || 272;
  const height = calEl.offsetHeight || 300;
  const margin = 8;
  const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - width - margin));
  // 优先显示在锚点下方；空间不足时上移页面给面板腾地方，保证面板完整可见
  let top = rect.bottom + 6;
  const need = top + height - (window.innerHeight - margin);
  if (need > 0) {
    const shift = Math.min(need, Math.max(0, rect.top - margin));
    if (shift > 1) window.scrollBy(0, shift);
    top = calAnchor.getBoundingClientRect().bottom + 6;
  }
  if (top + height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - height - margin);
  }
  calEl.style.left = `${left}px`;
  calEl.style.top = `${top}px`;
}

/**
 * 三级日历打开期间，页面滚动/拖动时让面板跟随二级编辑框锚点移动。
 * 到达边界时保存并只关闭三级（时间已在日历回调中实时写入草稿并 syncMeta），
 * 二级编辑界面保持原样：
 *  - 锚点（二级编辑框）滚出视口顶部 → 关闭三级
 *  - 面板下方空间不足以完整显示 → 关闭三级
 * 不主动 scrollBy，避免干扰用户正在进行的滚动手势。
 */
function followCalendarScroll() {
  if (!activeCalendar || !calEl || calEl.hidden || !calAnchor) return;
  // 锚点被外部刷新重建后可能已脱离文档，尝试找回当前二级编辑框的日历图标
  if (!calAnchor.isConnected) {
    const fresh = document.querySelector<HTMLElement>(".chip-edit .rec-cal-icon");
    if (fresh) calAnchor = fresh;
    else return;
  }
  const rect = calAnchor.getBoundingClientRect();
  const height = calEl.offsetHeight || 300;
  const width = calEl.offsetWidth || 272;
  const margin = 8;
  const vh = window.innerHeight;
  const vw = window.innerWidth;

  if (Date.now() >= calendarFollowGuardUntil) {
    // 锚点滚出视口顶部（二级编辑框在顶部消失）
    if (rect.bottom < margin) {
      calendarCloseAndBack(false);
      return;
    }
    // 面板下方空间不足以完整显示三级面板
    const top = rect.bottom + 6;
    if (top + height > vh - margin) {
      calendarCloseAndBack(false);
      return;
    }
  }

  // 跟随锚点：水平对齐、垂直贴在编辑框下方
  const left = Math.min(Math.max(margin, rect.left), Math.max(margin, vw - width - margin));
  const baseTop = rect.bottom + 6;
  const safeTop = Math.min(Math.max(margin, baseTop), Math.max(margin, vh - height - margin));
  calEl.style.left = `${left}px`;
  calEl.style.top = `${safeTop}px`;
}

function openCalendar(anchor: HTMLElement, initialMs: number, onChange: (ms: number) => void) {
  closeCalendar();
  calendarShieldUntil = 0; // 主动打开三级时清除旧的连点屏蔽，保证能点开
  if (!calEl) {
    calEl = document.createElement("div");
    calEl.id = "cal-pop";
    calEl.className = "cal-pop";
    calEl.setAttribute("role", "dialog");
    document.body.append(calEl);
  }
  calMs = initialMs;
  const d = new Date(calMs);
  calYear = d.getFullYear();
  calMonth = d.getMonth();
  calChange = onChange;
  calAnchor = anchor;
  calendarFollowGuardUntil = Date.now() + 300; // 打开时的 scrollBy 触发的滚动不判边界，只跟随
  calEl.hidden = false;
  renderCalendar();
  positionCalendar();
  activeCalendar = {
    close: closeCalendar,
    reposition: positionCalendar,
    setMs: (ms: number) => {
      calMs = ms;
      const dd = new Date(ms);
      calYear = dd.getFullYear();
      calMonth = dd.getMonth();
      if (calEl && !calEl.hidden) renderCalendar();
    },
  };
}

/* ---------------- 手动事项 ---------------- */
type ActiveEdit =
  | { id: string; kind: "title" }
  | { id: string; kind: "total" }
  | {
      id: string;
      kind: "record";
      recIdx: number;
      /** 一级红框确认态下标；外部刷新重建 DOM 后需要保留 */
      armed?: number | null;
      /** 二级未保存草稿；外部刷新重建 DOM 后需要保留（与组件共用同一对象） */
      draft?: { delta: string; timeMs: number } | null;
    };

let activeEdit: ActiveEdit | null = null;
/** inside=大布局内保存退出；outside=大布局外不保存退出 */
let commitActive: ((reason: "inside" | "outside") => void) | null = null;
/** 当前增量编辑区：提供“退一级保存 / 全退不保存”两种退出能力 */
let recordArea: RecordArea | null = null;
let armedDeleteId: string | null = null;

function disarmDelete(): boolean {
  if (!armedDeleteId) return false;
  armedDeleteId = null;
  // 退出确认态统一走淡出/收拢过渡，动画结束后再移除按钮恢复满宽；
  // 正在被手势驱动的 preview 由该手势自身收尾，不在此误删
  document.querySelectorAll<HTMLButtonElement>(".del.pending").forEach((b) => {
    const row = b.closest<HTMLElement>(".item.manual");
    if (!row || row.classList.contains("swiping")) return;
    row.classList.add("swiping", "settling");
    row.style.setProperty("--swipe", "0");
    window.setTimeout(() => {
      if (armedDeleteId === b.dataset.itemId) return; // 期间又重新武装同一事项
      b.remove();
      row.classList.remove("swiping", "settling");
      row.style.removeProperty("--swipe");
    }, SWIPE_ANIM_MS);
  });
  return true;
}

function closeInlineEdit() {
  activeEdit = null;
  commitActive = null;
  recordArea = null;
  closeCalendar();
  closeIconPicker();
  closeTitleEditor();
}

/* ---------------- 统一鼠标/触屏手势层 ----------------
   触屏不能只依赖 pointer*：长按或横划时浏览器会触发 pointercancel 抢走手势，
   必须用非 passive 的 touchmove 才能可靠 preventDefault 并保持跟手。 */
interface GesturePoint {
  x: number;
  y: number;
  id: number;
  kind: "pointer" | "touch";
}
interface GestureHandlers {
  shouldStart?: (raw: Event) => boolean;
  start: (p: GesturePoint, raw: Event) => void;
  move: (p: GesturePoint, raw: Event) => void;
  end: (p: GesturePoint, raw: Event) => void;
  cancel: (raw: Event) => void;
}
const HAS_TOUCH_EVENTS = typeof TouchEvent !== "undefined";

/** 绑定手势起点：鼠标/触控笔走 pointerdown，触屏走 touchstart */
function bindGestureStart(target: HTMLElement, h: GestureHandlers) {
  target.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && HAS_TOUCH_EVENTS) return;
    if (!e.isPrimary || e.button !== 0) return;
    if (h.shouldStart && !h.shouldStart(e)) return;
    h.start({ x: e.clientX, y: e.clientY, id: e.pointerId, kind: "pointer" }, e);
  });
  target.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1 || !e.changedTouches.length) return; // 仅单指手势
      if (h.shouldStart && !h.shouldStart(e)) return;
      const t = e.changedTouches[0];
      h.start({ x: t.clientX, y: t.clientY, id: t.identifier, kind: "touch" }, e);
    },
    { passive: true }
  );
}

/** 为一次已开始的手势挂 document 级跟踪，返回统一清理函数 */
function listenGesture(p: GesturePoint, h: GestureHandlers): () => void {
  if (p.kind === "pointer") {
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      h.move({ x: ev.clientX, y: ev.clientY, id: p.id, kind: "pointer" }, ev);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      h.end({ x: ev.clientX, y: ev.clientY, id: p.id, kind: "pointer" }, ev);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      h.cancel(ev);
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", cancel, true);
    return () => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", end, true);
      document.removeEventListener("pointercancel", cancel, true);
    };
  }
  const findTouch = (list: TouchList) => {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === p.id) return list[i];
    return null;
  };
  const move = (ev: TouchEvent) => {
    const t = findTouch(ev.touches) ?? findTouch(ev.changedTouches);
    if (!t) return;
    h.move({ x: t.clientX, y: t.clientY, id: p.id, kind: "touch" }, ev);
  };
  const end = (ev: TouchEvent) => {
    const t = findTouch(ev.changedTouches);
    if (!t) return;
    h.end({ x: t.clientX, y: t.clientY, id: p.id, kind: "touch" }, ev);
  };
  const cancel = (ev: TouchEvent) => {
    if (!findTouch(ev.changedTouches)) return;
    h.cancel(ev);
  };
  // capture + passive:false：激活后 preventDefault 可阻止系统滚动抢占手势
  document.addEventListener("touchmove", move, { capture: true, passive: false });
  document.addEventListener("touchend", end, { capture: true, passive: true });
  document.addEventListener("touchcancel", cancel, { capture: true, passive: true });
  return () => {
    document.removeEventListener("touchmove", move, true);
    document.removeEventListener("touchend", end, true);
    document.removeEventListener("touchcancel", cancel, true);
  };
}

/** 事项标题行（普通显示，同时作为编辑面板的锚点） */
/* ---------------- 长按拖动排序（仅普通界面，标题/图标区） ---------------- */
const DRAG_HOLD_MS = 320; // 长按多久进入拖动
let justDragged = false; // 本轮拖动刚发生，吞掉随后的 click，避免误开标题编辑

interface DragSession {
  row: HTMLElement; // 被拖动的事项行（拖动期只显示一条插入直线，不显示文字与控件）
  list: HTMLElement; // #manual-list
  handle: HTMLElement; // 触发长按的标题区（用于临时关闭 touch-action 并在结束后恢复）
  pointerId: number;
  startX: number;
  startY: number;
  holdTimer: number;
  active: boolean;
  cancelled: boolean; // 位移过大，判定为滚动/滑动，放弃本次长按
  ghost: HTMLElement | null; // 跟手的标题药丸（仅图标+标题）
  cleanup: () => void; // 统一移除 document 级监听
}

let drag: DragSession | null = null;
let dragRefreshPending = false; // 拖动期间到来的重绘请求：延后到松手后统一处理，避免重建出重复行
const DRAG_MOVE_TOLERANCE = 24; // 长按触发前允许的手指/鼠标位移（px），放宽避免抖动误取消

/** 拖动时把唯一原行移到指针当前所在的目标位置（就近插入到上/下方） */
function dragMoveTo(session: DragSession, clientY: number): boolean {
  // 若原行已脱离文档（被意外重绘移除），绝不插回，立即终止拖动，避免产生第二份
  if (!session.row.isConnected || !session.list.isConnected) return false;
  const siblings = Array.from(session.list.querySelectorAll<HTMLElement>(".item.manual:not(.dragging)"));
  let insertBefore: HTMLElement | null = null;
  for (const sib of siblings) {
    const r = sib.getBoundingClientRect();
    if (clientY < r.top + r.height / 2) {
      insertBefore = sib;
      break;
    }
  }
  if (insertBefore) session.list.insertBefore(session.row, insertBefore);
  else session.list.append(session.row);
  return true;
}

/** 结束拖动：清理药丸与高亮，按最终 DOM 顺序落盘 */
function dragFinish(session: DragSession, commit: boolean) {
  window.clearTimeout(session.holdTimer);
  session.cleanup();
  session.ghost?.remove();
  session.ghost = null;
  session.row.classList.remove("dragging");
  document.body.classList.remove("drag-sorting");
  if (drag === session) drag = null;
  if (commit && session.active && session.row.isConnected) {
    dragRefreshPending = false;
    const ids = Array.from(session.list.querySelectorAll<HTMLElement>(".item.manual"))
      .map((r) => r.dataset.id)
      .filter((id): id is string => !!id);
    justDragged = true;
    window.setTimeout(() => (justDragged = false), 0);
    safe(reorderManual(ids).then(() => refresh()));
  } else if (dragRefreshPending) {
    // 本次拖动未提交顺序，但期间有数据/设置变化，补一次重绘
    dragRefreshPending = false;
    safe(refresh());
  }
}

function bindDragSort(titleWrap: HTMLElement, row: HTMLElement) {
  // 触屏长按会产生系统右键菜单/文本选择弹窗，直接屏蔽以免打断手势
  titleWrap.addEventListener("contextmenu", (e) => {
    if (drag?.row === row) e.preventDefault();
  });
  bindGestureStart(titleWrap, {
    shouldStart: () => !activeEdit && !activeCalendar && !iconPicker && !titleEditorPanel && !drag,
    start: (p) => {
      const list = $("manual-list");
      if (!list) return;
      // 保险：清掉上次异常中断可能残留的拖动药丸
      document.querySelectorAll(".drag-ghost").forEach((g) => g.remove());
      const session: DragSession = {
        row,
        list,
        handle: titleWrap,
        pointerId: p.id,
        startX: p.x,
        startY: p.y,
        holdTimer: 0,
        active: false,
        cancelled: false,
        ghost: null,
        cleanup: () => {},
      };

      // 未激活时只做位移判定；激活后移动原行并让药丸跟随指针
      const onMove = (pt: GesturePoint, ev: Event) => {
        if (pt.id !== session.pointerId) return;
        if (!session.active) {
          const dx = pt.x - session.startX;
          const dy = pt.y - session.startY;
          if (!session.cancelled && dx * dx + dy * dy > DRAG_MOVE_TOLERANCE * DRAG_MOVE_TOLERANCE) {
            // 判定为滚动/滑动：放弃长按并立刻清理，避免残留会话挡住后续左划
            session.cancelled = true;
            dragFinish(session, false);
          }
          return;
        }
        // 触屏激活后持续阻止系统滚动，避免 pointercancel/touchcancel 中断排序
        if (ev.cancelable) ev.preventDefault();
        if (session.ghost) {
          session.ghost.style.left = `${pt.x}px`;
          session.ghost.style.top = `${pt.y}px`;
        }
        if (!dragMoveTo(session, pt.y)) dragFinish(session, false);
      };
      const onEnd = (pt: GesturePoint) => {
        if (pt.id !== session.pointerId) return;
        dragFinish(session, true);
      };
      const onCancel = () => dragFinish(session, false);
      session.cleanup = listenGesture(p, {
        start: () => {},
        move: onMove,
        end: onEnd,
        cancel: onCancel,
      });
      session.holdTimer = window.setTimeout(() => {
        if (session.cancelled || !row.isConnected) return;
        session.active = true;
        row.classList.add("dragging");
        document.body.classList.add("drag-sorting");
        // 跟手药丸：只复刻标题区（图标 + 标题），不含按钮/进度条/历史记录
        const ghost = document.createElement("div");
        ghost.className = "drag-ghost";
        for (const child of Array.from(titleWrap.childNodes)) {
          ghost.append(child.cloneNode(true));
        }
        document.body.append(ghost);
        session.ghost = ghost;
        ghost.style.left = `${session.startX}px`;
        ghost.style.top = `${session.startY}px`;
      }, DRAG_HOLD_MS);
      drag = session;
    },
    move: () => {},
    end: () => {},
    cancel: () => {},
  });
}

/* ---------------- 左划唤出二次删除确认（仅普通状态） ---------------- */
const SWIPE_DECIDE_MIN = 12; // 横向手势判定阈值；超过后才挂预览，进度从 0 起连续增长，避免突现
const SWIPE_DELETE_MIN = 36; // 左划达到该距离才提交确认态
const SWIPE_ANIM_MS = 190; // 与 CSS transition 对齐，动画结束后再重建 DOM
let swipeSeq = 0; // 手势序号：快速连续左划时，旧手势的延时回调全部失效
function createConfirmDeleteBtn(item: ManualItem): HTMLButtonElement {
  const del = document.createElement("button");
  del.type = "button";
  del.className = "del pending";
  del.dataset.itemId = item.id;
  del.setAttribute("aria-label", t("确认删除", "Confirm delete"));
  const yes = document.createElement("span");
  yes.className = "del-word";
  yes.textContent = t("确认", "Confirm");
  const no = document.createElement("span");
  no.className = "del-word";
  no.textContent = t("删除", "Delete");
  del.append(yes, no);
  del.addEventListener("click", (e) => {
    e.stopPropagation();
    if (armedDeleteId !== item.id) return;
    armedDeleteId = null;
    safe(removeManual(item.id).then(() => refresh()));
  });
  return del;
}

function bindSwipeDelete(row: HTMLElement, item: ManualItem) {
  bindGestureStart(row, {
    shouldStart: (raw) => {
      // 只能在普通界面触发：编辑态/浮层/长按拖动中不启用
      if (activeEdit || activeCalendar || iconPicker || titleEditorPanel || drag?.active) return false;
      const target = raw.target as HTMLElement | null;
      // 输入框、按钮、右侧操作列、记录 chip 等交互控件不发起左划，避免影响输入与点击
      return !target?.closest("input, button, .manual-side, .history-chip");
    },
    start: (p) => {
      const startX = p.x;
      const startY = p.y;
      const isArmed = armedDeleteId === item.id;
      const seq = ++swipeSeq; // 新一轮手势：作废旧手势的延时收尾
      let decided: "none" | "swipe" | "scroll" = "none";
      let preview: HTMLButtonElement | null = null;
      // 仅在确认进入横向左划时才挂过渡按钮：普通单击/竖滑/长按拖动完全不触碰布局
      const ensurePreview = () => {
        preview = row.querySelector<HTMLButtonElement>(":scope > .del.pending");
        if (!preview) {
          preview = createConfirmDeleteBtn(item);
          row.append(preview);
        }
        row.classList.remove("settling");
        row.classList.add("swiping");
        row.style.setProperty("--swipe", isArmed ? "1" : "0");
        swallowClick = true; // 左划期间阻止全局 pointerup 解除其他事项的确认态
      };
      const settlePreview = (target: number, keepBtn: boolean) => {
        row.classList.add("settling");
        row.style.setProperty("--swipe", String(target));
        window.setTimeout(() => {
          row.classList.remove("swiping", "settling");
          row.style.removeProperty("--swipe");
          if (!keepBtn) preview?.remove();
        }, SWIPE_ANIM_MS);
      };
      const swipeProgress = (dx: number) => {
        const span = SWIPE_DELETE_MIN - SWIPE_DECIDE_MIN;
        return isArmed
          ? Math.max(0, Math.min(1, 1 - (dx - SWIPE_DECIDE_MIN) / span))
          : Math.max(0, Math.min(1, (-dx - SWIPE_DECIDE_MIN) / span));
      };
      let cleanup = () => {};
      const onMove = (pt: GesturePoint, ev: Event) => {
        if (pt.id !== p.id) return;
        // 长按拖动已激活：尚未进入左划时直接退出，绝不闪出确认按钮
        if (decided === "none" && drag?.active) {
          cleanup();
          return;
        }
        const dx = pt.x - startX;
        const dy = pt.y - startY;
        if (decided === "none") {
          if (Math.abs(dx) < SWIPE_DECIDE_MIN && Math.abs(dy) < SWIPE_DECIDE_MIN) return;
          decided = Math.abs(dx) > Math.abs(dy) * 1.2 ? "swipe" : "scroll";
          if (decided === "scroll") {
            cleanup();
            return;
          }
          ensurePreview();
        }
        if (decided === "swipe" && drag?.active) {
          // 长按拖动已激活，放弃左划并平滑收尾
          decided = "scroll";
          cleanup();
          settlePreview(isArmed ? 1 : 0, isArmed);
          return;
        }
        if (decided === "swipe") {
          // 触屏阻止页面横向手势抢走本次滑动
          if (ev.cancelable) ev.preventDefault();
          row.style.setProperty("--swipe", String(swipeProgress(dx)));
        }
      };
      const onEnd = (pt: GesturePoint) => {
        if (pt.id !== p.id) return;
        const dx = pt.x - startX;
        const dy = pt.y - startY;
        cleanup();
        if (decided !== "swipe") return; // 单击或竖滑：不做任何动画与状态改动
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
        const commitLeft = dx <= -SWIPE_DELETE_MIN && horizontal && !isArmed;
        const commitRight = dx >= SWIPE_DELETE_MIN && horizontal && isArmed;
        const target = commitLeft ? 1 : commitRight ? 0 : isArmed ? 1 : 0;
        swallowClick = true; // 吞掉松手后的 click，避免误触发标题编辑
        if (commitLeft) armDeleteNow(item.id);
        else if (commitRight) armedDeleteId = null;
        settlePreview(target, !commitRight && (isArmed || commitLeft));
        if (commitLeft || commitRight) {
          window.setTimeout(() => {
            if (seq !== swipeSeq) return; // 已被后续手势接管，绝不回写旧状态
            safe(refresh()); // 动画终态与正式态一致，重建不留跳变
          }, SWIPE_ANIM_MS);
        }
      };
      const onCancel = () => {
        cleanup();
        if (decided === "swipe") settlePreview(isArmed ? 1 : 0, isArmed);
      };
      cleanup = listenGesture(p, {
        start: () => {},
        move: onMove,
        end: onEnd,
        cancel: onCancel,
      });
    },
    move: () => {},
    end: () => {},
    cancel: () => {},
  });
}

/** 同步锁定唯一的确认删除事项：快速连续左划时，旧的确认态立即取消，绝不会同时出现两个 */
function armDeleteNow(id: string) {
  if (armedDeleteId === id) return;
  if (armedDeleteId) disarmDelete();
  armedDeleteId = id;
  swallowClick = true;
}

function titleWrapEl(item: ManualItem): HTMLElement {
  const titleWrap = document.createElement("span");
  titleWrap.className = "item-title manual-title";
  if (item.icon) titleWrap.append(symbolEl(item.icon, 16));
  const title = document.createElement("span");
  title.className = "item-name";
  title.textContent = item.name;
  titleWrap.append(title);
  titleWrap.title = t("点击修改标题和图标 · 长按拖动排序", "Click to edit · long-press to reorder");
  titleWrap.addEventListener("click", (e) => {
    e.stopPropagation();
    if (justDragged) return; // 刚完成拖动，吞掉这次 click
    closeCalendar();
    closeIconPicker();
    activeEdit = { id: item.id, kind: "title" };
    safe(refresh());
  });
  return titleWrap;
}

let titleEditorPanel: HTMLElement | null = null;
let titleEditorCommit: ((discard?: boolean) => void) | null = null;
let titleEditorItemId: string | null = null;
/** 标题面板锚点（事项标题行）与打开保护窗口，供滚动跟随使用 */
let titleEditorAnchor: HTMLElement | null = null;
let titleFollowGuardUntil = 0;

function closeTitleEditor() {
  if (titleEditorPanel) titleEditorPanel.remove();
  titleEditorPanel = null;
  titleEditorCommit = null;
  titleEditorItemId = null;
  titleEditorAnchor = null;
}

function positionTitleEditor(anchor: HTMLElement) {
  if (!titleEditorPanel) return;
  const width = titleEditorPanel.offsetWidth || 348;
  const height = titleEditorPanel.offsetHeight || 340;
  const margin = 8;
  // 先滚动页面，把事项移到视口上部，保证「事项 + 其下方编辑面板」能同时完整显示。
  // 一律显示在事项下方，绝不翻到事项上方遮挡；滚动量不超过事项到顶部的距离，避免事项被滚出视口。
  const rect0 = anchor.getBoundingClientRect();
  const need = rect0.bottom + 6 + height - (window.innerHeight - margin);
  if (need > 0) {
    const shift = Math.min(need, Math.max(0, rect0.top - margin));
    if (shift > 1) window.scrollBy(0, shift);
  }
  const rect = anchor.getBoundingClientRect();
  const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - width - margin));
  let top = rect.bottom + 6;
  // 如果页面已滚到底仍放不下，才让面板整体上移到刚好完整可见（仍保持不高于事项顶部之下）
  if (top + height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - height - margin);
  }
  titleEditorPanel.style.left = `${left}px`;
  titleEditorPanel.style.top = `${top}px`;
}

/**
 * 标题编辑面板打开期间，页面拖动/滚动时让面板跟随事项标题行锚点移动。
 * 与三级日历一致的逻辑：
 *  - 锚点（事项标题行）滚出视口顶部 → 自动保存修改并关闭面板；
 *  - 面板下方空间不足以完整显示 → 自动保存修改并关闭面板。
 * 关闭只退出标题编辑面板本身（标题编辑无更深层级）；空标题无法保存时按丢弃处理，避免反复提示卡住。
 * 不主动 scrollBy，避免干扰用户正在进行的滚动手势。
 */
function followTitleEditorScroll() {
  if (!titleEditorPanel) return;
  // 外部刷新会重建事项 DOM，锚点可能已脱离文档，按事项 id 找回当前标题行
  if (!titleEditorAnchor?.isConnected) {
    const itemEl = Array.from(document.querySelectorAll<HTMLElement>("#manual-list .item.manual")).find(
      (el) => el.dataset.id === titleEditorItemId
    );
    const fresh = itemEl?.querySelector<HTMLElement>(".manual-title");
    if (fresh) titleEditorAnchor = fresh;
    else return;
  }
  const rect = titleEditorAnchor.getBoundingClientRect();
  const width = titleEditorPanel.offsetWidth || 348;
  const height = titleEditorPanel.offsetHeight || 340;
  const margin = 8;
  const vh = window.innerHeight;
  const vw = window.innerWidth;

  if (Date.now() >= titleFollowGuardUntil) {
    // 锚点滚出视口顶部，或下方空间不足以完整显示面板 → 保存并关闭
    if (rect.bottom < margin || rect.bottom + 6 + height > vh - margin) {
      const input = titleEditorPanel.querySelector<HTMLInputElement>(".title-edit-input");
      // 空标题无法保存，按丢弃关闭；否则保存本次修改
      titleEditorCommit?.(!input?.value.trim());
      return;
    }
  }

  // 跟随锚点：水平对齐、垂直贴在事项标题行下方；不主动滚动页面
  const left = Math.min(Math.max(margin, rect.left), Math.max(margin, vw - width - margin));
  const top = Math.min(Math.max(margin, rect.bottom + 6), Math.max(margin, vh - height - margin));
  titleEditorPanel.style.left = `${left}px`;
  titleEditorPanel.style.top = `${top}px`;
}

/**
 * 标题编辑面板：标题输入框在上、图标网格在下，可同时修改标题与图标。
 * 不再使用行内编辑框，避免编辑框与进度条挤在一起。
 */
function openTitleEditor(item: ManualItem, anchor: HTMLElement): (discard?: boolean) => void {
  // 外部刷新会重建事项 DOM，面板本身保留，只需重新定位到新锚点
  if (titleEditorPanel && titleEditorItemId === item.id && titleEditorCommit) {
    // 外部刷新重建了事项 DOM，锚点换新：更新引用并重新定位，滚动跟随不中断
    titleEditorAnchor = anchor;
    positionTitleEditor(anchor);
    return titleEditorCommit;
  }
  closeTitleEditor();
  const mode = activeEdit;
  let iconVal: string | null = item.icon ?? null;

  const panel = document.createElement("div");
  panel.id = "title-editor";
  panel.className = "title-editor";

  const name = document.createElement("input");
  name.type = "text";
  name.maxLength = 40;
  name.value = item.name;
  name.className = "title-edit-input";
  name.setAttribute("placeholder", t("标题", "Title"));
  name.setAttribute("aria-label", t("标题", "Title"));

  const grid = document.createElement("div");
  grid.className = "icon-grid";
  const paintGrid = () => {
    grid.replaceChildren();
    for (const n of SYMBOL_ORDER) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "icon-opt" + (n === iconVal ? " on" : "");
      b.dataset.symbol = n;
      b.title = n;
      b.setAttribute("aria-label", n);
      b.setAttribute("aria-pressed", String(n === iconVal));
      b.innerHTML = symbolHtml(n, 20);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        iconVal = n;
        paintGrid();
      });
      grid.append(b);
    }
  };
  paintGrid();

  const head = document.createElement("div");
  head.className = "icon-picker-head";
  const label = document.createElement("span");
  label.textContent = t("选择图标", "Choose an icon");
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "icon-clear";
  clear.textContent = t("不显示图标", "No icon");
  clear.addEventListener("click", (e) => {
    e.stopPropagation();
    iconVal = null;
    paintGrid();
  });
  head.append(label, clear);

  panel.append(name, head, grid);
  document.body.append(panel);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (activeEdit === mode) closeInlineEdit();
  };
  // discard=true：大布局外点击，不保存直接退出；false：大布局内点击/回车，保存退出
  const commit = (discard = false) => {
    if (finished) return;
    if (discard) {
      finish();
      safe(refresh());
      return;
    }
    const newName = name.value.trim();
    if (!newName) {
      safe(nt.ui.toast(t("请输入名称", "Enter a name")));
      return;
    }
    const next: ManualItem = { ...item, name: newName };
    if (iconVal) next.icon = iconVal;
    else delete next.icon;
    const changed = newName !== item.name || (iconVal ?? null) !== (item.icon ?? null);
    finish();
    if (changed) safe(saveManual(next).then(() => refresh()));
    else safe(refresh());
  };
  name.addEventListener("click", (e) => e.stopPropagation());
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      commit(false);
    } else if (e.key === "Escape") {
      e.preventDefault();
      commit(true);
    }
  });

  titleEditorPanel = panel;
  titleEditorCommit = commit;
  titleEditorItemId = item.id;
  titleEditorAnchor = anchor;
  titleFollowGuardUntil = Date.now() + 300; // 打开时自身 scrollBy 引起的滚动不判边界，只跟随
  // 手机端：打开时先把事项滚到视口上部，给下方编辑面板留出完整空间，不遮挡正在编辑的事项
  if (window.matchMedia("(max-width: 560px)").matches) {
    const r = anchor.getBoundingClientRect();
    if (r.top > 56) window.scrollBy(0, r.top - 56);
  }
  positionTitleEditor(anchor);
  requestAnimationFrame(() => {
    name.focus();
    const len = name.value.length;
    name.setSelectionRange(len, len);
  });
  return commit;
}

interface RecordArea {
  el: HTMLElement;
  /** 当前层级：1=记录管理(一级,红叉显示)；2=单条编辑(二级,红叉隐藏) */
  level: () => 1 | 2;
  /** 保存草稿并退回上一级（单条记录编辑→记录管理）。已到最外层时返回 false */
  stepOut: () => boolean;
  /** 保存草稿并完全退出增量编辑 */
  saveAndClose: () => void;
  /** 丢弃当前未保存草稿（红框外退出，不落盘） */
  discard: () => void;
}

/** 增量编辑区：点某条增量记录进入；每条带红叉二次确认删除，点记录可改增量与时间 */
function recordAreaEl(item: ManualItem, initialIdx: number): RecordArea {
  const mode = activeEdit;
  const historyBox = document.createElement("div");
  historyBox.className = "edit-history";
  let hist: ManualChange[] = (item.history ?? []).map((h) => ({ ...h }));
  // 基准进入编辑时确定；只有「记录被删空」这一种情况会归零，保证删空后 A/百分比为 0
  let base: number = historyBase(hist, item.done, item.baseline);
  let done: number = item.done;
  const meta = mode?.kind === "record" ? mode : null;
  let armed: number | null = meta?.armed ?? null; // 第一次点红叉的记录下标
  let recEdit: number | null = initialIdx >= 0 && initialIdx < hist.length ? initialIdx : null;
  // 与外部 activeEdit 共用草稿对象：即使三级日历期间被外部刷新重建，时间选择也不会丢
  let recDraft: { delta: string; timeMs: number } | null =
    meta?.draft && recEdit !== null ? meta.draft : null;
  // 外部数据变化时记录可能已被删掉，索引越界则退回一级
  if (recEdit !== null && recEdit >= hist.length) {
    recEdit = null;
    recDraft = null;
  }

  /** 把层级/红框态/草稿写回 activeEdit，避免外部刷新重建 DOM 后二级误回一级 */
  const syncMeta = () => {
    if (activeEdit !== mode || mode?.kind !== "record") return;
    mode.recIdx = recEdit ?? -1;
    mode.armed = armed;
    mode.draft = recDraft;
  };
  syncMeta();

  /** 按当前增量链重算 done（= 基准 + 所有增量之和） */
  const recalcDone = () => {
    done = historyChain(base, hist.map((h) => h.delta)).done;
  };

  // 串行写入，避免多次修改并发写入相互覆盖；退出编辑时等写入完成再刷新
  let saving: Promise<void> = Promise.resolve();
  const persist = (): Promise<void> => {
    recalcDone();
    const next: ManualItem = { ...item, done, history: hist, baseline: base };
    saving = saving.then(() => saveManual(next)).catch(() => undefined);
    return saving;
  };

  /** 把正在编辑的记录（增量+时间）写回 hist；无效输入返回 false */
  const applyRecordDraft = (): boolean => {
    if (recEdit === null || !recDraft) return true;
    const raw = recDraft.delta.trim();
    if (!/^-?\d+$/.test(raw)) return false;
    const delta = Number(raw);
    if (!Number.isSafeInteger(delta)) return false;
    const idx = recEdit;
    const pct = item.total > 0 ? Math.round((delta / item.total) * 10000) / 100 : 0;
    hist = hist.map((h, i) => (i === idx ? { ...h, at: recDraft!.timeMs, delta, pct } : h));
    recEdit = null;
    recDraft = null;
    syncMeta();
    return true;
  };

  const recordEditor = (e: HistoryEntry): HTMLElement => {
    if (!recDraft) {
      recDraft = { delta: String(e.delta), timeMs: e.at ?? Date.now() };
      syncMeta();
    }
    const draft = recDraft;
    const box = document.createElement("span");
    box.className = "chip-edit";

    const deltaInput = document.createElement("input");
    deltaInput.type = "text";
    deltaInput.inputMode = "numeric";
    deltaInput.className = "rec-delta";
    deltaInput.value = draft.delta;
    deltaInput.setAttribute("aria-label", t("增量", "Delta"));
    deltaInput.addEventListener("input", () => {
      draft.delta = deltaInput.value;
      syncMeta();
    });

    const timeBox = document.createElement("span");
    timeBox.className = "rec-time-btn";
    const timeInput = document.createElement("input");
    timeInput.type = "text";
    timeInput.className = "rec-time-text";
    timeInput.setAttribute("inputmode", "numeric");
    timeInput.maxLength = 19;
    timeInput.setAttribute("aria-label", t("日期时间（可直接输入数字）", "Date and time (type digits to edit)"));
    const timeBtn = document.createElement("button");
    timeBtn.type = "button";
    timeBtn.className = "rec-cal-icon";
    timeBtn.setAttribute("aria-label", t("打开日期时间面板", "Open date and time picker"));
    timeBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>';
    const paintTime = () => {
      timeInput.value = formatDateTime(draft.timeMs);
    };
    paintTime();
    timeInput.addEventListener("click", (ev) => ev.stopPropagation());
    timeInput.addEventListener("input", () => {
      const ms = parseDateTimeText(timeInput.value);
      if (ms === null) return;
      draft.timeMs = ms;
      syncMeta();
      activeCalendar?.setMs(ms);
    });
    timeInput.addEventListener("blur", () => {
      paintTime();
    });
    timeInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) {
        ev.preventDefault();
        timeInput.blur();
      }
    });
    timeBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openCalendar(timeBox, draft.timeMs, (ms) => {
        draft.timeMs = ms;
        syncMeta();
        paintTime();
        // 三级期间若被外部刷新重建过二级 DOM，同步新面板里的日期时间输入框
        const fresh = document.querySelector<HTMLInputElement>(".chip-edit .rec-time-text");
        if (fresh && fresh !== timeInput) fresh.value = formatDateTime(ms);
      });
    });
    timeBox.append(timeInput, timeBtn);

    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "rec-btn";
    ok.textContent = t("确定", "OK");
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "rec-btn ghost";
    cancel.textContent = t("取消", "Cancel");

    const confirm = () => {
      const raw = deltaInput.value.trim();
      if (!/^-?\d+$/.test(raw)) {
        safe(nt.ui.toast(t("增量须为整数", "Delta must be an integer")));
        return;
      }
      draft.delta = raw;
      recDraft = draft;
      applyRecordDraft();
      renderHistory();
      // 增量改动会联动 done（A）与百分比，须重绘标题行（persist 只写存储不改 DOM）
      safe(persist().then(() => refresh()));
    };
    ok.addEventListener("click", (ev) => {
      ev.stopPropagation();
      confirm();
    });
    cancel.addEventListener("click", (ev) => {
      ev.stopPropagation();
      recEdit = null;
      recDraft = null;
      syncMeta();
      renderHistory();
    });
    deltaInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) {
        ev.preventDefault();
        confirm();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        recEdit = null;
        recDraft = null;
        renderHistory();
      }
    });
    box.append(deltaInput, timeBox, ok, cancel);
    return box;
  };

  const renderHistory = () => {
    historyBox.replaceChildren();
    if (!hist.length) return;
    const entries = historyEntries(hist, base, item.total);
    for (const e of entries.slice().reverse()) {
      if (recEdit === e.idx) {
        historyBox.append(recordEditor(e));
        continue;
      }
      // 红框确认态：被点击的那条及其之后的记录都描红，但红叉只留在被点击的那一条
      const isArmed = armed === e.idx;
      const inRange = armed !== null && e.idx >= armed;
      const chip = document.createElement("span");
      chip.className =
        "history-chip edit-chip" +
        (inRange ? " pending-del" : "") +
        (isArmed ? " armed" : "");
      paintHistoryChip(chip, e);
      chip.addEventListener("click", (ev) => {
        ev.stopPropagation();
        // 红框确认态下点记录本身：只解除红框态，不进入增量编辑
        if (armed !== null) {
          disarm();
          return;
        }
        if (recEdit !== null) {
          let ok = true;
          if (!applyRecordDraft()) {
            ok = false;
            recEdit = null;
            recDraft = null;
          }
          if (ok) safe(persist());
        }
        recEdit = e.idx;
        recDraft = { delta: String(e.delta), timeMs: e.at ?? Date.now() };
        armed = null;
        syncMeta();
        renderHistory();
      });

      // 红叉只在一级(记录管理)显示；二级(正在编辑某条)隐藏所有红叉
      if (recEdit !== null || (armed !== null && !isArmed)) {
        historyBox.append(chip);
        continue;
      }
      const x = document.createElement("button");
      x.type = "button";
      x.className = "chip-x";
      x.setAttribute("aria-label", t("删除这条及之后的记录", "Delete this and later records"));
      x.innerHTML =
        '<svg viewBox="0 0 24 24" width="9" height="9" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      x.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (recEdit !== null) {
          if (applyRecordDraft()) safe(persist());
          else {
            recEdit = null;
            recDraft = null;
            syncMeta();
          }
        }
        if (armed === e.idx) {
          deleteFrom(e.idx);
        } else {
          armed = e.idx;
          syncMeta();
          renderHistory();
        }
      });
      chip.append(x);
      historyBox.append(chip);
    }
    if (armed !== null) {
      const hint = document.createElement("div");
      hint.className = "edit-hist-hint";
      hint.textContent = t(
        "再次点击红叉将删除本条及之后的记录",
        "Click the red × again to delete this and later records"
      );
      historyBox.append(hint);
    }
    // 外部刷新会重建二级 DOM，重建后把焦点还给增量输入框，避免用户正在输入时焦点丢失
    if (recEdit !== null && !activeCalendar) {
      requestAnimationFrame(() => {
        historyBox.querySelector<HTMLInputElement>(".chip-edit .rec-delta")?.focus();
      });
    }
  };

  const deleteFrom = (k: number) => {
    // 删除 k 及之后；基准仅在本条记录被删空时归零，使 A 与百分比回到 0
    hist = hist.slice(0, k);
    if (!hist.length) base = 0;
    armed = null;
    recEdit = null;
    recDraft = null;
    syncMeta();
    renderHistory();
    // 落盘删除结果并刷新标题行：A（done）与百分比须联动回退（删空则 A→基准、百分比→0）
    safe(persist().then(() => refresh()));
  };

  /** 解除红框确认态：重绘记录，恢复每条的样式与红叉 */
  const disarm = () => {
    if (armed === null) return;
    armed = null;
    syncMeta();
    renderHistory();
  };

  /** 保存当前正在编辑的记录草稿；无效输入返回 false */
  const saveDraft = (): boolean => {
    if (recEdit === null) return true;
    if (!applyRecordDraft()) {
      recEdit = null;
      recDraft = null;
      syncMeta();
      renderHistory();
      return false;
    }
    safe(persist());
    return true;
  };

  renderHistory();
  return {
    el: historyBox,
    // 当前层级：有正在编辑的记录为二级，否则一级
    level: () => (recEdit !== null ? 2 : 1),
    // 退一级：若正在编辑某条记录→先保存它并退回记录列表；否则返回 false 由外层关闭
    stepOut: () => {
      if (recEdit === null) return false;
      saveDraft();
      renderHistory();
      return true;
    },
    // 完全退出：保存草稿后关闭编辑态
    saveAndClose: () => {
      saveDraft();
      if (activeEdit === mode) closeInlineEdit();
      safe(saving.then(() => refresh()));
    },
    // 丢弃：撤销未保存的草稿（时间/增量输入），不落盘
    discard: () => {
      recEdit = null;
      recDraft = null;
      armed = null;
      syncMeta();
    },
  };
}

/** 自定义事项整行：左（标题/进度条/增量记录） + 右（进度信息+总量编辑 / 输入增量+增加） + 删除按钮（高度随本事项拉伸） */
function manualItemEl(item: ManualItem): HTMLElement {
  const pct = manualPct(item);
  const editing = activeEdit && activeEdit.id === item.id ? activeEdit : null;
  const row = document.createElement("div");
  row.className = "item manual";
  row.dataset.id = item.id;

  const left = document.createElement("div");
  left.className = "manual-left";
  const head = document.createElement("div");
  head.className = "item-head";

  // 标题行始终普通显示，作为悬浮编辑面板的锚点；不再有行内编辑框与图标按钮
  const titleWrap = titleWrapEl(item);
  bindDragSort(titleWrap, row);
  head.append(titleWrap);
  if (editing?.kind === "title") {
    commitActive = (reason) => {
      const commit = titleEditorCommit ?? openTitleEditor(item, titleWrap);
      commit(reason === "outside");
    };
    // 首次进入打开面板；外部刷新重建 DOM 时 openTitleEditor 只重新定位，不会重复创建
    requestAnimationFrame(() => {
      if (activeEdit?.kind === "title" && activeEdit.id === item.id) openTitleEditor(item, titleWrap);
    });
  }

  const bar = document.createElement("div");
  bar.className = "bar";
  const fill = document.createElement("div");
  fill.className = "bar-fill";
  fill.style.width = `${Math.min(pct, 100)}%`;
  fill.style.background = BAR_COLOR;
  bar.append(fill);

  left.append(head, bar);

  // 进度信息放在标题行右端（与进度条同列宽），与进度条尾部右对齐；点击编辑总量
  if (editing?.kind === "total") {
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.className = "total-input";
    input.value = String(item.total);
    input.setAttribute("aria-label", t("总量", "Total"));
    sanitizeInt(input);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeEdit === editing) closeInlineEdit();
    };
    const commit = (outside = false) => {
      if (finished) return;
      const v = toInt(input.value, 1);
      if (v === null) {
        if (outside) {
          finish();
          safe(refresh());
          return;
        }
        safe(nt.ui.toast(t("总量须为大于 0 的整数", "Total must be an integer above 0")));
        return;
      }
      finish();
      // 无论 B 是否变化：以新总量校准整条增量链（修正 +号前后值与每条 pct），
      // 落盘后 refresh 同步刷新 A、总百分比与各增量记录
      const updated = reconcileManual({ ...item, total: v });
      safe(saveManual(updated).then(() => refresh()));
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        commit(false);
      }
    });
    input.addEventListener("click", (e) => e.stopPropagation());
    head.append(input);
    commitActive = (reason) => commit(reason === "outside");
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  } else {
    const value = document.createElement("button");
    value.type = "button";
    value.className = "item-value manual-value";
    value.title = t("点击修改总量", "Click to edit total");
    value.append(`${item.done}/${item.total}`);
    const sep = document.createElement("span");
    sep.className = "val-sep";
    sep.textContent = "·";
    value.append(sep);
    const pctEl = document.createElement("span");
    pctEl.className = "pct strong";
    pctEl.textContent = `${pctLabel(item.done, item.total)}%`;
    value.append(pctEl);
    value.addEventListener("click", (e) => {
      e.stopPropagation();
      closeCalendar();
      closeIconPicker();
      activeEdit = { id: item.id, kind: "total" };
      safe(refresh());
    });
    head.append(value);
  }

  // 增量记录：点任意一条先进入“每条右上角叉号”的编辑态，不直接打开时间编辑。
  // 编辑态内：点叉号→该条及之后描红→再次点该叉号删除；点记录本身→进入时间/增量编辑。
  const history = item.history ?? [];
  if (editing?.kind === "record") {
    const area = recordAreaEl(item, editing.recIdx);
    left.append(area.el);
    recordArea = area;
  } else if (history.length) {
    const hist = document.createElement("div");
    hist.className = "history";
    const entries = historyEntries(history, historyBase(history, item.done, item.baseline), item.total);
    for (const e of entries.slice().reverse()) {
      const chip = document.createElement("span");
      chip.className = "history-chip clickable";
      paintHistoryChip(chip, e);
      chip.title = t("点击管理增量记录", "Click to manage records");
      chip.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeCalendar();
        closeIconPicker();
        // recIdx = -1：进入编辑态但不预选，先显示每条的叉号
        activeEdit = { id: item.id, kind: "record", recIdx: -1 };
        safe(refresh());
      });
      hist.append(chip);
    }
    left.append(hist);
  }

  // 右侧：仅保留增量输入框 + 增加按钮，二者竖向占满侧栏并均分高度
  const side = document.createElement("div");
  side.className = "manual-side";

  const inc = document.createElement("div");
  inc.className = "quick-inc";
  const incInput = document.createElement("input");
  incInput.type = "text";
  incInput.inputMode = "numeric";
  incInput.className = "inc-input";
  incInput.placeholder = t("增量", "Add");
  incInput.setAttribute("aria-label", t("输入增量", "Enter delta"));
  sanitizeInt(incInput);
  const incBtn = document.createElement("button");
  incBtn.type = "button";
  incBtn.className = "inc-add";
  incBtn.textContent = t("增加", "Add");
  // 只有“大于 0 的整数”才可点击，否则与顶部发送箭头一样淡显禁用；无任何提示弹窗
  const validDelta = (): number | null => {
    const raw = incInput.value.trim();
    if (!/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    return n > 0 && Number.isSafeInteger(n) ? n : null;
  };
  const syncIncBtn = () => {
    incBtn.disabled = validDelta() === null;
  };
  syncIncBtn();
  incInput.addEventListener("input", syncIncBtn);
  const submitInc = () => {
    const delta = validDelta();
    if (delta === null) return;
    const newDone = item.done + delta;
    const recPct = item.total > 0 ? Math.round((delta / item.total) * 10000) / 100 : 0;
    const nextHist: ManualChange[] = [
      ...(item.history ?? []),
      { at: Date.now(), delta, pct: recPct, after: newDone },
    ].slice(-40);
    const next: ManualItem = { ...item, done: newDone, history: nextHist };
    safe(saveManual(next).then(() => refresh()));
  };
  incBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    submitInc();
  });
  incInput.addEventListener("click", (e) => e.stopPropagation());
  incInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      submitInc();
    }
  });
  inc.append(incInput, incBtn);
  side.append(inc);

  // 普通状态不显示删除按钮，腾出的宽度全部并入进度条；
  // 左划后才在右侧显示红框「确认/删除」二次确认按钮，进度条相应缩短
  if (armedDeleteId === item.id) {
    row.append(left, side, createConfirmDeleteBtn(item));
  } else {
    row.append(left, side);
  }
  bindSwipeDelete(row, item);
  return row;
}

function drawManual(items: ManualItem[], settings: Settings) {
  const list = $("manual-list");
  // 后台 nt.on("data")/nt.on("context") 可能随时触发 refresh 重建列表；
  // 若正在增量输入框输入，记下焦点、内容与光标位置，重建后原样还原，避免偶发失焦
  const focused = document.activeElement;
  const incFocus =
    focused instanceof HTMLInputElement && focused.classList.contains("inc-input")
      ? (() => {
          const row = focused.closest<HTMLElement>(".item.manual");
          return row?.dataset.id
            ? { id: row.dataset.id, value: focused.value, start: focused.selectionStart, end: focused.selectionEnd }
            : null;
        })()
      : null;
  list.replaceChildren();
  if (activeEdit && !items.some((i) => i.id === activeEdit!.id)) closeInlineEdit();

  // 关闭「显示已完结」时，事项与文件夹一致：done >= total（恰好 100% 及超额）都隐藏
  const visible = settings.showCompleted ? items : items.filter((i) => i.done < i.total);
  $("manual-count").textContent = t(`共 ${items.length} 个`, `${items.length} total`);

  // 没有任何可见事项时，连整个列表卡片（背景 + 留白 + 边框）一起隐藏，
  // 而不是只删掉提示文字留一个空壳
  $("manual-card").hidden = visible.length === 0;
  if (!visible.length) return;

  for (const item of visible) list.append(manualItemEl(item));
  if (incFocus) {
    const row = Array.from(list.querySelectorAll<HTMLElement>(".item.manual")).find(
      (r) => r.dataset.id === incFocus.id
    );
    const input = row?.querySelector<HTMLInputElement>(":scope .manual-side .inc-input");
    if (input) {
      input.value = incFocus.value;
      input.focus({ preventScroll: true });
      if (incFocus.start !== null && incFocus.end !== null) {
        input.setSelectionRange(incFocus.start, incFocus.end);
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  scheduleHistoryTrim();
}

/* ---------------- 整数输入工具 ---------------- */
function toInt(raw: string, min: number): number | null {
  const s = raw.trim();
  if (!s || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < min) return null;
  return n;
}

function sanitizeInt(input: HTMLInputElement) {
  const clean = () => {
    const pos = input.selectionStart;
    const digits = input.value.replace(/[^\d]/g, "");
    if (digits !== input.value) {
      input.value = digits;
      if (pos != null) {
        const p = Math.min(pos, digits.length);
        input.setSelectionRange(p, p);
      }
    }
  };
  input.addEventListener("input", clean);
  input.addEventListener("blur", clean);
}

function syncSendState() {
  // 只需标题与总量；增量框允许留空或 0（此时新建为 0，不加增量记录）
  const has = (id: string) => $<HTMLInputElement>(id).value.trim().length > 0;
  $<HTMLButtonElement>("m-add").disabled = !(has("m-name") && has("m-total"));
}

/* ---------------- 各文件夹进度：按母文件夹分块 + 双排 ---------------- */
function drawFolders(stats: Stats, settings: Settings, vis: Record<string, boolean>) {
  $("folders-card").hidden = !settings.showFolders;
  if (!settings.showFolders) return;

  const list = $("folders");
  list.replaceChildren();

  // 不把 99.6% 这类四舍五入成 100% 的误隐藏；100% 及超额（>=100%）才隐藏
  const shown = stats.folders.filter(
    // 文件夹：关闭「显示已完结」时，100% 及超额（>=100%）都隐藏
    (f) => vis[f.id] !== false && (f.done < f.total || settings.showCompleted)
  );

  if (!shown.length) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = stats.folders.length
      ? t("所有文件夹都完成了或已隐藏", "All folders completed or hidden")
      : t("还没有事项", "No tasks yet");
    list.append(empty);
    return;
  }

  const groups = new Map<string, typeof shown>();
  for (const f of shown) {
    const arr = groups.get(f.rootId) ?? [];
    arr.push(f);
    groups.set(f.rootId, arr);
  }
  const blocks = Array.from(groups.entries())
    .map(([rootId, items]) => ({
      rootId,
      items: items.sort((a, b) => a.rank - b.rank),
      name: items[0].rootName,
      color: items[0].rootColor,
      icon: items[0].rootIcon,
      rank: Math.min(...items.map((i) => i.rank)),
    }))
    .sort((a, b) => a.rank - b.rank);

  blocks.forEach((block, i) => {
    const isLastOdd = i === blocks.length - 1 && blocks.length % 2 === 1;
    const card = document.createElement("div");
    card.className = "folder-block" + (isLastOdd ? " span-2" : "");
    if (block.color) card.style.borderColor = block.color;

    const title = document.createElement("div");
    title.className = "block-title";
    title.append(glyphEl(block.icon, block.color, 18));
    const titleText = document.createElement("span");
    titleText.className = "block-title-text";
    titleText.textContent = block.name;
    if (block.color) titleText.style.color = block.color;
    title.append(titleText);
    card.append(title);

    const rows = document.createElement("div");
    rows.className = "item-list";
    for (const f of block.items) {
      // 严格按侧边栏：子项图标用它自己的颜色（不继承母色），名称用正常文字颜色
      const row = progressRow(
        f.name,
        f.done,
        f.total,
        f.pct,
        BAR_COLOR,
        Math.min(f.depth, 4),
        null,
        f.icon ?? "folder",
        undefined,
        f.color
      );
      row.classList.add("folder-row");
      row.addEventListener("click", () => safe(nt.ui.open(f.id as never)));
      rows.append(row);
    }
    card.append(rows);
    list.append(card);
  });
}

/* ---------------- 趋势 ---------------- */
function drawTrend(stats: Stats, settings: Settings) {
  $("trend-card").hidden = !settings.showTrend;
  if (!settings.showTrend) return;

  const wrap = $("trend");
  wrap.replaceChildren();
  wrap.dataset.days = String(settings.trendDays);
  const total = stats.trend.reduce((s, p) => s + p.count, 0);
  $("trend-total").textContent = t(`共 ${total} 项`, `${total} total`);

  stats.trend.forEach((p, i) => {
    const col = document.createElement("div");
    col.className = i === stats.trend.length - 1 ? "trend-col today" : "trend-col";
    const barWrap = document.createElement("div");
    barWrap.className = "trend-bar-wrap";
    const bar = document.createElement("div");
    bar.className = "trend-bar";
    const h = stats.maxTrend > 0 && p.count > 0 ? Math.max(18, (p.count / stats.maxTrend) * 100) : 0;
    bar.style.height = `${h}%`;
    bar.title = `${p.label}: ${p.count}`;
    // 柱状图底部显示完成数目（没有柱子就不显示）
    if (p.count > 0) {
      const num = document.createElement("span");
      num.className = "trend-count";
      num.textContent = String(p.count);
      bar.append(num);
    }
    barWrap.append(bar);
    // 日期两行：第一行只在第一个柱子和跨月处写月份，第二行每个柱子写号数
    const label = document.createElement("span");
    label.className = "trend-label";
    const monthEl = document.createElement("span");
    monthEl.className = "trend-month";
    const prev = stats.trend[i - 1];
    if (i === 0 || !prev || prev.year !== p.year || prev.month !== p.month) {
      monthEl.textContent = String(p.month);
    }
    const dayEl = document.createElement("span");
    dayEl.className = i === stats.trend.length - 1 ? "trend-day today" : "trend-day";
    dayEl.textContent = String(p.day);
    label.append(monthEl, dayEl);
    col.append(barWrap, label);
    wrap.append(col);
  });
}

/* ---------------- 文件夹显示设置：页面内联弹窗，兼容不认 dialogs 的客户端 ---------------- */
let modalFolders: FolderLike[] = [];
let modalVis: Record<string, boolean> = {};

/** 只更新已有开关的 checked，不重建 DOM（重建会把正在点击的开关节点换掉，快速点几次易错乱） */
function syncModalSwitches() {
  const list = $("modal-list");
  list.querySelectorAll<HTMLElement & { checked: boolean }>("nt-switch").forEach((sw) => {
    const id = sw.getAttribute("data-id");
    if (!id) return;
    const want = modalVis[id] !== false;
    if (sw.checked !== want) sw.checked = want;
  });
}

function renderFolderModal() {
  $("modal-hint").textContent = t(
    "选择要在进度区显示的文件夹（只列出有事项的文件夹）。关闭母文件夹会同步关闭其子文件夹；打开母文件夹会打开其全部子文件夹；子文件夹全部关闭时，母文件夹也会关闭。关闭弹窗后生效。",
    "Choose which folders appear in progress (folders with tasks only). Turning off a parent turns off its children; turning on a parent turns on all its children; a parent turns itself off when all its children are off. Changes apply when you close."
  );
  const list = $("modal-list");
  list.replaceChildren();

  // 与侧边栏一致：按 sort_key 深度优先排序，depth 决定缩进
  const layout = folderLayout(modalFolders);
  const ordered = [...modalFolders].sort(
    (a, b) => (layout.get(a.id)?.rank ?? 0) - (layout.get(b.id)?.rank ?? 0)
  );

  if (!ordered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-note";
    empty.textContent = t("没有包含事项的文件夹", "No folders with tasks");
    list.append(empty);
    return;
  }

  for (const f of ordered) {
    const pos = layout.get(f.id);
    const depth = Math.min(pos?.depth ?? 0, 4);

    const row = document.createElement("nt-row") as HTMLElement;
    const label = document.createElement("span");
    label.className = "row-label";
    if (depth > 0) label.style.paddingLeft = `${depth * 16}px`;
    // 同一母文件夹内的图标、文字颜色统一跟随母文件夹图标色
    const root = rootFolder(modalFolders, f.id);
    const rootColor = folderHex(modalFolders, root.id);
    label.append(glyphEl(f.icon ?? "folder", rootColor, 18));
    const span = document.createElement("span");
    span.className = "row-name";
    span.textContent = f.name;
    if (rootColor) span.style.color = rootColor;
    label.append(span);

    const sw = document.createElement("nt-switch") as HTMLElement & { checked: boolean };
    sw.setAttribute("data-id", f.id);
    sw.checked = modalVis[f.id] !== false;
    sw.setAttribute("slot", "end");
    sw.setAttribute("aria-label", f.name);
    sw.addEventListener("change", () => {
      // nt-switch 内部按钮派发 change，checked 已是最新值
      // 调整期间不落盘、不刷新后面的界面；关闭弹窗时统一保存并更新
      modalVis = cascadeVisibility(modalFolders, modalVis, f.id, sw.checked);
      syncModalSwitches();
    });

    row.append(label, sw);
    list.append(row);
  }
}

async function openFolderSettings() {
  // 每次打开都取最新任务数据，过滤掉空文件夹
  const data = await nt.data();
  const active = activeFolders(data.folders, data.tasks);
  const loaded = await loadVisibility(active);
  modalFolders = active;
  modalVis = normalizeVisibility(active, loaded);
  renderFolderModal();
  $("folder-modal").hidden = false;
}

function closeFolderSettings() {
  $("folder-modal").hidden = true;
  // 关闭弹窗 = 保存：统一写入并在之后更新进度界面
  safe(saveVisibility(modalVis).then(() => refresh()));
}

/* ---------------- 重绘整页 ---------------- */
let lastSettingsJson = "";
let refreshSeq = 0;
let viewVis: Record<string, boolean> = {};

async function refresh() {
  // 从按下（drag 建立）起就暂停重建列表，不留「按下→长按激活」的时间窗：
  // 否则重绘会生成完整新行，而旧行被插回后会出现两份同一事项。松手后统一补刷。
  if (drag) {
    dragRefreshPending = true;
    return;
  }
  const seq = ++refreshSeq;
  const [settings, data, manual] = await Promise.all([
    loadSettings(),
    nt.data(),
    listManual(),
  ]);
  const active = activeFolders(data.folders, data.tasks);
  const loaded = await loadVisibility(active);
  const vis = normalizeVisibility(active, loaded);
  // 期间又有新的刷新发起：丢弃这次结果，避免旧数据覆盖新界面
  if (seq !== refreshSeq) return;
  lastSettingsJson = JSON.stringify(settings);
  applyI18n(settings);
  const stats = computeStats(data.tasks, data.folders, settings);
  viewVis = vis;
  // 弹窗打开时不覆盖弹窗自己的状态，避免和用户正在切换的开关相互打架
  if ($("folder-modal").hidden) modalFolders = active;
  drawManual(manual, settings);
  drawFolders(stats, settings, viewVis);
  drawTrend(stats, settings);
}

/** 设置页可能在另一个 frame 里改了设置：轮询/切回时比较，变了就重绘。 */
async function syncSettingsIfChanged() {
  const settings = await loadSettings();
  if (JSON.stringify(settings) !== lastSettingsJson) await refresh();
}

/* ---------------- 添加手动事项 ---------------- */
let newIcon: string | null = null;

function paintNewIconBtn() {
  const btn = $("m-icon");
  btn.classList.toggle("on", !!newIcon);
  btn.classList.toggle("empty", !newIcon);
  btn.innerHTML = symbolHtml(newIcon ?? "smile", 18);
}

async function addManual() {
  const nameInput = $<HTMLInputElement>("m-name");
  const doneInput = $<HTMLInputElement>("m-done");
  const totalInput = $<HTMLInputElement>("m-total");

  const name = nameInput.value.trim();
  const total = toInt(totalInput.value, 1);
  if (!name) {
    safe(nt.ui.toast(t("请输入名称", "Enter a name")));
    nameInput.focus();
    return;
  }
  if (total === null) {
    safe(nt.ui.toast(t("总量须为大于 0 的整数", "Total must be an integer above 0")));
    totalInput.focus();
    return;
  }
  // 增量框留空视为 0；填了则须为非负整数
  const doneRaw = doneInput.value.trim();
  const done = doneRaw === "" ? 0 : toInt(doneRaw, 0);
  if (done === null) {
    safe(nt.ui.toast(t("增量须为非负整数", "Delta must be a non-negative integer")));
    doneInput.focus();
    return;
  }

  const existing = await listManual();
  const maxOrder = existing.reduce((m, i) => Math.max(m, i.order), -1);
  const item: ManualItem = {
    id: nt.id(),
    name,
    total,
    done, // 允许超额，不封顶
    order: maxOrder + 1,
  };
  // 增量非 0 时同步生成一条增量记录（字段与「增加」按钮一致）
  if (done > 0) {
    const recPct = total > 0 ? Math.round((done / total) * 10000) / 100 : 0;
    item.history = [{ at: Date.now(), delta: done, pct: recPct, after: done }];
  }
  if (newIcon) item.icon = newIcon;
  await saveManual(item);
  nameInput.value = "";
  doneInput.value = "";
  totalInput.value = "";
  newIcon = null;
  paintNewIconBtn();
  syncSendState();
  nameInput.focus();
  await refresh();
}

/* ---------------- 事件绑定 ---------------- */
sanitizeInt($<HTMLInputElement>("m-done"));
sanitizeInt($<HTMLInputElement>("m-total"));
for (const id of ["m-name", "m-done", "m-total"]) {
  $<HTMLInputElement>(id).addEventListener("input", syncSendState);
  $<HTMLInputElement>(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && !$<HTMLButtonElement>("m-add").disabled) safe(addManual());
  });
}
$("m-add").addEventListener("click", () => safe(addManual()));
$("m-icon").addEventListener("click", (e) => {
  e.stopPropagation();
  const btn = $("m-icon");
  toggleIconPicker(btn, newIcon, (symbol) => {
    newIcon = symbol || null;
    paintNewIconBtn();
  });
});

$("folder-settings").addEventListener("click", () => safe(openFolderSettings()));
$("dlg-close").addEventListener("click", closeFolderSettings);
$("folder-modal").addEventListener("click", (e) => {
  if (e.target === $("folder-modal")) closeFolderSettings();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("folder-modal").hidden) closeFolderSettings();
});

// 统一点击规则（任意编辑层级一致）：
//  当前激活的可点击/可编辑范围内 → 交给组件自己处理；
//  事项大布局(#manual-card)内、激活范围外 → 保存并返回上一级编辑页面（一级则退出编辑）；
//  大布局外 → 不管几级，全部不保存退出。
// 激活范围/大布局均为动态尺寸，直接用 DOM 命中判定。
//
// 关键：退出判定放在 pointerup 而非 pointerdown。若在按下瞬间就执行退出并吞掉事件，
// 用户在红框内长按拖动滚动页面会被当成单击而误退出、且滚动被 stopPropagation 吞掉。
// 现在按下只记录起点，松手时按位移/时长判定：滑动或长按都不执行退出，让页面正常滚动。
let swallowClick = false;
/** 关闭三级日历后的一小段屏蔽窗口：吞掉随后穿透的连点，避免误触发二级的"红框外不保存退出" */
let calendarShieldUntil = 0;

/** 关闭日历并保存返回二级（时间已实时写入草稿，关面板即完成保存）。
 *  withShield=true（点击类关闭）开启连点屏蔽；滚动边界自动关闭传 false，
 *  避免吞掉用户滚动后立刻点击二级的操作。 */
function calendarCloseAndBack(withShield = true) {
  if (!activeCalendar) return;
  activeCalendar.close();
  if (withShield) calendarShieldUntil = Date.now() + 400;
  else calendarShieldUntil = 0;
}

/** 丢弃草稿、退出所有层级并重绘回已落盘状态 */
function exitAllNoSave() {
  recordArea?.discard();
  closeInlineEdit();
  calendarShieldUntil = 0;
  safe(refresh());
}

interface TapStart {
  x: number;
  y: number;
  t: number;
  pointerId: number;
  target: Element | null;
  inScope: boolean;
}
let tapStart: TapStart | null = null;
const TAP_MOVE_SQ = 10 * 10; // 位移超过 10px 视为滑动，不触发退出
const TAP_MAX_MS = 600; // 按住超过 600ms 视为长按，不触发退出

document.addEventListener(
  "pointerdown",
  (e) => {
    swallowClick = false;
    if (!e.isPrimary) return; // 多指触摸只跟踪主指针
    tapStart = {
      x: e.clientX,
      y: e.clientY,
      t: Date.now(),
      pointerId: e.pointerId,
      target: e.target as Element | null,
      inScope: !!(e.target as Element | null)?.closest("#manual-card"),
    };
    // 此处刻意不 stopPropagation / preventDefault：否则红框内长按无法滚动页面
  },
  true
);

// 手势被系统取消（如触摸转为滚动）时清空起点，避免残留
document.addEventListener("pointercancel", () => { tapStart = null; }, true);

document.addEventListener(
  "pointerup",
  (e) => {
    const start = tapStart;
    tapStart = null;
    if (!start || !e.isPrimary || e.pointerId !== start.pointerId) return;

    // 滑动/长按：不视为点击，让宿主正常处理页面滚动
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (dx * dx + dy * dy > TAP_MOVE_SQ || Date.now() - start.t > TAP_MAX_MS) return;

    const target = start.target;
    const inScope = start.inScope;

    // 三级刚关闭后的屏蔽窗口：吞掉连点，防止穿透到二级红框外造成误退出
    if (Date.now() < calendarShieldUntil) {
      swallowClick = true;
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    // 图标选择器浮层内部 / 触发器：交给它们自己处理
    if (iconPicker && (target?.closest("#icon-picker") || target?.closest(".icon-trigger"))) return;

    // ---- 三级：日历面板 ----
    if (activeCalendar) {
      // 用「点击坐标是否落在面板矩形内」判定，不能只靠 DOM target 命中：
      // 手机端点日期/时间会触发 renderCalendar() 重建整个面板 DOM，触摸派生的事件
      // target 可能已脱离文档，closest("#cal-pop") 会失效，从而被误判为「面板外点击」
      // 而关闭三级返回二级。坐标始终有效，带 2px 容差覆盖边框。
      const r = calEl && !calEl.hidden ? calEl.getBoundingClientRect() : null;
      const inPanel =
        !!target?.closest("#cal-pop") ||
        (!!r &&
          start.x >= r.left - 2 &&
          start.x <= r.right + 2 &&
          start.y >= r.top - 2 &&
          start.y <= r.bottom + 2);
      if (inPanel) return; // 日历内部：确定/日期/时间/箭头/标题自己处理
      // 大布局内：保存并返回上一级；大布局外：全部不保存退出
      if (inScope) calendarCloseAndBack();
      else exitAllNoSave();
      swallowClick = true;
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    // ---- 标题 / 总量编辑 ----
    if (activeEdit && activeEdit.kind !== "record") {
      if (
        target?.closest("#title-editor") ||
        target?.closest(".total-input") ||
        target?.closest("#icon-picker") ||
        target?.closest(".icon-trigger")
      ) return;
      commitActive?.(inScope ? "inside" : "outside");
      swallowClick = true;
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    // ---- 一级 / 二级：增量编辑 ----
    if (activeEdit?.kind === "record") {
      // 激活范围 = 实际内容元素（记录 chip / 编辑框 / 删除提示），而非撑满的容器
      if (target?.closest(".edit-chip, .chip-edit, .edit-hist-hint")) return;
      if (inScope) {
        // 大布局内：保存并返回上一级（二级→一级，一级→退出编辑）
        if ((recordArea?.level() ?? 1) === 2) recordArea?.stepOut();
        else recordArea?.saveAndClose();
      } else {
        // 大布局外：任意级别都不保存，全部退出
        exitAllNoSave();
      }
      swallowClick = true;
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    // 无编辑态：关闭残留浮层 / 解除删除二次确认
    if (iconPicker) closeIconPicker();
    // 正在左划时不要解除原有确认态：由该手势松手时统一切换为唯一确认项
    if (armedDeleteId && !swallowClick) {
      const delBtn = target?.closest(".del");
      const itemEl = target?.closest(".item") as HTMLElement | null;
      // disarmDelete 内部已走完整淡出/收拢过渡，不再立刻 refresh 打断动画
      if (!(delBtn && itemEl?.dataset.id === armedDeleteId)) disarmDelete();
    }
  },
  true
);

// 关闭日历时吞掉这一次点击，避免顺带触发底下元素（如保存/删除）
document.addEventListener(
  "click",
  (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.stopPropagation();
    e.preventDefault();
  },
  true
);

// 设置页改动后（显示已完结、文件夹进度等）同步刷新：切回页面 / 定时轻量比较
window.addEventListener("focus", () => safe(syncSettingsIfChanged()));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) safe(syncSettingsIfChanged());
});
window.setInterval(() => safe(syncSettingsIfChanged()), 800);

// 视口变化时重新计算增量记录能完整显示几条（PC / 手机自适应）
let resizeTimer = 0;
let lastViewportWidth = window.innerWidth;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const widthChanged = window.innerWidth !== lastViewportWidth;
    lastViewportWidth = window.innerWidth;
    $<HTMLInputElement>("m-name").placeholder = isMobileLayout()
      ? t("添加", "Add")
      : t("添加进度事项", "Add a progress item");
    scheduleHistoryTrim();
    if (activeCalendar) {
      if (widthChanged) {
        // 真正的布局宽度变化（PC/手机断点切换）才关闭
        closeCalendar();
      } else {
        // 仅高度变化：手机软键盘弹出/收起，重新定位面板，保持三级界面打开
        calendarFollowGuardUntil = Date.now() + 400;
        activeCalendar.reposition();
      }
    }
    if (titleEditorPanel && !widthChanged) {
      // 键盘弹出/收起时标题面板也跟随重定位；保护窗口内只跟随、不判边界，避免误自动关闭
      titleFollowGuardUntil = Date.now() + 400;
      if (titleEditorAnchor) followTitleEditorScroll();
    }
    if (widthChanged) closeIconPicker();
  }, 120);
});

// 页面滚动/拖动时让浮层面板（三级日历 / 标题编辑）跟随各自锚点；捕获阶段兼容内部滚动容器，rAF 节流
let calScrollRaf = 0;
window.addEventListener(
  "scroll",
  (ev) => {
    if (!activeCalendar && !titleEditorPanel) return;
    const targetEl = ev.target as Element | null;
    // 面板内部滚动（日历时/分数字列、标题面板图标网格）：锚点未移动，不跟随也不判边界
    if (calEl && targetEl?.closest?.("#cal-pop")) return;
    if (titleEditorPanel && targetEl?.closest?.("#title-editor")) return;
    if (calScrollRaf) return;
    calScrollRaf = requestAnimationFrame(() => {
      calScrollRaf = 0;
      if (activeCalendar) followCalendarScroll();
      if (titleEditorPanel) followTitleEditorScroll();
    });
  },
  true
);

paintNewIconBtn();
nt.on("data", () => safe(refresh()));
nt.on("context", () => safe(refresh()));
safe(refresh());
