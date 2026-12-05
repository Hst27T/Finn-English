/* =========================================================================
   GIAO BÀI TẬP THEO LỚP (Giảng viên giao · Học viên làm · Theo dõi ai đã nộp)
   Bảng: assignments, assignment_submissions (supabase/migrations/20261209_assignments.sql).
   Chưa chạy SQL thì mọi thao tác báo lỗi nhẹ, không ảnh hưởng phần còn lại của web.
   ========================================================================= */
let assignList = [];            // bài được giao (giảng viên: tất cả; học viên: của lớp mình)
let assignSubs = [];            // bài nộp (giảng viên: tất cả; học viên: của mình)
let activeAssignment = null;    // bài đang làm (học viên)
let assignOpenId = null;        // bài đang mở chi tiết (giảng viên)
const ASSIGN_SEEN_KEY = "finn_assign_seen_at";

function assignTableMissing(err) {
  const m = String(err?.message || err || "");
  return /assignments|assignment_submissions|schema cache|does not exist/i.test(m);
}
function assignDueText(a) {
  if (!a.due_at) return "Không hạn";
  const d = new Date(a.due_at);
  return d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}
function assignIsOverdue(a) { return a.due_at && new Date(a.due_at).getTime() < Date.now(); }
function assignFmt(ts) {
  return new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}
const ASSIGN_KIND_LABEL = { practice: "🎲 Bài tập", lesson: "📘 Lý thuyết + bài tập", vocab: "📖 Từ vựng" };
function assignDetailText(a) {
  if (a.kind === "vocab") return `Chủ đề ${a.vocab_topic} · đạt ≥ ${a.min_accuracy || 80}%`;
  return `${(a.question_ids || []).length} câu`;
}
// Từ vựng: hoàn thành = có 1 lượt Trắc nghiệm/Luyện gõ đúng chủ đề, sau lúc giao, đạt đủ % chính xác (flashcard không tính)
function assignVocabBest(a, logs) {
  const since = new Date(a.created_at).getTime();
  const need = (a.min_accuracy || 80) / 100;
  let best = null;
  (logs || []).forEach(l => {
    if (!(l.activity_type === "typing" || String(l.activity_type).startsWith("quiz_"))) return;
    if (!String(l.topic || "").startsWith(a.vocab_topic)) return;
    if (new Date(l.created_at).getTime() < since) return;
    const tot = Number(l.total_questions || 0); if (!tot) return;
    const sc = Number(l.score || 0);
    if (sc / tot < need) return;
    if (!best || sc / tot > best.correct / best.total) best = { correct: sc, total: tot, submitted_at: l.created_at };
  });
  return best;
}
// Map userId -> {correct,total,submitted_at} cho giảng viên
function assignDoneMap(a) {
  const m = new Map();
  if (a.kind === "vocab") {
    const byUser = {};
    teacherLogs.forEach(l => { (byUser[l.user_id] = byUser[l.user_id] || []).push(l); });
    Object.keys(byUser).forEach(uid => { const b = assignVocabBest(a, byUser[uid]); if (b) m.set(uid, b); });
  } else {
    assignSubs.filter(x => x.assignment_id === a.id).forEach(x => m.set(x.user_id, x));
  }
  return m;
}
function allQuestionPoolForAssign() {
  const map = new Map();
  allPracticeQuestions.forEach(q => map.set(String(q.id), q));
  mixedPracticeSets.forEach(s => s.questions.forEach(q => map.set(String(q.id), q)));
  return map;
}

/* ==================== GIẢNG VIÊN ==================== */
async function renderTeacherAssignPane() {
  const pane = document.getElementById("td-pane-assign");
  if (!pane) return;
  pane.innerHTML = `<p class="p-6 text-sm text-slate-400">Đang tải bài đã giao...</p>`;
  await new Promise(res => whenPracticeReady(res));
  await loadAssignmentsTeacher();
  drawTeacherAssignPane();
}

async function loadAssignmentsTeacher() {
  if (!supabaseClient) return;
  const a = await supabaseClient.from("assignments").select("*").order("created_at", { ascending: false });
  if (a.error) { assignList = []; assignSubs = []; window.__assignErr = a.error; return; }
  window.__assignErr = null;
  assignList = a.data || [];
  const s = await supabaseClient.from("assignment_submissions").select("*").order("submitted_at", { ascending: false });
  assignSubs = s.error ? [] : (s.data || []);
}

