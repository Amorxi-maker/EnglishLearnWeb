import {
  SEED_VOCAB,
  SEED_SPEAKING,
  SEED_GRAMMAR,
  SPEAKING_SCENES,
  GRAMMAR_CATEGORIES,
} from "./data.js";
import {
  loadState,
  saveState,
  resetState,
  exportState,
  importState,
} from "./storage.js";

/** @type {ReturnType<typeof loadState>} */
let state = loadState();

const ui = {
  nav: "home", // home | vocab | speaking | grammar | more | quiz | wrongbook | favorites | create
  vocab: {
    category: "全部",
    kind: "全部",
    random: false,
    order: [],
    index: 0,
  },
  speaking: { scene: "全部" },
  quiz: { pool: "词汇+短语", direction: "中→英", current: null, lastResult: null },
  moreTab: "menu", // menu | quiz | wrongbook | favorites | create
};

const $main = document.getElementById("main");
const $settingsDialog = document.getElementById("settingsDialog");
const $btnReset = document.getElementById("btnReset");
const $btnClearData = document.getElementById("btnClearData");
const $btnExport = document.getElementById("btnExport");
const $importFile = document.getElementById("importFile");

function allVocab() {
  return [...SEED_VOCAB, ...(state.custom?.vocab || [])];
}
function allSpeaking() {
  return [...SEED_SPEAKING, ...(state.custom?.speaking || [])];
}
function allGrammar() {
  return [...SEED_GRAMMAR, ...(state.custom?.grammar || [])];
}

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === false || v === null || typeof v === "undefined") continue;
    else el.setAttribute(k, String(v));
  }
  for (const c of Array.isArray(children) ? children : [children]) {
    if (c === null || typeof c === "undefined") continue;
    if (typeof c === "string") el.appendChild(document.createTextNode(c));
    else el.appendChild(c);
  }
  return el;
}

function toast(msg) {
  const t = h("div", { class: "card", style: "position:fixed;left:14px;right:14px;bottom:88px;z-index:9;padding:12px 14px;" }, [
    h("div", { class: "muted", style: "color:var(--text)" }, msg),
  ]);
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1600);
}

function setNav(nav) {
  ui.nav = nav;
  // 底部栏激活态仅针对主 tab
  for (const btn of document.querySelectorAll(".tabbar__item")) {
    const key = btn.getAttribute("data-nav");
    btn.classList.toggle("is-active", key === nav);
  }
  render();
}

function toggleFavorite(type, id) {
  const arr = state.favorites[type] || [];
  const idx = arr.indexOf(id);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.unshift(id);
  state.favorites[type] = arr;
  saveState(state);
  render();
}

function isFavorited(type, id) {
  return (state.favorites[type] || []).includes(id);
}

function recordAttempt({ correct = null, learned = true } = {}) {
  // correct === null 表示“无判分学习行为”（如跟读完成），不计入正确率分母
  if (correct !== null) {
    state.stats.totalAttempts += 1;
    if (correct === true) state.stats.correctAttempts += 1;
    state.stats.today.attempts += 1;
    if (correct === true) state.stats.today.correct += 1;
  }
  if (learned) state.stats.today.learned += 1;
  saveState(state);
}

function addWrong({ type, id, en, zh }) {
  const key = `${type}:${id}`;
  const now = Date.now();
  const entry = state.wrongbook[key] || { key, type, id, en, zh, count: 0, lastAt: 0 };
  entry.count += 1;
  entry.lastAt = now;
  entry.en = en;
  entry.zh = zh;
  state.wrongbook[key] = entry;
  saveState(state);
}

function updateMastery(vocabId, correct) {
  const now = Date.now();
  const m = state.mastery[vocabId] || { streak: 0, mastered: false, lastAt: 0 };
  if (correct) m.streak += 1;
  else m.streak = 0;
  m.mastered = m.streak >= 3;
  m.lastAt = now;
  state.mastery[vocabId] = m;
  saveState(state);
}

function masteredCount() {
  const m = state.mastery || {};
  return Object.values(m).filter((x) => x && x.mastered).length;
}

function accuracy() {
  const t = state.stats.totalAttempts || 0;
  if (!t) return 0;
  return Math.round((state.stats.correctAttempts / t) * 100);
}

