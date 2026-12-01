/* =========================================================================
   UTILITIES, BI-WEEKLY SEASON ENGINE, ACCESS CONTROL
   & BỘ PHÁT ÂM CHUẨN IPA ĐA TẦNG + ĐỘNG CƠ NGHE CHÉP CHÍNH TẢ TOEIC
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

/* =========================================================================
   BỘ PHÁT ÂM CHUẨN IPA ĐA TẦNG & ĐỘNG CƠ NGHE CHÉP CHÍNH TẢ TOEIC (ETS 4 ACCENTS)
   - Tầng 0: Link MP3 bài nghe chỉ định trực tiếp (dành cho Dictation Part 1-4)
   - Tầng 1A: MP3 giọng người thật chuẩn từ điển Oxford (Google Global CDN ~50ms, iOS-safe)
   - Tầng 1B: MP3 từ điển cho từ số nhiều, từ ghép gạch nối, từ mượn & cụm từ ngắn (1-3 từ)
   - Tầng 2: Giọng đọc AI Neural 4 giọng chuẩn đề ETS (US / UK / AU / CA) + chống ngắt 15s
   ========================================================================= */
const FINN_AUDIO_URL_CACHE_KEY = "finn_toeic_audio_url_cache_v2";
const audioCache = (() => {
  try {
    const raw = localStorage.getItem(FINN_AUDIO_URL_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
})();

let _audioCacheSaveTimer = null;
let _finnSharedAudio = null;
let _finnAudioUnlocked = false;
let _finnAudioReqId = 0;
let _finnPendingResolve = null;
let _finnCachedVoices = [];

const TOEIC_VOICE_PREFERENCES = {
  us: ["Ava", "Andrew", "Emma", "Brian", "Jenny", "Aria", "Guy", "Christopher", "Google US English", "Samantha", "Alex"],
  uk: ["Sonia", "Ryan", "Libby", "Thomas", "Google UK English Female", "Google UK English Male", "Daniel", "Serena", "Martha"],
  au: ["Natasha", "William", "Annette", "Karen", "Catherine", "Gordon"],
  ca: ["Clara", "Liam", "Linda", "Shelley"]
};

function _persistAudioUrlCache() {
  clearTimeout(_audioCacheSaveTimer);
  _audioCacheSaveTimer = setTimeout(() => {
    try {
      const keys = Object.keys(audioCache);
      if (keys.length > 2000) {
        keys.slice(0, keys.length - 1600).forEach(k => { delete audioCache[k]; });
      }
      localStorage.setItem(FINN_AUDIO_URL_CACHE_KEY, JSON.stringify(audioCache));
    } catch (e) {}
  }, 450);
}

function _getSharedAudioElement() {
  if (_finnSharedAudio) return _finnSharedAudio;
  if (typeof Audio === "undefined") return null;
  const el = new Audio();
  el.preload = "auto";
  _finnSharedAudio = el;
  return el;
}

function _applyPitchPreservedRate(audioEl, rate) {
  if (!audioEl) return;
  const safeRate = Math.min(2.0, Math.max(0.5, Number(rate) || 1.0));
  if ("preservesPitch" in audioEl) audioEl.preservesPitch = true;
  if ("mozPreservesPitch" in audioEl) audioEl.mozPreservesPitch = true;
  if ("webkitPreservesPitch" in audioEl) audioEl.webkitPreservesPitch = true;
  audioEl.playbackRate = safeRate;
  audioEl.defaultPlaybackRate = safeRate;
}

// Mở khóa HTMLAudioElement trên iOS Safari / Android ngay từ thao tác chạm hoặc phím đầu tiên
(function _initAudioAndVoicesLifecycle() {
  if (typeof window === "undefined") return;

  const refreshVoices = () => {
    try {
      if ("speechSynthesis" in window) {
        const list = window.speechSynthesis.getVoices();
        if (Array.isArray(list) && list.length > 0) _finnCachedVoices = list;
      }
    } catch (e) {}
  };
  refreshVoices();
  if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
  }

  const unlockOnce = () => {
    if (_finnAudioUnlocked) return;
    _finnAudioUnlocked = true;
    const el = _getSharedAudioElement();
    if (el && !el.src) {
      el.muted = true;
      el.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          el.pause();
          el.muted = false;
          el.removeAttribute("src");
        }).catch(() => {
          el.muted = false;
        });
      } else {
        el.muted = false;
      }
    }
    refreshVoices();
  };

  ["pointerdown", "touchstart", "keydown"].forEach(evt => {
    window.addEventListener(evt, unlockOnce, { once: true, passive: true });
  });
})();