function assignClassOptions() {
  const set = new Set(teacherProfiles.map(p => p.class_code).filter(c => c && c !== "CHƯA PHÂN LỚP"));
  ASSIGN_GROUPS.forEach(g => g.classes.forEach(c => set.add(c)));
  return [...set].sort();
}

function assignTargetStudents(a) {
  const cls = (a.target_classes || []).map(c => String(c).trim().toUpperCase());
  return teacherProfiles.filter(p => p.role !== "teacher" && p.role !== "admin" && p.is_approved && cls.includes(p.class_code));
}

function drawTeacherAssignPane() {
  const pane = document.getElementById("td-pane-assign");
  if (!pane) return;
  if (window.__assignErr) {
    pane.innerHTML = `<div class="m-4 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-5 text-sm text-amber-100">
      Chưa có bảng giao bài trên Supabase. Hãy chạy file <code>supabase/migrations/20261209_assignments.sql</code> trong SQL Editor rồi mở lại tab này.</div>`;
    return;
  }
  const lessonOpts = BOOK_CURRICULUM.map(l => ({ l, n: allPracticeQuestions.filter(q => Number(q.lesson_id) === l.id).length }))
    .filter(x => x.n > 0)
    .map(x => `<option value="L:${x.l.id}">Bài ${x.l.id} (${x.n} câu trong ngân hàng)</option>`).join("");
  const topicOpts = getOrderedTopics().map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
  const mixOpts = mixedPracticeSets.map(s => `<option value="M:${escapeHtml(s.id)}">Bộ hỗn hợp ${escapeHtml(s.id)} (${s.questions.length} câu)</option>`).join("");
  const classes = assignClassOptions();
  const inp = "rounded-xl border border-gold-400/25 bg-navy-950 px-3 py-2.5 text-xs text-cream-50 focus:border-gold-400 focus:outline-none";

  pane.innerHTML = `
    <div class="space-y-5 p-1">
      <section class="rounded-2xl border border-gold-400/25 bg-navy-950/70 p-4 sm:p-5 space-y-3">
        <h3 class="font-display text-sm font-black text-gold-200">➕ Giao bài mới</h3>
        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input id="as-title" class="${inp} sm:col-span-2" placeholder="Tên bài giao (VD: Tuần 3 · Khung thì)" />
          <select id="as-kind" onchange="assignKindChanged()" class="${inp} sm:col-span-2">
            <option value="lesson">📘 Lý thuyết + bài tập (theo bài giáo trình)</option>
            <option value="practice">🎲 Bài tập (ngẫu nhiên / bộ hỗn hợp)</option>
            <option value="vocab">📖 Từ vựng (theo chủ đề)</option>
          </select>
          <select id="as-lesson" data-kind="lesson" class="${inp}">${lessonOpts.replace(/value="L:/g, 'value="')}</select>
          <select id="as-source" data-kind="practice" class="${inp} hidden">
            <option value="R:ALL">🎲 Ngẫu nhiên toàn ngân hàng</option>
            ${mixOpts}
          </select>
          <select id="as-topic" data-kind="vocab" class="${inp} hidden">${topicOpts}</select>
          <label data-kind="lesson practice" class="flex items-center gap-2 text-[11px] font-bold text-slate-400">Số câu
            <input id="as-count" type="number" min="5" max="50" value="15" class="${inp} w-24" title="Số câu bốc ngẫu nhiên" />
          </label>
          <label data-kind="vocab" class="hidden flex items-center gap-2 text-[11px] font-bold text-slate-400">Đạt tối thiểu (%)
            <input id="as-minacc" type="number" min="1" max="100" value="80" class="${inp} w-24" />
          </label>
          <p data-kind="vocab" class="hidden text-[11px] text-slate-500 sm:col-span-2">Học viên làm Trắc nghiệm hoặc Luyện gõ đúng chủ đề này. Có 1 lượt đạt đủ % là tính hoàn thành (Flashcard không tính).</p>
          <p data-kind="lesson" class="text-[11px] text-slate-500 sm:col-span-2">Học viên xem lý thuyết của bài trước, rồi làm đề được bốc sẵn từ bài đó.</p>
          <label class="text-[11px] font-bold text-slate-400 sm:col-span-2">Hạn nộp (tự điền)
            <input id="as-due" type="datetime-local" class="${inp} mt-1 w-full" />
          </label>
        </div>
        <div>
          <p class="mb-1.5 text-[11px] font-bold text-slate-400">Giao cho</p>
          <div class="flex flex-wrap gap-2">
            ${ASSIGN_GROUPS.map((g, i) => `<button type="button" onclick="assignPickGroup(${i})" class="rounded-lg border border-gold-400/35 bg-gold-400/10 px-3 py-1.5 text-[11px] font-extrabold text-gold-200 hover:bg-gold-400/20">${escapeHtml(g.label)}</button>`).join("")}
          </div>
          <div class="mt-2 flex flex-wrap gap-2" id="as-classes">
            ${classes.map(c => `<label class="inline-flex items-center gap-1.5 rounded-lg border border-gold-400/20 bg-navy-900 px-2.5 py-1.5 text-[11px] font-bold text-cream-50"><input type="checkbox" value="${escapeHtml(c)}" class="accent-amber-400"> ${escapeHtml(c)}</label>`).join("")}
          </div>
        </div>
        <button type="button" onclick="createAssignment(this)" class="gold-gradient-bg rounded-xl px-5 py-2.5 text-xs font-extrabold text-[#0A1526] transition hover:brightness-105 active:scale-95">📌 Giao bài</button>
        <p class="text-[11px] text-slate-500">Câu hỏi được bốc 1 lần lúc giao, cả lớp làm cùng một đề. Học viên nộp lần đầu được tính điểm.</p>
      </section>
      <section class="space-y-3">
        <h3 class="font-display text-sm font-black text-gold-200">📋 Bài đã giao (${assignList.length})</h3>
        ${assignList.length ? assignList.map(drawAssignCard).join("") : `<p class="rounded-xl border border-dashed border-gold-400/25 p-6 text-center text-xs text-slate-400">Chưa có bài nào được giao.</p>`}
      </section>
    </div>`;
  markAssignmentsSeen();
}

