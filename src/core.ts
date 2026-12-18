import type { Task } from "@nexttodo/plugin";

/** 事项（带派生状态），与 nt.data() 的返回一致 */
export type TTask = Task & { status: string };

/** 根据当前语言返回中文或英文文案 */
export function t(zh: string, en: string): string {
  return nt.context.language === "zh" ? zh : en;
}

/**
 * 吞掉一个 Promise 的任何拒绝。NextTodo 把未捕获的 unhandledrejection 当作"插件出错"上报
 * （client.ts 监听 unhandledrejection），关插件时 in-flight 的 nt.data()/storage 调用会被拒绝，
 * 必须全部兜住，否则用户一开一关就看到错误页。
 */
export function safe(p: Promise<unknown>): void {
  p.catch(() => undefined);
}

/** 插件设置 */
export interface Settings {
  /** 趋势图显示的天数 */
  trendDays: number;
  /** 显示各文件夹进度 */
  showFolders: boolean;
  /** 显示近 N 天趋势 */
  showTrend: boolean;
  /** 显示已完成（100%）的项目，默认关闭 */
  showCompleted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  trendDays: 7,
  showFolders: true,
  showTrend: true,
  showCompleted: false,
};

const SETTINGS_KEY = "settings";

export async function loadSettings(): Promise<Settings> {
  await settingsChain;
  const v = await nt.storage.get(SETTINGS_KEY);
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ...DEFAULT_SETTINGS };
  const s = v as Partial<Settings> & Record<string, unknown>;
  return {
    trendDays:
      typeof s.trendDays === "number" &&
      Number.isInteger(s.trendDays) &&
      s.trendDays >= 1 &&
      s.trendDays <= 30
        ? s.trendDays
        : DEFAULT_SETTINGS.trendDays,
    showFolders: typeof s.showFolders === "boolean" ? s.showFolders : DEFAULT_SETTINGS.showFolders,
    showTrend: typeof s.showTrend === "boolean" ? s.showTrend : DEFAULT_SETTINGS.showTrend,
    showCompleted:
      typeof s.showCompleted === "boolean" ? s.showCompleted : DEFAULT_SETTINGS.showCompleted,
  };
}

/**
 * 串行写入设置：设置页连续点多个开关时，并发 set 可能乱序落盘（旧快照覆盖新快照），
 * 导致某个开关被"弹回去"。每次写入执行时都取最新快照，保证最后状态一定生效。
 */
let settingsLatest: Settings | null = null;
let settingsChain: Promise<void> = Promise.resolve();

export function saveSettings(s: Settings): Promise<void> {
  settingsLatest = { ...s };
  settingsChain = settingsChain.then(async () => {
    const target = settingsLatest!;
    try {
      await nt.storage.set(
        SETTINGS_KEY,
        target as unknown as Record<string, string | number | boolean>
      );
    } catch {
      // 关插件时通道断开，吞掉拒绝，避免被客户端记为插件错误
    }
  });
  return settingsChain;
}

/* ---------------- 手动事项 ---------------- */

/** 一次修改的增量与"变化量"的百分比（相对总量，保留两位小数） */
export interface ManualChange {
  /** 修改时间（毫秒时间戳） */
  at?: number;
  delta: number;
  /** 变化量占总量的百分比 */
  pct: number;
  /** 本次修改后事项的已完成量（删除记录后用于确定下一次增量的基准） */
  after?: number;
}

export interface ManualItem {
  id: string;
  name: string;
  total: number;
  done: number;
  order: number;
  /** 每次编辑的增量记录（无修改不新增） */
  history?: ManualChange[];
  /** 记录被删除后，历史为空时下一次增量的基准（未设置时用当前已完成量） */
  baseline?: number;
  /** 标题前的图标（取自每日打卡的图标表；未设置则不显示） */
  icon?: string | null;
}

const MANUAL_PREFIX = "manual:";

/** 列出手工添加的事项。一件一个键，避免多设备写同一个键时相互覆盖。 */
export async function listManual(): Promise<ManualItem[]> {
  const keys = await nt.storage.keys();
  const values = await Promise.all(
    keys
      .filter((k) => k.startsWith(MANUAL_PREFIX))
      .map(async (k) => {
        const v = await nt.storage.get(k);
        return v && typeof v === "object" && !Array.isArray(v) ? (v as unknown as ManualItem) : null;
      })
  );
  return values
    .filter((x): x is ManualItem => !!x && typeof x.total === "number")
    .sort((a, b) => a.order - b.order);
}

export async function saveManual(item: ManualItem): Promise<void> {
  await nt.storage.set(MANUAL_PREFIX + item.id, item as unknown as Record<string, string | number>);
}