function normalizeToeicAccent(accentOrLang = "us") {
  const raw = String(accentOrLang || "us").trim().toLowerCase();
  if (raw === "uk" || raw === "gb" || raw === "en-gb" || raw.includes("british")) {
    return { code: "uk", lang: "en-GB", oxfordSuffix: "gb", dictType: 1 };
  }
  if (raw === "au" || raw === "aus" || raw === "en-au" || raw.includes("austral")) {
    return { code: "au", lang: "en-AU", oxfordSuffix: null, dictType: null };
  }
  if (raw === "ca" || raw === "can" || raw === "en-ca" || raw.includes("canad")) {
    return { code: "ca", lang: "en-CA", oxfordSuffix: null, dictType: null };
  }
  return { code: "us", lang: "en-US", oxfordSuffix: "us", dictType: 2 };
}

/**
 * Làm sạch chuỗi từ vựng / cụm từ / câu TOEIC trước khi đưa vào TTS
 * để tránh đọc nhầm ký hiệu ngữ pháp ("/", "...", "sb", "sth", "____")
 */
function normalizeTextForSpeech(rawText) {
  if (!rawText) return "";
  return String(rawText)
    .trim()
    .replace(/<[^>]+>/g, " ")
    .replace(/_{2,}/g, ", ")
    .replace(/\.\.\.|…/g, ", ")
    .replace(/\s*\/\s*/g, ", or ")
    .replace(/\bsb\b/gi, "somebody")
    .replace(/\bsth\b/gi, "something")
    .replace(/\s+/g, " ")
    .trim();
}

