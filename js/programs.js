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
// Cấu trúc 1 segment nghe (khớp cột data.csv / Finn Listening Bank) — dùng cho bước dựng luồng 2 Pha
const LISTENING_SEGMENT_FIELDS = [
  "program", "test_id", "part", "segment_index", "question_numbers",
  "audio_url", "image_url",
  "question_1", "question_2", "question_3",
  "answer_1", "answer_2", "answer_3",
  "dictation_text"
];

function renderListeningView() {
  const view = document.getElementById("listening-view");
  if (view) view.dataset.program = currentProgram;
  const box = document.getElementById("listening-content");
  if (!box || box.dataset.ready === currentProgram) return;
  const steps = [
    { icon: "headphones", title: "Pha 1 — Nghe như phòng thi", desc: "Nghe audio từng câu/đoạn, chọn A/B/C/D rồi nộp để chấm ngay." },
    { icon: "keyboard", title: "Pha 2 — Nghe chép từ khoá", desc: "Mở khoá sau Pha 1: nghe lại, điền các từ còn thiếu trong transcript." }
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
      Kho 25 đề ETS (2021, 2023, 2024) đang được nạp. Mục này sẽ mở ngay khi dữ liệu sẵn sàng.
    </div>`;
  box.dataset.ready = currentProgram;
}

// Đồng bộ trạng thái nút/meta với theme đã áp dụng sớm trong <head>
applyTheme(getCurrentTheme());
