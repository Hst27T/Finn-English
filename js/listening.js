/* =========================================================================
   FINN — NGHE CHÉP THỰC CHIẾN (TOEIC, mở rộng được cho VSTEP)
   - Danh mục đề tải nhẹ (view listening_test_catalog), segments chỉ tải khi chọn Test + Part.
   - Chế độ 1: từng câu/đoạn — Bước 1 chọn đáp án → Bước 2 nghe chép từ khóa → +5 XP, mở câu kế.
   - Chế độ 2: làm trọn 1 Part, chấm điểm riêng, xem lại và luyện nghe chép từng câu/đoạn.
   - Quản lý đề Nghe (giảng viên): bật/tắt is_published theo Test hoặc theo Part.
   Chạy an toàn khi bảng listening_segments chưa tồn tại (hiện thông báo thân thiện).
   Thử giao diện bằng dữ liệu giả: gán window.FINN_LISTENING_MOCK = [segment, ...] trước khi mở tab.
   ========================================================================= */

const LS_TABLE = "listening_segments";
const LS_CATALOG_VIEW = "listening_test_catalog";
const LS_PROGRESS_TABLE = "listening_progress";
const LS_LOCAL_PROGRESS_KEY = "finn_listening_progress_v1";
const LS_LOCAL_PART_KEY = "finn_listening_part_scores_v1";
const LS_SEEK_SECONDS = 3;
// Bộ đề đặc biệt cho khu "Luyện tập theo từng Part" (nạp từ thư mục LUYEN_TAP_TUNG_PART\Part 1..4)
const LS_PRACTICE_SET = "Luyện tập theo Part";
const LS_RATES = [0.75, 1.0, 1.25];
const LS_PART_INFO = {
  1: { name: "Mô tả tranh", unit: "câu", questions: 6 },
  2: { name: "Hỏi – Đáp", unit: "câu", questions: 25 },
  3: { name: "Hội thoại", unit: "đoạn", questions: 39 },
  4: { name: "Bài nói ngắn", unit: "đoạn", questions: 30 }
};

const ls = {
  status: "idle",        // idle | loading | ready | missing | error
  statusMsg: "",
  catalog: [],           // [{ key, test_set, test_id, parts: { 1: {segments, published, questions} } }]
  catalogProgram: null,
  filterSet: "ALL",
  selTestKey: null,
  selPart: null,
  screen: "catalog",     // catalog | test | segment | part
  mode: null,            // segment | part
  segments: [],
  segLoading: false,
  idx: 0,
  work: {},              // segId -> trạng thái làm bài
  progress: {},          // segId -> { completed, c, t, k, p }
  partResult: null,      // { correct, total, at }
  reviewWrongOnly: false,
  rate: 1.0,
  loop: false,           // Lặp lại liên tục khi luyện nhại
  noExtraCols: false     // DB chưa chạy migration 20261208 (chưa có vocab_notes / transcript_vi)
};

let lsAudio = null;
let lsAudioSegId = null;

/* ==================== TIỆN ÍCH ==================== */
function lsProgramKey() {
  return String(typeof currentProgram !== "undefined" ? currentProgram : "TOEIC").toLowerCase();
}
function lsTestKey(set, id) { return `${set}|||${id}`; }
function lsEsc(v) { return escapeHtml(v == null ? "" : String(v)); }
function lsAttr(v) { return lsEsc(v).replace(/'/g, "&#39;"); }
function lsNatural(a, b) { return String(a).localeCompare(String(b), "vi", { numeric: true, sensitivity: "base" }); }
function lsUserKey() { return (typeof currentUser !== "undefined" && currentUser?.id) || "guest"; }
function lsIsMock() { return Array.isArray(window.FINN_LISTENING_MOCK); }

function lsIsMissingTableError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || err.details || "").toLowerCase();
  return ["42P01", "PGRST205", "PGRST204", "PGRST200"].includes(code)
    || msg.includes("does not exist")
    || msg.includes("could not find the table")
    || msg.includes("schema cache");
}

function lsFormatTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function lsQuestionLabel(seg) {
  const q = String(seg.question_numbers || "").replace(/\s*-\s*/, "–");
  return q ? `Câu ${q}` : `${LS_PART_INFO[seg.part]?.unit === "đoạn" ? "Đoạn" : "Câu"} ${seg.segment_index}`;
}

function lsNormalizeSegment(row) {
  let questions = row.questions;
  if (typeof questions === "string") {
    try { questions = JSON.parse(questions); } catch (e) { questions = []; }
  }
  if (!Array.isArray(questions)) questions = [];
  questions = questions.map((q, i) => ({
    number: q.number ?? q.no ?? i + 1,
    question: q.question || q.text || "",
    options: (q.options && typeof q.options === "object") ? q.options : null,
    answer: String(q.answer || "").trim().toUpperCase().charAt(0),
    explanation: q.explanation || ""
  })).filter(q => q.answer);
  return {
    id: String(row.id ?? `${row.test_set}-${row.test_id}-${row.part}-${row.segment_index}`),
    program: row.program || "toeic",
    test_set: row.test_set || "",
    test_id: row.test_id || "",
    part: Number(row.part) || 1,
    segment_index: Number(row.segment_index) || 0,
    question_numbers: row.question_numbers || "",
    audio_url: row.audio_url || "",
    image_url: row.image_url || "",
    questions,
    dictation_text: row.dictation_text || "",
    transcript_vi: row.transcript_vi || "",
    vocab_notes: lsNormalizeNotes(row.vocab_notes),
    is_published: row.is_published !== false
  };
}

function lsNormalizeNotes(v) {
  let list = v;
  if (typeof list === "string") {
    try { list = JSON.parse(list); } catch (e) { list = []; }
  }
  if (!Array.isArray(list)) return [];
  return list.map(n => (n && typeof n === "object") ? {
    term: String(n.term || n.word || "").trim(),
    ipa: String(n.ipa || n.phonetic || "").trim(),
    pos: String(n.pos || n.type || "").trim(),
    meaning: String(n.meaning_vi || n.meaning || "").trim(),
    tip: String(n.tip || n.listening_tip || "").trim()
  } : null).filter(n => n && n.term);
}

function lsOptionLetters(seg, q) {
  if (q.options) {
    const keys = Object.keys(q.options).map(k => k.toUpperCase()).filter(k => /^[A-D]$/.test(k)).sort();
    if (keys.length >= 2) return keys;
  }
  return seg.part === 2 ? ["A", "B", "C"] : ["A", "B", "C", "D"];
}

// Tách dictation_text thành đoạn chữ + ô trống. "[...]" không có đáp án -> hiển thị "…"
function lsParseDictation(text) {
  const parts = [];
  const re = /\[([^\[\]]+)\]/g;
  let last = 0;
  let m;
  let blank = 0;
  const src = String(text || "");
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ type: "text", value: src.slice(last, m.index) });
    const inner = m[1].trim();
    if (!inner || /^[.…\s_]+$/.test(inner)) parts.push({ type: "text", value: "…" });
    else parts.push({ type: "blank", answer: inner, i: blank++ });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push({ type: "text", value: src.slice(last) });
  return { parts, blanks: blank };
}

// Tô nhẹ phần khung của transcript: dòng lời dẫn (Number 7… / Questions 32 through 34…), nhãn người nói, nhãn A–D
const LS_LEAD_LINE_RE = /^(?:Number\s+\w+\b|Questions?\s+\d+\s+(?:through|to|and)\s+\d+|\d{1,3}\.\s+Look at the picture).*$/i;
const LS_SPEAKER_RE = /^((?:Wo)?[Mm]an(?:\s*\d)?|Speaker(?:\s*\d)?|Narrator|[MW]\d?)\s*:/;
const LS_OPT_RE = /^(\([A-D]\)|[A-D]\.)(?=\s)/;
function lsTextPartHtml(value, atLineStart) {
  return String(value).split("\n").map((line, i) => {
    if (i === 0 && !atLineStart) return lsEsc(line);
    if (LS_LEAD_LINE_RE.test(line)) return `<span class="ls-lead">${lsEsc(line)}</span>`;
    let m = line.match(LS_SPEAKER_RE);
    if (m) return `<b class="ls-spk">${lsEsc(m[0])}</b>${lsEsc(line.slice(m[0].length))}`;
    m = line.match(LS_OPT_RE);
    if (m) return `<b class="ls-opt">${lsEsc(m[0])}</b>${lsEsc(line.slice(m[0].length))}`;
    return lsEsc(line);
  }).join("\n");
}
// Duyệt các phần của transcript, biết phần chữ nào bắt đầu ở đầu dòng
function lsMapParts(parts, fn) {
  let atStart = true;
  return parts.map(pt => {
    const html = fn(pt, atStart);
    const v = pt.type === "text" ? pt.value : pt.answer;
    atStart = /\n\s*$/.test(v);
    return html;
  }).join("");
}

function lsNormWords(s) {
  return (typeof _normalizeDictationTokens === "function"
    ? _normalizeDictationTokens(s)
    : String(s || "").toLowerCase().replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter(Boolean)).join(" ");
}

/* ==================== TIẾN ĐỘ (localStorage + Supabase) ==================== */
function lsReadLocal(key) {
  try { return JSON.parse(localStorage.getItem(`${key}_${lsUserKey()}`) || "{}") || {}; } catch (e) { return {}; }
}
function lsWriteLocal(key, obj) {
  try { localStorage.setItem(`${key}_${lsUserKey()}`, JSON.stringify(obj)); } catch (e) {}
}