function ensureVocabOrder() {
  const items = filteredVocab();
  const ids = items.map((x) => x.id);
  if (!ui.vocab.order.length) ui.vocab.order = ids;
  // 如果过滤条件变化，刷新 order
  const same = ui.vocab.order.length === ids.length && ui.vocab.order.every((id, i) => id === ids[i]);
  if (!same && !ui.vocab.random) {
    ui.vocab.order = ids;
    ui.vocab.index = 0;
  }
  if (!same && ui.vocab.random) {
    ui.vocab.order = shuffle(ids);
    ui.vocab.index = 0;
  }
  if (ui.vocab.index >= ui.vocab.order.length) ui.vocab.index = 0;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function filteredVocab() {
  const items = allVocab();
  return items.filter((x) => {
    const okCat = ui.vocab.category === "全部" || x.category === ui.vocab.category;
    const okKind =
      ui.vocab.kind === "全部" ||
      (ui.vocab.kind === "词汇" && x.kind === "word") ||
      (ui.vocab.kind === "短语" && x.kind === "phrase");
    return okCat && okKind;
  });
}

function getVocabById(id) {
  return allVocab().find((x) => x.id === id);
}
function getSpeakingById(id) {
  return allSpeaking().find((x) => x.id === id);
}
function getGrammarById(id) {
  return allGrammar().find((x) => x.id === id);
}

function speakText(text) {
  if (!("speechSynthesis" in window)) {
    toast("当前浏览器不支持朗读（SpeechSynthesis）");
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function startSpeechRecognition({ onResult }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast("当前浏览器不支持语音输入（SpeechRecognition）");
    return;
  }
  const r = new SR();
  r.lang = "en-US";
  r.interimResults = false;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    const text = e.results?.[0]?.[0]?.transcript || "";
    onResult?.(text);
  };
  r.onerror = () => toast("语音输入失败，请重试或改为手动输入");
  r.start();
  toast("开始语音输入…");
}

function render() {
  $main.innerHTML = "";
  if (ui.nav === "home") $main.appendChild(viewHome());
  else if (ui.nav === "vocab") $main.appendChild(viewVocab());
  else if (ui.nav === "speaking") $main.appendChild(viewSpeaking());
  else if (ui.nav === "grammar") $main.appendChild(viewGrammar());
  else if (ui.nav === "more") $main.appendChild(viewMoreMenu());
  else if (ui.nav === "quiz") $main.appendChild(viewQuiz());
  else if (ui.nav === "wrongbook") $main.appendChild(viewWrongbook());
  else if (ui.nav === "favorites") $main.appendChild(viewFavorites());
  else if (ui.nav === "create") $main.appendChild(viewCreate());
}

function viewHome() {
  const statsCard = h("section", { class: "card" }, [
    h("div", { class: "card__header" }, [
      h("div", { class: "card__title" }, "今日学习概览"),
      h("div", { class: "tag" }, `正确率 ${accuracy()}%`),
    ]),
    h("div", { class: "card__body" }, [
      h("div", { class: "stats" }, [
        h("div", { class: "stat" }, [
          h("div", { class: "stat__value" }, String(state.stats.today.learned || 0)),
          h("div", { class: "stat__label" }, "今日学习量"),
        ]),
        h("div", { class: "stat" }, [
          h("div", { class: "stat__value" }, String(masteredCount())),
          h("div", { class: "stat__label" }, "已掌握词汇"),
        ]),
        h("div", { class: "stat" }, [
          h("div", { class: "stat__value" }, `${state.stats.today.correct}/${state.stats.today.attempts}`),
          h("div", { class: "stat__label" }, "今日正确/作答"),
        ]),
      ]),
    ]),
  ]);

  const entries = h("section", { class: "card" }, [
    h("div", { class: "card__header" }, [
      h("div", { class: "card__title" }, "入口"),
      h("div", { class: "muted" }, "手机端单手操作"),
    ]),
    h("div", { class: "card__body" }, [
      h("div", { class: "grid" }, [
        entryCard("🗂", "词汇短语", "卡片翻转 · 随机背诵 · 收藏", () => setNav("vocab")),
        entryCard("🗣", "场景口语", "显隐翻译 · 朗读 · 逐句跟读", () => setNav("speaking")),
        entryCard("📘", "语法学习", "高频句型/时态/口语技巧 · 小练习", () => setNav("grammar")),
        entryCard("📝", "测试与错题本", "中英互译测试 · 自动判分沉淀错题", () => setNav("quiz")),
        entryCard("⭐", "收藏夹", "把重点内容集中复习", () => setNav("favorites")),
        entryCard("＋", "新建", "录入你的常用词/短语/例句（含语音输入）", () => setNav("create")),
      ]),
    ]),
  ]);

  const tips = h("section", { class: "notice" }, [
    "建议用法：每天 5~10 分钟——",
    "词汇卡片点“认识/不熟”积累正确率；错题会自动进入错题本；词汇连续 3 次“认识”视为已掌握。",
  ]);

  return h("div", {}, [statsCard, entries, tips]);
}

function entryCard(icon, title, desc, onClick) {
  return h(
    "button",
    { class: "entry", type: "button", onclick: onClick },
    [
      h("div", { class: "entry__icon", "aria-hidden": "true" }, icon),
      h("div", { class: "entry__title" }, title),
      h("div", { class: "entry__desc" }, desc),
    ],
  );
}

function viewVocab() {
  const items = filteredVocab();
  ensureVocabOrder();
  const order = ui.vocab.order;
  const currentId = order[ui.vocab.index];
  const current = currentId ? getVocabById(currentId) : null;

  const categories = ["全部", ...Array.from(new Set(allVocab().map((x) => x.category)))];
  const toolbar = h("div", { class: "toolbar" }, [
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.vocab.category = e.target.value;
        ui.vocab.order = [];
        render();
      },
    }, categories.map((c) => h("option", { value: c, selected: c === ui.vocab.category }, c))),
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.vocab.kind = e.target.value;
        ui.vocab.order = [];
        render();
      },
    }, ["全部", "词汇", "短语"].map((k) => h("option", { value: k, selected: k === ui.vocab.kind }, k))),
    h(
      "button",
      {
        class: `tag ${ui.vocab.random ? "is-on" : ""}`,
        type: "button",
        onclick: () => {
          ui.vocab.random = !ui.vocab.random;
          ui.vocab.order = ui.vocab.random ? shuffle(items.map((x) => x.id)) : items.map((x) => x.id);
          ui.vocab.index = 0;
          render();
        },
      },
      ui.vocab.random ? "随机 ON" : "随机 OFF",
    ),
    h("div", { class: "tag" }, `${items.length ? ui.vocab.index + 1 : 0}/${items.length}`),
  ]);

  const card = current
    ? vocabFlipCard(current)
    : h("div", { class: "notice" }, "当前筛选没有内容。你可以在「新建」里添加。");

  const navRow = h("div", { class: "row", style: "margin-top:12px" }, [
    h("button", { class: "btn btn--ghost", type: "button", onclick: () => stepVocab(-1) }, "上一条"),
    h("button", { class: "btn btn--ghost", type: "button", onclick: () => stepVocab(1) }, "下一条"),
  ]);

  const judgeRow = current
    ? h("div", { class: "row", style: "margin-top:10px" }, [
        h("button", {
          class: "btn btn--good",
          type: "button",
          onclick: () => {
            recordAttempt({ correct: true, learned: true });
            updateMastery(current.id, true);
            toast("已记录：认识 ✅");
            stepVocab(1);
          },
        }, "认识"),
        h("button", {
          class: "btn btn--danger",
          type: "button",
          onclick: () => {
            recordAttempt({ correct: false, learned: true });
            updateMastery(current.id, false);
            addWrong({ type: "vocab", id: current.id, en: current.en, zh: current.zh });
            toast("已记录：不熟 ❌（已加入错题本）");
            stepVocab(1);
          },
        }, "不熟"),
      ])
    : null;

  const wrap = h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "词汇短语学习"),
        h("div", { class: "muted" }, "点击卡片翻转"),
      ]),
      h("div", { class: "card__body" }, [toolbar, h("div", { class: "spacer" }), card, navRow, judgeRow]),
    ]),
  ]);
  return wrap;
}

