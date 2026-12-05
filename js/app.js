/* =========================================================================
   MAIN NAVIGATION, SPLASH SCREEN, SHORTCUTS & INIT
   ========================================================================= */
function switchMainSection(section) {
  mainSection = section;
  activeTopic = null;

  document.getElementById("home-view").classList.toggle("hidden", section !== "vocab");
  document.getElementById("study-view").classList.add("hidden");
  document.getElementById("practice-view").classList.toggle("hidden", section !== "practice");
  document.getElementById("account-view").classList.toggle("hidden", section !== "account");
  const listeningView = document.getElementById("listening-view");
  if (listeningView) listeningView.classList.toggle("hidden", section !== "listening");
  if (section !== "listening" && typeof pauseListeningAudio === "function") pauseListeningAudio();

  document.querySelectorAll(".main-nav-btn").forEach(btn => {
    const active = btn.dataset.mnav === section;
    btn.className = active
      ? "main-nav-btn inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition gold-gradient-bg text-[#0A1526] shadow-md"
      : "main-nav-btn inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition text-slate-300 hover:bg-navy-800/80 hover:text-gold-200";
  });
  if (typeof syncProgramNavVisibility === "function") syncProgramNavVisibility();

  if (section === "vocab") {
    renderTopicCardsGrid();
    if (typeof renderQuickResumeCta === "function") renderQuickResumeCta();
  }
  if (section === "practice") renderPracticeLessonsGrid();
  if (section === "account") renderAccountView();
  if (section === "listening" && typeof renderListeningView === "function") renderListeningView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideSplashScreen(immediate = false) {
  const splash = document.getElementById("finn-splash-screen");
  if (!splash) return;
  try {
    sessionStorage.setItem("finn_splash_seen", "1");
  } catch (e) {}
  if (immediate) {
    splash.remove();
    return;
  }
  splash.classList.add("splash-hidden");
  setTimeout(() => {
    splash.remove();
  }, 380);
}

document.addEventListener("keydown", (e) => {
  if (!document.getElementById("auth-modal").classList.contains("hidden")) return;
  if (!document.getElementById("admin-modal").classList.contains("hidden")) return;
  if (!document.getElementById("teacher-modal").classList.contains("hidden")) return;

  if (activeTopic !== null && currentStudyTab === "typing") {
    if (e.key === "Control" || e.code === "ControlLeft" || e.code === "ControlRight") {
      e.preventDefault();
      speakTypingWord();
    }
    if (e.key === "Enter" && typingShowingResult) {
      e.preventDefault();
      nextTypingWord();
    }
    return;
  }

  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if (activeTopic !== null && currentStudyTab === "flashcards") {
    if (e.code === "Space") {
      e.preventDefault();
      flipCard();
    } else if (e.code === "ArrowRight") {
      nextCard();
    } else if (e.code === "ArrowLeft") {
      prevCard();
    }
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  const skipSplash = (() => {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
      return sessionStorage.getItem("finn_splash_seen") === "1";
    } catch (e) {
      return false;
    }
  })();

  if (skipSplash) {
    hideSplashScreen(true);
  }
  const bootStart = performance.now();
  // Chốt an toàn: dù mạng chập chờn cũng tự mở giao diện sau tối đa 700ms
  const splashFallbackTimer = skipSplash ? null : setTimeout(() => hideSplashScreen(false), 700);

  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();

  const dropzone = document.getElementById("html-dropzone");
  if (dropzone) {
    ["dragenter", "dragover"].forEach(ev => dropzone.addEventListener(ev, e => {
      e.preventDefault();
      dropzone.classList.add("border-gold-400", "bg-navy-900");
    }));
    ["dragleave", "drop"].forEach(ev => dropzone.addEventListener(ev, e => {
      e.preventDefault();
      dropzone.classList.remove("border-gold-400", "bg-navy-900");
    }));
    dropzone.addEventListener("drop", e => {
      if (e.dataTransfer?.files?.length) handleHtmlFilesSelected(e.dataTransfer.files);
    });
  }

  if (typeof renderProgramSwitcher === "function") renderProgramSwitcher();
  loadPersistedMasteredIds();
  setQuizMode("en-vi");
  renderAuthAndHero();

  // Khởi động kiểm tra phiên đăng nhập Supabase song song (không chặn hiển thị học liệu)
  const authInitPromise = (async () => {
    if (!supabaseClient) return;
    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session?.user) {
        currentUser = session.user;
        await loadUserProfileAndLogs();
      }
      supabaseClient.auth.onAuthStateChange(async (_event, session) => {
        if (session?.user) {
          currentUser = session.user;
          await loadUserProfileAndLogs();
        } else {
          currentUser = null;
          renderAuthAndHero();
          renderTopicCardsGrid();
          if (mainSection === "practice" && activePracticeLessonId === null) {
            renderPracticeLessonsGrid();
          }
        }
      });
    } catch (err) {
      console.error("Auth check failed:", err);
    }
  })();

  // Nạp song song cả Kho Từ Vựng & Kho Bài Tập Thực Hành tức thì từ Cache/Seed nội bộ
  // Từ vựng cần ngay để vẽ màn hình đầu; kho bài tập (seed-practice.js) nạp ngầm lúc rảnh để trang mở nhanh.
  await loadVocabulary(false);
  const warmPractice = () => loadPracticeQuestions(false).catch(() => {});
  if (typeof requestIdleCallback === "function") requestIdleCallback(warmPractice, { timeout: 1500 });
  else setTimeout(warmPractice, 400);

  switchMainSection("vocab");

  if (!skipSplash) {
    if (splashFallbackTimer) clearTimeout(splashFallbackTimer);
    const elapsed = performance.now() - bootStart;
    const minBrandRevealMs = 220;
    if (elapsed >= minBrandRevealMs) {
      hideSplashScreen(false);
    } else {
      setTimeout(() => hideSplashScreen(false), minBrandRevealMs - elapsed);
    }
  }

  await authInitPromise;
});