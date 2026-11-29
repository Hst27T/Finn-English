/* =========================================================================
   UTILITIES, BI-WEEKLY SEASON ENGINE & ACCESS CONTROL
   ========================================================================= */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRichText(str) {
  if (!str) return "";
  let safe = escapeHtml(str);
  safe = safe
    .replace(/&lt;br\s*\/?&gt;/gi, "<br>")
    .replace(/&lt;b&gt;/gi, "<b>")
    .replace(/&lt;\/b&gt;/gi, "</b>")
    .replace(/&lt;strong&gt;/gi, "<strong>")
    .replace(/&lt;\/strong&gt;/gi, "</strong>")
    .replace(/&lt;i&gt;/gi, "<i>")
    .replace(/&lt;\/i&gt;/gi, "</i>")
    .replace(/\r?\n/g, "<br>");
  return safe;
}

function buildCombinedNotes(item) {
  const parts = [];
  const ex = (item.example || "").trim();
  const nt = (item.notes || "").trim();
  if (ex && !nt.toLowerCase().includes(ex.toLowerCase().slice(0, 24))) {
    parts.push(`<b>Ex:</b> ${escapeHtml(ex)}`);
  }
  if (nt) {
    parts.push(formatRichText(nt));
  }
  return parts.join("<br>");
}

function shuffleArr(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getLocalDateISO(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatShortDateTime(isoStr) {
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) return isoStr || "";
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")} • ${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
}

function formatDayMonth(dateObj) {
  return `${String(dateObj.getDate()).padStart(2, "0")}/${String(dateObj.getMonth() + 1).padStart(2, "0")}`;
}

function csvEscape(val) {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function isTeacherUser() {
  const email = (currentUser?.email || "").trim().toLowerCase();
  return Boolean(email && TEACHER_EMAILS.map(e => e.toLowerCase()).includes(email));
}

function hasFullAccess() {
  if (isTeacherUser()) return true;
  return Boolean(currentUser && studentProfile.is_approved === true);
}

function getOrderedTopics(folderFilter = null) {
  const topics = [];
  const seen = new Set();
  allVocab.forEach(v => {
    if (folderFilter && (v.folder || "") !== folderFilter) return;
    const t = (v.topic || "").trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      topics.push(t);
    }
  });
  return topics;
}

function getOrderedParts(wordsArr) {
  const parts = [];
  const seen = new Set();
  (wordsArr || []).forEach(v => {
    const p = (v.part || "").trim();
    if (p && !seen.has(p)) {
      seen.add(p);
      parts.push(p);
    }
  });
  return parts.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function isFreeTrialTopic(topicName) {
  if (!topicName || topicName === "ALL") return false;
  if (/^topic\s*[12]\b/i.test(topicName.trim())) return true;
  const firstFolder = allFolders[0]?.name || "";
  if (firstFolder && activeFolder && activeFolder !== firstFolder) return false;
  const topics = getOrderedTopics(firstFolder || null);
  const idx = topics.indexOf(topicName);
  return idx === 0 || idx === 1;
}

function getXpPerCorrect(activityType) {
  if (typeof XP_RULES !== "undefined" && XP_RULES[activityType] !== undefined) {
    return XP_RULES[activityType];
  }
  return 5;
}

/* ==================== BI-WEEKLY SEASON ENGINE (2 TUẦN RESET 1 LẦN) ==================== */
function getSeasonInfo(offset = 0) {
  const [ay, am, ad] = (SEASON_ANCHOR_DATE || "2026-11-23").split("-").map(Number);
  const anchorStart = new Date(ay, am - 1, ad, 0, 0, 0, 0);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const msPerDay = 24 * 60 * 60 * 1000;
  const diffDays = Math.floor((todayStart.getTime() - anchorStart.getTime()) / msPerDay);
  const currentIdx = Math.floor(diffDays / SEASON_LENGTH_DAYS);
  const targetIdx = currentIdx + offset;

  const startDate = new Date(anchorStart.getTime() + targetIdx * SEASON_LENGTH_DAYS * msPerDay);
  const endDate = new Date(startDate.getTime() + SEASON_LENGTH_DAYS * msPerDay - 1);
  const daysLeft = Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / msPerDay));
  const seasonNumber = Math.max(1, targetIdx + 1);

  return {
    seasonNumber,
    startDate,
    endDate,
    daysLeft,
    rangeText: `${formatDayMonth(startDate)} – ${formatDayMonth(endDate)}`,
    label: `Đợt ${seasonNumber} (${formatDayMonth(startDate)} – ${formatDayMonth(endDate)})`
  };
}

function getSeasonEarnedXP(logsArray, offset = 0) {
  const info = getSeasonInfo(offset);
  const startMs = info.startDate.getTime();
  const endMs = info.endDate.getTime();
  let sum = 0;

  (logsArray || []).forEach(log => {
    if (!log.created_at) return;
    const t = new Date(log.created_at).getTime();
    if (isNaN(t)) return;
    if (t >= startMs && t <= endMs) {
      sum += Number(log.score || 0) * getXpPerCorrect(log.activity_type);
    }
  });
  return sum;
}

function getRankFromSeasonXP(xp) {
  const val = Number(xp || 0);
  let current = SEASON_RANKS[0];
  let next = SEASON_RANKS[1] || null;

  for (let i = 0; i < SEASON_RANKS.length; i++) {
    if (val >= SEASON_RANKS[i].min) {
      current = SEASON_RANKS[i];
      next = SEASON_RANKS[i + 1] || null;
    }
  }
  return { current, next };
}