function _analyzeVocabEntry(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .trim()
    .replace(/\s*\([a-z./\s]+\)\s*$/i, "")
    .replace(/^[.,!?;:"'“”‘’()[\]]+|[.,!?;:"'“”‘’()[\]]+$/g, "")
    .trim();

  if (!cleaned || cleaned.length > 42) return null;
  // Loại bỏ các mục có dấu ba chấm, dấu gạch chéo hoặc dấu câu giữa câu (để chuyển thẳng sang Tầng 2 Neural TTS)
  if (/[/,;:.!?…]/.test(cleaned)) return null;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 3) return null;
  if (!words.every(w => /^[\p{L}]+(?:[-'’][\p{L}]+)*$/u.test(w))) return null;

  const lower = words.join(" ").toLowerCase().replace(/’/g, "'");
  const ascii = lower.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const isPureSingleAsciiWord = words.length === 1 && /^[a-z]+$/.test(ascii);

  return {
    lower,
    ascii,
    wordCount: words.length,
    isPureSingleAsciiWord
  };
}

function stopToeicAudio() {
  _finnAudioReqId++;
  if (_finnPendingResolve) {
    const done = _finnPendingResolve;
    _finnPendingResolve = null;
    try { done(false); } catch (e) {}
  }
  if (_finnSharedAudio) {
    try {
      _finnSharedAudio.onended = null;
      _finnSharedAudio.onerror = null;
      _finnSharedAudio.pause();
    } catch (e) {}
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
}

function _playMp3OnSharedAudio(url, rate, reqId, onEndCallback) {
  return new Promise((resolve) => {
    const audio = _getSharedAudioElement();
    if (!audio || !url || reqId !== _finnAudioReqId) {
      resolve({ started: false });
      return;
    }

    let settledStart = false;
    let loadTimer = null;

    const cleanup = () => {
      if (loadTimer) {
        clearTimeout(loadTimer);
        loadTimer = null;
      }
      if (audio.onended === handleEnded) audio.onended = null;
      if (audio.onerror === handleError) audio.onerror = null;
      if (_finnPendingResolve === finishPlayback) _finnPendingResolve = null;
    };

    const finishPlayback = (completed) => {
      cleanup();
      if (completed && typeof onEndCallback === "function" && reqId === _finnAudioReqId) {
        try { onEndCallback(); } catch (e) {}
      }
      resolve({ started: true, completed });
    };

    const failBeforeStart = () => {
      if (settledStart) return;
      settledStart = true;
      cleanup();
      resolve({ started: false });
    };

    const handleEnded = () => {
      settledStart = true;
      finishPlayback(true);
    };

    const handleError = () => {
      if (!settledStart) {
        failBeforeStart();
      } else {
        finishPlayback(false);
      }
    };

    audio.onended = handleEnded;
    audio.onerror = handleError;
    audio.muted = false;
    audio.src = url;
    _applyPitchPreservedRate(audio, rate);

    loadTimer = setTimeout(() => {
      if (!settledStart) failBeforeStart();
    }, 3200);

    try {
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise.then(() => {
          if (reqId !== _finnAudioReqId) {
            cleanup();
            audio.pause();
            resolve({ started: false });
            return;
          }
          settledStart = true;
          if (loadTimer) {
            clearTimeout(loadTimer);
            loadTimer = null;
          }
          _applyPitchPreservedRate(audio, rate);
          _finnPendingResolve = finishPlayback;
        }).catch(() => {
          failBeforeStart();
        });
      } else {
        settledStart = true;
        if (loadTimer) clearTimeout(loadTimer);
        _finnPendingResolve = finishPlayback;
      }
    } catch (e) {
      failBeforeStart();
    }
  });
}

function _selectBestNeuralVoice(accentInfo) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = _finnCachedVoices.length > 0
    ? _finnCachedVoices
    : (window.speechSynthesis.getVoices() || []);
  if (!voices.length) return null;
  if (!_finnCachedVoices.length) _finnCachedVoices = voices;

  const enVoices = voices.filter(v => /^en[-_]/i.test(v.lang || "") || /^en$/i.test(v.lang || ""));
  if (!enVoices.length) return null;

  const prefNames = TOEIC_VOICE_PREFERENCES[accentInfo.code] || TOEIC_VOICE_PREFERENCES.us;
  const targetLangLower = accentInfo.lang.toLowerCase();

  let bestVoice = null;
  let bestScore = -Infinity;

  for (const v of enVoices) {
    const name = v.name || "";
    const lang = (v.lang || "").replace("_", "-").toLowerCase();
    let score = 0;

    if (lang === targetLangLower) score += 45;
    else if (accentInfo.code === "ca" && lang === "en-us") score += 22;
    else if (accentInfo.code === "au" && lang === "en-gb") score += 18;

    if (/natural|neural/i.test(name)) score += 100;
    else if (/^google\s/i.test(name)) score += 82;
    else if (/premium|enhanced|siri/i.test(name)) score += 72;

    const prefIdx = prefNames.findIndex(p => name.toLowerCase().includes(p.toLowerCase()));
    if (prefIdx !== -1) {
      score += Math.max(15, 48 - prefIdx * 3);
    }

    if (/espeak|festival|compact/i.test(name)) score -= 65;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = v;
    }
  }

  return bestVoice;
}

function _splitIntoSpeechChunks(text) {
  const clean = normalizeTextForSpeech(text);
  if (!clean) return [];
  if (clean.length <= 160) return [clean];

  const rawParts = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  const chunks = [];
  let buf = "";

  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if ((buf + " " + trimmed).trim().length <= 175) {
      buf = (buf ? `${buf} ${trimmed}` : trimmed);
    } else {
      if (buf) chunks.push(buf);
      buf = trimmed;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length ? chunks : [clean];
}

function _speakViaNeuralTts(text, accentInfo, rate, reqId, onEndCallback) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || reqId !== _finnAudioReqId) {
      resolve(false);
      return;
    }

    const chunks = _splitIntoSpeechChunks(text);
    if (!chunks.length) {
      resolve(false);
      return;
    }

    const selectedVoice = _selectBestNeuralVoice(accentInfo);
    const safeRate = Math.min(1.8, Math.max(0.55, Number(rate) || 0.94));
    let idx = 0;

    const finishAll = (ok) => {
      if (_finnPendingResolve === finishAll) _finnPendingResolve = null;
      if (ok && typeof onEndCallback === "function" && reqId === _finnAudioReqId) {
        try { onEndCallback(); } catch (e) {}
      }
      resolve(ok);
    };

    _finnPendingResolve = finishAll;

    const speakNextChunk = () => {
      if (reqId !== _finnAudioReqId) {
        finishAll(false);
        return;
      }
      if (idx >= chunks.length) {
        finishAll(true);
        return;
      }

      try {
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        if (selectedVoice) {
          utter.voice = selectedVoice;
          utter.lang = selectedVoice.lang || accentInfo.lang;
        } else {
          utter.lang = accentInfo.lang;
        }
        utter.rate = safeRate;
        utter.pitch = 1.0;

        utter.onend = () => {
          idx++;
          speakNextChunk();
        };
        utter.onerror = () => {
          finishAll(false);
        };

        window.speechSynthesis.speak(utter);
      } catch (e) {
        finishAll(false);
      }
    };

    speakNextChunk();
  });
}

/**
 * Phát âm chuẩn IPA & TOEIC đa tầng (Dùng cho cả Từ vựng, Cụm từ, Câu ví dụ & Nghe chép chính tả)
 * @param {string} text - Từ vựng, cụm từ hoặc câu tiếng Anh cần đọc
 * @param {string|object} accentOrOptions - 'us' | 'uk' | 'au' | 'ca' | 'en-US' | 'en-GB' hoặc object { accent, rate, audioUrl, onEnd }
 * @param {number|null} rateOverride - Tốc độ đọc (mặc định tự động theo nút Đọc chậm `slowSpeech`)
 * @returns {Promise<boolean>}
 */