async function lsLoadProgress(segments) {
  ls.progress = lsReadLocal(LS_LOCAL_PROGRESS_KEY);
  if (lsIsMock() || !supabaseClient || !currentUser || !segments.length) return;
  try {
    const ids = segments.map(s => s.id);
    const { data, error } = await supabaseClient.from(LS_PROGRESS_TABLE)
      .select("segment_id,step1_correct,step1_total,dictation_done,completed_at")
      .in("segment_id", ids);
    if (error) throw error;
    (data || []).forEach(r => {
      const seg = segments.find(s => s.id === r.segment_id);
      if (!seg || !r.completed_at) return;
      ls.progress[r.segment_id] = {
        completed: true, c: r.step1_correct, t: r.step1_total,
        k: lsTestKey(seg.test_set, seg.test_id), p: seg.part
      };
    });
    lsWriteLocal(LS_LOCAL_PROGRESS_KEY, ls.progress);
  } catch (err) {
    if (!lsIsMissingTableError(err)) console.warn("listening_progress:", err);
  }
}

function lsIsDone(segId) { return Boolean(ls.progress[segId]?.completed); }

async function lsCompleteSegment(seg, correct, total, opts = {}) {
  const already = lsIsDone(seg.id) || opts.noXp;
  ls.progress[seg.id] = {
    completed: true, c: correct, t: total,
    k: lsTestKey(seg.test_set, seg.test_id), p: seg.part
  };
  lsWriteLocal(LS_LOCAL_PROGRESS_KEY, ls.progress);
  if (already) return false;

  const xp = (typeof XP_RULES !== "undefined" && XP_RULES.listening_dictation) || 5;
  if (!currentUser) {
    showToast("Đã hoàn thành! Đăng nhập để lưu tiến độ và nhận XP.", "gold");
    return false;
  }
  const topic = `Nghe • ${seg.test_set} ${seg.test_id} • Part ${seg.part}`;
  awardXPAndLog(xp, "listening_dictation", topic, correct, total);
  if (supabaseClient && !lsIsMock()) {
    supabaseClient.from(LS_PROGRESS_TABLE).upsert({
      user_id: currentUser.id,
      segment_id: seg.id,
      step1_correct: correct,
      step1_total: total,
      dictation_done: true,
      completed_at: new Date().toISOString()
    }, { onConflict: "user_id,segment_id" }).then(({ error }) => {
      if (error && !lsIsMissingTableError(error)) console.warn("listening_progress upsert:", error);
    });
  }
  return true;
}

/* ==================== DANH MỤC ĐỀ ==================== */
function lsCatalogFromRows(rows) {
  const map = new Map();
  rows.forEach(r => {
    const key = lsTestKey(r.test_set, r.test_id);
    if (!map.has(key)) map.set(key, { key, test_set: r.test_set, test_id: r.test_id, parts: {} });
    const t = map.get(key);
    const p = t.parts[r.part] || (t.parts[r.part] = { segments: 0, published: 0, questions: 0 });
    if (r.segment_count != null) {
      p.segments += Number(r.segment_count) || 0;
      p.published += Number(r.published_count) || 0;
      p.questions += Number(r.question_count) || 0;
    } else {
      p.segments += 1;
      if (r.is_published !== false) p.published += 1;
      let qs = r.questions;
      if (typeof qs === "string") { try { qs = JSON.parse(qs); } catch (e) { qs = []; } }
      p.questions += Array.isArray(qs) ? qs.length : 0;
    }
  });
  return [...map.values()].sort((a, b) => lsNatural(a.test_set, b.test_set) || lsNatural(a.test_id, b.test_id));
}

async function lsFetchCatalog() {
  const prog = lsProgramKey();
  if (lsIsMock()) {
    const staff = typeof isTeacherUser === "function" && isTeacherUser();
    return lsCatalogFromRows(window.FINN_LISTENING_MOCK.filter(r =>
      (r.program || "toeic") === prog && (staff || r.is_published !== false)));
  }
  if (!supabaseClient) {
    const e = new Error("offline");
    e.friendly = "Không kết nối được máy chủ dữ liệu. Kiểm tra mạng và thử lại.";
    throw e;
  }
  const { data, error } = await supabaseClient.from(LS_CATALOG_VIEW)
    .select("test_set,test_id,part,segment_count,published_count,question_count")
    .eq("program", prog);
  if (!error) return lsCatalogFromRows(data || []);
  if (!lsIsMissingTableError(error)) throw error;
  // Chưa có view -> đọc trực tiếp cột nhẹ của bảng (nếu bảng cũng chưa có sẽ ném lỗi "missing")
  const rows = await fetchAllTableRows(() => supabaseClient.from(LS_TABLE)
    .select("id,test_set,test_id,part,is_published").eq("program", prog));
  return lsCatalogFromRows(rows);
}

async function lsEnsureCatalog(force = false) {
  const prog = lsProgramKey();
  if (!force && ls.catalogProgram === prog && (ls.status === "ready" || ls.status === "loading")) return;
  ls.status = "loading";
  ls.catalogProgram = prog;
  lsRender();
  try {
    ls.catalog = await lsFetchCatalog();
    ls.status = "ready";
  } catch (err) {
    if (lsIsMissingTableError(err)) {
      ls.status = "missing";
    } else {
      console.error("Listening catalog error:", err);
      ls.status = "error";
      ls.statusMsg = err.friendly || "Không tải được danh sách đề nghe. Vui lòng thử lại sau.";
    }
  }
  ls.progress = lsReadLocal(LS_LOCAL_PROGRESS_KEY);
  lsRender();
}

async function lsFetchSegments(test, part) {
  const prog = lsProgramKey();
  if (lsIsMock()) {
    const staff = typeof isTeacherUser === "function" && isTeacherUser();
    return window.FINN_LISTENING_MOCK
      .filter(r => (r.program || "toeic") === prog && r.test_set === test.test_set && r.test_id === test.test_id
        && Number(r.part) === Number(part) && (staff || r.is_published !== false))
      .map(lsNormalizeSegment)
      .sort((a, b) => a.segment_index - b.segment_index);
  }
  const base = "id,program,test_set,test_id,part,segment_index,question_numbers,audio_url,image_url,questions,dictation_text,is_published";
  const run = cols => supabaseClient.from(LS_TABLE).select(cols)
    .eq("program", prog).eq("test_set", test.test_set).eq("test_id", test.test_id).eq("part", part)
    .order("segment_index", { ascending: true });
  let { data, error } = await run(ls.noExtraCols ? base : `${base},transcript_vi,vocab_notes`);
  // Chưa chạy migration 20261208: đọc lại không kèm cột dịch / giải thích
  if (error && !ls.noExtraCols && /transcript_vi|vocab_notes|42703|column/i.test(`${error.code} ${error.message}`)) {
    ls.noExtraCols = true;
    ({ data, error } = await run(base));
  }
  if (error) throw error;
  return (data || []).map(lsNormalizeSegment);
}

/* ==================== QUYỀN TRUY CẬP ==================== */
// Chỉ học viên đã duyệt (status = 'approved') và giảng viên/admin được luyện đề Nghe
function lsAccessState() {
  if (typeof isTeacherUser === "function" && isTeacherUser()) return "ok";
  if (typeof currentUser === "undefined" || !currentUser) return "guest";
  if (typeof isStudentRevoked === "function" && isStudentRevoked()) return "revoked";
  return (typeof hasFullAccess === "function" && hasFullAccess()) ? "ok" : "pending";
}

function lsLockedHtml(state) {
  if (state === "guest") {
    return lsNoticeHtml("🔒", "Đăng nhập để luyện Nghe chép thực chiến",
      "Kho đề Nghe ETS dành cho học viên đã được Giảng viên duyệt lớp. Đăng nhập hoặc đăng ký bằng đúng mã lớp để mở khóa.",
      `<div class="ls-actions mt-4 justify-center">
        <button type="button" class="ls-btn ls-btn-gold" onclick="openAuthModal('login')">Đăng nhập</button>
        <button type="button" class="ls-btn ls-btn-ghost" onclick="openAuthModal('signup')">Đăng ký</button>
      </div>`);
  }
  if (state === "revoked") {
    return lsNoticeHtml("⛔", "Tư cách học viên đang tạm dừng",
      "Bạn chưa thể luyện đề Nghe. Vui lòng liên hệ Giảng viên để được khôi phục.");
  }
  return lsNoticeHtml("⏳", "Tài khoản đang chờ Giảng viên duyệt",
    "Kho đề Nghe sẽ mở ngay khi tài khoản của bạn được duyệt lớp. Trong lúc chờ, bạn có thể học thử phần Từ vựng và Bài 1, Bài 2 của Lý thuyết + Bài tập.");
}

let lsLastAccess = null;
function lsOnAuthChange() {
  const state = lsAccessState();
  if (state === lsLastAccess) return;
  lsLastAccess = state;
  if (state !== "ok") {
    pauseListeningAudio();
    ls.screen = "catalog";
  }
  ls.catalogProgram = null; // tải lại danh mục theo quyền mới (giảng viên thấy cả đề chưa công khai)
  ls.status = "idle";
  const view = document.getElementById("listening-view");
  if (view && !view.classList.contains("hidden")) renderListeningView();
}

// Gọi lại sau mỗi lần cập nhật trạng thái đăng nhập / hồ sơ
if (typeof renderAuthAndHero === "function") {
  const _lsOrigRenderAuthAndHero = renderAuthAndHero;
  renderAuthAndHero = function (...args) {
    const res = _lsOrigRenderAuthAndHero.apply(this, args);
    try { lsOnAuthChange(); } catch (e) { console.warn(e); }
    return res;
  };
}

/* ==================== ĐIỂM VÀO TỪ TAB "NGHE" ==================== */
function renderListeningView() {
  const view = document.getElementById("listening-view");
  if (view) view.dataset.program = lsProgramKey().toUpperCase();
  lsLastAccess = lsAccessState();
  if (lsLastAccess !== "ok") {
    pauseListeningAudio();
    const box = document.getElementById("listening-content");
    if (box) box.innerHTML = lsLockedHtml(lsLastAccess);
    return;
  }
  if (ls.catalogProgram !== lsProgramKey()) {
    ls.screen = "catalog";
    lsEnsureCatalog(true);
    return;
  }
  if (ls.status === "idle" || ls.status === "error") { lsEnsureCatalog(true); return; }
  lsRender();
}