function assignKindChanged() {
  const k = document.getElementById("as-kind").value;
  document.querySelectorAll("#td-pane-assign [data-kind]").forEach(el => {
    el.classList.toggle("hidden", !el.dataset.kind.split(" ").includes(k));
  });
}

function assignPickGroup(i) {
  const g = ASSIGN_GROUPS[i]; if (!g) return;
  document.querySelectorAll("#as-classes input").forEach(cb => { cb.checked = g.classes.includes(cb.value); });
}

function drawAssignCard(a) {
  const students = assignTargetStudents(a);
  const subMap = assignDoneMap(a);
  const done = students.filter(p => subMap.has(p.id));
  const open = assignOpenId === a.id;
  const pct = students.length ? Math.round(done.length / students.length * 100) : 0;
  let detail = "";
  if (open) {
    const dueMs = a.due_at ? new Date(a.due_at).getTime() : null;
    const pending = students.filter(p => !subMap.has(p.id));
    detail = `
      <div class="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <p class="mb-1 text-[11px] font-extrabold text-emerald-300">✅ Đã nộp (${done.length})</p>
          <div class="space-y-1">${done.map(p => {
            const s = subMap.get(p.id); const late = dueMs && new Date(s.submitted_at).getTime() > dueMs;
            return `<div class="flex items-center justify-between gap-2 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px]"><span class="font-bold text-cream-50">${escapeHtml(p.full_name || p.email || "Học viên")}</span><span class="text-slate-300">${s.correct}/${s.total} · ${assignFmt(s.submitted_at)}${late ? ' <b class="text-rose-300">trễ</b>' : ""}</span></div>`;
          }).join("") || '<p class="text-[11px] text-slate-500">Chưa có ai.</p>'}</div>
        </div>
        <div>
          <p class="mb-1 text-[11px] font-extrabold text-amber-300">⏳ Chưa nộp (${pending.length})</p>
          <div class="space-y-1">${pending.map(p => `<div class="rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-200">${escapeHtml(p.full_name || p.email || "Học viên")} <span class="font-normal text-slate-500">${escapeHtml(p.class_code)}</span></div>`).join("") || '<p class="text-[11px] text-slate-500">Cả lớp đã nộp 🎉</p>'}</div>
          ${pending.length ? `<button type="button" onclick="copyAssignPending('${a.id}')" class="mt-2 rounded-lg border border-gold-400/30 px-3 py-1.5 text-[11px] font-bold text-gold-200 hover:bg-gold-400/10">📋 Sao chép danh sách chưa nộp</button>` : ""}
        </div>
      </div>
      <div class="mt-3 flex gap-2">
        <button type="button" onclick="toggleAssignmentActive('${a.id}', ${a.is_active ? "false" : "true"})" class="rounded-lg border border-gold-400/30 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/5">${a.is_active ? "⏸ Đóng bài" : "▶ Mở lại"}</button>
        <button type="button" onclick="deleteAssignment('${a.id}')" class="rounded-lg border border-rose-400/40 px-3 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/10">🗑 Xóa</button>
      </div>`;
  }
  return `
    <div class="rounded-2xl border border-gold-400/20 bg-navy-950/70 p-4 ${a.is_active ? "" : "opacity-60"}">
      <button type="button" class="flex w-full flex-col gap-2 text-left sm:flex-row sm:items-center sm:justify-between" onclick="toggleAssignDetail('${a.id}')">
        <span>
          <span class="block text-sm font-extrabold text-cream-50">${escapeHtml(a.title)}${a.is_active ? "" : " (đã đóng)"}</span>
          <span class="block text-[11px] text-slate-400">${escapeHtml((a.target_classes || []).join(" + "))} · ${ASSIGN_KIND_LABEL[a.kind] || ASSIGN_KIND_LABEL.practice} · ${escapeHtml(assignDetailText(a))} · hạn ${assignDueText(a)}${assignIsOverdue(a) ? ' <b class="text-rose-300">(quá hạn)</b>' : ""}</span>
        </span>
        <span class="text-xs font-extrabold ${pct === 100 ? "text-emerald-300" : "text-gold-200"}">${done.length}/${students.length} đã nộp</span>
      </button>
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-navy-900"><div class="h-full rounded-full bg-emerald-400" style="width:${pct}%"></div></div>
      ${detail}
    </div>`;
}

