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

/* ==================== CẤP 2: MỤC NGHE ====================
   Toàn bộ luồng Nghe chép thực chiến (renderListeningView) nằm trong js/listening.js */

// Đồng bộ trạng thái nút/meta với theme đã áp dụng sớm trong <head>
applyTheme(getCurrentTheme());