function stepVocab(delta) {
  const len = ui.vocab.order.length;
  if (!len) return;
  ui.vocab.index = (ui.vocab.index + delta + len) % len;
  render();
}

function vocabFlipCard(item) {
  const fav = isFavorited("vocab", item.id);
  const mastered = state.mastery[item.id]?.mastered;
  const streak = state.mastery[item.id]?.streak || 0;

  const flip = h("div", { class: "flip", tabindex: "0" }, [
    h("div", { class: "flip__inner" }, [
      h("div", { class: "flip__face flip__face--front" }, [
        h("div", {}, item.en),
      ]),
      h("div", { class: "flip__face flip__face--back" }, [
        h("div", { class: "kv" }, [
          h("div", { class: "kv__en" }, item.en),
          h("div", { class: "kv__meta" }, [
            item.ipa ? h("span", { class: "tag" }, item.ipa) : null,
            item.category ? h("span", { class: "tag" }, item.category) : null,
            mastered ? h("span", { class: "tag is-on" }, "已掌握") : h("span", { class: "tag" }, `连对 ${streak}/3`),
          ]),
          h("div", { class: "kv__zh" }, item.zh),
          item.collocation ? h("div", { class: "kv__ex" }, `搭配：${item.collocation}`) : null,
          item.exampleEn ? h("div", { class: "kv__ex" }, `例句：${item.exampleEn}`) : null,
          item.exampleZh ? h("div", { class: "kv__ex" }, item.exampleZh) : null,
          h("div", { class: "item__actions" }, [
            h("button", {
              class: "btn btn--ghost",
              type: "button",
              onclick: (e) => {
                e.stopPropagation();
                speakText(item.en);
              },
            }, "朗读"),
            h("button", {
              class: fav ? "btn" : "btn btn--ghost",
              type: "button",
              onclick: (e) => {
                e.stopPropagation();
                toggleFavorite("vocab", item.id);
              },
            }, fav ? "已收藏" : "收藏"),
          ]),
        ]),
      ]),
    ]),
  ]);

  const toggle = () => flip.classList.toggle("is-flipped");
  flip.addEventListener("click", toggle);
  flip.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") toggle();
  });
  return flip;
}

