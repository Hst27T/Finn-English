/* =========================================================================
   HOME FOLDER TABS, TOPIC GRID & TOPIC WORKSPACE WITH PART FILTER
   ========================================================================= */
function renderFolderTabsBar() {
  const grid = document.getElementById("topic-cards-grid");
  if (!grid || !grid.parentElement) return;

  let bar = document.getElementById("folder-tabs-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "folder-tabs-bar";
    bar.className = "flex flex-wrap items-center gap-2";
    grid.parentElement.insertBefore(bar, grid);
  }

  if (!allFolders || allFolders.length <= 1) {
    bar.classList.add("hidden");
    return;
  }

  bar.classList.remove("hidden");
  bar.innerHTML = allFolders.map(f => {
    const isActive = f.name === activeFolder;
    const isEts = /ets|test/i.test(f.name);
    const icon = isEts ? "📝" : "📚";
    const isSoon = f.count === 0; // Sắp ra mắt: chỉ hiện ổ khóa nhỏ + làm mờ nhẹ
    return `
      <button
        data-folder="${escapeHtml(f.name)}"
        onclick="selectVocabFolder(this.dataset.folder)"
        class="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition active:scale-95 ${
          isActive
            ? "gold-gradient-bg text-[#0A1526] shadow-lg shadow-gold-600/20"
            : "border border-gold-400/25 bg-navy-900/85 text-slate-300 hover:border-gold-400/60 hover:text-gold-200"
        } ${isSoon && !isActive ? "opacity-70" : ""}" ${isSoon ? 'title="Sắp ra mắt"' : ""}>
        <span>${icon}</span>
        <span>${escapeHtml(f.name)}</span>
        ${isSoon ? finnIcon("lock", "h-3 w-3 opacity-80") : ""}
      </button>
    `;
  }).join("");
}

function selectVocabFolder(folderName) {
  activeFolder = folderName;
  renderTopicCardsGrid();
}

