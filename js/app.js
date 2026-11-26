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

  document.querySelectorAll(".main-nav-btn").forEach(btn => {
    const active = btn.dataset.mnav === section;
    btn.className = active
      ? "main-nav-btn inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition gold-gradient-bg text-[#0A1526] shadow-md"
      : "main-nav-btn inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition text-slate-300 hover:bg-navy-800/80 hover:text-gold-200";
  });

  if (section === "vocab") renderTopicCardsGrid();
  if (section === "practice") renderPracticeLessonsGrid();
  if (section === "account") renderAccountView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideSplashScreen() {
  const splash = document.getElementById("finn-splash-screen");
  if (!splash) return;
  splash.classList.add("splash-hidden");
  setTimeout(() => {
    splash.remove();
  }, 600);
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
  // Ẩn màn hình Logo chào mừng mượt mà sau ~1.2 giây
  setTimeout(hideSplashScreen, 1200);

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

  setQuizMode("en-vi");
  switchMainSection("vocab");
  renderAuthAndHero();
  await loadVocabulary(false);

  if (supabaseClient) {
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
        }
      });
    } catch (err) {
      console.error("Auth check failed:", err);
    }
  }
});