function viewSpeaking() {
  const scenes = ["全部", ...SPEAKING_SCENES];
  const toolbar = h("div", { class: "toolbar" }, [
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.speaking.scene = e.target.value;
        render();
      },
    }, scenes.map((s) => h("option", { value: s, selected: s === ui.speaking.scene }, s))),
    h("div", { class: "tag" }, `共 ${filteredSpeaking().length} 句`),
  ]);

  const list = h("div", { class: "list" }, filteredSpeaking().map((it) => speakingItem(it)));
  const wrap = h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "场景口语练习"),
        h("div", { class: "muted" }, "可隐藏中文，逐句跟读"),
      ]),
      h("div", { class: "card__body" }, [
        toolbar,
        h("div", { class: "divider" }),
        list.childNodes.length ? list : h("div", { class: "notice" }, "暂无内容。可在「新建」添加例句。"),
      ]),
    ]),
  ]);
  return wrap;
}

function filteredSpeaking() {
  const items = allSpeaking();
  if (ui.speaking.scene === "全部") return items;
  return items.filter((x) => x.scene === ui.speaking.scene);
}

function speakingItem(it) {
  const fav = isFavorited("speaking", it.id);
  const practiced = state.speakPractice[it.id]?.shadowCount || 0;
  const zh = h("div", { class: "item__zh", "data-zh": "1" }, it.zh);
  const toggleBtn = h("button", {
    class: "btn btn--ghost",
    type: "button",
    onclick: () => {
      const hidden = zh.style.display === "none";
      zh.style.display = hidden ? "" : "none";
      toggleBtn.textContent = hidden ? "隐藏翻译" : "显示翻译";
    },
  }, "隐藏翻译");

  return h("div", { class: "item" }, [
    h("div", { class: "item__top" }, [
      h("div", {}, [
        h("div", { class: "item__en" }, it.en),
        zh,
        h("div", { class: "muted", style: "margin-top:6px" }, `场景：${it.scene} · 跟读次数：${practiced}`),
      ]),
      h("button", {
        class: fav ? "btn" : "btn btn--ghost",
        type: "button",
        onclick: () => toggleFavorite("speaking", it.id),
      }, fav ? "★" : "☆"),
    ]),
    h("div", { class: "item__actions" }, [
      toggleBtn,
      h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(it.en) }, "朗读"),
      h("button", {
        class: "btn btn--good",
        type: "button",
        onclick: () => {
          state.speakPractice[it.id] = {
            shadowCount: practiced + 1,
            lastAt: Date.now(),
          };
          recordAttempt({ correct: null, learned: true });
          toast("已记录：跟读完成");
          render();
        },
      }, "跟读完成"),
    ]),
  ]);
}

function viewGrammar() {
  const categories = ["全部", ...GRAMMAR_CATEGORIES];
  const selected = ui.grammarCategory || "全部";

  const toolbar = h("div", { class: "toolbar" }, [
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.grammarCategory = e.target.value;
        render();
      },
    }, categories.map((c) => h("option", { value: c, selected: c === selected }, c))),
    h("div", { class: "tag" }, `共 ${filteredGrammar(selected).length} 条`),
  ]);

  const list = h("div", { class: "list" }, filteredGrammar(selected).map((l) => grammarLesson(l)));

  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "语法学习"),
        h("div", { class: "muted" }, "配合薪资场景例句+小练习"),
      ]),
      h("div", { class: "card__body" }, [
        toolbar,
        h("div", { class: "divider" }),
        list.childNodes.length ? list : h("div", { class: "notice" }, "暂无内容。"),
      ]),
    ]),
  ]);
}