function renderTopicCardsGrid() {
  const grid = document.getElementById("topic-cards-grid");
  if (!grid) return;

  renderFolderTabsBar();

  const folderWords = activeFolder
    ? allVocab.filter(v => (v.folder || "") === activeFolder)
    : allVocab;
  const topics = getOrderedTopics(activeFolder || null);
  const fullAccess = hasFullAccess();

  const subEl = document.getElementById("topic-count-subtitle");
  if (subEl) {
    subEl.textContent = activeFolder
      ? `${activeFolder}: ${topics.length} mục • ${folderWords.length} từ vựng — Bấm mở để xem từ và luyện tập`
      : `${topics.length} chủ đề • ${folderWords.length} từ vựng — Bấm mở để xem từ và luyện tập`;
  }

  if (topics.length === 0) {
    const emptyTitle = activeFolder
      ? `Bộ "${escapeHtml(activeFolder)}" đang được cập nhật từ vựng!`
      : "Đang đồng bộ kho từ vựng từ Google Sheets…";
    const emptyHint = activeFolder
      ? "Giảng viên sẽ sớm nạp các đề Test mới nhất vào mục này."
      : "Dữ liệu sẽ tự động hiển thị ngay sau giây lát.";
    grid.innerHTML = `
      <div class="col-span-full rounded-2xl border border-gold-400/25 bg-navy-950/75 p-10 text-center space-y-2">
        <div class="text-3xl">${activeFolder ? "🚧" : "⏳"}</div>
        <p class="font-display text-base font-extrabold text-gold-200">${emptyTitle}</p>
        <p class="text-xs text-slate-400">${emptyHint}</p>
      </div>
    `;
    return;
  }

  // Chỉ đếm các lượt làm bài thực tế (Trắc nghiệm / Gõ từ), không bị phình số lượt bởi log Flashcard cũ
  const completedCountByTopic = {};
  studyLogs.forEach(log => {
    if (log.topic && log.activity_type !== "flashcard") {
      completedCountByTopic[log.topic] = (completedCountByTopic[log.topic] || 0) + 1;
    }
  });

  let html = topics.map((topicName) => {
    const words = folderWords.filter(v => v.topic === topicName);
    const parts = getOrderedParts(words);
    const doneSessions = completedCountByTopic[topicName] || 0;
    const levelLabel = words[0]?.level || "500+";
    const isTrial = isFreeTrialTopic(topicName);
    const unlocked = fullAccess || isTrial;

    let statusBadge = "";
    if (!fullAccess) {
      statusBadge = isTrial
        ? `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">✨ Học thử</span>`
        : `<span class="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">🔒 Cần duyệt</span>`;
    } else if (doneSessions > 0) {
      statusBadge = `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">✓ ${doneSessions} lượt</span>`;
    } else {
      statusBadge = `<span class="rounded-full border border-gold-400/30 bg-gold-400/10 px-2.5 py-0.5 text-[10px] font-bold text-gold-200">${escapeHtml(levelLabel)}</span>`;
    }

    const partsBadgesHtml = parts.length > 0
      ? `<div class="mt-2.5 flex flex-wrap gap-1.5">${parts.map(p => `<span class="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-200">${escapeHtml(p)}</span>`).join("")}</div>`
      : "";

    const actionText = unlocked
      ? `<span class="inline-flex items-center gap-1 font-display text-xs font-extrabold text-gold-200 group-hover:translate-x-1 transition-transform">Mở luyện tập →</span>`
      : `<span class="inline-flex items-center gap-1 font-display text-xs font-bold text-amber-300/90">🔒 Đã khóa</span>`;

    return `
      <button
        data-topic="${escapeHtml(topicName)}"
        onclick="openTopic(this.dataset.topic)"
        class="topic-card group flex w-full flex-col justify-between rounded-2xl p-5 text-left ${unlocked ? "" : "opacity-85"}">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div class="flex h-11 w-11 items-center justify-center rounded-xl border border-gold-400/30 bg-navy-950/85 text-gold-200 shadow-inner">
              ${unlocked
                ? `<svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>`
                : `<span class="text-lg">🔒</span>`}
            </div>
            ${statusBadge}
          </div>

          <h3 class="mt-3.5 font-display text-base sm:text-lg font-extrabold text-cream-50 group-hover:text-gold-200 transition leading-snug">
            ${escapeHtml(topicName)}
          </h3>
          ${partsBadgesHtml}
        </div>

        <div class="mt-5 flex items-center justify-between border-t border-gold-400/15 pt-3.5">
          <span class="text-xs font-bold text-slate-300">
            ${finnIcon("book-open", "h-3.5 w-3.5 -mt-0.5 text-gold-200")} <strong class="text-cream-50 tabular-nums">${words.length}</strong> từ vựng${(() => { const m = words.filter(w => masteredIds.has(w.id)).length; return m > 0 ? ` <span class="ml-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 tabular-nums">✓ ${m} đã thuộc</span>` : ""; })()}
          </span>
          ${actionText}
        </div>
      </button>
    `;
  }).join("");

  // Thẻ đặc biệt cuối cùng: Ôn tập tổng hợp trong bộ đang chọn
  html += `
    <button
      onclick="openTopic('ALL')"
      class="topic-card group flex w-full flex-col justify-between rounded-2xl border-gold-400/45 bg-gradient-to-br from-[#1F3A66] via-[#142847] to-[#0D1C34] p-5 text-left ${fullAccess ? "" : "opacity-85"}">
      <div>
        <div class="flex items-start justify-between gap-2">
          <div class="flex h-11 w-11 items-center justify-center rounded-xl gold-gradient-bg text-xl text-[#0A1526] shadow-md">
            🏆
          </div>
          ${fullAccess
            ? `<span class="rounded-full gold-gradient-bg px-2.5 py-0.5 text-[10px] font-extrabold text-[#0A1526]">Tổng hợp</span>`
            : `<span class="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">🔒 Cần duyệt</span>`}
        </div>

        <h3 class="mt-3.5 font-display text-base sm:text-lg font-black text-cream-50 group-hover:text-gold-200 transition leading-snug">
          Ôn tập tổng hợp (${escapeHtml(activeFolder || "Tất cả")})
        </h3>
      </div>

      <div class="mt-5 flex items-center justify-between border-t border-gold-400/25 pt-3.5">
        <span class="text-xs font-bold text-gold-200">
          ✨ ${folderWords.length} từ trong bộ này
        </span>
        <span class="inline-flex items-center gap-1 font-display text-xs font-extrabold text-gold-200 group-hover:translate-x-1 transition-transform">
          ${fullAccess ? "Mở tổng hợp →" : "🔒 Đã khóa"}
        </span>
      </div>
    </button>
  `;

  grid.innerHTML = html;
}

function renderStudyPartFilterBar() {
  const studyView = document.getElementById("study-view");
  const modeCard = studyView?.querySelector("section.royal-card");
  if (!modeCard) return;

  let bar = document.getElementById("study-part-filter-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "study-part-filter-bar";
    bar.className = "mb-5 flex flex-wrap items-center gap-2 border-b border-gold-400/15 pb-4";
    modeCard.insertBefore(bar, modeCard.firstChild);
  }

  const parts = getOrderedParts(activeTopicBaseWords);
  if (parts.length === 0) {
    bar.classList.add("hidden");
    return;
  }

  bar.classList.remove("hidden");
  const buttons = [
    { key: "ALL", label: `📚 Tất cả (${activeTopicBaseWords.length} từ)` },
    ...parts.map(p => {
      const cnt = activeTopicBaseWords.filter(v => (v.part || "").trim() === p).length;
      return { key: p, label: `🎯 ${p} (${cnt} từ)` };
    })
  ];

  bar.innerHTML = `<span class="mr-1 text-[11px] font-extrabold uppercase tracking-wider text-gold-200/85">Lọc theo Part:</span>` +
    buttons.map(b => {
      const active = activePartFilter === b.key;
      return `
        <button
          data-part="${escapeHtml(b.key)}"
          onclick="setStudyPartFilter(this.dataset.part)"
          class="rounded-xl px-3.5 py-2 text-xs font-extrabold transition active:scale-95 ${
            active
              ? "gold-gradient-bg text-[#0A1526] shadow-md"
              : "border border-gold-400/25 bg-navy-950/80 text-slate-300 hover:border-gold-400/60 hover:text-gold-200"
          }">
          ${escapeHtml(b.label)}
        </button>
      `;
    }).join("");
}

