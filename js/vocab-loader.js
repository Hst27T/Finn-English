/* =========================================================================
   TẢI KHO TỪ VỰNG ĐA THƯ MỤC (0ms SEED ĐỒNG BỘ + INDEXEDDB + ĐỒNG BỘ NGẦM SWR)
   ========================================================================= */
let _vocabBgSyncInFlight = false;

// Khởi tạo tức thì ngay từ ms đầu tiên nếu có gói FINN_SEED_DATA đi kèm
(function hydrateInitialVocabSeedSync() {
  try {
    const customUrl = (localStorage.getItem(CUSTOM_SHEET_KEY) || "").trim();
    if (!customUrl && window.FINN_SEED_DATA && Array.isArray(window.FINN_SEED_DATA.vocab) && window.FINN_SEED_DATA.vocab.length > 0) {
      allVocab = window.FINN_SEED_DATA.vocab;
      allFolders = Array.isArray(window.FINN_SEED_DATA.folders) ? window.FINN_SEED_DATA.folders : [];
      const nonEmpty = allFolders.find(f => f.count > 0);
      activeFolder = nonEmpty ? nonEmpty.name : (allFolders[0]?.name || "");
    }
  } catch (e) {}
})();

function getActiveSheetUrl() {
  let custom = (localStorage.getItem(CUSTOM_SHEET_KEY) || "").trim();
  if (!custom) {
    const legacy = (localStorage.getItem(LEGACY_SHEET_KEY) || "").trim();
    if (legacy) {
      localStorage.setItem(CUSTOM_SHEET_KEY, legacy);
      custom = legacy;
    }
  }
  return custom || DEFAULT_GOOGLE_SHEET_CSV_URL.trim();
}

function updateFooterSourceStatus(text, isLive = false) {
  const dot = document.getElementById("footer-source-dot");
  const label = document.getElementById("footer-source-status");
  if (label) label.textContent = text;
  if (dot) {
    dot.className = isLive
      ? "h-1.5 w-1.5 rounded-full bg-emerald-400"
      : "h-1.5 w-1.5 rounded-full bg-amber-400/70";
  }
}

function updateAdminDetectedSummary() {
  const el = document.getElementById("admin-detected-counts");
  if (!el) return;
  const topicCount = getOrderedTopics().length;
  el.textContent = `${allFolders.length} bộ • ${topicCount} chủ đề/đề • ${allVocab.length} từ`;
}

function ensureValidActiveFolder() {
  if (!allFolders.length) {
    const names = [...new Set(allVocab.map(v => v.folder || "27 Chủ đề nền tảng"))];
    allFolders = names.map(name => ({
      name,
      count: allVocab.filter(v => (v.folder || "27 Chủ đề nền tảng") === name).length
    }));
  }
  if (!activeFolder || !allFolders.some(f => f.name === activeFolder)) {
    const nonEmpty = allFolders.find(f => f.count > 0);
    activeFolder = nonEmpty ? nonEmpty.name : (allFolders[0]?.name || "");
  }
}