export async function removeManual(id: string): Promise<void> {
  await nt.storage.remove(MANUAL_PREFIX + id);
}

/** 按给定 id 顺序重排事项：只改写 order 字段，逐项落盘。 */
export async function reorderManual(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map(async (id, index) => {
      const key = MANUAL_PREFIX + id;
      const v = await nt.storage.get(key);
      if (v && typeof v === "object" && !Array.isArray(v)) {
        await nt.storage.set(key, { ...(v as Record<string, string | number>), order: index });
      }
    })
  );
}

/** 手动事项的百分比 */
export function manualPct(item: ManualItem): number {
  return pct(item.done, item.total);
}

/* ---------------- 文件夹显示开关（每个文件夹单独控制，默认开） ---------------- */

const FOLDER_VIS_PREFIX = "folder-vis:";

/** 单个文件夹是否在进度区显示；未设置过一律视为显示 */
export async function isFolderVisible(id: string): Promise<boolean> {
  const v = await nt.storage.get(FOLDER_VIS_PREFIX + id);
  return v !== false;
}

export async function setFolderVisible(id: string, visible: boolean): Promise<void> {
  await nt.storage.set(FOLDER_VIS_PREFIX + id, visible);
}

/** 一次性读取所有文件夹的可见性表（未设置视为显示）。等待在途写入完成，避免读到旧值。 */
let visLatest: Record<string, boolean> | null = null;
let visPersisted: Record<string, boolean> | null = null;
let visChain: Promise<void> = Promise.resolve();
let visVersion = 0;

export async function loadVisibility(folders: { id: string }[]): Promise<Record<string, boolean>> {
  for (let attempt = 0; ; attempt++) {
    const versionAtStart = visVersion;
    await visChain;
    const flags = await Promise.all(
      folders.map((f) =>
        nt.storage
          .get(FOLDER_VIS_PREFIX + f.id)
          .then((v) => v !== false)
          .catch(() => true)
      )
    );
    // 读取期间又有新的保存排队：重新等写入完成再读，避免拿到半旧半新的数据
    if (versionAtStart !== visVersion && attempt < 3) continue;
    const out: Record<string, boolean> = {};
    folders.forEach((f, i) => (out[f.id] = flags[i]));
    if (versionAtStart === visVersion) visPersisted = { ...(visPersisted ?? {}), ...out };
    return out;
  }
}

/**
 * 保存可见性表（串行 + 差分）：
 * - 每次只写和已落盘值不同的键，减少写入量；
 * - 连续切换时写入排队，执行时取最新快照，后一次写入不会被执行顺序更晚的旧快照覆盖；
 * - 每项独立捕获，关插件时通道断开也不会产生 unhandledrejection。
 */
export function saveVisibility(vis: Record<string, boolean>): Promise<void> {
  visLatest = { ...vis };
  visVersion++;
  visChain = visChain.then(async () => {
    const target = visLatest;
    if (!target) return;
    const base = visPersisted ?? {};
    const changed = Object.entries(target).filter(([id, v]) => base[id] !== v);
    if (!changed.length) return;
    await Promise.all(
      changed.map(async ([id, v]) => {
        try {
          await nt.storage.set(FOLDER_VIS_PREFIX + id, v);
          base[id] = v;
        } catch {
          // 失败则保留旧基线，下次保存会重试该键
        }
      })
    );
    visPersisted = base;
  });
  return visChain;
}

/**
 * 只保留"有事项"的文件夹（自身或其子孙里有未被丢弃的事项），
 * 用于文件夹显示设置列表与可见性级联，避免空文件夹出现在列表里、或空子项干扰母文件夹判断。
 */
export function activeFolders(
  folders: FolderLike[],
  tasks: { folder_id: string | null; status?: string }[]
): FolderLike[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const keep = new Set<string>();
  for (const task of tasks) {
    if (!task.folder_id) continue;
    if (task.status === "dropped") continue;
    let cur = byId.get(task.folder_id);
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      keep.add(cur.id);
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
  }
  return folders.filter((f) => keep.has(f.id));
}

/**
 * 把可见性表归一为自洽状态（用于修复旧版本残留的冲突数据）：
 * 自底向上，有子文件夹的母文件夹跟随"是否有任意子项可见"；子项全部不可见则母文件夹不可见。
 */
export function normalizeVisibility(
  folders: FolderLike[],
  vis: Record<string, boolean>
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const f of folders) next[f.id] = vis[f.id] !== false;
  const childrenOf = (pid: string) => folders.filter((f) => f.parent_id === pid);
  // 深度优先由下往上处理
  const layout = folderLayout(folders);
  const ordered = [...folders].sort(
    (a, b) => (layout.get(b.id)?.rank ?? 0) - (layout.get(a.id)?.rank ?? 0)
  );
  for (const f of ordered) {
    const kids = childrenOf(f.id);
    if (kids.length) next[f.id] = kids.some((k) => next[k.id]);
  }
  return next;
}