function toggleAssignDetail(id) { assignOpenId = assignOpenId === id ? null : id; drawTeacherAssignPane(); }

function copyAssignPending(id) {
  const a = assignList.find(x => x.id === id); if (!a) return;
  const done = new Set(assignDoneMap(a).keys());
  const txt = `Chưa nộp "${a.title}" (hạn ${assignDueText(a)}):\n` + assignTargetStudents(a).filter(p => !done.has(p.id)).map(p => `- ${p.full_name || p.email} (${p.class_code})`).join("\n");
  (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => showToast("Đã sao chép danh sách chưa nộp.", "success")).catch(() => showToast("Không sao chép được, hãy thử lại.", "error"));
}

async function createAssignment(btn) {
  const title = document.getElementById("as-title").value.trim();
  const kind = document.getElementById("as-kind").value;
  const count = Math.max(5, Math.min(50, parseInt(document.getElementById("as-count").value, 10) || 15));
  const dueVal = document.getElementById("as-due").value;
  const classes = [...document.querySelectorAll("#as-classes input:checked")].map(cb => cb.value);
  if (!title) return showToast("Hãy đặt tên bài giao.", "error");
  if (!classes.length) return showToast("Hãy chọn lớp/nhóm được giao.", "error");

  const row = { title, kind, target_classes: classes, due_at: dueVal ? new Date(dueVal).toISOString() : null, created_by: currentUser?.id || null };
  if (kind === "vocab") {
    row.vocab_topic = document.getElementById("as-topic").value;
    if (!row.vocab_topic) return showToast("Hãy chọn chủ đề từ vựng.", "error");
    row.min_accuracy = Math.max(1, Math.min(100, parseInt(document.getElementById("as-minacc").value, 10) || 80));
    row.source_label = `Từ vựng: ${row.vocab_topic}`;
    row.question_ids = [];
  } else {
    let pool, label;
    if (kind === "lesson") {
      const id = Number(document.getElementById("as-lesson").value);
      pool = allPracticeQuestions.filter(q => Number(q.lesson_id) === id);
      const l = BOOK_CURRICULUM.find(b => b.id === id); label = l ? `Bài ${l.id}` : `Bài ${id}`;
      row.lesson_id = id;
    } else {
      const src = document.getElementById("as-source").value;
      if (src.startsWith("M:")) {
        const set = mixedPracticeSets.find(x => x.id === src.slice(2)); pool = set ? set.questions : []; label = `Bộ hỗn hợp ${src.slice(2)}`;
      } else { pool = allPracticeQuestions; label = "Ngẫu nhiên toàn ngân hàng"; }
    }
    if (!pool.length) return showToast("Nguồn này chưa có câu hỏi.", "error");
    row.source_label = label;
    row.question_ids = shuffleArr(pool).slice(0, count).map(q => String(q.id));
  }

  btn.disabled = true;
  const { error } = await supabaseClient.from("assignments").insert(row);
  btn.disabled = false;
  if (error) { console.error(error); return showToast("Không giao được bài: " + error.message, "error"); }
  showToast(`Đã giao "${title}" cho ${classes.join(" + ")}.`, "success");
  await loadAssignmentsTeacher(); drawTeacherAssignPane();
}

