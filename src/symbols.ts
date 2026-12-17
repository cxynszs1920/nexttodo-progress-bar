// 事项可选图标：取自参考的每日打卡插件（相同图标、相同名字与路径）。
// 内联 SVG，不依赖 nt-icon / nt-glyph，旧版客户端也能显示。
export const SYMBOLS: Record<string, string> = {
  "water": "M12 3s-6 6.5-6 10a6 6 0 0 0 12 0c0-3.5-6-10-6-10z",
  "book": "M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2V5zm2-2v16m4-11h5m-5 4h5",
  "run": "M13 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-1 2l-3 2 2 3 3 1 1 4m-6-6l-3 3m4-8l4 1",
  "flower": "M12 12c-2-3-6-3-7 0 1 3 5 3 7 0zm0 0c2-3 6-3 7 0-1 3-5 3-7 0zm0 0c-2-3 0-7 0-7s2 4 0 7zm0 0c0-3 2-4 4-4",
  "moon": "M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10z",
  "apple": "M12 8c-3-3-7 0-7 5 0 4 3 7 5 7 1 0 1-1 2-1s1 1 2 1c2 0 5-3 5-7 0-5-4-8-7-5zm0 0c0-2 1-4 3-5",
  "pen": "M4 20l4-1 11-11-3-3L5 16l-1 4zm11-14l3 3",
  "target": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  "ban": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM6 6l12 12",
  "headphone": "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1v-4zm16 0h-3v5h2a1 1 0 0 0 1-1v-4z",
  "cup": "M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8zm12 1h2a2 2 0 0 1 0 4h-2M3 21h14",
  "sun": "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2m0 16v2M2 12h2m16 0h2M5.6 5.6l1.4 1.4m10 10l1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4",
  "dumbbell": "M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12",
  "bike": "M6 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15l4-7 4 7m0 0l2-4m-8-3h5",
  "brain": "M12 6a3 3 0 0 0-6 0 3 3 0 0 0-1 5 3 3 0 0 0 2 5 3 3 0 0 0 5 0V6zm0 0a3 3 0 0 1 6 0 3 3 0 0 1 1 5 3 3 0 0 1-2 5 3 3 0 0 1-5 0",
  "pill": "M10.5 20.5a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 7l-7 7zM7.5 9.5l7 7",
  "brush": "M6 20c2 0 4-1 4-4 0-2-2-2-2-4M9 14L19 4a2 2 0 0 1 3 3l-10 10",
  "guitar": "M14 4l6 6-3 3-6-6 3-3zM11 7l-7 7 3 3 7-7M5 17l-2 3 3-2",
  "paw": "M12 14a3 3 0 0 0-3 3c0 1 1 2 3 2s3-1 3-2a3 3 0 0 0-3-3zM7 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM9.5 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  "sprout": "M12 21v-8m0 0c0-4-4-4-6-4 0 4 2 6 6 6zm0 0c0-4 4-4 6-4 0 4-2 6-6 6zM12 9V5",
  "star": "M12 3l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6z",
  "heart": "M12 21s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z",
  "flame": "M12 3c2 4 6 5 6 10a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-2 0-4 1-6z",
  "check": "M4 12l5 5L20 6",
  "home": "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  "car": "M5 16l1.5-5h11L19 16m-14 0h14v3H5zM7 19v2m10-2v2M7 16h.01M17 16h.01",
  "camera": "M4 8h3l1.5-2h7L17 8h3v11H4zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  "music": "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  "gift": "M3 10h18v4H3zm1 4v6h16v-6M12 10v10M12 10C9 10 7 9 7 7a2 2 0 0 1 4 0c0 2 1 3 1 3zm0 0c3 0 5-1 5-3a2 2 0 0 0-4 0c0 2-1 3-1 3z",
  "wallet": "M3 7h18v12H3zm0 0V5h14M16 13h4",
  "clock": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l4 2",
  "bulb": "M9 18h6m-5 3h4M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10z",
  "leaf": "M20 4C10 4 4 9 4 17c0 1 0 2 1 3 8 0 15-6 15-16zM4 20C6 14 11 10 17 8",
  "umbrella": "M12 3a9 9 0 0 0-9 9h18a9 9 0 0 0-9-9zm0 9v8a2 2 0 0 0 4 0",
  "key": "M14 7a4 4 0 1 0-3 7l-1 1H7v3H4v-3l7-7M14 7l4-4",
  "computer": "M3 5h18v12H3zm-1 15h20M9 17v3m6-3v3",
  "phone": "M7 3h10v18H7zm4 16h2",
  "bed": "M3 18v-8h14a4 4 0 0 1 4 4v4M3 14h18M3 18v2m18-2v2M7 10V7h4v3",
  "shopping": "M4 5h2l2 11h10l2-8H7M9 20h.01M17 20h.01",
  "mountain": "M3 19l6-11 4 7 2-3 6 7zM8 11l2-4 2 4",
  "coffee": "M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h2a2 2 0 0 1 0 4h-2M3 22h15",
  "smile": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01",
  "message": "M4 5h16v11H9l-5 4zM8 10h8",
  "cloud": "M7 18a4 4 0 0 1 0-8 5 5 0 0 1 10 0 4 4 0 0 1 0 8z",
  "lightning": "M13 2L4 14h7l-1 8 9-12h-7z",
  "medal": "M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM9 14l-2 7 5-3 5 3-2-7"
};

export const SYMBOL_ORDER: string[] = ["water", "book", "run", "flower", "moon", "apple", "pen", "target", "ban", "headphone", "cup", "sun", "dumbbell", "bike", "brain", "pill", "brush", "guitar", "paw", "sprout", "star", "heart", "flame", "check", "home", "car", "camera", "music", "gift", "wallet", "clock", "bulb", "leaf", "umbrella", "key", "computer", "phone", "bed", "shopping", "mountain", "coffee", "smile", "message", "cloud", "lightning", "medal"];

export function symbolHtml(name: string | null | undefined, size = 18): string {
  const key = name && SYMBOLS[name] ? name : "check";
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${SYMBOLS[key]}"/></svg>`;
}
