/* =========================================================================
   TẢI KHO TỪ VỰNG (GOOGLE SHEETS CSV/TSV + CACHE)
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
  el.textContent = `${topicCount} chủ đề • ${allVocab.length} từ vựng`;
}

async function loadVocabulary(forceRefresh = false) {
  try {
    localStorage.removeItem("finn_toeic_vocab_cache_v1");
    localStorage.removeItem("finn_toeic_vocab_cache_time_v1");
    localStorage.removeItem("finn_toeic_vocab_cache_v3");
    localStorage.removeItem("finn_toeic_vocab_cache_time_v3");
  } catch (e) {}

  const sheetUrl = getActiveSheetUrl();

  if (!sheetUrl) {
    allVocab = [...SAMPLE_VOCAB];
    updateFooterSourceStatus(`Nguồn từ vựng: Dữ liệu mẫu (${allVocab.length} từ • 2 Topic)`, false);
    afterVocabLoaded();
    return;
  }

  if (!forceRefresh) {
    try {
      const cachedTime = Number(localStorage.getItem(CACHE_KEY_TIME) || 0);
      const cachedRaw = localStorage.getItem(CACHE_KEY_DATA);
      if (cachedRaw && Date.now() - cachedTime < CACHE_TTL_MS) {
        const parsed = JSON.parse(cachedRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          allVocab = parsed;
          const tCount = getOrderedTopics().length;
          updateFooterSourceStatus(`Google Sheets (Đã đồng bộ • ${tCount} Topic • ${allVocab.length} từ)`, true);
          afterVocabLoaded();
          return;
        }
      }
    } catch (e) {}
  }

  try {
    updateFooterSourceStatus("Đang tải từ vựng từ Google Sheets...", false);
    const res = await fetch(sheetUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawText = await res.text();
    const delimiter = detectDelimiter(rawText, sheetUrl);
    const rows = parseDelimitedText(rawText, delimiter);
    const parsed = rowsToVocabObjects(rows);

    if (parsed.length === 0) throw new Error("Bảng tính chưa có dữ liệu từ vựng hợp lệ.");

    allVocab = parsed;
    try {
      localStorage.setItem(CACHE_KEY_DATA, JSON.stringify(allVocab));
      localStorage.setItem(CACHE_KEY_TIME, String(Date.now()));
    } catch (e) {}

    const tCount = getOrderedTopics().length;
    const fmt = delimiter === "\t" ? "TSV" : "CSV";
    updateFooterSourceStatus(`Google Sheets ${fmt} (Đã đồng bộ • ${tCount} Topic • ${allVocab.length} từ)`, true);
    if (forceRefresh) showToast(`Đã tải ${tCount} chủ đề (${allVocab.length} từ) chuẩn ${fmt}!`, "success");
  } catch (err) {
    console.error("Google Sheets load error:", err);
    allVocab = [...SAMPLE_VOCAB];
    updateFooterSourceStatus("Lỗi tải Google Sheets — đang dùng dữ liệu mẫu", false);
    if (forceRefresh) showToast("Không thể đọc link Google Sheets. Hãy kiểm tra quyền xuất bản.", "error");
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