function filteredGrammar(cat) {
  const items = allGrammar();
  if (cat === "全部") return items;
  return items.filter((x) => x.category === cat);
}

function grammarLesson(lesson) {
  const fav = isFavorited("grammar", lesson.id);
  const exNodes = (lesson.exercises || []).map((ex, i) => grammarExercise(lesson, ex, i));

  return h("div", { class: "item" }, [
    h("div", { class: "item__top" }, [
      h("div", {}, [
        h("div", { class: "item__en" }, lesson.title),
        h("div", { class: "muted", style: "margin-top:6px" }, `模块：${lesson.category}`),
      ]),
      h("button", {
        class: fav ? "btn" : "btn btn--ghost",
        type: "button",
        onclick: () => toggleFavorite("grammar", lesson.id),
      }, fav ? "★" : "☆"),
    ]),
    h("div", { class: "divider" }),
    h("div", { class: "muted", style: "white-space:pre-line" }, (lesson.points || []).map((p) => `• ${p}`).join("\n")),
    h("div", { class: "divider" }),
    h("div", { class: "muted", style: "white-space:pre-line" }, (lesson.examples || []).map((x) => `例：${x.en}\n${x.zh}`).join("\n\n")),
    exNodes.length ? h("div", { class: "divider" }) : null,
    ...exNodes,
  ]);
}

function grammarExercise(lesson, ex, index) {
  const input = h("input", { class: "input", placeholder: "输入你的答案…" });
  const result = h("div", { class: "muted", style: "margin-top:8px" }, "");
  const btn = h("button", {
    class: "btn btn--ghost",
    type: "button",
    onclick: () => {
      const a = normalizeText(ex.answer);
      const u = normalizeText(input.value);
      const ok = a === u;
      recordAttempt({ correct: ok, learned: true });
      if (!ok) addWrong({ type: "grammar", id: `${lesson.id}:${index}`, en: ex.prompt, zh: ex.answer });
      result.textContent = ok ? "✅ 正确" : `❌ 错误。参考答案：${ex.answer}`;
      result.style.color = ok ? "var(--good)" : "var(--bad)";
    },
  }, "判定");

  return h("div", {}, [
    h("div", { class: "muted" }, `练习：${ex.prompt}`),
    h("div", { class: "spacer" }),
    input,
    h("div", { class: "spacer" }),
    btn,
    result,
  ]);
}

function viewMoreMenu() {
  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "更多"),
        h("div", { class: "muted" }, "测试 / 错题 / 收藏 / 新建"),
      ]),
      h("div", { class: "card__body" }, [
        h("div", { class: "grid" }, [
          entryCard("📝", "测试", "中英互译 · 自动判分", () => setNav("quiz")),
          entryCard("📌", "错题本", "自动沉淀 · 反复练习", () => setNav("wrongbook")),
          entryCard("⭐", "收藏夹", "集中复习重点", () => setNav("favorites")),
          entryCard("＋", "新建", "录入你的内容", () => setNav("create")),
        ]),
      ]),
    ]),
  ]);
}

function viewQuiz() {
  const pools = ["词汇+短语", "仅词汇", "仅短语", "例句"];
  const directions = ["中→英", "英→中（选择题）"];

  const toolbar = h("div", { class: "toolbar" }, [
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.quiz.pool = e.target.value;
        ui.quiz.current = null;
        ui.quiz.lastResult = null;
        render();
      },
    }, pools.map((p) => h("option", { value: p, selected: p === ui.quiz.pool }, p))),
    h("select", {
      class: "select",
      onchange: (e) => {
        ui.quiz.direction = e.target.value;
        ui.quiz.current = null;
        ui.quiz.lastResult = null;
        render();
      },
    }, directions.map((d) => h("option", { value: d, selected: d === ui.quiz.direction }, d))),
    h("button", { class: "btn btn--ghost", type: "button", onclick: () => nextQuiz() }, "下一题"),
  ]);

  const q = ui.quiz.current || makeQuizQuestion();
  ui.quiz.current = q;

  const body = q ? quizQuestionNode(q) : h("div", { class: "notice" }, "题库为空。可在「新建」添加。");

  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "测试"),
        h("div", { class: "muted" }, "自动判分，错题入错题本"),
      ]),
      h("div", { class: "card__body" }, [
        toolbar,
        h("div", { class: "divider" }),
        body,
      ]),
    ]),
  ]);
}

