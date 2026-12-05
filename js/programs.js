/* =========================================================================
   FINN — GIAO DIỆN SÁNG/TỐI, CHỌN CHƯƠNG TRÌNH (TOEIC / VSTEP) & KHUNG MỤC NGHE
   (Chỉ bổ sung — không thay đổi luồng Từ vựng / Bài tập / Tài khoản)
   ========================================================================= */

/* ==================== SÁNG / TỐI ==================== */
const FINN_THEME_KEY = "finn_theme";

function getCurrentTheme() {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  const root = document.documentElement;
  root.setAttribute("data-theme", t);
  root.classList.toggle("dark", t === "dark");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "light" ? "#F8FAFC" : "#0B132B");
  const btn = document.getElementById("theme-toggle-btn");
  if (btn) btn.setAttribute("aria-pressed", t === "light" ? "true" : "false");
  try { localStorage.setItem(FINN_THEME_KEY, t); } catch (e) {}
}

function toggleTheme() {
  applyTheme(getCurrentTheme() === "light" ? "dark" : "light");
}

/* ==================== CẤP 1: CHỌN CHƯƠNG TRÌNH ==================== */
function isProgramEnabled(programId) {
  return !!(PROGRAMS[programId] && PROGRAMS[programId].enabled);
}

function renderProgramSwitcher() {
  const wrap = document.getElementById("program-switcher");
  if (!wrap) return;
  wrap.querySelectorAll(".program-pill").forEach(el => el.remove());
  Object.values(PROGRAMS).forEach(p => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "program-pill";
    btn.dataset.program = p.id;
    btn.setAttribute("aria-pressed", p.id === currentProgram ? "true" : "false");
    if (!p.enabled) {
      btn.setAttribute("aria-disabled", "true");
      btn.title = `${p.label} (${p.comingSoonLabel || "Sắp ra mắt"})`;
      btn.innerHTML = `${finnIcon("lock", "h-3 w-3")}<span>${p.label}</span><span class="program-soon-badge">${p.comingSoonLabel || "Sắp ra mắt"}</span>`;
    } else {
      btn.textContent = p.label;
    }
    btn.addEventListener("click", () => switchProgram(p.id));
    const themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn && themeBtn.parentElement === wrap) wrap.insertBefore(btn, themeBtn);
    else wrap.appendChild(btn);
  });
  syncProgramNavVisibility();
}

// Chỉ hiện các mục cấp 2 thuộc chương trình đang chọn
function syncProgramNavVisibility() {
  const sections = PROGRAMS[currentProgram]?.sections || [];
  document.querySelectorAll(".main-nav-btn[data-mnav]").forEach(btn => {
    btn.classList.toggle("hidden", !sections.includes(btn.dataset.mnav));
  });
}

function switchProgram(programId) {
  if (!isProgramEnabled(programId)) {
    const label = PROGRAMS[programId]?.label || programId;
    showToast(`${label} sắp ra mắt. Bạn tiếp tục học TOEIC nhé!`, "gold");
    return;
  }
  if (programId === currentProgram) return;
  currentProgram = programId;
  renderProgramSwitcher();
  switchMainSection(PROGRAMS[programId].sections[0]);
}

/* ==================== CẤP 2: MỤC NGHE (KHUNG CHỜ) ==================== */
// Cấu trúc 1 segment nghe (khớp cột data.csv / Finn Listening Bank) — dùng cho bước dựng luồng nghe chép
const LISTENING_SEGMENT_FIELDS = [
  "program", "test_id", "part", "segment_index", "question_numbers",
  "audio_url", "image_url",
  "question_1", "question_2", "question_3",
  "answer_1", "answer_2", "answer_3",
  "dictation_text"
];

/* ==================== GHI XP + LỊCH SỬ CHO BÀI NGHE ====================
   Luồng làm bài Nghe CHỈ cần gọi hàm này khi học viên kết thúc 1 lượt. Nó đi qua awardXPAndLog nên tự có:
   cộng XP (tổng, hôm nay, chuỗi ngày), ghi study_logs (lịch sử học viên, bảng giảng viên, XP đợt/rank, CSV).
     mode      "part"      → chấm riêng từng Part, mỗi câu đúng = XP_RULES.listening_part
               "dictation" → nghe chép: mỗi câu/đoạn HOÀN THÀNH (chọn đáp án + điền từ khóa) = XP_RULES.listening_dictation
     part      1..4 (tuỳ chọn)        testId  mã đề, vd "ETS-2024-T1" (tuỳ chọn)
     correct   số câu đúng / số câu-đoạn hoàn thành      total   tổng số câu/đoạn của lượt
   Trả về { xp, activityType, topic } hoặc null nếu dữ liệu không hợp lệ. */
async function recordListeningSession({ mode = "part", part = null, testId = "", correct = 0, total = 0 } = {}) {
  total = Math.max(0, Math.floor(Number(total) || 0));
  correct = Math.min(total, Math.max(0, Math.floor(Number(correct) || 0)));
  if (total === 0) return null;
  const activityType = mode === "dictation" ? "listening_dictation" : "listening_part";
  const topic = [testId ? String(testId) : "", part ? `Part ${part}` : ""].filter(Boolean).join(" • ") || "Luyện nghe";
  const xp = correct * getXpPerCorrect(activityType);
  await awardXPAndLog(xp, activityType, topic, correct, total);
  return { xp, activityType, topic };
}

function renderListeningView() {
  const view = document.getElementById("listening-view");
  if (view) view.dataset.program = currentProgram;
  const box = document.getElementById("listening-content");
  if (!box || box.dataset.ready === currentProgram) return;
  const steps = [
    { icon: "headphones", title: "Nghe chép từng câu / đoạn", desc: "Làm cuốn chiếu từng câu (Part 1–2) hoặc từng đoạn hội thoại (Part 3–4). Phải chọn đáp án và điền xong từ khóa nghe chép thì mới tính hoàn thành câu đó." },
    { icon: "target", title: "Luyện nghe theo Part (Tính điểm riêng)", desc: "Làm trọn vẹn từng Part (Part 1, Part 2, Part 3 hoặc Part 4) và chấm điểm độc lập cho từng phần." }
  ];
  box.innerHTML = steps.map(s => `
    <div class="royal-card rounded-2xl p-5">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400/35 bg-navy-900/80 text-gold-200">${finnIcon(s.icon, "h-5 w-5")}</div>
        <h3 class="font-display text-base font-extrabold text-cream-50">${s.title}</h3>
      </div>
      <p class="mt-3 text-xs sm:text-sm leading-relaxed text-slate-300">${s.desc}</p>
    </div>`).join("") + `
    <div class="sm:col-span-2 rounded-2xl border border-dashed border-gold-400/30 bg-navy-950/50 p-6 text-center text-xs sm:text-sm text-slate-400">
      Kho đề luyện nghe đang được cập nhật và sẽ mở trong thời gian tới.
    </div>`;
  box.dataset.ready = currentProgram;
}

// Đồng bộ trạng thái nút/meta với theme đã áp dụng sớm trong <head>
applyTheme(getCurrentTheme());