function setStudyPartFilter(partKey) {
  activePartFilter = partKey;
  activeTopicWords = partKey === "ALL"
    ? [...activeTopicBaseWords]
    : activeTopicBaseWords.filter(v => (v.part || "").trim() === partKey);

  if (activeTopicWords.length === 0) activeTopicWords = [...activeTopicBaseWords];

  const pillText = partKey === "ALL"
    ? `${activeTopicWords.length} từ vựng`
    : `${partKey} • ${activeTopicWords.length} từ`;
  document.getElementById("study-topic-count-pill").textContent = pillText;

  renderStudyPartFilterBar();
  switchStudyTab(currentStudyTab);
}

function openTopic(topic, scrollTop = true) {
  if (isStudentRevoked()) { showRevokedNotice(); return; }
  if (!hasFullAccess() && !isFreeTrialTopic(topic)) {
    if (!currentUser) {
      openAuthModal("signup");
      showToast("Hãy đăng ký tài khoản & nhập đúng mã lớp để Giảng viên duyệt mở khóa toàn bộ kho từ. Bạn có thể học thử Topic 1 & 2 ngay!", "gold");
    } else {
      showToast("Tài khoản của bạn đang chờ Giảng viên duyệt đúng lớp. Hiện bạn có thể học thử Topic 1 & Topic 2!", "gold");
    }
    return;
  }

  activeTopic = topic;
  activePartFilter = "ALL";
  saveLastStudyActivity({ type: "vocab", topic, folder: activeFolder || "", title: topic === "ALL" ? `Ôn tập tổng hợp (${activeFolder || "Tất cả"})` : topic });

  if (topic === "ALL") {
    activeTopicBaseWords = activeFolder
      ? allVocab.filter(v => (v.folder || "") === activeFolder)
      : [...allVocab];
  } else {
    let matched = activeFolder
      ? allVocab.filter(v => (v.folder || "") === activeFolder && v.topic === topic)
      : allVocab.filter(v => v.topic === topic);
    if (matched.length === 0) {
      matched = allVocab.filter(v => v.topic === topic);
      if (matched.length > 0 && matched[0].folder) activeFolder = matched[0].folder;
    }
    activeTopicBaseWords = matched;
  }

  if (activeTopicBaseWords.length === 0) activeTopicBaseWords = [...allVocab];
  activeTopicWords = [...activeTopicBaseWords];
  allVocabExpanded = false;

  document.getElementById("home-view").classList.add("hidden");
  document.getElementById("practice-view").classList.add("hidden");
  document.getElementById("account-view").classList.add("hidden");
  document.getElementById("study-view").classList.remove("hidden");

  const displayTitle = topic === "ALL" ? `Ôn tập tổng hợp (${activeFolder || "Tất cả"})` : topic;
  document.getElementById("study-topic-title").textContent = displayTitle;
  document.getElementById("study-topic-count-pill").textContent = `${activeTopicWords.length} từ vựng`;

  const searchInput = document.getElementById("vocab-search");
  if (searchInput) searchInput.value = "";

  renderStudyPartFilterBar();
  switchStudyTab("table");
  if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
}

function goHome() {
  switchMainSection("vocab");
}

function switchStudyTab(tab) {
  currentStudyTab = tab;
  ["table", "typing", "flashcards", "quiz"].forEach(t => {
    document.getElementById(`stab-${t}`).classList.toggle("hidden", t !== tab);
  });

  document.querySelectorAll(".study-tab").forEach(btn => {
    const active = btn.dataset.stab === tab;
    btn.className = active
      ? "study-tab flex items-center gap-3 rounded-2xl border border-gold-200 p-3.5 text-left transition-all active:scale-[0.98] gold-gradient-bg text-[#0A1526] shadow-lg shadow-gold-600/20"
      : "study-tab flex items-center gap-3 rounded-2xl border border-gold-400/25 bg-navy-950/75 p-3.5 text-left text-cream-100 transition-all hover:border-gold-400/60 hover:bg-navy-900 active:scale-[0.98]";
  });

  if (tab === "table") renderVocabTable();
  if (tab === "typing") startTypingSession();
  if (tab === "flashcards") initFlashcards();
  if (tab === "quiz") startQuiz();
}

/* =========================================================================
   TAB 1: DANH SÁCH TỪ VỰNG (ACCORDION CHI TIẾT, PART BADGE & BẪY TOEIC)
   ========================================================================= */