async function toggleAssignmentActive(id, active) {
  const { error } = await supabaseClient.from("assignments").update({ is_active: active }).eq("id", id);
  if (error) return showToast("Không cập nhật được: " + error.message, "error");
  await loadAssignmentsTeacher(); drawTeacherAssignPane();
}
async function deleteAssignment(id) {
  if (!confirm("Xóa bài giao này và toàn bộ bài nộp của nó?")) return;
  const { error } = await supabaseClient.from("assignments").delete().eq("id", id);
  if (error) return showToast("Không xóa được: " + error.message, "error");
  assignOpenId = null; await loadAssignmentsTeacher(); drawTeacherAssignPane();
}

/* Thông báo cho giảng viên: bài nộp mới kể từ lần xem trước */
function markAssignmentsSeen() {
  try { localStorage.setItem(ASSIGN_SEEN_KEY, new Date().toISOString()); } catch (e) {}
  setAssignBadge(0);
}
function setAssignBadge(n) {
  const b = document.getElementById("td-assign-badge");
  if (!b) return;
  b.textContent = n > 99 ? "99+" : String(n);
  b.classList.toggle("hidden", !n);
}
async function checkAssignmentNotifications() {
  if (!supabaseClient || !isTeacherUser()) return;
  let seen = null; try { seen = localStorage.getItem(ASSIGN_SEEN_KEY); } catch (e) {}
  if (!seen) { markAssignmentsSeen(); return; }
  const { data, error } = await supabaseClient.from("assignment_submissions").select("assignment_id, user_id, submitted_at").gt("submitted_at", seen);
  if (error || !data?.length) return;
  setAssignBadge(data.length);
  showToast(`🔔 Có ${data.length} bài nộp mới từ học viên. Mở tab "Giao bài" để xem.`, "gold");
}

/* ==================== HỌC VIÊN ==================== */
async function renderStudentAssignments() {
  const box = document.getElementById("practice-assignments");
  if (!box) return;
  if (!supabaseClient || !currentUser || isTeacherUser() || !hasFullAccess()) { box.classList.add("hidden"); return; }
  const a = await supabaseClient.from("assignments").select("*").eq("is_active", true).order("due_at", { ascending: true, nullsFirst: false });
  if (a.error || !a.data?.length) { box.classList.add("hidden"); return; }
  const s = await supabaseClient.from("assignment_submissions").select("*").eq("user_id", currentUser.id);
  assignList = a.data; assignSubs = s.error ? [] : (s.data || []);
  const subMap = new Map(assignSubs.map(x => [x.assignment_id, x]));
  const vocabList = assignList.filter(x => x.kind === "vocab");
  if (vocabList.length) {
    const since = vocabList.reduce((m, x) => (x.created_at < m ? x.created_at : m), vocabList[0].created_at);
    const lg = await supabaseClient.from("study_logs").select("activity_type, topic, score, total_questions, created_at")
      .eq("user_id", currentUser.id).gte("created_at", since).limit(2000);
    vocabList.forEach(x => { const b = assignVocabBest(x, lg.data || []); if (b) subMap.set(x.id, b); });
  }
  const rows = assignList.map(x => {
    const sub = subMap.get(x.id);
    const over = assignIsOverdue(x);
    const right = sub
      ? `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300">✓ ${sub.correct}/${sub.total}</span>`
      : `<span class="font-display text-xs font-extrabold text-gold-200">${over ? "Làm bù →" : "Làm bài →"}</span>`;
    return `<button onclick="${x.kind === "vocab" ? "startVocabAssignment" : "startAssignment"}('${x.id}')" class="topic-card flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left">
      <span><span class="block text-sm font-extrabold text-cream-50">${escapeHtml(x.title)}</span>
      <span class="block text-[11px] text-slate-400">${ASSIGN_KIND_LABEL[x.kind] || ASSIGN_KIND_LABEL.practice}${x.kind === "vocab" ? " · " + escapeHtml(x.vocab_topic) + " · ≥ " + (x.min_accuracy || 80) + "%" : ""}</span>
      <span class="block text-[11px] ${over && !sub ? "text-rose-300" : "text-slate-400"}">Hạn: ${assignDueText(x)}${over && !sub ? " · đã quá hạn" : ""}</span></span>${right}</button>`;
  }).join("");
  const todo = assignList.filter(x => !subMap.has(x.id)).length;
  box.classList.remove("hidden");
  box.innerHTML = `<div class="royal-card rounded-3xl p-5 sm:p-6 space-y-3">
    <h3 class="font-display text-base font-black text-cream-50">📌 Bài được giao ${todo ? `<span class="ml-1 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-extrabold text-white">${todo} chưa làm</span>` : ""}</h3>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">${rows}</div></div>`;
}