function lsRender() {
  const box = document.getElementById("listening-content");
  if (!box) return;
  if (lsAccessState() !== "ok") { box.innerHTML = lsLockedHtml(lsAccessState()); return; }
  if (ls.screen === "segment") box.innerHTML = lsSegmentScreenHtml();
  else if (ls.screen === "part") box.innerHTML = lsPartScreenHtml();
  else if (ls.screen === "test") box.innerHTML = lsTestScreenHtml();
  else box.innerHTML = lsCatalogHtml();
  lsSyncPlayerUi();
}

/* ==================== MÀN 1: DANH MỤC ==================== */
function lsNoticeHtml(icon, title, desc, action = "") {
  return `
    <div class="ls-notice royal-card">
      <div class="ls-notice-icon">${icon}</div>
      <h3 class="font-display text-base sm:text-lg font-extrabold text-cream-50">${title}</h3>
      <p class="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">${desc}</p>
      ${action}
    </div>`;
}

function lsCatalogHtml() {
  if (ls.status === "loading" || ls.status === "idle") {
    return `<div class="ls-grid">${[0, 1, 2].map(() => `<div class="ls-skeleton royal-card"></div>`).join("")}</div>`;
  }
  const staff = typeof isTeacherUser === "function" && isTeacherUser();
  if (ls.status === "missing") {
    return lsNoticeHtml("🎧", "Kho đề Nghe đang được cập nhật",
      staff
        ? "Chưa có bảng dữ liệu đề Nghe trên Supabase. Hãy chạy file SQL <b>supabase/migrations/20261206_listening_segments_progress.sql</b>, sau đó nạp đề bằng script <b>publish_listening_set.py</b>."
        : "Các bộ đề luyện nghe ETS sẽ sớm được mở. Trong lúc chờ, bạn tiếp tục ôn Từ vựng và Bài tập nhé!");
  }
  if (ls.status === "error") {
    return lsNoticeHtml("⚠️", "Chưa tải được đề Nghe", lsEsc(ls.statusMsg),
      `<button type="button" onclick="lsEnsureCatalog(true)" class="ls-btn ls-btn-gold mt-4">Thử lại</button>`);
  }
  if (!ls.catalog.length) {
    return lsNoticeHtml("📭", "Chưa có đề nào được mở",
      staff
        ? "Kho đề chưa có dữ liệu. Nạp đề bằng script publish_listening_set.py rồi bật công khai trong Bảng điều khiển Giảng viên → Quản lý đề Nghe."
        : "Giảng viên sẽ lần lượt mở từng đề luyện nghe. Bạn quay lại sau nhé!");
  }

  const practice = ls.catalog.filter(lsIsPractice);
  const regular = ls.catalog.filter(t => !lsIsPractice(t));
  const sets = [...new Set(regular.map(t => t.test_set))].sort(lsNatural);
  if (ls.filterSet !== "ALL" && !sets.includes(ls.filterSet)) ls.filterSet = "ALL";
  const tests = regular.filter(t => ls.filterSet === "ALL" || t.test_set === ls.filterSet);

  const chips = ["ALL", ...sets].map(s => `
    <button type="button" class="ls-chip" aria-pressed="${ls.filterSet === s}" onclick="lsSetFilter('${lsAttr(s)}')">${s === "ALL" ? "Tất cả bộ đề" : lsEsc(s)}</button>`).join("");

  const cards = tests.map(t => {
    const done = lsCountDone(t.key);
    const total = Object.values(t.parts).reduce((a, p) => a + (staff ? p.segments : p.published || p.segments), 0);
    const pct = total ? Math.round((done / total) * 100) : 0;
    const unpublished = staff && Object.values(t.parts).some(p => p.published < p.segments);
    const partPills = [1, 2, 3, 4].map(p => t.parts[p]
      ? `<span class="ls-mini-pill">P${p}</span>`
      : `<span class="ls-mini-pill is-empty">P${p}</span>`).join("");
    return `
      <button type="button" class="ls-test-card topic-card" onclick="lsOpenTest('${lsAttr(t.key)}')">
        <span class="flex items-start justify-between gap-2">
          <span class="min-w-0">
            <span class="block text-[11px] font-bold uppercase tracking-[0.14em] text-gold-200">${lsEsc(t.test_set)}</span>
            <span class="mt-0.5 block font-display text-lg font-black text-cream-50">${lsEsc(t.test_id)}</span>
          </span>
          ${unpublished ? `<span class="ls-badge ls-badge-warn">Có Part chưa công khai</span>` : ""}
        </span>
        <span class="mt-3 flex flex-wrap gap-1.5">${partPills}</span>
        <span class="mt-3 block">
          <span class="flex items-center justify-between text-[11px] text-slate-400"><span>Đã hoàn thành ${done}/${total}</span><span>${pct}%</span></span>
          <span class="ls-bar mt-1"><span style="width:${pct}%"></span></span>
        </span>
      </button>`;
  }).join("");

  return `
    <div class="space-y-4">
      ${lsPracticeHtml(practice, staff)}
      <h3 class="font-display text-base sm:text-lg font-black text-cream-50">📚 Đề thi thực chiến</h3>
      <div class="ls-chips">${chips}</div>
      ${tests.length ? `<div class="ls-grid">${cards}</div>` : `<p class="text-xs text-slate-400">Chưa có đề nào được mở.</p>`}
    </div>`;
}

function lsIsPractice(t) { return Boolean(t) && t.test_set === LS_PRACTICE_SET; }

// Khu "Luyện tập theo từng Part": 4 thẻ Luyện Part 1–4, mỗi thẻ mở thẳng Part tương ứng
function lsPracticeHtml(practice, staff) {
  const cards = [1, 2, 3, 4].map(p => {
    const info = LS_PART_INFO[p];
    const t = practice.find(x => x.parts[p]);
    const pd = t && t.parts[p];
    const segs = pd ? (staff ? pd.segments : (pd.published || pd.segments)) : 0;
    if (!pd || !segs) {
      return `<div class="ls-practice-card is-disabled" aria-disabled="true">
        <span class="ls-practice-num">P${p}</span>
        <span class="min-w-0"><span class="block font-display text-sm font-black">Luyện Part ${p}</span>
        <span class="block text-[11px]">${info.name} · Đang cập nhật</span></span>
      </div>`;
    }
    const done = lsCountDone(t.key, p);
    const pct = segs ? Math.round((done / segs) * 100) : 0;
    return `<button type="button" class="ls-practice-card topic-card" onclick="lsOpenPractice(${p})">
        <span class="ls-practice-num">P${p}</span>
        <span class="min-w-0 flex-1">
          <span class="block font-display text-sm font-black text-cream-50">Luyện Part ${p}</span>
          <span class="block text-[11px] text-slate-300">${info.name} · ${pd.questions || segs} câu chọn lọc</span>
          <span class="ls-bar mt-1.5"><span style="width:${pct}%"></span></span>
          <span class="mt-0.5 block text-[10px] text-slate-400">Xong ${done}/${segs} ${info.unit}${staff && pd.published < pd.segments ? ` · <b class="text-gold-200">${pd.segments - pd.published} chưa công khai</b>` : ""}</span>
        </span>
      </button>`;
  }).join("");
  return `
    <section class="ls-practice royal-card rounded-2xl p-4 sm:p-5">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h3 class="font-display text-base sm:text-lg font-black text-cream-50">🎯 Luyện tập theo từng Part</h3>
        <span class="text-[11px] text-slate-400">Bộ câu chọn lọc, luyện tập trung từng kỹ năng</span>
      </div>
      <div class="ls-practice-grid mt-3">${cards}</div>
    </section>`;
}

function lsOpenPractice(p) {
  const t = ls.catalog.find(x => lsIsPractice(x) && x.parts[p]);
  if (!t) return;
  ls.selTestKey = t.key;
  ls.selPart = p;
  ls.screen = "test";
  lsRender();
  lsScrollTop();
}

function lsCountDone(testKey, part = null) {
  return Object.values(ls.progress).filter(r => r && r.completed && r.k === testKey && (part == null || Number(r.p) === Number(part))).length;
}

function lsSetFilter(s) { ls.filterSet = s; lsRender(); }

function lsSelTest() { return ls.catalog.find(t => t.key === ls.selTestKey) || null; }

function lsOpenTest(key) {
  ls.selTestKey = key;
  const t = lsSelTest();
  if (!t) return;
  if (!ls.selPart || !t.parts[ls.selPart]) ls.selPart = [1, 2, 3, 4].find(p => t.parts[p]) || null;
  ls.screen = "test";
  lsRender();
  lsScrollTop();
}

function lsBackToCatalog() {
  pauseListeningAudio();
  ls.screen = "catalog";
  lsRender();
  lsScrollTop();
}