/**
 * 级联计算可见性（纯函数，供弹窗复用）：
 * - 关闭母文件夹 → 其整棵子树全部关闭；
 * - 打开母文件夹 → 其整棵子树一起打开（总开关）；
 * - 打开任意子项 → 其祖先全部打开（避免子显示、母隐藏）；
 * - 关闭子项后，直接子项全部关闭的母文件夹也自动关闭。
 */
export function cascadeVisibility(
  folders: FolderLike[],
  current: Record<string, boolean>,
  id: string,
  visible: boolean
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const f of folders) next[f.id] = current[f.id] !== false;
  const childrenOf = (pid: string) => folders.filter((f) => f.parent_id === pid);
  const parentOf = (fid: string) => folders.find((f) => f.id === fid)?.parent_id ?? null;

  const setSubtree = (fid: string, v: boolean, seen: Set<string>) => {
    if (seen.has(fid)) return; // 防环
    seen.add(fid);
    next[fid] = v;
    for (const c of childrenOf(fid)) setSubtree(c.id, v, seen);
  };

  if (!visible) {
    setSubtree(id, false, new Set());
    // 自底向上：直接子全部关闭的母文件夹也关闭
    let cur = parentOf(id);
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const kids = childrenOf(cur).filter((k) => k.id in next);
      if (kids.length > 0 && kids.every((k) => next[k.id] === false)) {
        setSubtree(cur, false, new Set());
        cur = parentOf(cur);
      } else break;
    }
  } else {
    // 打开母文件夹 = 总开关：整棵子树打开；打开子项时祖先自动打开
    setSubtree(id, true, new Set());
    let p = parentOf(id);
    const guard = new Set<string>();
    while (p && !guard.has(p)) {
      guard.add(p);
      next[p] = true;
      p = parentOf(p);
    }
  }
  return next;
}

/* ---------------- 文件夹：树形顺序与颜色 ---------------- */

export interface FolderLike {
  id: string;
  name: string;
  color: string | null;
  icon?: string | null;
  parent_id: string | null;
  sort_key: string;
}

/** 文件夹预设色，取自 NextTodo 源码 apps/web/src/domain/folder-color.ts */
const PRESET_HEX: Record<string, string> = {
  red: "#f52027",
  orange: "#fb7c05",
  amber: "#f1a201",
  yellow: "#e5d513",
  lime: "#96d507",
  green: "#05b047",
  teal: "#0eb09e",
  cyan: "#03b5e4",
  blue: "#2071f3",
  indigo: "#5e44e6",
  purple: "#a23de4",
  pink: "#f43d99",
  brown: "#8c5c3a",
  gray: "#868686",
};

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 文件夹顺序与层级，与 NextTodo 侧边栏一致：按 parent 分组，组内按 sort_key，深度优先。 */
export function folderLayout(folders: FolderLike[]): Map<string, { rank: number; depth: number }> {
  const byParent = new Map<string | null, FolderLike[]>();
  for (const f of folders) {
    const arr = byParent.get(f.parent_id) ?? [];
    arr.push(f);
    byParent.set(f.parent_id, arr);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => cmp(a.sort_key, b.sort_key) || cmp(a.id, b.id));
  }

  const result = new Map<string, { rank: number; depth: number }>();
  let rank = 0;
  const stack: { f: FolderLike; depth: number }[] = [];
  const roots = byParent.get(null) ?? [];
  for (let i = roots.length - 1; i >= 0; i--) stack.push({ f: roots[i], depth: 0 });
  while (stack.length) {
    const { f, depth } = stack.pop()!;
    result.set(f.id, { rank: rank++, depth });
    const kids = byParent.get(f.id) ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push({ f: kids[i], depth: depth + 1 });
  }
  // 有父级但父级不在数据里的（共享范围裁剪），按根级补上，避免漏掉
  for (const f of folders) {
    if (result.has(f.id)) continue;
    result.set(f.id, { rank: rank++, depth: 0 });
  }
  return result;
}

/** 某个文件夹的顶层母文件夹（沿 parent 链走到根）。 */
export function rootFolder(folders: FolderLike[], id: string): FolderLike {
  const map = new Map(folders.map((f) => [f.id, f]));
  let cur = map.get(id);
  const guard = new Set<string>();
  while (cur?.parent_id && !guard.has(cur.parent_id)) {
    guard.add(cur.parent_id);
    const parent = map.get(cur.parent_id);
    if (!parent) break;
    cur = parent;
  }
  return cur ?? { id, name: id, color: null, icon: null, parent_id: null, sort_key: "" };
}