function getTodayEarnedXP() {
  if (!currentUser) return localTodayXP;
  const todayISO = getLocalDateISO();
  let sum = 0;
  studyLogs.forEach(log => {
    if (!log.created_at) return;
    const dt = new Date(log.created_at);
    if (isNaN(dt.getTime())) return;
    if (getLocalDateISO(dt) === todayISO) {
      sum += Number(log.score || 0) * getXpPerCorrect(log.activity_type);
    }
  });
  return Math.max(sum, localTodayXP);
}

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const colors = {
    success: "border-emerald-400/45 bg-emerald-950/95 text-emerald-100",
    error: "border-rose-400/45 bg-rose-950/95 text-rose-100",
    gold: "border-gold-400/60 bg-navy-900/95 text-gold-200",
    info: "border-gold-400/30 bg-navy-900/95 text-cream-50"
  };
  const toast = document.createElement("div");
  toast.className = `toast-enter pointer-events-auto max-w-sm rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md ${colors[type] || colors.info}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3400);
}

function speakText(text, lang = "en-US") {
  if (!text || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = slowSpeech ? 0.65 : 0.88;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const preferred = lang === "en-GB"
        ? ["Google UK English Female", "Daniel", "Serena", "Microsoft Libby"]
        : ["Microsoft Aria Online (Natural)", "Samantha", "Victoria", "Google US English"];
      let selected = null;
      for (const name of preferred) {
        selected = voices.find(v => v.name.includes(name));
        if (selected) break;
      }
      if (!selected) selected = voices.find(v => v.lang === lang);
      if (!selected) selected = voices.find(v => v.lang.startsWith("en"));
      if (selected) utter.voice = selected;
    }
    window.speechSynthesis.speak(utter);
  } catch (e) {
    console.warn("Speech synthesis failed:", e);
  }
}

function detectDelimiter(text, sourceUrl = "") {
  if (sourceUrl && sourceUrl.toLowerCase().includes("output=tsv")) return "\t";
  const clean = text.replace(/^\uFEFF/, "");
  const firstLineEnd = clean.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? clean : clean.slice(0, firstLineEnd);
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  if (tabCount >= 2 && tabCount >= commaCount) return "\t";
  return ",";
}

function parseDelimitedText(rawText, delimiter = ",") {
  const clean = rawText.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') { field += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { field += ch; }
    } else {
      if (ch === '"' && field.length === 0) { inQuotes = true; }
      else if (ch === delimiter) { row.push(field); field = ""; }
      else if (ch === "\r" && next === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; }
      else if (ch === "\n" || ch === "\r") { row.push(field); rows.push(row); row = []; field = ""; }
      else { field += ch; }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter(r => r.some(cell => cell.trim() !== ""));
}

function rowsToVocabObjects(rows, folderName = "27 Chủ đề nền tảng") {
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim().toLowerCase());
  const idxOf = (names) => {
    for (const n of names) {
      const i = headers.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iTopic = idxOf(["topic", "chủ đề", "chu de"]);
  const iWord = idxOf(["word", "từ vựng", "tu vung", "english"]);
  const iPhon = idxOf(["phonetic", "phiên âm", "phien am"]);
  const iPos = idxOf(["part_of_speech", "type", "pos", "loại từ", "loai tu"]);
  const iMean = idxOf(["meaning", "vietnamese", "nghĩa", "nghia"]);
  const iEx = idxOf(["example", "ví dụ", "vi du"]);
  const iLvl = idxOf(["level", "trình độ", "trinh do"]);
  const iSyn = idxOf(["synonyms", "synonym", "họ từ", "tu dong nghia"]);
  const iNotes = idxOf(["notes", "ghi chú", "ghi chu"]);
  const iPart = idxOf(["part", "phần", "phan"]);

  const result = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const word = (iWord >= 0 ? cols[iWord] : cols[1] || "").trim();
    const meaning = (iMean >= 0 ? cols[iMean] : cols[4] || "").trim();
    if (!word || !meaning) continue;

    const rawTopic = (iTopic >= 0 ? cols[iTopic] : cols[0] || "TOEIC Vocabulary").trim();
    const cleanTopic = rawTopic.replace(/\s+/g, " ") || "TOEIC Vocabulary";
    if (cleanTopic.toLowerCase() === "topic" && (word.toLowerCase() === "word" || meaning.toLowerCase() === "meaning")) continue;

    let example = (iEx >= 0 ? cols[iEx] : "").trim();
    let level = (iLvl >= 0 ? cols[iLvl] : "").trim() || "500+";
    let synonyms = (iSyn >= 0 ? cols[iSyn] : "").trim();
    let notes = (iNotes >= 0 ? cols[iNotes] : "").trim();
    let part = (iPart >= 0 ? cols[iPart] : "").trim();

    result.push({
      id: `sheet-${r}`,
      folder: folderName,
      topic: cleanTopic,
      word,
      phonetic: (iPhon >= 0 ? cols[iPhon] : "").trim(),
      part_of_speech: (iPos >= 0 ? cols[iPos] : "").trim() || "word",
      meaning,
      example,
      level,
      synonyms,
      notes,
      part
    });
  }
  return result;
}