function quizPoolItems() {
  const pool = ui.quiz.pool;
  if (pool === "例句") return allSpeaking().map((x) => ({ type: "speaking", id: x.id, en: x.en, zh: x.zh }));
  const vocab = allVocab();
  const pick = vocab.filter((x) => {
    if (pool === "仅词汇") return x.kind === "word";
    if (pool === "仅短语") return x.kind === "phrase";
    return true;
  });
  return pick.map((x) => ({ type: "vocab", id: x.id, en: x.en, zh: x.zh }));
}

function makeQuizQuestion() {
  const items = quizPoolItems();
  if (!items.length) return null;
  const q = items[Math.floor(Math.random() * items.length)];
  if (ui.quiz.direction.startsWith("英→中")) {
    // 选择题：生成 4 个中文选项
    const options = shuffle(items.map((x) => x.zh)).filter(Boolean);
    const uniq = [];
    for (const z of options) {
      if (!uniq.includes(z)) uniq.push(z);
      if (uniq.length >= 6) break;
    }
    const distractors = uniq.filter((z) => z !== q.zh).slice(0, 3);
    const choices = shuffle([q.zh, ...distractors]).slice(0, 4);
    return { ...q, mode: "mc", choices };
  }
  return { ...q, mode: "input" };
}

function nextQuiz() {
  ui.quiz.current = makeQuizQuestion();
  ui.quiz.lastResult = null;
  render();
}

function quizQuestionNode(q) {
  const prompt = ui.quiz.direction.startsWith("英→中") ? q.en : q.zh;
  const title = h("div", { class: "item__en" }, prompt);
  const hint = h("div", { class: "muted", style: "margin-top:6px" }, `题型：${ui.quiz.direction} · 来源：${q.type === "vocab" ? "词汇/短语" : "例句"}`);

  if (q.mode === "mc") {
    const result = h("div", { class: "muted", style: "margin-top:10px" }, "");
    const nodes = q.choices.map((c) =>
      h("button", {
        class: "btn btn--ghost",
        type: "button",
        style: "width:100%; text-align:left",
        onclick: () => {
          const ok = c === q.zh;
          recordAttempt({ correct: ok, learned: true });
          if (!ok) addWrong({ type: q.type, id: q.id, en: q.en, zh: q.zh });
          result.textContent = ok ? "✅ 正确" : `❌ 错误。正确答案：${q.zh}`;
          result.style.color = ok ? "var(--good)" : "var(--bad)";
        },
      }, c),
    );
    return h("div", { class: "item" }, [
      title,
      hint,
      h("div", { class: "item__actions" }, [h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(q.en) }, "朗读英文")]),
      h("div", { class: "spacer" }),
      ...nodes,
      result,
    ]);
  }

  const input = h("input", { class: "input", placeholder: "输入英文答案…" });
  const result = h("div", { class: "muted", style: "margin-top:10px" }, "");
  const submit = h("button", {
    class: "btn",
    type: "button",
    onclick: () => {
      const ok = normalizeText(input.value) === normalizeText(q.en);
      recordAttempt({ correct: ok, learned: true });
      if (!ok) addWrong({ type: q.type, id: q.id, en: q.en, zh: q.zh });
      result.textContent = ok ? "✅ 正确" : `❌ 错误。参考答案：${q.en}`;
      result.style.color = ok ? "var(--good)" : "var(--bad)";
    },
  }, "提交判分");

  return h("div", { class: "item" }, [
    title,
    hint,
    h("div", { class: "item__actions" }, [
      h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(q.en) }, "朗读英文"),
      h("button", {
        class: "btn btn--ghost",
        type: "button",
        onclick: () => {
          input.value = q.en;
        },
      }, "填入答案"),
    ]),
    h("div", { class: "spacer" }),
    input,
    h("div", { class: "spacer" }),
    submit,
    result,
  ]);
}

function viewWrongbook() {
  const entries = Object.values(state.wrongbook || {}).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  const clearBtn = h("button", {
    class: "btn btn--danger",
    type: "button",
    onclick: () => {
      state.wrongbook = {};
      saveState(state);
      toast("已清空错题本");
      render();
    },
  }, "清空错题本");

  const list = entries.length
    ? h("div", { class: "list" }, entries.map((e) => wrongItem(e)))
    : h("div", { class: "notice" }, "还没有错题。去做几道测试或点“不熟”吧。");

  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "错题本"),
        clearBtn,
      ]),
      h("div", { class: "card__body" }, [list]),
    ]),
  ]);
}