function lsScrollTop() {
  const view = document.getElementById("listening-content");
  if (!view) return;
  const top = view.getBoundingClientRect().top + window.scrollY - 90;
  if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

/* ==================== MÀN 2: CHỌN PART + CHẾ ĐỘ ==================== */
function lsTestScreenHtml() {
  const t = lsSelTest();
  if (!t) { ls.screen = "catalog"; return lsCatalogHtml(); }
  const staff = typeof isTeacherUser === "function" && isTeacherUser();
  const scores = lsReadLocal(LS_LOCAL_PART_KEY);

  const practice = lsIsPractice(t);
  const partBtns = [1, 2, 3, 4].filter(p => !practice || t.parts[p]).map(p => {
    const info = LS_PART_INFO[p];
    const pd = t.parts[p];
    if (!pd) {
      return `<div class="ls-part-btn is-disabled" aria-disabled="true">
        <span class="font-display text-sm font-black">Part ${p}</span>
        <span class="text-[11px]">${info.name}</span>
        <span class="text-[11px]">Chưa mở</span>
      </div>`;
    }
    const segs = staff ? pd.segments : (pd.published || pd.segments);
    const done = lsCountDone(t.key, p);
    const best = scores[`${t.key}|${p}`];
    return `<button type="button" class="ls-part-btn" aria-pressed="${ls.selPart === p}" onclick="lsSelectPart(${p})">
        <span class="font-display text-sm font-black">Part ${p}</span>
        <span class="text-[11px]">${info.name} · ${pd.questions || info.questions} câu</span>
        <span class="text-[11px]">Xong ${done}/${segs} ${info.unit}${best ? ` · Điểm ${best.best}/${best.total}` : ""}</span>
        ${staff && pd.published < pd.segments ? `<span class="ls-badge ls-badge-warn mt-1">Chưa công khai ${pd.segments - pd.published}</span>` : ""}
      </button>`;
  }).join("");

  const p = ls.selPart;
  const info = LS_PART_INFO[p] || LS_PART_INFO[1];
  const nQuestions = (t.parts[p] && t.parts[p].questions) || info.questions;
  const modeCards = p ? `
    <div class="ls-grid ls-grid-2">
      <button type="button" class="ls-mode-card topic-card" onclick="lsStartMode('segment')">
        <span class="ls-mode-icon">${typeof finnIcon === "function" ? finnIcon("headphones", "h-5 w-5") : "🎧"}</span>
        <span class="min-w-0">
          <span class="block font-display text-base font-extrabold text-cream-50">Nghe chép từng ${info.unit}</span>
          <span class="mt-1 block text-xs leading-relaxed text-slate-300">Nghe và chọn đáp án, sau đó điền từ khóa nghe chép. Hoàn thành cả hai bước để nhận <b class="text-gold-200">+5 XP</b> và mở ${info.unit} tiếp theo.</span>
        </span>
      </button>
      <button type="button" class="ls-mode-card topic-card" onclick="lsStartMode('part')">
        <span class="ls-mode-icon">${typeof finnIcon === "function" ? finnIcon("target", "h-5 w-5") : "🎯"}</span>
        <span class="min-w-0">
          <span class="block font-display text-base font-extrabold text-cream-50">Luyện nghe trọn Part ${p}</span>
          <span class="mt-1 block text-xs leading-relaxed text-slate-300">Làm hết ${nQuestions} câu như phòng thi, nộp bài để chấm điểm riêng Part ${p}. Xem lại và luyện nghe chép ngay những câu làm sai.</span>
        </span>
      </button>
    </div>` : "";

  return `
    <div class="space-y-4">
      <div class="ls-topbar">
        <button type="button" class="ls-btn ls-btn-ghost" onclick="lsBackToCatalog()">← Tất cả đề</button>
        <div class="min-w-0">
          <p class="text-[11px] font-bold uppercase tracking-[0.14em] text-gold-200">${lsEsc(t.test_set)}</p>
          <h3 class="font-display text-lg sm:text-xl font-black text-cream-50">${lsEsc(t.test_id)}</h3>
        </div>
      </div>
      <section class="royal-card rounded-2xl p-4 sm:p-5 space-y-3">
        <p class="text-xs font-extrabold uppercase tracking-[0.14em] text-slate-400">1. Chọn Part</p>
        <div class="ls-part-grid">${partBtns}</div>
      </section>
      ${p ? `<section class="space-y-3">
        <p class="text-xs font-extrabold uppercase tracking-[0.14em] text-slate-400">2. Chọn chế độ luyện</p>
        ${modeCards}
      </section>` : ""}
    </div>`;
}

function lsSelectPart(p) { ls.selPart = p; lsRender(); }

async function lsStartMode(mode) {
  if (lsAccessState() !== "ok") { lsRender(); return; }
  const t = lsSelTest();
  if (!t || !ls.selPart) return;
  ls.mode = mode;
  ls.screen = mode;
  ls.segments = [];
  ls.work = {};
  ls.idx = 0;
  ls.partResult = null;
  ls.reviewWrongOnly = false;
  ls.segLoading = true;
  pauseListeningAudio();
  lsRender();
  try {
    ls.segments = await lsFetchSegments(t, ls.selPart);
    await lsLoadProgress(ls.segments);
    if (mode === "segment") {
      const firstOpen = ls.segments.findIndex(s => !lsIsDone(s.id));
      ls.idx = firstOpen === -1 ? 0 : firstOpen;
    }
  } catch (err) {
    console.error("Listening segments error:", err);
    showToast(lsIsMissingTableError(err) ? "Kho đề Nghe chưa sẵn sàng." : "Không tải được đề. Vui lòng thử lại.", "error");
    ls.screen = "test";
  }
  ls.segLoading = false;
  lsRender();
  lsScrollTop();
}

function lsWork(segId) {
  return ls.work[segId] || (ls.work[segId] = {
    answers: {}, checked: false, correct: 0,
    dict: { open: false, values: [], status: [], hints: [], done: false, checked: false }
  });
}

/* ==================== TRÌNH PHÁT AUDIO ==================== */
function lsGetAudio() {
  if (lsAudio) return lsAudio;
  lsAudio = new Audio();
  lsAudio.preload = "auto";
  ["timeupdate", "loadedmetadata", "play", "pause", "ended", "durationchange"].forEach(ev =>
    lsAudio.addEventListener(ev, lsSyncPlayerUi));
  lsAudio.addEventListener("error", () => {
    if (lsAudio.src) showToast("Không tải được file nghe. Kiểm tra mạng và thử lại.", "error");
    lsSyncPlayerUi();
  });
  return lsAudio;
}

function lsApplyRate(a) {
  a.playbackRate = ls.rate;
  a.loop = ls.loop;
  try { a.preservesPitch = true; a.webkitPreservesPitch = true; a.mozPreservesPitch = true; } catch (e) {}
}

function lsSegById(id) { return ls.segments.find(s => s.id === id) || null; }

function lsLoadSeg(segId) {
  const seg = lsSegById(segId);
  if (!seg || !seg.audio_url) return null;
  const a = lsGetAudio();
  if (lsAudioSegId !== segId) {
    a.pause();
    a.src = seg.audio_url;
    lsAudioSegId = segId;
  }
  return a;
}

function lsPlay(segId) {
  const seg = lsSegById(segId);
  if (!seg?.audio_url) { showToast("Câu này chưa có file nghe.", "error"); return; }
  if (typeof stopToeicAudio === "function") stopToeicAudio();
  const a = lsLoadSeg(segId);
  lsApplyRate(a);
  const p = a.play();
  if (p && p.catch) p.catch(err => { if (err?.name !== "AbortError") showToast("Trình duyệt chặn phát âm thanh. Bấm Phát lại nhé.", "error"); });
  lsSyncPlayerUi();
}

function lsToggle(segId) {
  segId = segId || lsActiveSegId();
  if (!segId) return;
  const a = lsGetAudio();
  if (lsAudioSegId === segId && !a.paused) a.pause();
  else lsPlay(segId);
}

function lsSeek(delta, segId) {
  segId = segId || lsActiveSegId();
  if (!segId) return;
  const a = lsLoadSeg(segId);
  if (!a) return;
  const dur = isFinite(a.duration) ? a.duration : Infinity;
  a.currentTime = Math.max(0, Math.min(dur, (a.currentTime || 0) + delta));
  lsSyncPlayerUi();
}

function lsSeekTo(segId, pct) {
  const a = lsLoadSeg(segId);
  if (!a || !isFinite(a.duration)) return;
  a.currentTime = (Number(pct) / 1000) * a.duration;
}

function lsReplay(segId) {
  const a = lsLoadSeg(segId);
  if (!a) return;
  a.currentTime = 0;
  lsPlay(segId);
}

function lsRateLabel(r) { return `${r === 1 ? "1.0" : r}x`; }
function lsRateButtonsHtml() {
  return LS_RATES.map(r => `<button type="button" class="ls-rate-btn" data-rate="${r}" aria-pressed="${ls.rate === r}" onclick="lsSetRate(${r})">${lsRateLabel(r)}</button>`).join("");
}

function lsToggleLoop() {
  ls.loop = !ls.loop;
  if (lsAudio) lsAudio.loop = ls.loop;
  document.querySelectorAll(".ls-loop-btn").forEach(b => b.setAttribute("aria-pressed", String(ls.loop)));
}

function lsSetRate(r) {
  ls.rate = r;
  if (lsAudio) lsApplyRate(lsAudio);
  document.querySelectorAll(".ls-rate-btn").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.rate) === r)));
}

function pauseListeningAudio() {
  if (lsAudio && !lsAudio.paused) lsAudio.pause();
}

function lsActiveSegId() {
  if (ls.screen === "segment") return ls.segments[ls.idx]?.id || null;
  if (ls.screen === "part") return lsAudioSegId || ls.segments[0]?.id || null;
  return null;
}

function lsPlayerHtml(seg) {
  if (!seg.audio_url) return `<div class="ls-player is-empty">Câu này chưa có file nghe.</div>`;
  const id = lsAttr(seg.id);
  const rates = lsRateButtonsHtml();
  return `
    <div class="ls-player" data-ls-player="${id}">
      <div class="ls-player-main">
        <button type="button" class="ls-icon-btn" onclick="lsSeek(-${LS_SEEK_SECONDS}, '${id}')" title="Lùi ${LS_SEEK_SECONDS} giây (←)" aria-label="Lùi ${LS_SEEK_SECONDS} giây">−${LS_SEEK_SECONDS}s</button>
        <button type="button" class="ls-play-btn" onclick="lsToggle('${id}')" title="Phát / Dừng (Space)" aria-label="Phát hoặc dừng"><span class="ls-play-ico">▶</span></button>
        <button type="button" class="ls-icon-btn" onclick="lsSeek(${LS_SEEK_SECONDS}, '${id}')" title="Tiến ${LS_SEEK_SECONDS} giây (→)" aria-label="Tiến ${LS_SEEK_SECONDS} giây">+${LS_SEEK_SECONDS}s</button>
        <div class="ls-seek-wrap">
          <input type="range" class="ls-seek" min="0" max="1000" value="0" step="1" aria-label="Vị trí phát" oninput="lsSeekTo('${id}', this.value)" />
          <span class="ls-time">0:00 / 0:00</span>
        </div>
      </div>
      <div class="ls-rates" role="group" aria-label="Tốc độ phát">${rates}</div>
    </div>`;
}