async function playToeicAudio(text, accentOrOptions = "us", rateOverride = null) {
  const opts = (accentOrOptions && typeof accentOrOptions === "object")
    ? accentOrOptions
    : { accent: accentOrOptions, rate: rateOverride };

  const rawText = String(text || "").trim();
  const directAudioUrl = String(opts.audioUrl || (/^https?:\/\/.+\.(mp3|wav|ogg|m4a)(\?.*)?$/i.test(rawText) ? rawText : "")).trim();
  if (!rawText && !directAudioUrl) return false;

  stopToeicAudio();
  const reqId = _finnAudioReqId;
  const accentInfo = normalizeToeicAccent(opts.accent || "us");
  const isSlow = typeof slowSpeech !== "undefined" && Boolean(slowSpeech);

  // TẦNG 0: Phát trực tiếp file MP3 bài nghe (nếu truyền audioUrl cho chế độ Nghe chép chính tả Part 1-4)
  if (directAudioUrl) {
    const mp3Rate = opts.rate != null ? Number(opts.rate) : (isSlow ? 0.75 : 1.0);
    const res = await _playMp3OnSharedAudio(directAudioUrl, mp3Rate, reqId, opts.onEnd);
    if (res.started) return true;
    if (!rawText || rawText === directAudioUrl) return false;
  }

  // TẦNG 1: Từ đơn & Cụm từ ngắn (1-3 từ) -> Ưu tiên MP3 giọng người thật chuẩn từ điển (Oxford -> Lexicon CDN)
  const vocabEntry = opts.preferTtsOnly ? null : _analyzeVocabEntry(rawText);
  if (vocabEntry && accentInfo.dictType) {
    const mp3Rate = opts.rate != null ? Number(opts.rate) : (isSlow ? 0.72 : 1.0);
    const cacheKey = `${vocabEntry.lower}_${accentInfo.code}`;
    const cachedUrl = audioCache[cacheKey];

    // 1.1: Nếu đã lưu sẵn URL MP3 xác thực trong cache -> phát tức thì 0ms
    if (cachedUrl && cachedUrl !== "NONE") {
      const cachedPlay = await _playMp3OnSharedAudio(cachedUrl, mp3Rate, reqId, opts.onEnd);
      if (cachedPlay.started || reqId !== _finnAudioReqId) return cachedPlay.started;
    }

    // 1.2: Tầng 1A — Từ điển Oxford trên Google Global CDN (~50ms, giọng người thật Anh/Mỹ chuẩn IPA 100%)
    if (!cachedUrl && vocabEntry.isPureSingleAsciiWord && accentInfo.oxfordSuffix) {
      const oxfordUrl = `https://ssl.gstatic.com/dictionary/static/sounds/oxford/${encodeURIComponent(vocabEntry.ascii)}--_${accentInfo.oxfordSuffix}_1.mp3`;
      const oxPlay = await _playMp3OnSharedAudio(oxfordUrl, mp3Rate, reqId, opts.onEnd);
      if (oxPlay.started) {
        audioCache[cacheKey] = oxfordUrl;
        _persistAudioUrlCache();
        return true;
      }
      if (reqId !== _finnAudioReqId) return false;
    }

    // 1.3: Tầng 1B — MP3 Từ điển dự phòng (bắt trọn 100% từ số nhiều 'regulations', từ ghép 'up-to-date', từ mượn 'entrée' & cụm 'comply with')
    if (cachedUrl !== "NONE") {
      const dictVoiceUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(vocabEntry.lower)}&type=${accentInfo.dictType}`;
      const dictPlay = await _playMp3OnSharedAudio(dictVoiceUrl, mp3Rate, reqId, opts.onEnd);
      if (dictPlay.started) {
        audioCache[cacheKey] = dictVoiceUrl;
        _persistAudioUrlCache();
        return true;
      }
      if (reqId !== _finnAudioReqId) return false;
      if (typeof navigator === "undefined" || navigator.onLine !== false) {
        audioCache[cacheKey] = "NONE";
        _persistAudioUrlCache();
      }
    }
  }

  // TẦNG 2: Đọc câu ví dụ dài, đoạn văn Nghe chép chính tả, giọng Úc/Canada hoặc dự phòng offline bằng Neural TTS
  const ttsRate = opts.rate != null ? Number(opts.rate) : (isSlow ? 0.70 : 0.94);
  return _speakViaNeuralTts(rawText, accentInfo, ttsRate, reqId, opts.onEnd);
}

/**
 * Tải trước âm thanh của từ tiếp theo để khi học viên lật thẻ / sang câu là phát ngay 0ms
 */
function preloadToeicAudio(text, accent = "us") {
  const vocabEntry = _analyzeVocabEntry(text);
  const accentInfo = normalizeToeicAccent(accent);
  if (!vocabEntry || !accentInfo.dictType) return;

  const cacheKey = `${vocabEntry.lower}_${accentInfo.code}`;
  const targetUrl = (audioCache[cacheKey] && audioCache[cacheKey] !== "NONE")
    ? audioCache[cacheKey]
    : (vocabEntry.isPureSingleAsciiWord && accentInfo.oxfordSuffix
      ? `https://ssl.gstatic.com/dictionary/static/sounds/oxford/${encodeURIComponent(vocabEntry.ascii)}--_${accentInfo.oxfordSuffix}_1.mp3`
      : `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(vocabEntry.lower)}&type=${accentInfo.dictType}`);

  try {
    const probe = new Audio();
    probe.preload = "metadata";
    probe.src = targetUrl;
  } catch (e) {}
}