function wrongItem(e) {
  return h("div", { class: "item" }, [
    h("div", { class: "item__top" }, [
      h("div", {}, [
        h("div", { class: "item__en" }, e.en),
        h("div", { class: "item__zh" }, e.zh),
        h("div", { class: "muted", style: "margin-top:6px" }, `错误次数：${e.count}`),
      ]),
      h("button", {
        class: "btn btn--ghost",
        type: "button",
        onclick: () => {
          delete state.wrongbook[e.key];
          saveState(state);
          render();
        },
      }, "移除"),
    ]),
    h("div", { class: "item__actions" }, [
      h("button", {
        class: "btn",
        type: "button",
        onclick: () => {
          // 用当前错题生成一题：中→英
          ui.quiz.pool = e.type === "speaking" ? "例句" : "词汇+短语";
          ui.quiz.direction = "中→英";
          ui.quiz.current = { type: e.type, id: e.id, en: e.en, zh: e.zh, mode: "input" };
          setNav("quiz");
        },
      }, "针对练习"),
      h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(e.en) }, "朗读英文"),
    ]),
  ]);
}

function viewFavorites() {
  const tabs = [
    { key: "vocab", label: "词汇/短语" },
    { key: "speaking", label: "例句" },
    { key: "grammar", label: "语法" },
  ];
  ui.favTab = ui.favTab || "vocab";
  const tabbar = h("div", { class: "toolbar" }, tabs.map((t) =>
    h("button", {
      class: `tag ${ui.favTab === t.key ? "is-on" : ""}`,
      type: "button",
      onclick: () => {
        ui.favTab = t.key;
        render();
      },
    }, t.label),
  ));

  const list = renderFavoriteList(ui.favTab);

  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "收藏夹"),
        h("div", { class: "muted" }, "集中复习重点内容"),
      ]),
      h("div", { class: "card__body" }, [
        tabbar,
        h("div", { class: "divider" }),
        list,
      ]),
    ]),
  ]);
}

function renderFavoriteList(type) {
  const ids = state.favorites[type] || [];
  if (!ids.length) return h("div", { class: "notice" }, "这里还没有收藏。");

  if (type === "vocab") {
    const items = ids.map(getVocabById).filter(Boolean);
    return h("div", { class: "list" }, items.map((x) =>
      h("div", { class: "item" }, [
        h("div", { class: "item__top" }, [
          h("div", {}, [
            h("div", { class: "item__en" }, x.en),
            h("div", { class: "item__zh" }, x.zh),
          ]),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => toggleFavorite("vocab", x.id) }, "取消"),
        ]),
        h("div", { class: "item__actions" }, [
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(x.en) }, "朗读"),
        ]),
      ]),
    ));
  }
  if (type === "speaking") {
    const items = ids.map(getSpeakingById).filter(Boolean);
    return h("div", { class: "list" }, items.map((x) =>
      h("div", { class: "item" }, [
        h("div", { class: "item__top" }, [
          h("div", {}, [
            h("div", { class: "item__en" }, x.en),
            h("div", { class: "item__zh" }, x.zh),
          ]),
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => toggleFavorite("speaking", x.id) }, "取消"),
        ]),
        h("div", { class: "item__actions" }, [
          h("button", { class: "btn btn--ghost", type: "button", onclick: () => speakText(x.en) }, "朗读"),
        ]),
      ]),
    ));
  }
  const items = ids.map(getGrammarById).filter(Boolean);
  return h("div", { class: "list" }, items.map((x) =>
    h("div", { class: "item" }, [
      h("div", { class: "item__top" }, [
        h("div", {}, [
          h("div", { class: "item__en" }, x.title),
          h("div", { class: "muted", style: "margin-top:6px" }, `模块：${x.category}`),
        ]),
        h("button", { class: "btn btn--ghost", type: "button", onclick: () => toggleFavorite("grammar", x.id) }, "取消"),
      ]),
    ]),
  ));
}