function renderVocabTable() {
  const q = (document.getElementById("vocab-search")?.value || "").trim().toLowerCase();
  const filtered = activeTopicWords.filter(v =>
    (v.word || "").toLowerCase().includes(q) ||
    (v.meaning || "").toLowerCase().includes(q) ||
    (v.synonyms || "").toLowerCase().includes(q) ||
    (v.notes || "").toLowerCase().includes(q) ||
    (v.example || "").toLowerCase().includes(q) ||
    (v.part || "").toLowerCase().includes(q)
  );

  document.getElementById("vocab-table-count").textContent = `Hiển thị ${filtered.length} / ${activeTopicWords.length} từ`;
  const container = document.getElementById("vocab-accordion-list");
  const toggleAllBtn = document.getElementById("toggle-all-details-btn");
  if (toggleAllBtn) {
    toggleAllBtn.textContent = allVocabExpanded ? "Thu gọn tất cả" : "Mở rộng tất cả";
  }

  if (!filtered.length) {
    container.innerHTML = `<div class="rounded-2xl border border-gold-400/20 bg-navy-950/70 p-10 text-center text-sm text-slate-400">Không tìm thấy từ vựng phù hợp trong mục này.</div>`;
    return;
  }

  container.innerHTML = filtered.map((v, idx) => {
    const combinedNotes = buildCombinedNotes(v);
    const hasDetails = Boolean((v.synonyms && v.synonyms.trim()) || combinedNotes);
    const detailId = `vdetail-${idx}`;
    const chevId = `vchev-${idx}`;
    const expandedClass = allVocabExpanded && hasDetails ? "" : "hidden";
    const chevRotate = allVocabExpanded && hasDetails ? "rotate-180" : "";

    return `
      <div class="overflow-hidden rounded-2xl border border-gold-400/20 bg-navy-950/75 transition hover:border-gold-400/45">
        <div
          onclick="${hasDetails ? `toggleVocabDetail('${detailId}', '${chevId}')` : ""}"
          class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${hasDetails ? "cursor-pointer" : ""}">
          <div class="flex items-start gap-3 sm:items-center">
            <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-gold-400/25 bg-navy-900 font-display text-xs font-extrabold text-gold-200 sm:mt-0">
              ${idx + 1}
            </span>

            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-display text-base sm:text-lg font-extrabold text-cream-50">${escapeHtml(v.word)}</span>
                <span class="rounded-md border border-gold-400/30 bg-gold-400/12 px-2 py-0.5 text-[11px] font-bold lowercase text-gold-200">${escapeHtml(v.part_of_speech || "word")}</span>
                ${v.part ? `<span class="rounded-md border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-extrabold text-sky-200">${escapeHtml(v.part)}</span>` : ""}
                ${v.phonetic ? `<span class="text-xs text-gold-200/75">${escapeHtml(v.phonetic)}</span>` : ""}
                <button
                  type="button"
                  data-speak="${escapeHtml(v.word)}"
                  onclick="event.stopPropagation(); speakText(this.dataset.speak, 'en-US')"
                  class="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-gold-400/35 bg-navy-900 text-xs text-gold-200 transition hover:bg-gold-400/20 active:scale-95"
                  title="Nghe phát âm (US)">
                  🔊
                </button>
              </div>
              <p class="mt-1 text-sm font-medium text-slate-200">${escapeHtml(v.meaning)}</p>
            </div>
          </div>

          ${hasDetails ? `
            <div class="flex items-center justify-end gap-1.5 pl-10 sm:pl-0 shrink-0 text-xs font-bold text-gold-200/90">
              <span>Chi tiết &amp; Bẫy TOEIC</span>
              <svg id="${chevId}" class="h-4 w-4 transition-transform duration-200 ${chevRotate}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          ` : ""}
        </div>

        ${hasDetails ? `
          <div id="${detailId}" class="vocab-detail-pane ${expandedClass} border-t border-gold-400/15 bg-navy-900/60 px-4 pb-4 pt-3">
            <div class="parchment-card rounded-xl p-4 space-y-3 text-left">
              ${v.synonyms && v.synonyms.trim() ? `
                <div>
                  <h4 class="font-display text-[11px] font-black uppercase tracking-wider text-[#11223D] mb-1">🔄 TỪ ĐỒNG NGHĨA / HỌ TỪ</h4>
                  <div class="text-xs sm:text-sm leading-relaxed text-[#182F54]">${formatRichText(v.synonyms)}</div>
                </div>
              ` : ""}
              ${combinedNotes ? `
                <div class="${v.synonyms && v.synonyms.trim() ? "border-t border-[#0A1526]/12 pt-3" : ""}">
                  <h4 class="font-display text-[11px] font-black uppercase tracking-wider text-[#8B6718] mb-1">📝 VÍ DỤ, GHI CHÚ &amp; BẪY TOEIC</h4>
                  <div class="text-xs sm:text-sm leading-relaxed text-[#0A1526]">${combinedNotes}</div>
                </div>
              ` : ""}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}

function toggleVocabDetail(detailId, chevId) {
  const pane = document.getElementById(detailId);
  const chev = document.getElementById(chevId);
  if (!pane) return;
  const isHidden = pane.classList.toggle("hidden");
  if (chev) chev.classList.toggle("rotate-180", !isHidden);
}

function toggleAllVocabDetails() {
  allVocabExpanded = !allVocabExpanded;
  renderVocabTable();
}

/* =========================================================================
   TAB 2: GÕ TỪ (FINN TOEIC STYLE)
   ========================================================================= */
function startTypingSession() {
  typingDeck = shuffleArr(activeTopicWords);
  typingIdx = 0;
  typingCorrect = 0;
  typingShowingResult = false;

  document.getElementById("typing-finish-card").classList.add("hidden");
  document.getElementById("typing-result-card").classList.add("hidden");
  document.getElementById("typing-question-card").classList.remove("hidden");
  document.getElementById("typing-total-count").textContent = typingDeck.length;

  loadTypingQuestion();
}

function loadTypingQuestion() {
  if (!typingDeck.length) return;
  typingShowingResult = false;
  const item = typingDeck[typingIdx];

  // Tải trước âm thanh từ hiện tại & từ tiếp theo để phát tức thì 0ms
  if (typeof preloadToeicAudio === "function") {
    preloadToeicAudio(item.word, "us");
    if (typingDeck[typingIdx + 1]) preloadToeicAudio(typingDeck[typingIdx + 1].word, "us");
  }

  document.getElementById("typing-current-idx").textContent = typingIdx + 1;
  document.getElementById("typing-progress-fill").style.width = `${(typingIdx / typingDeck.length) * 100}%`;
  document.getElementById("typing-pos-badge").textContent = item.part ? `${item.part_of_speech || "word"} • ${item.part}` : (item.part_of_speech || "word");
  document.getElementById("typing-meaning-text").textContent = item.meaning;

  const input = document.getElementById("typing-input");
  input.value = "";
  document.getElementById("typing-question-card").classList.remove("hidden");
  document.getElementById("typing-result-card").classList.add("hidden");
  setTimeout(() => input.focus(), 50);
}

function speakTypingWord() {
  if (typingDeck[typingIdx]) speakText(typingDeck[typingIdx].word, "en-US");
}

function submitTypingAnswer(e) {
  e.preventDefault();
  if (typingShowingResult) return;
  const inputEl = document.getElementById("typing-input");
  const val = inputEl.value.trim();
  if (!val) return;
  inputEl.blur();
  const target = typingDeck[typingIdx].word.trim().toLowerCase();
  showTypingResult(val.toLowerCase() === target, val);
}

function handleTypingUnknown() {
  if (typingShowingResult) return;
  document.getElementById("typing-input").blur();
  showTypingResult(false, "Không biết");
}

function showTypingResult(isCorrect, userText) {
  typingShowingResult = true;
  const item = typingDeck[typingIdx];
  const xpPerWord = getXpPerCorrect("typing");

  document.getElementById("typing-question-card").classList.add("hidden");
  document.getElementById("typing-result-card").classList.remove("hidden");

  const banner = document.getElementById("typing-result-banner");
  const wrongWrap = document.getElementById("res-wrong-wrap");

  if (isCorrect) {
    typingCorrect++;
    banner.textContent = `Tuyệt vời! Chính xác! (+${xpPerWord} XP)`;
    banner.className = "px-6 py-4 text-center font-display text-lg font-extrabold text-white bg-emerald-600";
    wrongWrap.classList.add("hidden");
    speakText(item.word, "en-US");
  } else {
    banner.textContent = "Học lại từ này nhé!";
    banner.className = "px-6 py-4 text-center font-display text-lg font-extrabold text-white bg-rose-600";
    wrongWrap.classList.remove("hidden");
    document.getElementById("res-wrong-word").textContent = userText;
  }

  document.getElementById("typing-progress-fill").style.width = `${((typingIdx + 1) / typingDeck.length) * 100}%`;
  document.getElementById("res-meaning").textContent = item.meaning;
  document.getElementById("res-correct-word").textContent = item.word;
  document.getElementById("res-pos").textContent = item.part_of_speech || "word";
  document.getElementById("res-phonetic").textContent = item.phonetic || "";

  const synSec = document.getElementById("res-synonyms-section");
  const notesSec = document.getElementById("res-notes-section");

  if (item.synonyms && item.synonyms.trim()) {
    synSec.classList.remove("hidden");
    document.getElementById("res-synonyms-body").innerHTML = formatRichText(item.synonyms);
  } else {
    synSec.classList.add("hidden");
  }

  const combinedNotes = buildCombinedNotes(item);
  if (combinedNotes) {
    notesSec.classList.remove("hidden");
    document.getElementById("res-notes-body").innerHTML = combinedNotes;
  } else {
    notesSec.classList.add("hidden");
  }
}

async function nextTypingWord() {
  typingIdx++;
  if (typingIdx < typingDeck.length) {
    loadTypingQuestion();
  } else {
    await finishTypingSession();
  }
}

async function finishTypingSession() {
  const total = typingDeck.length || 1;
  const acc = Math.round((typingCorrect / total) * 100);
  const earnedXP = typingCorrect * getXpPerCorrect("typing");

  document.getElementById("typing-result-card").classList.add("hidden");
  document.getElementById("typing-finish-card").classList.remove("hidden");
  document.getElementById("typing-progress-fill").style.width = "100%";

  document.getElementById("typing-sum-acc").textContent = `${acc}%`;
  document.getElementById("typing-sum-score").textContent = `${typingCorrect}/${total}`;
  document.getElementById("typing-sum-xp").textContent = `+${earnedXP} XP`;

  const baseLabel = activeTopic === "ALL" ? (activeFolder || "Tất cả chủ đề") : activeTopic;
  const topicLabel = activePartFilter !== "ALL" ? `${baseLabel} (${activePartFilter})` : baseLabel;

  // Chỉ ghi lên Supabase khi học viên thực sự gõ đúng ít nhất 1 từ (tránh spam dòng 0 điểm)
  if (typingCorrect > 0) {
    await awardXPAndLog(earnedXP, "typing", topicLabel, typingCorrect, total);
    document.getElementById("typing-finish-note").textContent = currentUser
      ? "Kết quả & điểm XP đã được lưu tự động vào hồ sơ của bạn!"
      : "Đăng nhập để lưu điểm XP, chuỗi ngày học và lịch sử làm bài lâu dài.";
  } else {
    document.getElementById("typing-finish-note").textContent =
      "Bạn chưa gõ đúng từ nào nên lượt này chưa được lưu XP. Hãy xem lại Danh sách từ rồi thử lại nhé!";
  }
}

/* =========================================================================
   TAB 3: FLASHCARDS 3D (CHỈ TỰ ÔN & LƯU "ĐÃ THUỘC" CỤC BỘ — KHÔNG GHI LOG SUPABASE)
   ========================================================================= */
function initFlashcards() {
  fcDeck = [...activeTopicWords];
  fcIdx = 0;
  fcFlipped = false;
  renderFlashcard();
}

function renderFlashcard() {
  if (!fcDeck.length) return;
  if (fcIdx >= fcDeck.length) fcIdx = 0;
  const card = fcDeck[fcIdx];

  // Tải trước âm thanh thẻ hiện tại & thẻ kế tiếp
  if (typeof preloadToeicAudio === "function") {
    preloadToeicAudio(card.word, "us");
    const nextFc = fcDeck[(fcIdx + 1) % fcDeck.length];
    if (nextFc) preloadToeicAudio(nextFc.word, "us");
  }

  fcFlipped = false;
  document.getElementById("flashcard-inner").classList.remove("is-flipped");
  document.getElementById("fc-counter").textContent = `${fcIdx + 1} / ${fcDeck.length}`;
  document.getElementById("fc-topic").textContent = card.part ? `${card.topic} • ${card.part}` : (card.topic || "TOEIC");
  document.getElementById("fc-pos").textContent = card.part_of_speech || "word";
  document.getElementById("fc-word").textContent = card.word;
  document.getElementById("fc-phonetic").textContent = card.phonetic || "";
  document.getElementById("fc-word-back").textContent = `${card.word} (${card.part_of_speech || ""})`;
  document.getElementById("fc-meaning").textContent = card.meaning;

  const synBox = document.getElementById("fc-syn-box");
  if (card.synonyms && card.synonyms.trim()) {
    synBox.classList.remove("hidden");
    document.getElementById("fc-synonyms").innerHTML = formatRichText(card.synonyms);
  } else {
    synBox.classList.add("hidden");
  }

  const notesBox = document.getElementById("fc-notes-box");
  const combinedNotes = buildCombinedNotes(card);
  if (combinedNotes) {
    notesBox.classList.remove("hidden");
    document.getElementById("fc-notes").innerHTML = combinedNotes;
  } else {
    notesBox.classList.add("hidden");
  }

  document.getElementById("fc-mastered-badge").classList.toggle("hidden", !masteredIds.has(card.id));
}

function flipCard() {
  fcFlipped = !fcFlipped;
  document.getElementById("flashcard-inner").classList.toggle("is-flipped", fcFlipped);
}

function nextCard() {
  if (!fcDeck.length) return;
  fcIdx = (fcIdx + 1) % fcDeck.length;
  renderFlashcard();
}

function prevCard() {
  if (!fcDeck.length) return;
  fcIdx = (fcIdx - 1 + fcDeck.length) % fcDeck.length;
  renderFlashcard();
}

function shuffleFlashcards() {
  fcDeck = shuffleArr(fcDeck);
  fcIdx = 0;
  renderFlashcard();
  showToast("Đã trộn ngẫu nhiên bộ thẻ!", "info");
}

function toggleSlowRate() {
  slowSpeech = !slowSpeech;
  const btn = document.getElementById("slow-toggle-btn");
  if (slowSpeech) {
    btn.className = "rounded-xl border border-gold-400 bg-gold-400/20 px-3 py-1.5 text-xs font-bold text-gold-200 transition";
    showToast("Đã bật chế độ đọc chậm", "info");
  } else {
    btn.className = "rounded-xl border border-gold-400/25 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-gold-400/60 hover:text-gold-200";
    showToast("Đã trở về tốc độ đọc chuẩn", "info");
  }
}

function speakCurrentCard(lang) {
  if (fcDeck[fcIdx]) speakText(fcDeck[fcIdx].word, lang);
}

function markCurrentCardMastered() {
  if (!fcDeck.length) return;
  const card = fcDeck[fcIdx];
  const alreadyMastered = masteredIds.has(card.id);

  // Chỉ đánh dấu "Đã thuộc" cục bộ trên máy, KHÔNG ghi log lên Supabase và KHÔNG cộng XP
  masteredIds.add(card.id);
  if (typeof savePersistedMasteredIds === "function") {
    savePersistedMasteredIds();
  }

  showToast(
    alreadyMastered
      ? `"${card.word}" đã có trong danh sách Đã thuộc! Làm Trắc nghiệm hoặc Gõ từ để tích XP nhé.`
      : `✓ Đã đánh dấu thuộc "${card.word}"! Hãy làm Trắc nghiệm hoặc Gõ từ để tích XP Đua Rank.`,
    "info"
  );
  nextCard();
}

/* =========================================================================
   TAB 4: TRẮC NGHIỆM
   ========================================================================= */
function setQuizMode(mode) {
  quizMode = mode;
  document.querySelectorAll(".qmode-btn").forEach(btn => {
    const active = btn.dataset.qmode === mode;
    btn.className = active
      ? "qmode-btn rounded-lg px-3 py-1.5 text-xs font-extrabold gold-gradient-bg text-[#0A1526]"
      : "qmode-btn rounded-lg px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-cream-50";
  });
  if (activeTopic !== null) startQuiz();
}

function startQuiz() {
  const pool = shuffleArr(activeTopicWords);
  quizQuestions = pool.slice(0, Math.min(15, pool.length));
  quizIdx = 0;
  quizCorrect = 0;
  quizAnswered = false;

  document.getElementById("quiz-summary-panel").classList.add("hidden");
  document.getElementById("quiz-active-panel").classList.remove("hidden");
  renderQuizQuestion();
}

function getQuizOptionsFor(target) {
  const fullPool = [...allVocab];
  const seen = new Set(fullPool.map(v => v.word.toLowerCase()));
  SAMPLE_VOCAB.forEach(s => {
    if (!seen.has(s.word.toLowerCase())) {
      fullPool.push(s);
      seen.add(s.word.toLowerCase());
    }
  });

  const distractors = shuffleArr(
    fullPool.filter(item => item.word.toLowerCase() !== target.word.toLowerCase())
  ).slice(0, 3);

  return shuffleArr([target, ...distractors]);
}

function renderQuizQuestion() {
  if (!quizQuestions.length) return;
  const q = quizQuestions[quizIdx];
  quizAnswered = false;

  // Tải trước âm thanh câu hiện tại & câu tiếp theo
  if (typeof preloadToeicAudio === "function") {
    preloadToeicAudio(q.word, "us");
    if (quizQuestions[quizIdx + 1]) preloadToeicAudio(quizQuestions[quizIdx + 1].word, "us");
  }

  document.getElementById("quiz-feedback-bar").classList.add("hidden");
  document.getElementById("quiz-q-counter").textContent = `${quizIdx + 1}/${quizQuestions.length}`;
  document.getElementById("quiz-correct-live").textContent = quizCorrect;
  document.getElementById("quiz-progress-bar").style.width = `${((quizIdx + 1) / quizQuestions.length) * 100}%`;

  const labelEl = document.getElementById("quiz-prompt-label");
  const qBox = document.getElementById("quiz-question-box");

  if (quizMode === "en-vi") {
    labelEl.textContent = `Chọn nghĩa tiếng Việt chính xác (+${getXpPerCorrect("quiz_en-vi")} XP/câu)`;
    qBox.innerHTML = `
      <div class="flex items-center gap-3">
        <h3 class="font-display text-3xl sm:text-4xl font-black text-cream-50">${escapeHtml(q.word)}</h3>
        <button onclick="speakCurrentQuizWord()" class="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-400/35 bg-navy-900 text-gold-200 hover:bg-gold-400/20">🔊</button>
      </div>
      <p class="mt-1 text-sm text-gold-200/80">${escapeHtml(q.phonetic || "")} ${q.part_of_speech ? "• (" + escapeHtml(q.part_of_speech) + ")" : ""} ${q.part ? "• " + escapeHtml(q.part) : ""}</p>
    `;
  } else if (quizMode === "vi-en") {
    labelEl.textContent = `Chọn từ tiếng Anh đúng với nghĩa sau (+${getXpPerCorrect("quiz_vi-en")} XP/câu)`;
    qBox.innerHTML = `
      <h3 class="font-serif text-xl sm:text-2xl font-bold text-cream-50 max-w-xl">“${escapeHtml(q.meaning)}”</h3>
      <p class="mt-1.5 text-xs text-slate-400">Loại từ: ${escapeHtml(q.part_of_speech || "word")} ${q.part ? "• " + escapeHtml(q.part) : ""}</p>
    `;
  } else {
    labelEl.textContent = `Nghe phát âm và chọn từ tiếng Anh chính xác (+${getXpPerCorrect("quiz_listen")} XP/câu)`;
    qBox.innerHTML = `
      <button onclick="speakCurrentQuizWord()" class="gold-gradient-bg inline-flex items-center gap-3 rounded-2xl px-6 py-3.5 text-sm sm:text-base font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">
        <span class="text-xl">🎧</span>
        <span>Bấm để nghe phát âm</span>
      </button>
    `;
    setTimeout(() => speakText(q.word, "en-US"), 200);
  }

  const options = getQuizOptionsFor(q);
  const letters = ["A", "B", "C", "D"];
  const grid = document.getElementById("quiz-options-grid");

  grid.innerHTML = options.map((opt, idx) => {
    const display = (quizMode === "vi-en" || quizMode === "listen")
      ? `${opt.word} ${opt.part_of_speech ? "(" + opt.part_of_speech + ")" : ""}`
      : opt.meaning;
    const isCorrect = opt.word.toLowerCase() === q.word.toLowerCase() ? "1" : "0";

    return `
      <button
        data-correct="${isCorrect}"
        onclick="handleQuizChoice(this)"
        class="quiz-choice-btn flex items-center gap-3 rounded-2xl border border-gold-400/25 bg-navy-900/90 p-4 text-left text-sm sm:text-base font-semibold text-cream-50 transition hover:border-gold-400/70 hover:bg-navy-800 active:scale-[0.99]">
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold-400/30 bg-navy-950 text-xs font-extrabold text-gold-200">${letters[idx]}</span>
        <span class="leading-snug">${escapeHtml(display)}</span>
      </button>
    `;
  }).join("");
}

function speakCurrentQuizWord() {
  if (quizQuestions[quizIdx]) speakText(quizQuestions[quizIdx].word, "en-US");
}

function handleQuizChoice(btn) {
  if (quizAnswered) return;
  quizAnswered = true;

  const q = quizQuestions[quizIdx];
  const isRight = btn.dataset.correct === "1";
  const quizXp = getXpPerCorrect(`quiz_${quizMode}`);

  document.querySelectorAll(".quiz-choice-btn").forEach(b => {
    b.disabled = true;
    b.classList.remove("hover:border-gold-400/70", "hover:bg-navy-800");
    if (b.dataset.correct === "1") {
      b.classList.add("border-emerald-400", "bg-emerald-500/20", "text-emerald-100");
    } else if (b === btn && !isRight) {
      b.classList.add("border-rose-400", "bg-rose-500/20", "text-rose-100");
    } else {
      b.classList.add("opacity-45");
    }
  });

  speakText(q.word, "en-US");

  const bar = document.getElementById("quiz-feedback-bar");
  const msg = document.getElementById("quiz-feedback-msg");
  const notesBox = document.getElementById("quiz-feedback-notes");
  bar.classList.remove("hidden", "flex", "border-emerald-400/45", "bg-emerald-500/10", "border-rose-400/45", "bg-rose-500/10");
  bar.classList.add("flex");

  if (isRight) {
    quizCorrect++;
    document.getElementById("quiz-correct-live").textContent = quizCorrect;
    bar.classList.add("border-emerald-400/45", "bg-emerald-500/10");
    msg.innerHTML = `<span class="font-extrabold text-emerald-300">Chính xác! +${quizXp} XP</span> — <span class="text-cream-100">${escapeHtml(q.word)}: ${escapeHtml(q.meaning)}</span>`;
  } else {
    bar.classList.add("border-rose-400/45", "bg-rose-500/10");
    msg.innerHTML = `<span class="font-extrabold text-rose-300">Chưa chính xác!</span> Đáp án đúng: <span class="font-bold text-cream-50">${escapeHtml(q.word)}</span> — ${escapeHtml(q.meaning)}`;
  }

  const combinedNotes = buildCombinedNotes(q);
  if (combinedNotes) {
    notesBox.classList.remove("hidden");
    notesBox.innerHTML = `<strong class="text-gold-200">📝 Ghi chú TOEIC:</strong><br>${combinedNotes}`;
  } else {
    notesBox.classList.add("hidden");
  }
}

async function nextQuizQuestion() {
  if (quizIdx + 1 < quizQuestions.length) {
    quizIdx++;
    renderQuizQuestion();
  } else {
    await finishQuiz();
  }
}

async function finishQuiz() {
  const total = quizQuestions.length || 1;
  const acc = Math.round((quizCorrect / total) * 100);
  const earnedXP = quizCorrect * getXpPerCorrect(`quiz_${quizMode}`);

  document.getElementById("quiz-active-panel").classList.add("hidden");
  document.getElementById("quiz-summary-panel").classList.remove("hidden");

  document.getElementById("sum-accuracy").textContent = `${acc}%`;
  document.getElementById("sum-score").textContent = `${quizCorrect}/${total}`;
  document.getElementById("sum-xp").textContent = `+${earnedXP} XP`;

  const baseLabel = activeTopic === "ALL" ? (activeFolder || "Tất cả chủ đề") : activeTopic;
  const topicLabel = activePartFilter !== "ALL" ? `${baseLabel} (${activePartFilter})` : baseLabel;
  await awardXPAndLog(earnedXP, `quiz_${quizMode}`, topicLabel, quizCorrect, total);

  document.getElementById("quiz-summary-note").textContent = currentUser
    ? "Điểm số & XP đã được lưu tự động vào tài khoản của bạn!"
    : "Đăng nhập để lưu lịch sử làm bài và chuỗi ngày học trên mọi thiết bị.";
}