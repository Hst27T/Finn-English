/* =========================================================================
   FINN TOEIC — TRỢ LÝ HỌC TẬP: TRA TỪ NHANH, PHÍM TẮT TRẮC NGHIỆM,
   ĐÓNG POPUP BẰNG ESC / CLICK NỀN & NẠP ICON SVG
   (Chỉ bổ sung trải nghiệm — không thay đổi quy tắc XP / khóa bài / duyệt lớp)
   ========================================================================= */

/* ==================== NẠP ICON SVG CHO CÁC PHẦN TĨNH ==================== */
function finnHydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach(el => {
    if (el.dataset.iconReady === "1") return;
    el.innerHTML = finnIcon(el.dataset.icon, el.dataset.iconClass || "h-4 w-4");
    el.dataset.iconReady = "1";
  });
}

/* ==================== TRA TỪ NHANH TOÀN KHO (TÔN TRỌNG KHÓA BÀI) ==================== */
let finnSearchResults = [];
let finnSearchTimer = null;

function finnNormalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function finnIsWordAccessible(v) {
  if (hasFullAccess()) return true;
  const prevFolder = activeFolder;
  activeFolder = v.folder || null;
  let ok = false;
  try {
    ok = isFreeTrialTopic(v.topic);
  } finally {
    activeFolder = prevFolder;
  }
  return ok;
}

function handleGlobalSearchInput() {
  clearTimeout(finnSearchTimer);
  finnSearchTimer = setTimeout(renderGlobalSearchResults, 90);
}

function clearGlobalSearch() {
  const input = document.getElementById("global-search-input");
  const box = document.getElementById("global-search-results");
  if (input) input.value = "";
  if (box) {
    box.classList.add("hidden");
    box.innerHTML = "";
  }
  finnSearchResults = [];
}

function renderGlobalSearchResults() {
  const input = document.getElementById("global-search-input");
  const box = document.getElementById("global-search-results");
  if (!input || !box) return;

  const raw = input.value.trim();
  if (raw.length < 2) {
    box.classList.add("hidden");
    box.innerHTML = "";
    finnSearchResults = [];
    return;
  }

  const q = finnNormalizeText(raw);
  const scored = [];
  let lockedCount = 0;

  for (const v of allVocab) {
    const w = finnNormalizeText(v.word);
    const m = finnNormalizeText(v.meaning);
    const s = finnNormalizeText(v.synonyms);
    let score = 0;
    if (w === q) score = 100;
    else if (w.startsWith(q)) score = 80;
    else if (w.includes(q)) score = 60;
    else if (m.includes(q)) score = 40;
    else if (s.includes(q)) score = 20;
    if (!score) continue;

    if (!finnIsWordAccessible(v)) {
      lockedCount++;
      continue;
    }
    scored.push({ v, score });
  }

  scored.sort((a, b) => b.score - a.score || (a.v.word || "").length - (b.v.word || "").length);
  finnSearchResults = scored.slice(0, 8).map(x => x.v);

  const rows = finnSearchResults.map((v, i) => `
    <div class="flex items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 transition hover:border-gold-400/30 hover:bg-navy-800/70">
      <button type="button" data-search-open="${i}" class="flex min-w-0 flex-1 flex-col items-start rounded-lg px-1.5 py-1 text-left">
        <span class="flex flex-wrap items-baseline gap-x-2">
          <span class="font-display text-sm font-extrabold text-cream-50">${escapeHtml(v.word)}</span>
          ${v.phonetic ? `<span class="text-[11px] text-gold-200/80">${escapeHtml(v.phonetic)}</span>` : ""}
          ${v.part_of_speech ? `<span class="rounded border border-gold-400/25 px-1 text-[10px] font-bold text-gold-200">${escapeHtml(v.part_of_speech)}</span>` : ""}
        </span>
        <span class="mt-0.5 line-clamp-1 text-xs text-slate-300">${escapeHtml(v.meaning || "")}</span>
        <span class="mt-0.5 text-[10px] font-semibold text-slate-500">${escapeHtml(v.topic || "")}</span>
      </button>
      <button type="button" data-search-speak="${i}" aria-label="Nghe phát âm ${escapeHtml(v.word)}" class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gold-400/25 bg-navy-900 text-gold-200 transition hover:border-gold-400 active:scale-95">
        ${finnIcon("volume", "h-4 w-4")}
      </button>
    </div>
  `).join("");

  const lockedNote = lockedCount > 0
    ? `<div class="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">${finnIcon("lock", "h-3.5 w-3.5")} Còn ${lockedCount} kết quả trong các chủ đề cần Giảng viên duyệt tài khoản để mở khóa.</div>`
    : "";

  box.innerHTML = (rows || lockedNote)
    ? `${rows}${lockedNote}`
    : `<div class="px-3 py-3 text-xs text-slate-400">Không tìm thấy từ phù hợp với “${escapeHtml(raw)}”.</div>`;
  box.classList.remove("hidden");
}