function startAssignment(id) {
  const a = assignList.find(x => x.id === id); if (!a) return;
  whenPracticeReady(() => {
    const pool = allQuestionPoolForAssign();
    const qs = (a.question_ids || []).map(i => pool.get(String(i))).filter(Boolean);
    if (!qs.length) return showToast("Đề này chưa tải được câu hỏi, hãy thử lại sau ít phút.", "error");
    activeAssignment = { ...a, questions: qs };
    activeMixedSetId = null;
    activePracticeLessonId = "ASSIGN";
    practiceDiffFilter = "ALL";
    const showTheory = a.kind === "lesson" && a.lesson_id && LESSON_THEORY[a.lesson_id];
    const view = document.getElementById("practice-view");
    const headerSec = view.querySelector("section.royal-card");
    const grid = document.getElementById("practice-lessons-grid");
    if (headerSec) headerSec.classList.add("hidden");
    if (grid) grid.classList.add("hidden");
    document.getElementById("practice-assignments")?.classList.add("hidden");
    let ws = document.getElementById("practice-workspace");
    if (!ws) { ws = document.createElement("div"); ws.id = "practice-workspace"; ws.className = "space-y-6"; view.appendChild(ws); }
    ws.classList.remove("hidden");
    ws.innerHTML = `
      <div class="royal-card flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
        <button onclick="leaveAssignment()" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/35 bg-navy-900/90 px-4 py-2 text-xs sm:text-sm font-bold text-gold-200 hover:bg-navy-800 active:scale-95">← Danh sách bài</button>
        <h2 class="font-display text-base sm:text-xl font-black text-cream-50">📌 ${escapeHtml(a.title)}</h2>
      </div>
      ${showTheory ? `<div id="assign-theory" class="space-y-4">${renderTheoryHtml(a.lesson_id, 0)}
        <div class="text-center"><button onclick="beginAssignmentQuiz()" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">Đã xem xong, làm bài được giao →</button></div></div>` : ""}
      <div id="assign-quiz" class="royal-card rounded-3xl p-5 sm:p-7 ${showTheory ? "hidden" : ""}"><div id="pquiz-body"></div></div>`;
    if (!showTheory) startPracticeQuizSession();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
function beginAssignmentQuiz() {
  document.getElementById("assign-theory")?.classList.add("hidden");
  document.getElementById("assign-quiz")?.classList.remove("hidden");
  startPracticeQuizSession();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
// Từ vựng: mở chủ đề được giao; hoàn thành tự được ghi nhận từ lượt Trắc nghiệm/Luyện gõ
function startVocabAssignment(id) {
  const a = assignList.find(x => x.id === id); if (!a) return;
  switchMainSection("vocab");
  if (typeof openTopic === "function") openTopic(a.vocab_topic);
  showToast(`Làm Trắc nghiệm hoặc Luyện gõ chủ đề này, đạt ≥ ${a.min_accuracy || 80}% để hoàn thành bài được giao.`, "gold");
}
function leaveAssignment() { activeAssignment = null; renderPracticeLessonsGrid(); }

// Gọi từ finishPracticeQuiz khi đang làm bài được giao
async function submitAssignmentResult(correct, total) {
  const a = activeAssignment;
  if (!a || !supabaseClient || !currentUser) return;
  const exists = assignSubs.some(s => s.assignment_id === a.id);
  if (exists) return; // chỉ tính lần nộp đầu
  const { error } = await supabaseClient.from("assignment_submissions").insert({ assignment_id: a.id, user_id: currentUser.id, correct, total });
  if (error) { console.error(error); showToast("Chưa ghi nhận được bài nộp: " + error.message, "error"); return; }
  assignSubs.push({ assignment_id: a.id, user_id: currentUser.id, correct, total, submitted_at: new Date().toISOString() });
  showToast("✅ Đã nộp bài cho Giảng viên!", "success");
}