/**
 * 文件夹自己的颜色（不向上继承），与 NextTodo 侧边栏文件夹图标一致：
 * 侧边栏图标只取文件夹自身设的颜色，没设就用默认文字色。
 */
export function ownFolderHex(folders: FolderLike[], id: string): string | null {
  const f = folders.find((x) => x.id === id);
  if (!f?.color) return null;
  if (f.color.startsWith("#")) return f.color;
  return PRESET_HEX[f.color] ?? null;
}

/** 文件夹图标颜色：预设名或自定义色；自己没有则向上从父级继承，与 NextTodo 一致。 */
export function folderHex(folders: FolderLike[], id: string): string | null {
  const map = new Map(folders.map((f) => [f.id, f]));
  let cur = map.get(id);
  while (cur) {
    if (cur.color) {
      if (cur.color.startsWith("#")) return cur.color;
      return PRESET_HEX[cur.color] ?? null;
    }
    cur = cur.parent_id ? map.get(cur.parent_id) : undefined;
  }
  return null;
}

/* ---------------- 统计 ---------------- */

export interface FolderProgress {
  id: string;
  name: string;
  done: number;
  total: number;
  pct: number;
  color: string | null;
  icon: string | null;
  rank: number;
  depth: number;
  /** 顶层母文件夹（分块依据） */
  rootId: string;
  rootName: string;
  rootColor: string | null;
  rootIcon: string | null;
}

export interface TrendPoint {
  label: string;
  /** 年 / 月 / 日，趋势图日期标签按「月份行 + 号数行」两行显示 */
  year: number;
  month: number;
  day: number;
  count: number;
}

export interface Stats {
  todayDone: number;
  todayTotal: number;
  todayPct: number;
  folders: FolderProgress[];
  trend: TrendPoint[];
  maxTrend: number;
}

/** 本地日期 YYYY-MM-DD。不用 toISOString()，那是 UTC，会跨天。 */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** 由事项与文件夹计算进度指标 */
export function computeStats(tasks: TTask[], folders: FolderLike[], settings: Settings): Stats {
  const today = localDate(new Date());
  const layout = folderLayout(folders);

  let todayDone = 0;
  let todayPending = 0;

  const folderAgg = new Map<string, { done: number; total: number }>();
  const dayCount = new Map<string, number>();

  for (const task of tasks) {
    if (task.status === "dropped") continue;
    const isDone = task.status === "done";

    let doneDay: string | null = null;
    if (isDone && task.done_at != null) {
      doneDay = localDate(new Date(task.done_at));
      dayCount.set(doneDay, (dayCount.get(doneDay) ?? 0) + 1);
    }

    // 统计时把事项归到它所在文件夹，未分类的忽略（不进文件夹进度）
    if (task.folder_id) {
      const agg = folderAgg.get(task.folder_id) ?? { done: 0, total: 0 };
      agg.total++;
      if (isDone) agg.done++;
      folderAgg.set(task.folder_id, agg);
    }

    if (doneDay === today) {
      todayDone++;
    } else if (!isDone) {
      const due = task.due?.date;
      if (due === today) todayPending++;
    }
  }

  const todayTotal = todayDone + todayPending;

  const foldersOut: FolderProgress[] = Array.from(folderAgg.entries())
    .map(([id, agg]) => {
      const pos = layout.get(id) ?? { rank: Number.MAX_SAFE_INTEGER, depth: 0 };
      const folder = folders.find((f) => f.id === id);
      const root = rootFolder(folders, id);
      return {
        id,
        name: folder?.name ?? id,
        done: agg.done,
        total: agg.total,
        pct: pct(agg.done, agg.total),
        color: ownFolderHex(folders, id),
        icon: folder?.icon ?? null,
        rank: pos.rank,
        depth: pos.depth,
        rootId: root.id,
        rootName: root.name,
        rootColor: folderHex(folders, root.id),
        rootIcon: root.icon ?? null,
      };
    })
    .sort((a, b) => a.rank - b.rank);

  const trend: TrendPoint[] = [];
  let maxTrend = 0;
  for (let i = settings.trendDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = localDate(d);
    const count = dayCount.get(key) ?? 0;
    if (count > maxTrend) maxTrend = count;
    trend.push({
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      count,
    });
  }

  return {
    todayDone,
    todayTotal,
    todayPct: pct(todayDone, todayTotal),
    folders: foldersOut,
    trend,
    maxTrend,
  };
}