function viewCreate() {
  const typeSel = h("select", { class: "select" }, [
    h("option", { value: "word" }, "单词（词汇）"),
    h("option", { value: "phrase" }, "短语"),
    h("option", { value: "sentence" }, "例句（口语）"),
  ]);
  const sceneSel = h("select", { class: "select", style: "display:none" }, [
    ...SPEAKING_SCENES.map((s) => h("option", { value: s }, s)),
  ]);

  const en = h("input", { class: "input", placeholder: "英文（必填）" });
  const zh = h("input", { class: "input", placeholder: "中文释义/翻译（必填）" });
  const ipa = h("input", { class: "input", placeholder: "音标（可选）" });
  const cat = h("input", { class: "input", placeholder: "分类（如：名词/动词/常用短语…）" });
  const coll = h("input", { class: "input", placeholder: "搭配/备注（可选）" });
  const exEn = h("input", { class: "input", placeholder: "例句英文（可选）" });
  const exZh = h("input", { class: "input", placeholder: "例句中文（可选）" });

  const speechBtn = h("button", {
    class: "btn btn--ghost",
    type: "button",
    onclick: () => startSpeechRecognition({ onResult: (t) => (en.value = t) }),
  }, "语音输入英文");

  const saveBtn = h("button", {
    class: "btn",
    type: "button",
    onclick: () => {
      const t = typeSel.value;
      const enV = en.value.trim();
      const zhV = zh.value.trim();
      if (!enV || !zhV) {
        toast("请先填写英文与中文（必填）");
        return;
      }
      const id = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      if (t === "sentence") {
        const scene = sceneSel.value || "日常沟通";
        state.custom.speaking.unshift({ id, scene, en: enV, zh: zhV });
      } else {
        state.custom.vocab.unshift({
          id,
          kind: t === "word" ? "word" : "phrase",
          category: (cat.value || (t === "word" ? "自定义词汇" : "自定义短语")).trim(),
          en: enV,
          ipa: ipa.value.trim(),
          zh: zhV,
          collocation: coll.value.trim(),
          exampleEn: exEn.value.trim(),
          exampleZh: exZh.value.trim(),
        });
      }
      saveState(state);
      toast("已保存到本地");
      // 清空
      for (const x of [en, zh, ipa, coll, exEn, exZh]) x.value = "";
      render();
    },
  }, "保存");

  typeSel.addEventListener("change", () => {
    const t = typeSel.value;
    const isSentence = t === "sentence";
    sceneSel.style.display = isSentence ? "" : "none";
    ipa.style.display = isSentence ? "none" : "";
    coll.style.display = isSentence ? "none" : "";
    exEn.style.display = isSentence ? "none" : "";
    exZh.style.display = isSentence ? "none" : "";
    cat.style.display = isSentence ? "none" : "";
  });

  return h("div", {}, [
    h("section", { class: "card" }, [
      h("div", { class: "card__header" }, [
        h("div", { class: "card__title" }, "新建内容"),
        h("div", { class: "muted" }, "自动写入对应模块（本地保存）"),
      ]),
      h("div", { class: "card__body" }, [
        h("div", { class: "toolbar" }, [typeSel, sceneSel]),
        h("div", { class: "divider" }),
        h("div", { class: "toolbar" }, [speechBtn]),
        h("div", { class: "spacer" }),
        en,
        h("div", { class: "spacer" }),
        zh,
        h("div", { class: "spacer" }),
        cat,
        h("div", { class: "spacer" }),
        ipa,
        h("div", { class: "spacer" }),
        coll,
        h("div", { class: "spacer" }),
        exEn,
        h("div", { class: "spacer" }),
        exZh,
        h("div", { class: "divider" }),
        saveBtn,
        h("div", { class: "spacer" }),
        h("div", { class: "notice" }, "提示：语音输入依赖浏览器权限与兼容性。若不可用，可手动输入。"),
      ]),
    ]),
  ]);
}

// 设置与数据：导出/导入/清空
$btnReset.addEventListener("click", () => $settingsDialog.showModal());
$btnClearData.addEventListener("click", () => {
  resetState();
  state = loadState();
  toast("已清空全部数据");
  $settingsDialog.close();
  render();
});
$btnExport.addEventListener("click", () => {
  const content = exportState(state);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `payroll-english-data.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});
$importFile.addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const text = await f.text();
    state = importState(text);
    toast("导入成功");
    $settingsDialog.close();
    render();
  } catch (err) {
    toast(`导入失败：${err?.message || "未知错误"}`);
  } finally {
    $importFile.value = "";
  }
});

// 底部导航
for (const btn of document.querySelectorAll(".tabbar__item")) {
  btn.addEventListener("click", () => {
    const nav = btn.getAttribute("data-nav");
    if (nav) setNav(nav);
  });
}

// 初始渲染
render();
