/* =========================================================================
   TẢI KHO TỪ VỰNG ĐA THƯ MỤC (APPS SCRIPT API + FALLBACK TSV + CACHE)
   ========================================================================= */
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

async function loadVocabulary(forceRefresh = false) {
  try {
    localStorage.removeItem("finn_toeic_vocab_cache_v4");
    localStorage.removeItem("finn_toeic_vocab_cache_time_v4");
  } catch (e) {}

  // 1. Kiểm tra Cache 5 phút
  if (!forceRefresh) {
    try {
      const cachedTime = Number(localStorage.getItem(CACHE_KEY_TIME) || 0);
      const cachedRaw = localStorage.getItem(CACHE_KEY_DATA);
      const cachedFoldersRaw = localStorage.getItem(CACHE_KEY_FOLDERS);
      if (cachedRaw && Date.now() - cachedTime < CACHE_TTL_MS) {
        const parsed = JSON.parse(cachedRaw);
        const parsedFolders = cachedFoldersRaw ? JSON.parse(cachedFoldersRaw) : [];
        if (Array.isArray(parsed) && parsed.length > 0) {
          allVocab = parsed;
          allFolders = Array.isArray(parsedFolders) ? parsedFolders : [];
          ensureValidActiveFolder();
          const tCount = getOrderedTopics().length;
          updateFooterSourceStatus(`Google Sheets API (${allFolders.length} bộ • ${tCount} chủ đề • ${allVocab.length} từ)`, true);
          afterVocabLoaded();
          return;
        }
      }
    } catch (e) {}
  }

  // 2. Ưu tiên gọi Apps Script API (tự quét tất cả các Tab trong Google Sheets)
  const customUrl = (localStorage.getItem(CUSTOM_SHEET_KEY) || "").trim();
  const useApiFirst = !customUrl && typeof APPS_SCRIPT_API_URL === "string" && APPS_SCRIPT_API_URL.trim() !== "";

  if (useApiFirst) {
    try {
      updateFooterSourceStatus("Đang đồng bộ đa bộ từ vựng từ Google Sheets...", false);
      const res = await fetch(APPS_SCRIPT_API_URL.trim());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();

      if (!json.ok || !Array.isArray(json.vocab) || json.vocab.length === 0) {
        throw new Error(json.error || "API chưa có dữ liệu từ vựng.");
      }

      allVocab = json.vocab;
      allFolders = Array.isArray(json.folders) ? json.folders : [];
      ensureValidActiveFolder();

      try {
        localStorage.setItem(CACHE_KEY_DATA, JSON.stringify(allVocab));
        localStorage.setItem(CACHE_KEY_FOLDERS, JSON.stringify(allFolders));
        localStorage.setItem(CACHE_KEY_TIME, String(Date.now()));
      } catch (e) {}

      const tCount = getOrderedTopics().length;
      updateFooterSourceStatus(`Google Sheets API (Đã đồng bộ • ${allFolders.length} bộ • ${tCount} chủ đề • ${allVocab.length} từ)`, true);
      if (forceRefresh) showToast(`Đã đồng bộ ${allFolders.length} bộ từ vựng (${allVocab.length} từ)!`, "success");
      afterVocabLoaded();
      return;
    } catch (apiErr) {
      console.warn("Apps Script API fallback to TSV:", apiErr);
    }
  }

  // 3. Dự phòng: Đọc từ link TSV/CSV truyền thống
  const sheetUrl = getActiveSheetUrl();
  if (!sheetUrl) {
    allVocab = [...SAMPLE_VOCAB];
    allFolders = [{ name: "27 Chủ đề nền tảng", count: allVocab.length }];
    ensureValidActiveFolder();
    updateFooterSourceStatus(`Nguồn từ vựng: Dữ liệu mẫu (${allVocab.length} từ)`, false);
    afterVocabLoaded();
    return;
  }

  try {
    updateFooterSourceStatus("Đang tải từ vựng từ Google Sheets...", false);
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

    try {
      localStorage.setItem(CACHE_KEY_DATA, JSON.stringify(allVocab));
      localStorage.setItem(CACHE_KEY_FOLDERS, JSON.stringify(allFolders));
      localStorage.setItem(CACHE_KEY_TIME, String(Date.now()));
    } catch (e) {}

    const tCount = getOrderedTopics().length;
    updateFooterSourceStatus(`Google Sheets (Đã đồng bộ • ${tCount} Topic • ${allVocab.length} từ)`, true);
    if (forceRefresh) showToast(`Đã tải ${tCount} chủ đề (${allVocab.length} từ)!`, "success");
  } catch (err) {
    console.error("Google Sheets load error:", err);
    allVocab = [...SAMPLE_VOCAB];
    allFolders = [{ name: "27 Chủ đề nền tảng", count: allVocab.length }];
    ensureValidActiveFolder();
    updateFooterSourceStatus("Lỗi tải Google Sheets — đang dùng dữ liệu mẫu", false);
    if (forceRefresh) showToast("Không thể đọc dữ liệu từ Google Sheets.", "error");
  }

  afterVocabLoaded();
}

function afterVocabLoaded() {
  updateAdminDetectedSummary();
  renderTopicCardsGrid();
  if (activeTopic !== null) {
    openTopic(activeTopic, false);
  }
}