async function fetchLiveVocabularyFromRemote({ forceToast = false, isBackground = false } = {}) {
  const customUrl = (localStorage.getItem(CUSTOM_SHEET_KEY) || "").trim();
  const useApiFirst = !customUrl && typeof APPS_SCRIPT_API_URL === "string" && APPS_SCRIPT_API_URL.trim() !== "";

  // 1. Ưu tiên gọi Apps Script API (tự quét tất cả các Tab trong Google Sheets)
  if (useApiFirst) {
    try {
      if (!isBackground) {
        updateFooterSourceStatus("Đang đồng bộ đa bộ từ vựng từ Google Sheets...", false);
      }
      const res = await fetch(APPS_SCRIPT_API_URL.trim());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();

      if (!json.ok || !Array.isArray(json.vocab) || json.vocab.length === 0) {
        throw new Error(json.error || "API chưa có dữ liệu từ vựng.");
      }

      allVocab = json.vocab;
      allFolders = Array.isArray(json.folders) ? json.folders : [];
      ensureValidActiveFolder();

      await finnCacheSet(FINN_IDB_VOCAB_KEY, {
        vocab: allVocab,
        folders: allFolders,
        customUrl: "",
        savedAt: Date.now()
      });

      const tCount = getOrderedTopics().length;
      updateFooterSourceStatus(`Google Sheets API (Đã đồng bộ • ${allFolders.length} bộ • ${tCount} chủ đề • ${allVocab.length} từ)`, true);
      if (forceToast) showToast(`Đã đồng bộ ${allFolders.length} bộ từ vựng (${allVocab.length} từ)!`, "success");
      afterVocabLoaded({ isBackground });
      return true;
    } catch (apiErr) {
      console.warn("Apps Script API fallback to TSV:", apiErr);
    }
  }

  // 2. Dự phòng hoặc Link tùy chỉnh: Đọc từ link TSV/CSV
  const sheetUrl = getActiveSheetUrl();
  if (!sheetUrl) return false;

  try {
    if (!isBackground) {
      updateFooterSourceStatus("Đang tải từ vựng từ Google Sheets...", false);
    }
    const res = await fetch(sheetUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawText = await res.text();
    const delimiter = detectDelimiter(rawText, sheetUrl);
    const rows = parseDelimitedText(rawText, delimiter);
    const parsed = rowsToVocabObjects(rows, "27 Chủ đề nền tảng");

    if (parsed.length === 0) throw new Error("Bảng tính chưa có dữ liệu.");

    allVocab = parsed;
    allFolders = [{ name: "27 Chủ đề nền tảng", count: parsed.length }];
    ensureValidActiveFolder();

    await finnCacheSet(FINN_IDB_VOCAB_KEY, {
      vocab: allVocab,
      folders: allFolders,
      customUrl,
      savedAt: Date.now()
    });

    const tCount = getOrderedTopics().length;
    updateFooterSourceStatus(`Google Sheets (Đã đồng bộ • ${tCount} Topic • ${allVocab.length} từ)`, true);
    if (forceToast) showToast(`Đã tải ${tCount} chủ đề (${allVocab.length} từ)!`, "success");
    afterVocabLoaded({ isBackground });
    return true;
  } catch (err) {
    console.warn("Google Sheets load error:", err);
    if (forceToast) showToast("Không thể đọc dữ liệu mới từ Google Sheets.", "error");
    return false;
  }
}

function scheduleBackgroundVocabSync() {
  if (_vocabBgSyncInFlight) return;
  _vocabBgSyncInFlight = true;
  const run = async () => {
    try {
      await fetchLiveVocabularyFromRemote({ forceToast: false, isBackground: true });
    } finally {
      _vocabBgSyncInFlight = false;
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => run(), { timeout: 1500 });
  } else {
    setTimeout(run, 400);
  }
}

async function loadVocabulary(forceRefresh = false) {
  const customUrl = (localStorage.getItem(CUSTOM_SHEET_KEY) || "").trim();

  if (forceRefresh) {
    await migrateLegacyLocalStorageCaches();
    const ok = await fetchLiveVocabularyFromRemote({ forceToast: true, isBackground: false });
    if (!ok && allVocab.length === 0) {
      allVocab = window.FINN_SEED_DATA?.vocab?.length ? window.FINN_SEED_DATA.vocab : [...SAMPLE_VOCAB];
      allFolders = window.FINN_SEED_DATA?.folders?.length ? window.FINN_SEED_DATA.folders : [{ name: "27 Chủ đề nền tảng", count: allVocab.length }];
      ensureValidActiveFolder();
      updateFooterSourceStatus(`Nguồn từ vựng dự phòng (${allVocab.length} từ)`, false);
      afterVocabLoaded({ isBackground: false });
    }
    return;
  }

  // Nếu có gói FINN_SEED_DATA đồng bộ sẵn (0ms), hiển thị NGAY LẬP TỨC không chờ bất kỳ I/O nào!
  if (!customUrl && allVocab.length > 0) {
    ensureValidActiveFolder();
    const tCount = getOrderedTopics().length;
    updateFooterSourceStatus(
      `Kho từ vựng sẵn sàng (${allFolders.length} bộ • ${tCount} chủ đề • ${allVocab.length} từ)`,
      true
    );
    afterVocabLoaded({ isBackground: false });

    // Kiểm tra IndexedDB (nếu có bản đồng bộ mới hơn gói tĩnh) & đồng bộ ngầm Google Sheets
    (async () => {
      await migrateLegacyLocalStorageCaches();
      const cached = await finnCacheGet(FINN_IDB_VOCAB_KEY);
      const seedTime = Number(window.FINN_SEED_DATA?.syncedAt || 0);
      if (cached && Array.isArray(cached.vocab) && cached.vocab.length > 0 && (cached.customUrl || "") === "" && Number(cached.savedAt || 0) >= seedTime) {
        allVocab = cached.vocab;
        allFolders = Array.isArray(cached.folders) ? cached.folders : [];
        ensureValidActiveFolder();
        const tc = getOrderedTopics().length;
        updateFooterSourceStatus(
          `Kho từ vựng sẵn sàng (${allFolders.length} bộ • ${tc} chủ đề • ${allVocab.length} từ)`,
          true
        );
        afterVocabLoaded({ isBackground: true });
        if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
          scheduleBackgroundVocabSync();
        }
      } else {
        scheduleBackgroundVocabSync();
      }
    })();
    return;
  }

  // Trường hợp dùng customUrl hoặc chưa có gói Seed tĩnh: kiểm tra IndexedDB trước
  await migrateLegacyLocalStorageCaches();
  const cached = await finnCacheGet(FINN_IDB_VOCAB_KEY);
  if (cached && Array.isArray(cached.vocab) && cached.vocab.length > 0 && (cached.customUrl || "") === customUrl) {
    allVocab = cached.vocab;
    allFolders = Array.isArray(cached.folders) ? cached.folders : [];
    ensureValidActiveFolder();
    const tCount = getOrderedTopics().length;
    updateFooterSourceStatus(
      `Kho từ vựng sẵn sàng (${allFolders.length} bộ • ${tCount} chủ đề • ${allVocab.length} từ)`,
      true
    );
    afterVocabLoaded({ isBackground: false });
    if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
      scheduleBackgroundVocabSync();
    }
    return;
  }

  const ok = await fetchLiveVocabularyFromRemote({ forceToast: false, isBackground: false });
  if (!ok) {
    allVocab = [...SAMPLE_VOCAB];
    allFolders = [{ name: "27 Chủ đề nền tảng", count: allVocab.length }];
    ensureValidActiveFolder();
    updateFooterSourceStatus("Đang dùng dữ liệu mẫu dự phòng", false);
    afterVocabLoaded({ isBackground: false });
  }
}

