const STORAGE_KEY = "payroll_english_state_v1";

export function getTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function makeDefaultState() {
  return {
    version: 1,
    favorites: {
      vocab: [],
      speaking: [],
      grammar: [],
    },
    wrongbook: {}, // key -> { key, type, en, zh, count, lastAt }
    mastery: {}, // vocabId -> { streak, mastered, lastAt }
    speakPractice: {}, // speakingId -> { shadowCount, lastAt }
    stats: {
      totalAttempts: 0,
      correctAttempts: 0,
      today: {
        date: getTodayStr(),
        attempts: 0,
        correct: 0,
        learned: 0, // 本日“学习行为”（认识/不熟/练习/做题）
      },
    },
    custom: {
      vocab: [],
      speaking: [],
      grammar: [],
    },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const base = makeDefaultState();
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    const merged = {
      ...base,
      ...parsed,
      favorites: { ...base.favorites, ...(parsed.favorites || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      custom: { ...base.custom, ...(parsed.custom || {}) },
    };

    // 处理“今日”跨天
    const today = getTodayStr();
    if (!merged.stats.today || merged.stats.today.date !== today) {
      merged.stats.today = { date: today, attempts: 0, correct: 0, learned: 0 };
    }

    return merged;
  } catch {
    return makeDefaultState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetState() {
  localStorage.removeItem(STORAGE_KEY);
}

export function exportState(state) {
  return JSON.stringify(state, null, 2);
}

export function importState(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== "object") throw new Error("数据格式不正确");
  // 简单校验
  const base = makeDefaultState();
  const merged = {
    ...base,
    ...parsed,
    favorites: { ...base.favorites, ...(parsed.favorites || {}) },
    stats: { ...base.stats, ...(parsed.stats || {}) },
    custom: { ...base.custom, ...(parsed.custom || {}) },
  };
  saveState(merged);
  return merged;
}