function lsSyncPlayerUi() {
  const a = lsAudio;
  document.querySelectorAll("[data-ls-player]").forEach(el => {
    const active = a && el.dataset.lsPlayer === lsAudioSegId;
    const playing = active && !a.paused && !a.ended;
    const ico = el.querySelector(".ls-play-ico");
    if (ico) ico.textContent = playing ? "❚❚" : "▶";
    el.classList.toggle("is-playing", Boolean(playing));
    const seek = el.querySelector(".ls-seek");
    const time = el.querySelector(".ls-time");
    const cur = active ? a.currentTime || 0 : 0;
    const dur = active && isFinite(a.duration) ? a.duration : 0;
    if (seek && document.activeElement !== seek) seek.value = dur ? Math.round((cur / dur) * 1000) : 0;
    if (time) time.textContent = `${lsFormatTime(cur)} / ${lsFormatTime(dur)}`;
  });
}

/* ==================== KHỐI CÂU HỎI + NGHE CHÉP (DÙNG CHUNG 2 CHẾ ĐỘ) ==================== */
function lsImageHtml(seg) {
  if (!seg.image_url) return "";
  return `<a class="ls-image" href="${lsAttr(seg.image_url)}" target="_blank" rel="noopener" title="Bấm để xem ảnh lớn">
      <img src="${lsAttr(seg.image_url)}" alt="Hình minh họa ${lsAttr(lsQuestionLabel(seg))}" loading="lazy" />
    </a>`;
}

function lsQuestionsHtml(seg, { reveal }) {
  const w = lsWork(seg.id);
  return seg.questions.map(q => {
    const letters = lsOptionLetters(seg, q);
    const chosen = w.answers[q.number];
    const hasText = q.options && letters.some(l => String(q.options[l] ?? q.options[l.toLowerCase()] ?? "").trim());
    const opts = letters.map(l => {
      const txt = q.options ? String(q.options[l] ?? q.options[l.toLowerCase()] ?? "").trim() : "";
      let state = "";
      if (reveal) {
        if (l === q.answer) state = "is-correct";
        else if (l === chosen) state = "is-wrong";
      } else if (l === chosen) state = "is-selected";
      return `<button type="button" class="ls-opt ${state} ${hasText ? "has-text" : ""}" ${reveal ? "disabled" : ""}
          onclick="lsChoose('${lsAttr(seg.id)}', '${lsAttr(q.number)}', '${l}')" aria-pressed="${l === chosen}">
          <span class="ls-opt-letter">${l}</span>${hasText ? `<span class="ls-opt-text">${lsEsc(txt)}</span>` : ""}
        </button>`;
    }).join("");
    const verdict = reveal
      ? (chosen === q.answer
        ? `<span class="ls-badge ls-badge-ok">Đúng</span>`
        : `<span class="ls-badge ls-badge-bad">${chosen ? "Sai" : "Bỏ trống"} · Đáp án ${q.answer}</span>`)
      : "";
    return `
      <div class="ls-question">
        <div class="flex flex-wrap items-start gap-2">
          <span class="ls-qnum">${lsEsc(q.number)}</span>
          <p class="min-w-0 flex-1 text-sm font-semibold leading-relaxed text-cream-50">${q.question ? lsEsc(q.question) : `<span class="text-slate-400">Nghe và chọn đáp án đúng nhất.</span>`}</p>
          ${verdict}
        </div>
        <div class="ls-opts ${hasText ? "is-stacked" : ""}">${opts}</div>
        ${reveal && q.explanation ? `<p class="ls-explain">💡 ${lsEsc(q.explanation)}</p>` : ""}
      </div>`;
  }).join("");
}

function lsDictationHtml(seg) {
  const w = lsWork(seg.id);
  const d = w.dict;
  const { parts, blanks } = lsParseDictation(seg.dictation_text);
  const id = lsAttr(seg.id);
  if (!seg.dictation_text) {
    return `<p class="text-xs text-slate-400">Đoạn này chưa có transcript nghe chép.</p>
      ${d.done ? "" : `<button type="button" class="ls-btn ls-btn-gold mt-3" onclick="lsDictationSkip('${id}')">Hoàn thành</button>`}`;
  }
  const body = lsMapParts(parts, (pt, atStart) => {
    if (pt.type === "text") return `<span>${lsTextPartHtml(pt.value, atStart)}</span>`;
    const val = d.values[pt.i] || "";
    const st = d.status[pt.i] || "";
    const hintLevel = d.hints[pt.i] || 0;
    const ph = hintLevel >= 2 ? pt.answer : (hintLevel === 1 && typeof buildDictationHint === "function" ? buildDictationHint(pt.answer, true).replace(/\s{2,}/g, " ") : "…");
    const size = Math.max(4, Math.min(28, pt.answer.length + 2));
    return `<input type="text" class="ls-blank ${st ? `is-${st}` : ""}" data-ls-blank="${pt.i}" value="${lsAttr(val)}"
        size="${size}" style="width:${size * 0.62 + 1.2}em" placeholder="${lsAttr(ph)}" autocomplete="off" autocapitalize="off" spellcheck="false"
        ${d.done || st === "ok" ? "readonly" : ""} aria-label="Ô trống ${pt.i + 1}"
        oninput="lsDictInput('${id}', ${pt.i}, this)" onkeydown="lsDictKey(event, '${id}')" />`;
  });

  const okCount = d.status.filter(s => s === "ok").length;
  const statusLine = d.done
    ? (d.revealed
      ? `<p class="ls-status">Đã hiện đáp án (đúng ${okCount}/${blanks} chỗ trống trước khi hiện).</p>`
      : `<p class="ls-status ls-status-ok">✓ Chính xác toàn bộ ${blanks} chỗ trống.</p>`)
    : d.checked
      ? `<p class="ls-status ls-status-bad">Đúng ${okCount}/${blanks} chỗ trống. Nghe lại đoạn audio và sửa các ô màu đỏ.</p>`
      : `<p class="ls-status">Điền ${blanks} chỗ trống. Enter để kiểm tra · Ctrl+Space phát/dừng · Ctrl+←/→ tua ${LS_SEEK_SECONDS}s.</p>`;

  return `
    ${lsShadowBarHtml(seg)}
    <div class="ls-dict-text">${body}</div>
    ${blanks ? statusLine : ""}
    <div class="ls-actions">
      ${blanks && !d.done ? `<button type="button" class="ls-btn ls-btn-gold" onclick="lsCheckDictation('${id}')">Kiểm tra chính tả</button>` : ""}
      ${!blanks && !d.done ? `<button type="button" class="ls-btn ls-btn-gold" onclick="lsDictationSkip('${id}')">Đã nghe hiểu ✓</button>` : ""}
      ${blanks && !d.done ? `<button type="button" class="ls-btn ls-btn-ghost" onclick="lsHint('${id}')">💡 Gợi ý chữ cái đầu</button>` : ""}
      ${blanks && !d.done && d.checked ? `<button type="button" class="ls-btn ls-btn-ghost" onclick="lsRevealDictation('${id}')">👁 Hiện đáp án</button>` : ""}
    </div>
    ${d.done ? lsAfterDoneHtml(seg) : ""}`;
}

// Thanh "Nghe lại & Luyện nhại": mở ngay khi đã kiểm tra đáp án Bước 1
function lsShadowBarHtml(seg) {
  if (!seg.audio_url) return "";
  const id = lsAttr(seg.id);
  return `
    <div class="ls-shadow" data-ls-player="${id}">
      <span class="ls-shadow-title">🎧 Nghe lại &amp; Luyện nhại</span>
      <div class="ls-shadow-ctrls">
        <button type="button" class="ls-icon-btn" onclick="lsReplay('${id}')" title="Phát lại từ đầu" aria-label="Phát lại từ đầu">↺ Replay</button>
        <button type="button" class="ls-icon-btn" onclick="lsSeek(-${LS_SEEK_SECONDS}, '${id}')" title="Lùi ${LS_SEEK_SECONDS} giây" aria-label="Lùi ${LS_SEEK_SECONDS} giây">−${LS_SEEK_SECONDS}s</button>
        <button type="button" class="ls-play-btn ls-play-sm" onclick="lsToggle('${id}')" title="Phát / Dừng" aria-label="Phát hoặc dừng"><span class="ls-play-ico">▶</span></button>
        <button type="button" class="ls-icon-btn ls-loop-btn" aria-pressed="${ls.loop}" onclick="lsToggleLoop()" title="Bật/tắt lặp lại liên tục">🔁 Loop</button>
        <span class="ls-rates" role="group" aria-label="Tốc độ phát">${lsRateButtonsHtml()}</span>
      </div>
    </div>`;
}

// Chỉ mở sau khi đã nộp Bước 1 và hoàn thành Bước 2
function lsBothStepsDone(seg) {
  const w = lsWork(seg.id);
  const step1 = w.checked || (ls.screen === "part" && Boolean(ls.partResult));
  return step1 && w.dict.done;
}

function lsFullTranscriptHtml(seg) {
  const { parts } = lsParseDictation(seg.dictation_text);
  return lsMapParts(parts, (pt, atStart) => pt.type === "text" ? lsTextPartHtml(pt.value, atStart) : `<mark class="ls-key">${lsEsc(pt.answer)}</mark>`);
}