function finnOpenSearchResult(i) {
  const v = finnSearchResults[i];
  if (!v) return;
  const prevFolder = activeFolder;
  if (v.folder) activeFolder = v.folder;
  openTopic(v.topic);
  if (activeTopic !== v.topic) {
    activeFolder = prevFolder;
    return;
  }
  const searchInput = document.getElementById("vocab-search");
  if (searchInput) {
    searchInput.value = v.word;
    renderVocabTable();
  }
  clearGlobalSearch();
}

document.addEventListener("click", e => {
  const openBtn = e.target.closest("[data-search-open]");
  if (openBtn) {
    finnOpenSearchResult(Number(openBtn.dataset.searchOpen));
    return;
  }
  const speakBtn = e.target.closest("[data-search-speak]");
  if (speakBtn) {
    const v = finnSearchResults[Number(speakBtn.dataset.searchSpeak)];
    if (v) speakText(v.word, "en-US");
    return;
  }
  if (!e.target.closest("#global-search-wrap")) {
    const box = document.getElementById("global-search-results");
    if (box) box.classList.add("hidden");
  }
});

/* ==================== ĐÓNG POPUP BẰNG ESC / CLICK NỀN MỜ ==================== */
const FINN_MODALS = [
  { id: "admin-modal", close: () => closeAdminModal() },
  { id: "teacher-modal", close: () => closeTeacherModal() },
  { id: "auth-modal", close: () => closeAuthModal() }
];

function finnTopOpenModal() {
  return FINN_MODALS.find(m => {
    const el = document.getElementById(m.id);
    return el && !el.classList.contains("hidden");
  });
}

document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const modal = finnTopOpenModal();
  if (modal) {
    e.preventDefault();
    modal.close();
    return;
  }
  const box = document.getElementById("global-search-results");
  if (box && !box.classList.contains("hidden")) {
    clearGlobalSearch();
  }
});

document.addEventListener("mousedown", e => {
  FINN_MODALS.forEach(m => {
    if (e.target && e.target.id === m.id) m.close();
  });
});

/* ==================== PHÍM TẮT TRẮC NGHIỆM (1-4 / A-D, ENTER / SPACE ĐỂ SANG CÂU) ==================== */
document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (finnTopOpenModal()) return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  const letterIdx = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 }[e.key.toLowerCase()];
  const isNext = e.key === "Enter" || e.code === "Space";
  const activeEl = document.activeElement;
  // Nếu đang focus đúng nút "Câu tiếp theo" thì để trình duyệt tự kích hoạt, tránh nhảy 2 câu
  const onNextBtn = Boolean(activeEl && activeEl.matches && activeEl.matches('button[onclick*="nextQuizQuestion"], button[onclick*="nextPracticeQuestion"]'));
  const releaseFocus = () => { if (activeEl && activeEl.tagName === "BUTTON" && !onNextBtn) activeEl.blur(); };

  // Trắc nghiệm từ vựng
  const quizVisible = activeTopic !== null && currentStudyTab === "quiz";
  if (quizVisible && quizQuestions.length) {
    if (!quizAnswered && letterIdx !== undefined) {
      const btn = document.querySelectorAll(".quiz-choice-btn")[letterIdx];
      if (btn && !btn.disabled) {
        e.preventDefault();
        btn.click();
      }
      return;
    }
    if (quizAnswered && isNext && !onNextBtn) {
      e.preventDefault();
      releaseFocus();
      nextQuizQuestion();
    }
    return;
  }

  // Bài tập thực hành (20 bài)
  const pBody = document.getElementById("pquiz-body");
  const practiceVisible = pBody && pBody.offsetParent !== null && typeof pQuizList !== "undefined" && pQuizList.length;
  if (practiceVisible) {
    if (!pQuizAnswered && letterIdx !== undefined) {
      const btn = document.querySelectorAll(".pquiz-opt-btn")[letterIdx];
      if (btn && !btn.disabled) {
        e.preventDefault();
        btn.click();
      }
      return;
    }
    const nextBtn = document.querySelector("#pquiz-feedback button[onclick^='nextPracticeQuestion']");
    if (pQuizAnswered && isNext && nextBtn && !onNextBtn) {
      e.preventDefault();
      releaseFocus();
      nextPracticeQuestion();
    }
  }
});

/* ==================== KHỞI TẠO ==================== */
function finnInitLearningAids() {
  finnHydrateIcons();
  document.querySelectorAll("#auth-modal, #admin-modal, #teacher-modal").forEach(el => {
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
  });
  renderQuickResumeCta();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", finnInitLearningAids);
} else {
  finnInitLearningAids();
}