/**
 * Hàm tương thích ngược cho toàn bộ nút loa trên giao diện hiện tại (`speakText(word, 'en-US' | 'en-GB')`)
 */
function speakText(text, lang = "en-US") {
  if (!text) return;
  playToeicAudio(text, lang);
}

/* =========================================================================
   BỘ CHẤM ĐIỂM NGHE CHÉP CHÍNH TẢ TOEIC (DICTATION WORD-DIFF ENGINE)
   - Tự động hiểu dạng rút gọn tương đương (I'm = I am, don't = do not, won't = will not...)
   - So khớp quy hoạch động (LCS) để thiếu 1 từ không làm sai dây chuyền các từ phía sau
   ========================================================================= */
function _normalizeDictationTokens(sentence) {
  if (!sentence) return [];
  const s = String(sentence)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\bcannot\b/g, "can not")
    .replace(/\bwon't\b/g, "will not")
    .replace(/\bcan't\b/g, "can not")
    .replace(/\bshan't\b/g, "shall not")
    .replace(/\blet's\b/g, "let us")
    .replace(/\b(it|that|there|here|what|who|where)'s\b/g, "$1 is")
    .replace(/n't\b/g, " not")
    .replace(/'re\b/g, " are")
    .replace(/'ve\b/g, " have")
    .replace(/'ll\b/g, " will")
    .replace(/'m\b/g, " am")
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return s ? s.split(" ") : [];
}

function gradeToeicDictation(userInput, targetSentence) {
  const userTokens = _normalizeDictationTokens(userInput);
  const targetTokens = _normalizeDictationTokens(targetSentence);

  if (!targetTokens.length) {
    return { accuracy: 100, isExact: true, correctCount: 0, totalCount: 0, diff: [] };
  }

  const m = targetTokens.length;
  const n = userTokens.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (targetTokens[i] === userTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff = [];
  let i = 0;
  let j = 0;
  let correctCount = 0;

  while (i < m && j < n) {
    if (targetTokens[i] === userTokens[j]) {
      diff.push({ status: "correct", word: targetTokens[i] });
      correctCount++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ status: "missing", word: targetTokens[i] });
      i++;
    } else {
      diff.push({ status: "extra", word: userTokens[j] });
      j++;
    }
  }
  while (i < m) {
    diff.push({ status: "missing", word: targetTokens[i++] });
  }
  while (j < n) {
    diff.push({ status: "extra", word: userTokens[j++] });
  }

  const accuracy = Math.round((correctCount / m) * 100);
  const isExact = correctCount === m && n === m;

  return {
    accuracy,
    isExact,
    correctCount,
    totalCount: m,
    diff
  };
}

/**
 * Tạo gợi ý che chữ cái cho chế độ Nghe chép chính tả (VD: "recruitment" -> "r__________")
 */
function buildDictationHint(targetSentence, revealFirstLetter = true) {
  return String(targetSentence || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(token => {
      const m = token.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9]*)$/);
      if (!m) return token;
      const [, pre, core, post] = m;
      const masked = [...core].map((ch, idx) => {
        if (ch === "-" || ch === "'") return ch;
        if (revealFirstLetter && idx === 0) return ch;
        return "_";
      }).join("");
      return `${pre}${masked}${post}`;
    })
    .join("  ");
}

/* ==================== PARSE CSV / TSV GOOGLE SHEETS ==================== */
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