function lsAfterDoneHtml(seg) {
  if (!lsBothStepsDone(seg)) return "";
  const notes = seg.vocab_notes || [];
  const vocab = notes.length ? `
    <div class="ls-vocab">
      <p class="ls-panel-title">📘 Giải thích từ khóa &amp; Từ vựng TOEIC</p>
      <ul class="ls-vocab-list">${notes.map(n => `
        <li class="ls-vocab-item">
          <div class="ls-vocab-head"><b>${lsEsc(n.term)}</b>${n.ipa ? `<span class="ls-vocab-ipa">${lsEsc(n.ipa)}</span>` : ""}${n.pos ? `<span class="ls-vocab-pos">${lsEsc(n.pos)}</span>` : ""}</div>
          ${n.meaning ? `<p class="ls-vocab-mean">${lsEsc(n.meaning)}</p>` : ""}
          ${n.tip ? `<p class="ls-vocab-tip">🎯 ${lsEsc(n.tip)}</p>` : ""}
        </li>`).join("")}
      </ul>
    </div>` : "";
  const vi = seg.transcript_vi ? `
    <div class="ls-translate">
      <p class="ls-panel-title">🇻🇳 Dịch nghĩa tiếng Việt toàn bài</p>
      <div class="ls-translate-text">${lsEsc(seg.transcript_vi)}</div>
    </div>` : "";
  return `
    <div class="ls-after">
      <div class="ls-full">
        <p class="ls-panel-title">📄 Transcript đầy đủ</p>
        <div class="ls-full-text">${lsFullTranscriptHtml(seg)}</div>
      </div>
      ${vi}
      ${vocab}
      ${!vi && !vocab ? `<p class="text-xs text-slate-400">Bản dịch tiếng Việt và giải thích từ khóa cho đoạn này sẽ được cập nhật sớm.</p>` : ""}
    </div>`;
}

// Hiện toàn bộ đáp án nghe chép: vẫn tính hoàn thành để mở câu tiếp theo nhưng không cộng XP
function lsRevealDictation(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  const d = lsWork(segId).dict;
  const { parts } = lsParseDictation(seg.dictation_text);
  parts.filter(p => p.type === "blank" && d.status[p.i] !== "ok").forEach(p => {
    d.values[p.i] = p.answer;
    d.status[p.i] = "shown";
  });
  d.done = true;
  d.revealed = true;
  lsRefreshDictation(segId);
  lsOnDictationDone(seg, { noXp: true });
}

function lsChoose(segId, qnum, letter) {
  const w = lsWork(segId);
  if (w.checked || (ls.screen === "part" && ls.partResult)) return;
  w.answers[qnum] = letter;
  const card = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"]`);
  if (card) {
    const seg = lsSegById(segId);
    const qBox = card.querySelector(".ls-questions");
    if (qBox && seg) qBox.innerHTML = lsQuestionsHtml(seg, { reveal: false });
  }
  if (ls.screen === "part") lsUpdatePartCounter();
}

function lsDictInput(segId, i, el) {
  const d = lsWork(segId).dict;
  d.values[i] = el.value;
  if (d.status[i] === "bad") {
    d.status[i] = "";
    el.classList.remove("is-bad");
  }
}

function lsDictKey(e, segId) {
  if (e.key === "Enter") {
    e.preventDefault();
    lsCheckDictation(segId);
  }
}

function lsCheckDictation(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  const d = lsWork(segId).dict;
  const { parts, blanks } = lsParseDictation(seg.dictation_text);
  parts.filter(p => p.type === "blank").forEach(p => {
    const ok = lsNormWords(d.values[p.i]) === lsNormWords(p.answer) && lsNormWords(p.answer) !== "";
    d.status[p.i] = ok ? "ok" : "bad";
  });
  d.checked = true;
  const allOk = blanks > 0 && d.status.filter(s => s === "ok").length === blanks;
  if (allOk) d.done = true;
  lsRefreshDictation(segId);
  if (allOk) lsOnDictationDone(seg);
  else {
    const firstBad = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"] .ls-blank.is-bad`);
    if (firstBad) firstBad.focus();
  }
}

function lsDictationSkip(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  lsWork(segId).dict.done = true;
  lsRefreshDictation(segId);
  lsOnDictationDone(seg);
}

function lsHint(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  const d = lsWork(segId).dict;
  const { parts } = lsParseDictation(seg.dictation_text);
  parts.filter(p => p.type === "blank" && d.status[p.i] !== "ok").forEach(p => {
    d.hints[p.i] = Math.min(2, (d.hints[p.i] || 0) + 1);
  });
  lsRefreshDictation(segId);
  const first = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"] .ls-blank:not([readonly])`);
  if (first) first.focus();
}

function lsRefreshDictation(segId) {
  const seg = lsSegById(segId);
  const box = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"] .ls-dict-body`);
  if (seg && box) box.innerHTML = lsDictationHtml(seg);
}

async function lsOnDictationDone(seg, opts = {}) {
  const w = lsWork(seg.id);
  const total = seg.questions.length;
  const awarded = await lsCompleteSegment(seg, w.correct, total, opts);
  if (awarded) showToast(`Hoàn thành ${lsQuestionLabel(seg)} · +${(typeof XP_RULES !== "undefined" && XP_RULES.listening_dictation) || 5} XP`, "success");
  if (ls.screen === "segment") lsRefreshSegFooter();
  else if (ls.screen === "part") {
    const card = document.querySelector(`[data-ls-seg="${CSS.escape(seg.id)}"] .ls-review-head`);
    if (card) card.outerHTML = lsReviewHeadHtml(seg);
  }
}

/* ==================== CHẾ ĐỘ 1: NGHE CHÉP TỪNG CÂU / ĐOẠN ==================== */
function lsIsUnlocked(i) {
  if (typeof isTeacherUser === "function" && isTeacherUser()) return true;
  if (i <= 0) return true;
  const seg = ls.segments[i];
  if (seg && lsIsDone(seg.id)) return true;
  return lsIsDone(ls.segments[i - 1]?.id);
}

function lsHeaderHtml(subtitle) {
  const t = lsSelTest();
  return `
    <div class="ls-topbar">
      <button type="button" class="ls-btn ls-btn-ghost" onclick="lsBackToTest()">← Chọn Part</button>
      <div class="min-w-0">
        <p class="text-[11px] font-bold uppercase tracking-[0.14em] text-gold-200">${lsEsc(t?.test_set)} · ${lsEsc(t?.test_id)} · Part ${ls.selPart}</p>
        <h3 class="font-display text-base sm:text-lg font-black text-cream-50">${subtitle}</h3>
      </div>
    </div>`;
}

function lsBackToTest() {
  pauseListeningAudio();
  ls.screen = "test";
  lsRender();
  lsScrollTop();
}

function lsLoadingHtml(subtitle) {
  return `<div class="space-y-4">${lsHeaderHtml(subtitle)}<div class="ls-skeleton royal-card" style="height:16rem"></div></div>`;
}

function lsSegmentScreenHtml() {
  const info = LS_PART_INFO[ls.selPart] || LS_PART_INFO[1];
  const title = `Nghe chép từng ${info.unit}`;
  if (ls.segLoading) return lsLoadingHtml(title);
  if (!ls.segments.length) {
    return `<div class="space-y-4">${lsHeaderHtml(title)}${lsNoticeHtml("📭", "Part này chưa có dữ liệu", "Vui lòng chọn Part khác.")}</div>`;
  }
  const seg = ls.segments[ls.idx];
  const done = ls.segments.filter(s => lsIsDone(s.id)).length;
  const pct = Math.round((done / ls.segments.length) * 100);
  const nav = ls.segments.map((s, i) => {
    const unlocked = lsIsUnlocked(i);
    const cls = [i === ls.idx ? "is-current" : "", lsIsDone(s.id) ? "is-done" : "", unlocked ? "" : "is-locked"].join(" ");
    const label = String(s.question_numbers || s.segment_index).split(/\s*-\s*/)[0];
    return `<button type="button" class="ls-nav-dot ${cls}" ${unlocked ? "" : "disabled"} onclick="lsGoSeg(${i})" title="${lsAttr(lsQuestionLabel(s))}${unlocked ? "" : " (hoàn thành câu trước để mở)"}">${unlocked ? lsEsc(label) : "🔒"}</button>`;
  }).join("");

  return `
    <div class="space-y-4">
      ${lsHeaderHtml(title)}
      <div class="royal-card rounded-2xl p-3 sm:p-4 space-y-2">
        <div class="flex items-center justify-between text-[11px] font-bold text-slate-400"><span>Đã hoàn thành ${done}/${ls.segments.length} ${info.unit}</span><span>${pct}%</span></div>
        <div class="ls-bar"><span style="width:${pct}%"></span></div>
        <div class="ls-nav">${nav}</div>
      </div>
      ${lsSegCardHtml(seg, "segment")}
    </div>`;
}

function lsSegCardHtml(seg, mode) {
  const w = lsWork(seg.id);
  const d = w.dict;
  const id = lsAttr(seg.id);
  const step2Open = w.checked;
  return `
    <article class="ls-seg royal-card" data-ls-seg="${id}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h4 class="font-display text-base sm:text-lg font-black text-cream-50">${lsEsc(lsQuestionLabel(seg))}</h4>
        <span class="flex flex-wrap gap-1.5">
          ${!seg.is_published ? `<span class="ls-badge ls-badge-warn">Chưa công khai</span>` : ""}
          ${lsIsDone(seg.id) ? `<span class="ls-badge ls-badge-ok">Đã hoàn thành</span>` : ""}
        </span>
      </div>
      ${lsPlayerHtml(seg)}
      ${lsImageHtml(seg)}
      <section class="ls-step">
        <div class="ls-step-head"><span class="ls-step-no">1</span><span>Nghe &amp; chọn đáp án</span></div>
        <div class="ls-questions">${lsQuestionsHtml(seg, { reveal: w.checked })}</div>
        ${w.checked
          ? `<p class="ls-status ${w.correct === seg.questions.length ? "ls-status-ok" : "ls-status-bad"}">Đúng ${w.correct}/${seg.questions.length} câu. Tiếp tục nghe chép từ khóa bên dưới.</p>`
          : `<div class="ls-actions"><button type="button" class="ls-btn ls-btn-gold" onclick="lsCheckStep1('${id}')">Kiểm tra đáp án</button></div>`}
      </section>
      <section class="ls-step ${step2Open ? "" : "is-locked"}">
        <div class="ls-step-head"><span class="ls-step-no">2</span><span>Nghe chép từ khóa</span></div>
        ${step2Open
          ? `<div class="ls-dict-body">${lsDictationHtml(seg)}</div>`
          : `<p class="text-xs text-slate-400">🔒 Kiểm tra đáp án ở bước 1 để mở phần nghe chép từ khóa.</p>`}
      </section>
      ${mode === "segment" ? `<div class="ls-seg-footer">${lsSegFooterHtml()}</div>` : ""}
    </article>`;
}

