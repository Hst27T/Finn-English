/* =========================================================================
   TEACHER RESOURCE ADMIN & BI-WEEKLY RANKING DASHBOARD
   ========================================================================= */
let teacherLogsVisibleLimit = 150;

function openAdminModal(tab = "sheets") {
  if (!isTeacherUser()) {
    showToast("Tính năng này chỉ dành cho tài khoản Giảng viên.", "error");
    return;
  }
  const modal = document.getElementById("admin-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.getElementById("sheet-url-input").value = getActiveSheetUrl();
  updateAdminDetectedSummary();
  switchAdminTab(tab);
}

function closeAdminModal() {
  const modal = document.getElementById("admin-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function switchAdminTab(tab) {
  const tSheets = document.getElementById("admin-tab-sheets");
  const tConvert = document.getElementById("admin-tab-convert");
  const pSheets = document.getElementById("admin-pane-sheets");
  const pConvert = document.getElementById("admin-pane-convert");

  if (tab === "convert") {
    tConvert.className = "rounded-lg py-2.5 text-xs font-extrabold gold-gradient-bg text-[#0A1526]";
    tSheets.className = "rounded-lg py-2.5 text-xs font-extrabold text-slate-400 hover:text-cream-50";
    pConvert.classList.remove("hidden");
    pSheets.classList.add("hidden");
  } else {
    tSheets.className = "rounded-lg py-2.5 text-xs font-extrabold gold-gradient-bg text-[#0A1526]";
    tConvert.className = "rounded-lg py-2.5 text-xs font-extrabold text-slate-400 hover:text-cream-50";
    pSheets.classList.remove("hidden");
    pConvert.classList.add("hidden");
  }
}

async function saveAndFetchSheetUrl() {
  const url = document.getElementById("sheet-url-input").value.trim();
  if (!url) {
    showToast("Vui lòng dán đường link Google Sheets (CSV hoặc TSV).", "error");
    return;
  }
  localStorage.setItem(CUSTOM_SHEET_KEY, url);
  localStorage.removeItem(CACHE_KEY_DATA);
  localStorage.removeItem(CACHE_KEY_TIME);
  await finnCacheDelete(FINN_IDB_VOCAB_KEY);
  await loadVocabulary(true);
}

async function clearVocabCacheAndReload() {
  localStorage.removeItem(CACHE_KEY_DATA);
  localStorage.removeItem(CACHE_KEY_TIME);
  await Promise.all([
    finnCacheDelete(FINN_IDB_VOCAB_KEY),
    finnCacheDelete(FINN_IDB_PRACTICE_KEY)
  ]);
  await Promise.all([
    loadVocabulary(true),
    loadPracticeQuestions(true)
  ]);
}

async function resetCustomSheetUrl() {
  localStorage.removeItem(CUSTOM_SHEET_KEY);
  localStorage.removeItem(LEGACY_SHEET_KEY);
  localStorage.removeItem(CACHE_KEY_DATA);
  localStorage.removeItem(CACHE_KEY_TIME);
  await finnCacheDelete(FINN_IDB_VOCAB_KEY);
  document.getElementById("sheet-url-input").value = DEFAULT_GOOGLE_SHEET_CSV_URL;
  await loadVocabulary(false);
  showToast("Đã xóa link test và quay về cấu hình mặc định.", "info");
}

function extractTopicFromHtmlText(htmlText, fileName) {
  let topicName = "";
  const titleMatch = htmlText.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch) {
    topicName = titleMatch[1].replace(/Finn\s*Toeic\s*[-–:]\s*/i, "").trim();
  }
  if (!topicName) {
    topicName = fileName.replace(/\.html?$/i, "").trim();
  }

  const listMatch = htmlText.match(/const\s+originalWordsList\s*=\s*(\[[\s\S]*?\]);/);
  if (!listMatch) return { topicName, words: [] };

  let rawArr = [];
  try {
    rawArr = new Function("return " + listMatch[1])();
  } catch (e) {
    console.error("Parse originalWordsList failed for", fileName, e);
    return { topicName, words: [] };
  }

  const words = (Array.isArray(rawArr) ? rawArr : []).map(item => {
    const cleanNotes = (item.notes || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?b>/gi, "")
      .replace(/<\/?strong>/gi, "")
      .trim();

    let extractedExample = (item.example || "").trim();
    if (!extractedExample && cleanNotes) {
      const exMatch = cleanNotes.match(/^Ex:\s*([^\n]+)/i);
      if (exMatch) extractedExample = exMatch[1].trim();
    }

    return {
      topic: topicName,
      word: (item.word || "").trim(),
      phonetic: (item.phonetic || "").trim(),
      part_of_speech: (item.type || item.part_of_speech || "").trim(),
      meaning: (item.vietnamese || item.meaning || "").trim(),
      example: extractedExample,
      level: (item.level || "600+").trim(),
      synonyms: (item.synonyms || "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/?b>/gi, "")
        .replace(/<\/?strong>/gi, "")
        .trim(),
      notes: cleanNotes
    };
  }).filter(w => w.word && w.meaning);

  return { topicName, words };
}

async function handleHtmlFilesSelected(fileList) {
  if (!fileList || !fileList.length) return;
  convertedRows = [];
  const breakdown = [];

  for (const file of Array.from(fileList)) {
    const text = await file.text();
    const { topicName, words } = extractTopicFromHtmlText(text, file.name);
    if (words.length > 0) {
      convertedRows.push(...words);
      breakdown.push({ topicName, count: words.length });
    }
  }

  const box = document.getElementById("convert-preview-box");
  if (!convertedRows.length) {
    box.classList.add("hidden");
    showToast("Không tìm thấy dữ liệu originalWordsList trong các file đã chọn.", "error");
    return;
  }

  box.classList.remove("hidden");
  document.getElementById("convert-summary-text").textContent =
    `✓ Đã trích xuất thành công ${convertedRows.length} từ vựng từ ${breakdown.length} file Topic!`;
  document.getElementById("convert-topics-breakdown").innerHTML = breakdown.map(b =>
    `<span class="rounded-lg border border-gold-400/30 bg-navy-900 px-2.5 py-1 text-gold-200 font-semibold">${escapeHtml(b.topicName)} (${b.count} từ)</span>`
  ).join("");
}

function downloadConvertedCSV() {
  if (!convertedRows.length) return;
  const headers = ["topic", "word", "phonetic", "part_of_speech", "meaning", "example", "level", "synonyms", "notes"];
  const lines = [headers.join(",")];
  convertedRows.forEach(r => {
    lines.push(headers.map(h => csvEscape(r[h])).join(","));
  });
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "FinnTOEIC_Vocab.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Đã tải file FinnTOEIC_Vocab.csv! Bạn có thể nhập thẳng vào Google Sheets.", "success");
}

/* ==================== TEACHER DASHBOARD ==================== */
async function openTeacherModal() {
  if (!isTeacherUser()) {
    showToast("Tính năng này chỉ dành cho tài khoản Giảng viên.", "error");
    return;
  }
  const modal = document.getElementById("teacher-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  teacherSelectedStudentId = null;
  teacherLogsVisibleLimit = 150;
  switchTeacherTab("students");
  await fetchTeacherData(false);
  if (typeof checkAssignmentNotifications === "function") checkAssignmentNotifications();
}

function closeTeacherModal() {
  const modal = document.getElementById("teacher-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function switchTeacherTab(tab) {
  if (!["students", "logs", "listening", "assign"].includes(tab)) tab = "students";
  teacherActiveTab = tab;
  const activeCls = "rounded-lg px-3.5 py-2 text-xs font-extrabold gold-gradient-bg text-[#0A1526]";
  const idleCls = "rounded-lg px-3.5 py-2 text-xs font-extrabold text-slate-400 hover:text-cream-50";
  ["students", "logs", "listening", "assign"].forEach(t => {
    const btn = document.getElementById(`td-tab-${t}`);
    const pane = document.getElementById(`td-pane-${t}`);
    if (btn) btn.className = t === tab ? activeCls : idleCls;
    if (pane) pane.classList.toggle("hidden", t !== tab);
  });
  // Bộ lọc & số liệu nhanh: chỉ hiện ô liên quan tới tab đang xem
  const noFilter = tab === "listening" || tab === "assign";
  document.getElementById("td-filters-row")?.classList.toggle("hidden", noFilter);
  document.getElementById("td-kpi-row")?.classList.toggle("hidden", noFilter);
  document.querySelectorAll("#td-filters-row [data-scope]").forEach(el => {
    el.classList.toggle("hidden", !el.dataset.scope.split(" ").includes(tab));
  });
  if (!noFilter) renderTeacherDashboard();
  if (tab === "assign" && typeof renderTeacherAssignPane === "function") renderTeacherAssignPane();
  if (tab === "listening" && typeof renderTeacherListeningPane === "function") renderTeacherListeningPane();
}

async function fetchTeacherData(showFeedback = false) {
  if (!supabaseClient || !isTeacherUser()) return;
  const tbody = document.getElementById("td-students-tbody");
  tbody.innerHTML = `<tr><td colspan="10" class="px-4 py-10 text-center text-slate-400">Đang tải toàn bộ dữ liệu lớp học từ Supabase...</td></tr>`;

  try {
    const profData = await fetchAllTableRows(() =>
      supabaseClient
        .from("profiles")
        .select("*")
        .order("total_xp", { ascending: false })
        .order("id", { ascending: true })
    );

    const logsData = await fetchAllTableRows(() =>
      supabaseClient
        .from("study_logs")
        .select("id, user_id, activity_type, topic, score, total_questions, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
    );

    teacherProfiles = (profData || []).map(p => ({
      ...p,
      class_code: (p.class_code || "CHƯA PHÂN LỚP").trim().toUpperCase(),
      is_approved: Boolean(p.is_approved)
    }));
    teacherLogs = logsData || [];
    teacherLogsVisibleLimit = 150;

    populateTeacherFilterDropdowns();
    renderTeacherDashboard();
    if (showFeedback) {
      showToast(
        `Đã đồng bộ đủ ${teacherProfiles.length} học viên & ${teacherLogs.length.toLocaleString("vi-VN")} lượt học!`,
        "success"
      );
    }
  } catch (err) {
    console.error("Teacher fetch error:", err);
    tbody.innerHTML = `<tr><td colspan="10" class="px-4 py-10 text-center text-rose-300">Không thể tải dữ liệu. Hãy kiểm tra quyền SQL Giảng viên trên Supabase.</td></tr>`;
  }
}

function populateTeacherFilterDropdowns() {
  const classSelect = document.getElementById("teacher-filter-class");
  const topicSelect = document.getElementById("teacher-filter-topic");
  const seasonSelect = document.getElementById("teacher-filter-season");

  const prevClass = classSelect.value;
  const prevTopic = topicSelect.value;

  const classes = [...new Set(teacherProfiles.map(p => p.class_code).filter(Boolean))].sort();
  classSelect.innerHTML = `<option value="ALL">🏫 Tất cả các lớp (${classes.length})</option>` +
    classes.map(c => `<option value="${escapeHtml(c)}">Lớp ${escapeHtml(c)}</option>`).join("");
  if (classes.includes(prevClass)) classSelect.value = prevClass;

  const topics = [...new Set(teacherLogs.map(l => l.topic).filter(Boolean))].sort();
  topicSelect.innerHTML = `<option value="ALL">📚 Tất cả chủ đề (${topics.length})</option>` +
    topics.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
  if (topics.includes(prevTopic)) topicSelect.value = prevTopic;

  if (seasonSelect) {
    const curS = getSeasonInfo(0);
    const prevS = getSeasonInfo(-1);
    const prevVal = seasonSelect.value || "CURRENT";
    seasonSelect.innerHTML = `
      <option value="CURRENT">🏆 ${escapeHtml(curS.label)} • Còn ${curS.daysLeft} ngày</option>
      <option value="PREVIOUS">🎁 Đợt trước: ${escapeHtml(prevS.rangeText)} (Chốt thưởng)</option>
      <option value="ALL_TIME">👑 Toàn thời gian (Tổng XP tích lũy)</option>
    `;
    seasonSelect.value = prevVal;
  }
}

const TEACHER_INACTIVE_DAYS = 7; // quá số ngày này không học → gắn cờ "lâu chưa học"

function newTeacherStats() {
  return { count: 0, realCount: 0, fcCount: 0, score: 0, total: 0, seasonXP: 0, lastAt: null, bySkill: { vocab: 0, grammar: 0, listening: 0 } };
}
function addLogToTeacherStats(st, l) {
  st.count++;
  if (l.activity_type === "flashcard") st.fcCount++; else st.realCount++;
  const sk = getActivitySkill(l.activity_type);
  if (l.activity_type !== "flashcard" && st.bySkill[sk] !== undefined) st.bySkill[sk]++;
  st.score += Number(l.score || 0);
  st.total += Number(l.total_questions || 0);
  st.seasonXP += Number(l.score || 0) * getXpPerCorrect(l.activity_type);
  if (!st.lastAt) st.lastAt = l.created_at;
}
// Số ngày kể từ lần học gần nhất (null = chưa từng học). Dùng ngày học lưu trên hồ sơ (không phụ thuộc bộ lọc đợt).
function daysSinceLastStudy(p) {
  const d = p.last_study_date ? new Date(String(p.last_study_date).slice(0, 10) + "T00:00:00") : null;
  if (!d || isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}
function isInactiveStudent(p) {
  if (TEACHER_EMAILS.includes((p.email || "").toLowerCase())) return false;
  if (getProfileStatus(p) === "revoked") return false;
  const d = daysSinceLastStudy(p);
  return d === null || d >= TEACHER_INACTIVE_DAYS;
}

function getFilteredTeacherData() {
  const selectedClass = document.getElementById("teacher-filter-class").value;
  const selectedStatus = document.getElementById("teacher-filter-status").value;
  const selectedTopic = document.getElementById("teacher-filter-topic").value;
  const selectedSkill = document.getElementById("teacher-filter-skill")?.value || "ALL";
  const selectedSeason = document.getElementById("teacher-filter-season")?.value || "CURRENT";
  const searchQ = (document.getElementById("teacher-search-input").value || "").trim().toLowerCase();

  const profileMap = {};
  teacherProfiles.forEach(p => { profileMap[p.id] = p; });

  const filteredProfiles = teacherProfiles.filter(p => {
    if (selectedClass !== "ALL" && p.class_code !== selectedClass) return false;
    const isRowTeacher = TEACHER_EMAILS.includes((p.email || "").toLowerCase());
    const st = isRowTeacher ? "approved" : getProfileStatus(p);
    if (selectedStatus === "APPROVED" && st !== "approved") return false;
    if (selectedStatus === "PENDING" && st !== "pending") return false;
    if (selectedStatus === "REVOKED" && st !== "revoked") return false;
    if (selectedStatus === "INACTIVE" && !isInactiveStudent(p)) return false;
    if (searchQ) {
      const matchName = (p.full_name || "").toLowerCase().includes(searchQ);
      const matchEmail = (p.email || "").toLowerCase().includes(searchQ);
      const matchClass = (p.class_code || "").toLowerCase().includes(searchQ);
      if (!matchName && !matchEmail && !matchClass) return false;
    }
    return true;
  });

  const allowedUserIds = new Set(filteredProfiles.map(p => p.id));

  let minMs = 0, maxMs = Infinity;
  if (selectedSeason === "CURRENT") {
    const s = getSeasonInfo(0);
    minMs = s.startDate.getTime();
    maxMs = s.endDate.getTime();
  } else if (selectedSeason === "PREVIOUS") {
    const s = getSeasonInfo(-1);
    minMs = s.startDate.getTime();
    maxMs = s.endDate.getTime();
  }

  const filteredLogs = teacherLogs.filter(l => {
    if (!allowedUserIds.has(l.user_id)) return false;
    if (teacherActiveTab === "logs") {   // lọc chủ đề/kỹ năng chỉ dành cho Nhật ký, không làm lệch XP ở tab Học viên
      if (selectedTopic !== "ALL" && l.topic !== selectedTopic) return false;
      if (selectedSkill !== "ALL" && getActivitySkill(l.activity_type) !== selectedSkill) return false;
    }
    if (teacherSelectedStudentId && l.user_id !== teacherSelectedStudentId) return false;
    if (selectedSeason !== "ALL_TIME" && l.created_at) {
      const t = new Date(l.created_at).getTime();
      if (t < minMs || t > maxMs) return false;
    }
    return true;
  });

  return { filteredProfiles, filteredLogs, profileMap, selectedSeason };
}

function filterLogsByStudent(userId, studentName) {
  teacherSelectedStudentId = userId;
  teacherLogsVisibleLimit = 150;
  const banner = document.getElementById("td-student-filter-banner");
  document.getElementById("td-student-filter-label").textContent = `Đang xem nhật ký chi tiết của học viên: ${studentName}`;
  banner.classList.remove("hidden");
  banner.classList.add("flex");
  switchTeacherTab("logs");
  renderTeacherDashboard();
}

function clearTeacherStudentFilter() {
  teacherSelectedStudentId = null;
  teacherLogsVisibleLimit = 150;
  const banner = document.getElementById("td-student-filter-banner");
  banner.classList.add("hidden");
  banner.classList.remove("flex");
  renderTeacherDashboard();
}

function setTeacherStatusChip(v) {
  const sel = document.getElementById("teacher-filter-status");
  if (sel) sel.value = v;
  renderTeacherDashboard();
}
function renderTeacherStatusChips() {
  const box = document.getElementById("td-status-chips");
  if (!box) return;
  const people = teacherProfiles.filter(p => !TEACHER_EMAILS.includes((p.email || "").toLowerCase()));
  const n = { PENDING: 0, INACTIVE: 0, REVOKED: 0 };
  people.forEach(p => {
    const st = getProfileStatus(p);
    if (st === "pending") n.PENDING++;
    if (st === "revoked") n.REVOKED++;
    if (isInactiveStudent(p)) n.INACTIVE++;
  });
  const cur = document.getElementById("teacher-filter-status")?.value || "ALL";
  const chip = (v, label, cnt, warn) => {
    const on = cur === v;
    const cls = on ? "gold-gradient-bg text-[#0A1526]"
      : (warn && cnt ? "border border-amber-400/50 bg-amber-500/15 text-amber-200" : "border border-gold-400/25 bg-navy-950 text-slate-300 hover:text-cream-50");
    return `<button type="button" onclick="setTeacherStatusChip('${v}')" class="rounded-full px-3 py-1 text-[11px] font-extrabold transition ${cls}">${label}${cnt === null ? "" : ` (${cnt})`}</button>`;
  };
  box.innerHTML = chip("ALL", "Tất cả", people.length) + chip("PENDING", "⏳ Chờ duyệt", n.PENDING, true)
    + chip("APPROVED", "✅ Đã duyệt", people.length - n.PENDING - n.REVOKED)
    + chip("INACTIVE", `💤 Lâu chưa học (≥ ${TEACHER_INACTIVE_DAYS} ngày)`, n.INACTIVE, true)
    + (n.REVOKED ? chip("REVOKED", "⛔ Đã hủy", n.REVOKED) : "");
}

function loadMoreTeacherLogs() {
  teacherLogsVisibleLimit += 150;
  renderTeacherDashboard();
}

// Cột `status` chỉ có sau khi chạy migration (supabase/migrations). Chưa có thì chỉ dùng is_approved như cũ.
function teacherHasStatusColumn(target) {
  return Boolean(target) && target.status !== undefined;
}

async function toggleStudentApproval(userId, currentStatus) {
  if (!supabaseClient || !isTeacherUser()) return;
  const nextStatus = !currentStatus;
  const target = teacherProfiles.find(p => p.id === userId);
  try {
    const payload = { is_approved: nextStatus, updated_at: new Date().toISOString() };
    if (teacherHasStatusColumn(target)) payload.status = nextStatus ? "approved" : "pending";
    const { error } = await supabaseClient.from("profiles").update(payload).eq("id", userId);
    if (error) throw error;

    if (target) {
      target.is_approved = nextStatus;
      if (payload.status) target.status = payload.status;
    }
    renderTeacherDashboard();
    showToast(nextStatus ? "✅ Đã duyệt mở khóa toàn bộ tài nguyên cho học viên!" : "🔒 Đã khóa lại quyền truy cập của học viên.", nextStatus ? "success" : "info");
  } catch (err) {
    console.error("Toggle approval error:", err);
    showToast("Chưa cập nhật được quyền. Hãy kiểm tra lại cột is_approved trên Supabase.", "error");
  }
}

// Hủy tư cách (status = 'revoked') hoặc khôi phục. Học viên bị hủy không vào được nội dung học và không cộng được XP.
async function setStudentRevoked(userId, revoke) {
  if (!supabaseClient || !isTeacherUser()) return;
  const target = teacherProfiles.find(p => p.id === userId);
  if (!target) return;
  if (!teacherHasStatusColumn(target)) {
    showToast("Cần chạy file SQL migration (thêm cột status vào profiles) trước khi dùng Hủy tư cách.", "error");
    return;
  }
  const name = target.full_name || target.email || "học viên này";
  if (revoke && !window.confirm(`Hủy tư cách học viên của "${name}"?\nTài khoản sẽ bị chặn truy cập nội dung học và không cộng được XP. Bạn có thể khôi phục lại bất cứ lúc nào.`)) return;
  const nextStatus = revoke ? "revoked" : (target.is_approved ? "approved" : "pending");
  try {
    const { error } = await supabaseClient
      .from("profiles")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) throw error;
    target.status = nextStatus;
    renderTeacherDashboard();
    showToast(revoke ? "⛔ Đã hủy tư cách học viên." : "♻️ Đã khôi phục tư cách học viên.", revoke ? "info" : "success");
  } catch (err) {
    console.error("Revoke student error:", err);
    showToast("Chưa cập nhật được trạng thái học viên. Hãy kiểm tra quyền Giảng viên trên Supabase.", "error");
  }
}

// Xóa hẳn học viên (tài khoản + hồ sơ + lịch sử) qua hàm SQL admin_delete_student. Không thể khôi phục.
async function deleteStudentAccount(userId) {
  if (!supabaseClient || !isTeacherUser()) return;
  const target = teacherProfiles.find(p => p.id === userId);
  if (!target) return;
  if (TEACHER_EMAILS.includes((target.email || "").toLowerCase())) { showToast("Không thể xóa tài khoản Giảng viên.", "error"); return; }
  const name = target.full_name || target.email || "học viên này";
  const typed = window.prompt(
    `XÓA HẲN học viên "${name}" (${target.email || "không có email"})?\n\n` +
    `Tài khoản đăng nhập, hồ sơ, XP và toàn bộ lịch sử học sẽ bị xóa vĩnh viễn, KHÔNG khôi phục được. ` +
    `Email này có thể đăng ký lại như người mới.\n\nGõ lại đúng email để xác nhận:`
  );
  if (typed === null) return;
  if (typed.trim().toLowerCase() !== (target.email || "").trim().toLowerCase()) {
    showToast("Email gõ lại không khớp, đã hủy xóa.", "info");
    return;
  }
  try {
    const { error } = await supabaseClient.rpc("admin_delete_student", { p_user_id: userId });
    if (error) throw error;
    teacherProfiles = teacherProfiles.filter(p => p.id !== userId);
    teacherLogs = teacherLogs.filter(l => l.user_id !== userId);
    if (teacherSelectedStudentId === userId) clearTeacherStudentFilter();
    populateTeacherFilterDropdowns();
    renderTeacherDashboard();
    showToast(`🗑 Đã xóa học viên ${name} khỏi hệ thống.`, "success");
  } catch (err) {
    console.error("Delete student error:", err);
    const missing = /admin_delete_student|function|schema cache/i.test(String(err?.message || ""));
    showToast(missing
      ? "Chưa có hàm xóa trên Supabase. Hãy chạy file supabase/migrations/20261211_admin_delete_student.sql."
      : "Không xóa được học viên: " + (err?.message || "lỗi không rõ"), "error");
  }
}

function renderTeacherDashboard() {
  renderTeacherStatusChips();
  const { filteredProfiles, filteredLogs, profileMap, selectedSeason } = getFilteredTeacherData();

  let pendingCount = 0;
  let approvedCount = 0;
  let revokedCount = 0;
  filteredProfiles.forEach(p => {
    const isRowTeacher = TEACHER_EMAILS.includes((p.email || "").toLowerCase());
    const st = isRowTeacher ? "approved" : getProfileStatus(p);
    if (st === "approved") approvedCount++;
    else if (st === "revoked") revokedCount++;
    else pendingCount++;
  });

  let totalCorrect = 0;
  let totalQs = 0;
  filteredLogs.forEach(l => {
    totalCorrect += Number(l.score || 0);
    totalQs += Number(l.total_questions || 0);
  });
  const avgAcc = totalQs > 0 ? Math.round((totalCorrect / totalQs) * 100) : 0;

  document.getElementById("td-kpi-students").textContent = filteredProfiles.length;
  document.getElementById("td-kpi-approval").textContent = `${pendingCount} / ${approvedCount}${revokedCount ? ` • ${revokedCount} hủy` : ""}`;
  document.getElementById("td-kpi-sessions").textContent = filteredLogs.length.toLocaleString("vi-VN");
  document.getElementById("td-kpi-accuracy").textContent = `${avgAcc}%`;

  // Tính đủ 100% XP Đợt 2 tuần & thống kê chi tiết (tách riêng lượt làm bài thật vs. flashcard cũ)
  const statsByUser = {};
  filteredLogs.forEach(l => {
    if (!statsByUser[l.user_id]) statsByUser[l.user_id] = newTeacherStats();
    addLogToTeacherStats(statsByUser[l.user_id], l);
  });

  const sortedProfiles = [...filteredProfiles].sort((a, b) => {
    if (selectedSeason === "ALL_TIME") {
      return (b.total_xp || 0) - (a.total_xp || 0);
    }
    const aSeason = statsByUser[a.id]?.seasonXP || 0;
    const bSeason = statsByUser[b.id]?.seasonXP || 0;
    if (bSeason !== aSeason) return bSeason - aSeason;
    return (b.total_xp || 0) - (a.total_xp || 0);
  });

  const sTbody = document.getElementById("td-students-tbody");
  if (!sortedProfiles.length) {
    sTbody.innerHTML = `<tr><td colspan="10" class="px-4 py-10 text-center text-slate-400">Không có học viên nào khớp với bộ lọc hiện tại.</td></tr>`;
  } else {
    sTbody.innerHTML = sortedProfiles.map((p, idx) => {
      const st = statsByUser[p.id] || newTeacherStats();
      const userAcc = st.total > 0 ? Math.round((st.score / st.total) * 100) : null;
      const rankIcon = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      const lastStr = st.lastAt ? formatShortDateTime(st.lastAt) : (p.last_study_date || "Chưa học");
      const idleDays = daysSinceLastStudy(p);
      const inactive = isInactiveStudent(p);
      const skillLine = ["vocab", "grammar", "listening"].map(k => `${SKILLS[k].icon} ${st.bySkill[k]}`).join(" · ");
      const safeName = p.full_name || (p.email ? p.email.split("@")[0] : "Học viên");
      const isRowTeacher = TEACHER_EMAILS.includes((p.email || "").toLowerCase());
      const { current: rankTier } = getRankFromSeasonXP(st.seasonXP);
      const countTooltip = `Từ vựng ${st.bySkill.vocab} • Ngữ pháp ${st.bySkill.grammar} • Nghe ${st.bySkill.listening} • Flashcard cũ: ${st.fcCount} lượt`;

      const rowStatus = getProfileStatus(p);
      const idAttr = escapeHtml(p.id);
      const pill = "inline-flex items-center whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition";
      const iconBtn = "rounded-lg border px-1.5 py-1 text-[11px] leading-none transition";
      const revokeBtn = `<button onclick="event.stopPropagation(); setStudentRevoked('${idAttr}', true)" class="${iconBtn} border-rose-400/35 text-rose-300 hover:bg-rose-500/15" title="Hủy tư cách (chặn học & cộng XP)">⛔</button>`;
      let accessBtn;
      if (isRowTeacher) {
        accessBtn = `<span class="${pill} border border-gold-400/40 bg-gold-400/15 text-gold-200">👑 Giảng viên</span>`;
      } else if (rowStatus === "revoked") {
        accessBtn = `<div class="flex items-center gap-1"><span class="${pill} border border-rose-400/40 bg-rose-500/15 text-rose-300">⛔ Đã hủy</span><button onclick="event.stopPropagation(); setStudentRevoked('${idAttr}', false)" class="${iconBtn} border-gold-400/40 text-gold-200 hover:bg-gold-400/15" title="Khôi phục tư cách">♻️</button></div>`;
      } else if (rowStatus === "approved") {
        accessBtn = `<div class="flex items-center gap-1"><button onclick="event.stopPropagation(); toggleStudentApproval('${idAttr}', true)" class="${pill} border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-rose-500/20 hover:border-rose-400/40 hover:text-rose-200" title="Bấm để khóa lại quyền truy cập">✅ Đã duyệt</button>${revokeBtn}</div>`;
      } else {
        accessBtn = `<div class="flex items-center gap-1"><button onclick="event.stopPropagation(); toggleStudentApproval('${idAttr}', false)" class="${pill} gold-gradient-bg text-[#0A1526] shadow-sm hover:brightness-105 active:scale-95" title="Bấm để mở khóa toàn bộ tài nguyên">⏳ Duyệt ngay</button>${revokeBtn}</div>`;
      }

      const deleteBtn = isRowTeacher ? "" : `<button onclick="event.stopPropagation(); deleteStudentAccount('${idAttr}')" class="${iconBtn} border-slate-500/40 text-slate-400 hover:border-rose-400/60 hover:bg-rose-500/15 hover:text-rose-300" title="Xóa học viên khỏi hệ thống (không khôi phục được)">🗑</button>`;
      const idleText = idleDays === null ? "Chưa học" : idleDays === 0 ? "Hôm nay" : `${idleDays} ngày trước`;
      return `
        <tr onclick="filterLogsByStudent('${escapeHtml(p.id)}', '${escapeHtml(safeName)}')" class="cursor-pointer transition hover:bg-navy-800/70" title="Bấm để xem nhật ký của học viên này">
          <td class="px-3 py-2 text-center font-display font-extrabold text-gold-200">${rankIcon}</td>
          <td class="px-3 py-2">
            <div class="max-w-[230px] truncate font-bold text-cream-50">${escapeHtml(safeName)}</div>
            <div class="max-w-[230px] truncate text-[11px] text-slate-400">${escapeHtml(p.email || "")}</div>
          </td>
          <td class="px-3 py-2 whitespace-nowrap">
            <span class="inline-block rounded-lg border border-gold-400/35 bg-gold-400/15 px-2 py-0.5 text-[11px] font-extrabold text-gold-200">${escapeHtml(p.class_code)}</span>
          </td>
          <td class="px-3 py-2"><div class="flex items-center gap-1">${accessBtn}${deleteBtn}</div></td>
          <td class="px-3 py-2 text-right whitespace-nowrap">
            <div class="font-display font-black text-emerald-300">${st.seasonXP.toLocaleString("vi-VN")}</div>
            <div class="text-[10px] font-semibold ${rankTier.color}">${rankTier.icon} ${rankTier.name}</div>
          </td>
          <td class="px-3 py-2 text-right whitespace-nowrap font-display font-black text-gold-200">${(p.total_xp || 0).toLocaleString("vi-VN")}</td>
          <td class="px-3 py-2 text-center whitespace-nowrap font-bold text-amber-300">${p.streak_days || 0}</td>
          <td class="px-3 py-2 text-center whitespace-nowrap" title="${escapeHtml(countTooltip)}">
            <div class="font-bold text-cream-50">${st.realCount}</div>
            <div class="text-[10px] text-slate-400">${skillLine}</div>
          </td>
          <td class="px-3 py-2 text-center whitespace-nowrap">
            ${userAcc !== null
              ? `<span class="rounded-lg px-2 py-0.5 text-xs font-extrabold ${userAcc >= 75 ? "bg-emerald-500/20 text-emerald-300" : userAcc >= 50 ? "bg-amber-500/20 text-amber-200" : "bg-rose-500/20 text-rose-300"}">${userAcc}%</span>`
              : `<span class="text-xs text-slate-500">—</span>`}
          </td>
          <td class="px-3 py-2 text-right whitespace-nowrap text-[11px] ${inactive ? "text-rose-300" : "text-slate-400"}">
            <div>${escapeHtml(lastStr)}</div>
            <div class="${inactive ? "font-extrabold" : "text-slate-500"}">${inactive ? "⚠ " : ""}${idleText}</div>
          </td>
        </tr>
      `;
    }).join("");
  }

  const lTbody = document.getElementById("td-logs-tbody");
  if (!filteredLogs.length) {
    lTbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-400">Chưa có lượt làm bài nào trong khoảng thời gian này.</td></tr>`;
  } else {
    // Hiển thị phân lô 150 dòng/lần để mượt 100% trên điện thoại (KPI & Excel vẫn tính ĐỦ toàn bộ 100%)
    const visibleLogs = filteredLogs.slice(0, teacherLogsVisibleLimit);
    let rowsHtml = visibleLogs.map(l => {
      const prof = profileMap[l.user_id] || {};
      const pct = l.total_questions > 0 ? Math.round((l.score / l.total_questions) * 100) : 100;
      return `
        <tr class="transition hover:bg-navy-800/50">
          <td class="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">${escapeHtml(formatShortDateTime(l.created_at))}</td>
          <td class="px-4 py-3 font-bold text-cream-50">${escapeHtml(prof.full_name || prof.email || "Học viên")}</td>
          <td class="px-4 py-3">
            <span class="rounded-md border border-gold-400/30 bg-gold-400/12 px-2 py-0.5 text-[10px] font-extrabold text-gold-200">${escapeHtml(prof.class_code || "CHƯA PHÂN LỚP")}</span>
          </td>
          <td class="px-4 py-3 text-xs font-semibold text-gold-200">${escapeHtml(l.topic || "Tất cả")}</td>
          <td class="px-4 py-3 text-xs text-slate-300">${escapeHtml(getActivityMeta(l.activity_type).short)}</td>
          <td class="px-4 py-3 text-center font-bold text-cream-50">${l.score}/${l.total_questions}</td>
          <td class="px-4 py-3 text-center">
            <span class="rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${pct >= 75 ? "bg-emerald-500/20 text-emerald-300" : pct >= 50 ? "bg-amber-500/20 text-amber-200" : "bg-rose-500/20 text-rose-300"}">${pct}%</span>
          </td>
        </tr>
      `;
    }).join("");

    if (filteredLogs.length > visibleLogs.length) {
      const remaining = filteredLogs.length - visibleLogs.length;
      rowsHtml += `
        <tr>
          <td colspan="7" class="px-4 py-4 text-center">
            <button onclick="loadMoreTeacherLogs()" class="rounded-xl border border-gold-400/40 bg-navy-900 px-5 py-2 text-xs font-extrabold text-gold-200 transition hover:bg-navy-800 active:scale-95">
              ⬇️ Xem thêm lượt học (đang hiển thị ${visibleLogs.length.toLocaleString("vi-VN")} / ${filteredLogs.length.toLocaleString("vi-VN")} • còn ${remaining.toLocaleString("vi-VN")} lượt)
            </button>
          </td>
        </tr>
      `;
    }

    lTbody.innerHTML = rowsHtml;
  }
}

// Sao lưu toàn bộ dữ liệu học tập về máy (JSON). Gói Supabase miễn phí không có sao lưu tự động.
// File chứa thông tin cá nhân học viên: cất kỹ, không đưa lên GitHub.
async function backupAllData(btn) {
  if (!supabaseClient || !isTeacherUser()) return;
  const tables = [
    ["profiles", "id"], ["study_logs", "id"], ["assignments", "created_at"],
    ["assignment_submissions", "submitted_at"], ["listening_progress", "id"]
  ];
  const original = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; btn.textContent = "⏳ Đang sao lưu..."; }
  const out = { app: "finn-toeic", exported_at: new Date().toISOString(), tables: {}, skipped: {} };
  try {
    for (const [t, orderCol] of tables) {
      try {
        out.tables[t] = await fetchAllTableRows(() => supabaseClient.from(t).select("*").order(orderCol, { ascending: true }));
      } catch (err) {
        out.skipped[t] = String(err?.message || err);   // bảng chưa tạo / không đủ quyền
      }
    }
    const counts = Object.entries(out.tables).map(([t, rows]) => `${t}: ${rows.length}`).join(" · ");
    const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `finn-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    showToast(`💾 Đã tải file sao lưu (${counts}). Hãy cất ở nơi an toàn.`, "success");
  } catch (err) {
    console.error("Backup error:", err);
    showToast("Sao lưu chưa thành công: " + (err?.message || "lỗi không rõ"), "error");
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; }
  }
}

function exportTeacherCSV() {
  const { filteredProfiles, filteredLogs, profileMap, selectedSeason } = getFilteredTeacherData();
  const selectedClass = document.getElementById("teacher-filter-class").value;
  const lines = [];

  if (teacherActiveTab === "logs") {
    lines.push(["Thoi_gian", "Ho_va_ten", "Email", "Ma_lop", "Chu_de", "Che_do", "So_cau_dung", "Tong_so_cau", "Do_chinh_xac_%", "Ky_nang"].join(","));
    filteredLogs.forEach(l => {
      const p = profileMap[l.user_id] || {};
      const pct = l.total_questions > 0 ? Math.round((l.score / l.total_questions) * 100) : 100;
      lines.push([
        csvEscape(formatShortDateTime(l.created_at)),
        csvEscape(p.full_name || ""),
        csvEscape(p.email || ""),
        csvEscape(p.class_code || ""),
        csvEscape(l.topic || ""),
        csvEscape(l.activity_type || ""),
        l.score,
        l.total_questions,
        pct,
        csvEscape(SKILLS[getActivitySkill(l.activity_type)]?.label || "Khac")
      ].join(","));
    });
  } else {
    lines.push(["Hang", "Ho_va_ten", "Ma_lop", "Trang_thai", "Email", "XP_Dot_2_Tuan", "Rank_Dot", "Tong_XP_Tich_Luy", "Chuoi_ngay_hoc", "Luot_lam_bai_thuc_te", "Luot_flashcard_cu", "Do_chinh_xac_TB_%", "Ngay_hoc_gan_nhat", "Luot_Tu_vung", "Luot_Ngu_phap", "Luot_Nghe", "So_ngay_chua_hoc"].join(","));
    const statsByUser = {};
    filteredLogs.forEach(l => {
      if (!statsByUser[l.user_id]) statsByUser[l.user_id] = newTeacherStats();
      addLogToTeacherStats(statsByUser[l.user_id], l);
    });

    const sorted = [...filteredProfiles].sort((a, b) => {
      if (selectedSeason === "ALL_TIME") return (b.total_xp || 0) - (a.total_xp || 0);
      return (statsByUser[b.id]?.seasonXP || 0) - (statsByUser[a.id]?.seasonXP || 0);
    });

    sorted.forEach((p, idx) => {
      const st = statsByUser[p.id] || newTeacherStats();
      const avg = st.total > 0 ? Math.round((st.score / st.total) * 100) : 0;
      const { current: tier } = getRankFromSeasonXP(st.seasonXP);
      lines.push([
        idx + 1,
        csvEscape(p.full_name || ""),
        csvEscape(p.class_code || ""),
        csvEscape({ approved: "Da_duyet", pending: "Cho_duyet", revoked: "Da_huy" }[getProfileStatus(p)]),
        csvEscape(p.email || ""),
        st.seasonXP,
        csvEscape(tier.name),
        p.total_xp || 0,
        p.streak_days || 0,
        st.realCount,
        st.fcCount,
        avg,
        csvEscape(p.last_study_date || ""),
        st.bySkill.vocab,
        st.bySkill.grammar,
        st.bySkill.listening,
        daysSinceLastStudy(p) ?? ""
      ].join(","));
    });
  }

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const suffix = selectedClass === "ALL" ? "TatCaLop" : `Lop_${selectedClass}`;
  a.download = `BaoCao_FinnTOEIC_${selectedSeason}_${suffix}_${getLocalDateISO()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Đã tải file báo cáo Excel (CSV)!", "success");
}

/* ==================== ĐỒNG BỘ CÂU HỎI (CHỈ GIẢNG VIÊN — nằm trong Bảng điều khiển) ==================== */
async function syncPracticeBankFromDashboard(btn) {
  if (!isTeacherUser()) {
    showToast("Tính năng này chỉ dành cho tài khoản Giảng viên.", "error");
    return;
  }
  if (btn) btn.disabled = true;
  try {
    await refreshPracticeBank();
    showToast("Đã đồng bộ ngân hàng câu hỏi mới.", "success");
  } catch (e) {
    showToast("Không đồng bộ được câu hỏi. Vui lòng thử lại.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}