function afterVocabLoaded(opts = {}) {
  const isBackground = Boolean(opts.isBackground);
  updateAdminDetectedSummary();

  if (activeTopic === null) {
    renderTopicCardsGrid();
    return;
  }

  if (isBackground) {
    if (activeTopic === "ALL") {
      activeTopicBaseWords = activeFolder
        ? allVocab.filter(v => (v.folder || "") === activeFolder)
        : [...allVocab];
    } else {
      let matched = activeFolder
        ? allVocab.filter(v => (v.folder || "") === activeFolder && v.topic === activeTopic)
        : allVocab.filter(v => v.topic === activeTopic);
      if (matched.length === 0) matched = allVocab.filter(v => v.topic === activeTopic);
      if (matched.length > 0) activeTopicBaseWords = matched;
    }
    activeTopicWords = activePartFilter === "ALL"
      ? [...activeTopicBaseWords]
      : activeTopicBaseWords.filter(v => (v.part || "").trim() === activePartFilter);
    if (activeTopicWords.length === 0) activeTopicWords = [...activeTopicBaseWords];

    const pillEl = document.getElementById("study-topic-count-pill");
    if (pillEl) {
      pillEl.textContent = activePartFilter === "ALL"
        ? `${activeTopicWords.length} từ vựng`
        : `${activePartFilter} • ${activeTopicWords.length} từ`;
    }
    renderStudyPartFilterBar();
    if (currentStudyTab === "table") {
      renderVocabTable();
    }
    return;
  }

  openTopic(activeTopic, false);
}