function lsSegFooterHtml() {
  const seg = ls.segments[ls.idx];
  if (!seg) return "";
  const w = lsWork(seg.id);
  const isLast = ls.idx >= ls.segments.length - 1;
  const canNext = w.dict.done || lsIsDone(seg.id);
  const prevBtn = ls.idx > 0 ? `<button type="button" class="ls-btn ls-btn-ghost" onclick="lsGoSeg(${ls.idx - 1})">← Trước</button>` : `<span></span>`;
  let nextBtn;
  if (isLast && w.dict.done) {
    nextBtn = `<button type="button" class="ls-btn ls-btn-gold" onclick="lsBackToTest()">🎉 Hoàn thành Part · Quay lại</button>`;
  } else if (!isLast) {
    nextBtn = `<button type="button" class="ls-btn ${canNext ? "ls-btn-gold" : "ls-btn-ghost"}" ${canNext ? "" : "disabled"} onclick="lsGoSeg(${ls.idx + 1})">${canNext ? "Câu tiếp theo →" : "🔒 Câu tiếp theo"}</button>`;
  } else {
    nextBtn = `<span></span>`;
  }
  return `${prevBtn}${nextBtn}`;
}

function lsRefreshSegFooter() {
  // Mọi trạng thái nằm trong ls.work nên vẽ lại cả màn vẫn giữ nguyên đáp án / ô đã điền
  if (ls.screen === "segment") lsRender();
}

function lsGoSeg(i) {
  if (i < 0 || i >= ls.segments.length || !lsIsUnlocked(i)) return;
  pauseListeningAudio();
  ls.idx = i;
  lsRender();
  lsScrollTop();
}

function lsCheckStep1(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  const w = lsWork(segId);
  const missing = seg.questions.filter(q => !w.answers[q.number]);
  if (missing.length) {
    showToast(`Hãy chọn đáp án cho ${missing.length > 1 ? "tất cả câu hỏi" : `câu ${missing[0].number}`} trước khi kiểm tra.`, "error");
    return;
  }
  w.correct = seg.questions.filter(q => w.answers[q.number] === q.answer).length;
  w.checked = true;
  const card = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"]`);
  if (card) card.outerHTML = lsSegCardHtml(seg, ls.screen);
  lsSyncPlayerUi();
  const firstBlank = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"] .ls-blank`);
  if (firstBlank) {
    firstBlank.scrollIntoView({ block: "center", behavior: "smooth" });
    setTimeout(() => firstBlank.focus({ preventScroll: true }), 250);
  }
}

/* ==================== CHẾ ĐỘ 2: LUYỆN NGHE THEO PART ==================== */
function lsPartScreenHtml() {
  const p = ls.selPart;
  const info = LS_PART_INFO[p] || LS_PART_INFO[1];
  const title = `Luyện nghe trọn Part ${p} · ${info.name}`;
  if (ls.segLoading) return lsLoadingHtml(title);
  if (!ls.segments.length) {
    return `<div class="space-y-4">${lsHeaderHtml(title)}${lsNoticeHtml("📭", "Part này chưa có dữ liệu", "Vui lòng chọn Part khác.")}</div>`;
  }
  const res = ls.partResult;
  if (!res) {
    const cards = ls.segments.map(seg => `
      <article class="ls-seg royal-card" data-ls-seg="${lsAttr(seg.id)}">
        <h4 class="font-display text-sm sm:text-base font-black text-cream-50">${lsEsc(lsQuestionLabel(seg))}</h4>
        ${lsPlayerHtml(seg)}
        ${lsImageHtml(seg)}
        <div class="ls-questions">${lsQuestionsHtml(seg, { reveal: false })}</div>
      </article>`).join("");
    return `
      <div class="space-y-4">
        ${lsHeaderHtml(title)}
        <p class="text-xs sm:text-sm text-slate-300">Nghe từng ${info.unit} và chọn đáp án. Transcript chỉ hiện sau khi nộp bài.</p>
        ${cards}
        <div class="ls-submit-bar">
          <span id="ls-part-counter" class="text-xs font-bold text-slate-300">${lsPartCounterText()}</span>
          <button type="button" class="ls-btn ls-btn-gold" onclick="lsSubmitPart()">Nộp bài &amp; chấm điểm</button>
        </div>
      </div>`;
  }

  const pct = res.total ? Math.round((res.correct / res.total) * 100) : 0;
  const list = ls.segments
    .filter(seg => !ls.reviewWrongOnly || lsSegWrongCount(seg) > 0)
    .map(seg => lsReviewCardHtml(seg)).join("") || `<p class="text-sm text-emerald-300">Bạn không làm sai câu nào. Xuất sắc! 🎉</p>`;
  return `
    <div class="space-y-4">
      ${lsHeaderHtml(title)}
      <section class="ls-score royal-card">
        <div class="min-w-0">
          <p class="text-[11px] font-bold uppercase tracking-[0.14em] text-gold-200">Kết quả Part ${p}</p>
          <p class="font-display text-3xl sm:text-4xl font-black text-cream-50">${res.correct}<span class="text-lg text-slate-400">/${res.total}</span></p>
          <p class="text-xs text-slate-300">Chính xác ${pct}% · Bấm vào từng ${info.unit} để mở nghe chép từ khóa và luyện sâu.</p>
        </div>
        <div class="ls-actions">
          <button type="button" class="ls-chip" aria-pressed="${ls.reviewWrongOnly}" onclick="lsToggleWrongOnly()">Chỉ xem câu sai</button>
          <button type="button" class="ls-btn ls-btn-ghost" onclick="lsStartMode('part')">↺ Làm lại Part</button>
        </div>
      </section>
      ${list}
    </div>`;
}

function lsPartCounterText() {
  const total = ls.segments.reduce((a, s) => a + s.questions.length, 0);
  const answered = ls.segments.reduce((a, s) => a + s.questions.filter(q => lsWork(s.id).answers[q.number]).length, 0);
  return `Đã chọn ${answered}/${total} câu`;
}

function lsUpdatePartCounter() {
  const el = document.getElementById("ls-part-counter");
  if (el) el.textContent = lsPartCounterText();
}

function lsSegWrongCount(seg) {
  const w = lsWork(seg.id);
  return seg.questions.filter(q => w.answers[q.number] !== q.answer).length;
}

function lsSubmitPart() {
  const total = ls.segments.reduce((a, s) => a + s.questions.length, 0);
  const answered = ls.segments.reduce((a, s) => a + s.questions.filter(q => lsWork(s.id).answers[q.number]).length, 0);
  if (answered < total) {
    const btn = document.querySelector(".ls-submit-bar .ls-btn-gold");
    if (btn && btn.dataset.confirm !== "1") {
      btn.dataset.confirm = "1";
      btn.textContent = `Còn ${total - answered} câu trống · Bấm lần nữa để nộp`;
      return;
    }
  }
  pauseListeningAudio();
  let correct = 0;
  ls.segments.forEach(seg => {
    const w = lsWork(seg.id);
    w.correct = seg.questions.filter(q => w.answers[q.number] === q.answer).length;
    w.checked = true;
    correct += w.correct;
  });
  ls.partResult = { correct, total, at: Date.now() };

  const t = lsSelTest();
  const scores = lsReadLocal(LS_LOCAL_PART_KEY);
  const key = `${t.key}|${ls.selPart}`;
  const prev = scores[key];
  scores[key] = { best: Math.max(prev?.best || 0, correct), last: correct, total, at: Date.now() };
  lsWriteLocal(LS_LOCAL_PART_KEY, scores);
  if (currentUser && typeof awardXPAndLog === "function") {
    // XP = số câu đúng × XP_RULES.listening_part (khớp với cách tính XP đợt/rank từ study_logs)
    awardXPAndLog(correct * getXpPerCorrect("listening_part"), "listening_part", `Nghe • ${t.test_set} ${t.test_id} • Part ${ls.selPart}`, correct, total);
  }
  lsRender();
  lsScrollTop();
}

function lsToggleWrongOnly() { ls.reviewWrongOnly = !ls.reviewWrongOnly; lsRender(); }

function lsReviewHeadHtml(seg) {
  const wrong = lsSegWrongCount(seg);
  const w = lsWork(seg.id);
  const chips = seg.questions.map(q => {
    const ok = w.answers[q.number] === q.answer;
    return `<span class="ls-badge ${ok ? "ls-badge-ok" : "ls-badge-bad"}">${lsEsc(q.number)} ${ok ? "✓" : `✗ · ${q.answer}`}</span>`;
  }).join("");
  return `
    <button type="button" class="ls-review-head" onclick="lsToggleReview('${lsAttr(seg.id)}')" aria-expanded="${w.dict.open}">
      <span class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span class="mr-1 font-display text-sm sm:text-base font-black text-cream-50">${lsEsc(lsQuestionLabel(seg))}</span>
        ${chips}
      </span>
      <span class="flex flex-wrap items-center gap-1.5">
        ${w.dict.done || lsIsDone(seg.id) ? `<span class="ls-badge ls-badge-ok">Đã nghe chép</span>` : ""}
        <span class="ls-badge ls-badge-gold">${w.dict.open ? "Thu gọn ▲" : (wrong ? "Xem lại & nghe chép ▼" : "Nghe chép ▼")}</span>
      </span>
    </button>`;
}

function lsReviewCardHtml(seg) {
  const w = lsWork(seg.id);
  const id = lsAttr(seg.id);
  return `
    <article class="ls-seg royal-card ${lsSegWrongCount(seg) ? "is-wrong" : ""}" data-ls-seg="${id}">
      ${lsReviewHeadHtml(seg)}
      ${w.dict.open ? `
        ${lsPlayerHtml(seg)}
        ${lsImageHtml(seg)}
        <div class="ls-questions">${lsQuestionsHtml(seg, { reveal: true })}</div>
        <section class="ls-step">
          <div class="ls-step-head"><span class="ls-step-no">✎</span><span>Nghe chép từ khóa</span></div>
          <div class="ls-dict-body">${lsDictationHtml(seg)}</div>
        </section>` : ""}
    </article>`;
}

function lsToggleReview(segId) {
  const seg = lsSegById(segId);
  if (!seg) return;
  const w = lsWork(segId);
  w.dict.open = !w.dict.open;
  if (!w.dict.open && lsAudioSegId === segId) pauseListeningAudio();
  const card = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"]`);
  if (card) card.outerHTML = lsReviewCardHtml(seg);
  lsSyncPlayerUi();
  if (w.dict.open) {
    const first = document.querySelector(`[data-ls-seg="${CSS.escape(segId)}"] .ls-blank`);
    if (first) first.focus({ preventScroll: true });
  }
}

/* ==================== PHÍM TẮT ==================== */
document.addEventListener("keydown", e => {
  const view = document.getElementById("listening-view");
  if (!view || view.classList.contains("hidden")) return;
  if (ls.screen !== "segment" && ls.screen !== "part") return;
  if (typeof finnTopOpenModal === "function" && finnTopOpenModal()) return;
  const el = document.activeElement;
  const inBlank = el && el.classList && el.classList.contains("ls-blank");
  const inField = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") && !inBlank && !(el.classList && el.classList.contains("ls-seek"));

  if (inField) return;
  if (inBlank) {
    if (e.ctrlKey && e.code === "Space") { e.preventDefault(); lsToggle(lsBlankSegId(el)); }
    else if (e.ctrlKey && e.key === "ArrowLeft") { e.preventDefault(); lsSeek(-LS_SEEK_SECONDS, lsBlankSegId(el)); }
    else if (e.ctrlKey && e.key === "ArrowRight") { e.preventDefault(); lsSeek(LS_SEEK_SECONDS, lsBlankSegId(el)); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.code === "Space") {
    e.preventDefault();
    lsToggle();
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    lsSeek(-LS_SEEK_SECONDS);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    lsSeek(LS_SEEK_SECONDS);
  } else if (ls.screen === "segment") {
    const seg = ls.segments[ls.idx];
    if (!seg) return;
    const w = lsWork(seg.id);
    const letter = { "1": "A", "2": "B", "3": "C", "4": "D", a: "A", b: "B", c: "C", d: "D" }[e.key.toLowerCase()];
    if (letter && !w.checked && seg.questions.length === 1) {
      if (lsOptionLetters(seg, seg.questions[0]).includes(letter)) {
        e.preventDefault();
        lsChoose(seg.id, String(seg.questions[0].number), letter);
      }
    } else if (e.key === "Enter") {
      if (el && el.tagName === "BUTTON") return; // để nút đang focus tự xử lý
      e.preventDefault();
      if (!w.checked) lsCheckStep1(seg.id);
      else if (!w.dict.done && !lsIsDone(seg.id)) {
        const first = document.querySelector(".ls-blank:not([readonly])");
        if (first) first.focus();
      } else if (ls.idx < ls.segments.length - 1) lsGoSeg(ls.idx + 1);
    }
  }
});

function lsBlankSegId(el) {
  const card = el.closest("[data-ls-seg]");
  return card ? card.dataset.lsSeg : null;
}

/* ==================== GIẢNG VIÊN: QUẢN LÝ ĐỀ NGHE ==================== */
let lsTeacherCatalog = [];
let lsTeacherStatus = "idle";

async function renderTeacherListeningPane(force = false) {
  const pane = document.getElementById("td-pane-listening");
  if (!pane) return;
  if (force || lsTeacherStatus === "idle" || lsTeacherStatus === "error") {
    lsTeacherStatus = "loading";
    pane.innerHTML = `<p class="px-4 py-10 text-center text-sm text-slate-400">Đang tải danh sách đề Nghe...</p>`;
    try {
      lsTeacherCatalog = await lsFetchCatalog();
      lsTeacherStatus = "ready";
    } catch (err) {
      lsTeacherStatus = lsIsMissingTableError(err) ? "missing" : "error";
      if (lsTeacherStatus === "error") console.error("Teacher listening catalog:", err);
    }
  }
  pane.innerHTML = lsTeacherPaneHtml();
}

function lsTeacherPaneHtml() {
  if (lsTeacherStatus === "loading") return `<p class="px-4 py-10 text-center text-sm text-slate-400">Đang tải...</p>`;
  if (lsTeacherStatus === "missing") {
    return `<div class="p-5 sm:p-6 space-y-2 text-sm text-slate-300">
      <p class="font-extrabold text-cream-50">Chưa có bảng listening_segments trên Supabase.</p>
      <p>1) Chạy file <b>supabase/migrations/20261206_listening_segments_progress.sql</b> trong Supabase SQL Editor.</p>
      <p>2) Nạp đề bằng <b>python scripts/publish_listening_set.py &lt;thư mục đề&gt;</b> (xem CLAUDE.md).</p>
      <p>3) Quay lại đây để bật công khai từng đề.</p>
    </div>`;
  }
  if (lsTeacherStatus === "error") {
    return `<div class="p-6 text-center text-sm text-slate-300">Không tải được danh sách đề. <button type="button" class="ls-btn ls-btn-ghost ml-2" onclick="renderTeacherListeningPane(true)">Thử lại</button></div>`;
  }
  if (!lsTeacherCatalog.length) {
    return `<p class="p-6 text-center text-sm text-slate-400">Chưa có đề nào trong listening_segments. Nạp đề bằng script publish_listening_set.py.</p>`;
  }
  const totalTests = lsTeacherCatalog.length;
  const pubTests = lsTeacherCatalog.filter(t => Object.values(t.parts).some(p => p.published > 0)).length;
  const sets = [...new Set(lsTeacherCatalog.map(t => t.test_set))].sort(lsNatural);
  const groups = sets.map(set => {
    const rows = lsTeacherCatalog.filter(t => t.test_set === set).map(t => {
      const parts = Object.values(t.parts);
      const segs = parts.reduce((a, p) => a + p.segments, 0);
      const pub = parts.reduce((a, p) => a + p.published, 0);
      const allOn = segs > 0 && pub === segs;
      const partial = pub > 0 && pub < segs;
      const partBtns = [1, 2, 3, 4].map(p => {
        const pd = t.parts[p];
        if (!pd) return `<span class="ls-mini-pill is-empty">P${p}</span>`;
        const on = pd.published === pd.segments;
        return `<button type="button" class="ls-mini-pill ${on ? "is-on" : ""}" title="${on ? "Đang công khai — bấm để ẩn" : "Đang ẩn — bấm để công khai"}"
          onclick="lsTeacherSetPublished('${lsAttr(t.test_set)}', '${lsAttr(t.test_id)}', ${p}, ${!on}, this)">P${p} ${pd.published}/${pd.segments}</button>`;
      }).join("");
      return `
        <div class="ls-admin-row">
          <div class="min-w-0">
            <p class="font-display text-sm font-black text-cream-50">${lsEsc(t.test_id)}</p>
            <p class="text-[11px] text-slate-400">${segs} segments · ${parts.reduce((a, p) => a + p.questions, 0)} câu hỏi · ${allOn ? "Đang công khai" : partial ? "Công khai một phần" : "Đang ẩn"}</p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">${partBtns}</div>
          <button type="button" class="ls-switch" role="switch" aria-checked="${allOn}" aria-label="Công khai cả ${lsAttr(t.test_id)}"
            onclick="lsTeacherSetPublished('${lsAttr(t.test_set)}', '${lsAttr(t.test_id)}', null, ${!allOn}, this)">
            <span></span><em>${allOn ? "Công khai" : "Ẩn"}</em>
          </button>
        </div>`;
    }).join("");
    return `<div class="space-y-2"><p class="text-[11px] font-extrabold uppercase tracking-[0.16em] text-gold-200">${lsEsc(set)}</p>${rows}</div>`;
  }).join("");
  return `
    <div class="p-3 sm:p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-slate-300">Đã mở <b class="text-cream-50">${pubTests}/${totalTests}</b> đề cho học viên. Bật công khai cả đề hoặc từng Part.</p>
        <button type="button" class="ls-btn ls-btn-ghost" onclick="renderTeacherListeningPane(true)">🔄 Tải lại</button>
      </div>
      ${groups}
    </div>`;
}

async function lsTeacherSetPublished(testSet, testId, part, value, btn) {
  if (!isTeacherUser()) return;
  if (btn) btn.disabled = true;
  try {
    let changed = 0;
    if (lsIsMock()) {
      window.FINN_LISTENING_MOCK.forEach(r => {
        if (r.test_set === testSet && r.test_id === testId && (part == null || Number(r.part) === part)) {
          r.is_published = value;
          changed++;
        }
      });
    } else {
      let q = supabaseClient.from(LS_TABLE).update({ is_published: value })
        .eq("program", lsProgramKey()).eq("test_set", testSet).eq("test_id", testId);
      if (part != null) q = q.eq("part", part);
      const { data, error } = await q.select("id");
      if (error) throw error;
      changed = (data || []).length;
    }
    if (!changed) {
      showToast("Không cập nhật được. Kiểm tra tài khoản có role teacher/admin trong bảng profiles.", "error");
    } else {
      showToast(`${value ? "Đã công khai" : "Đã ẩn"} ${testSet} · ${testId}${part ? ` · Part ${part}` : ""} (${changed} segments).`, "success");
    }
    ls.catalogProgram = null; // học viên/tab Nghe sẽ tải lại danh mục
    ls.status = "idle";
    await renderTeacherListeningPane(true);
  } catch (err) {
    console.error("Toggle publish error:", err);
    showToast(lsIsMissingTableError(err) ? "Chưa có bảng listening_segments." : "Lỗi cập nhật trạng thái công khai.", "error");
    if (btn) btn.disabled = false;
  }
}
