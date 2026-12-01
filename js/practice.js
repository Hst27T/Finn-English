/* =========================================================================
   FINN TOEIC — HỆ THỐNG LÝ THUYẾT & BÀI TẬP THỰC HÀNH (20 BÀI)
   ========================================================================= */
const PRACTICE_CACHE_KEY = "finn_toeic_practice_cache_v1";
const PRACTICE_CACHE_TIME = "finn_toeic_practice_time_v1";
const PRACTICE_SEEN_KEY = "finn_toeic_practice_seen_v1";

let allPracticeQuestions = [];
let practiceLoaded = false;
let activePracticeLessonId = null; // 1..20 or "RANDOM"
let activePracticeTab = "quiz";    // "theory" | "quiz"
let practiceDiffFilter = "ALL";    // "ALL" | "easy" | "medium" | "hard"
let practiceSessionSize = 15;      // 10 | 15 | 20

let pQuizList = [];
let pQuizIdx = 0;
let pQuizCorrect = 0;
let pQuizXpEarned = 0;
let pQuizAnswered = false;

/* ==================== TÓM TẮT LÝ THUYẾT CHUẨN SÁCH 4TH EDITION (BÀI 1 - 5) ==================== */
const LESSON_THEORY = {
  1: {
    badge: "CHẶNG 1 • TRANG 1–4",
    summary: "Bất kỳ câu tiếng Anh nào dù dài đến đâu cũng chỉ xoay quanh 5 thành tố (S - V - O - C - A) và 7 mô hình lõi. Nắm chắc ranh giới Ngoại/Nội động từ và Động từ Nối sẽ giúp bạn xử lý nhanh 30% câu Part 5.",
    blocks: [
      {
        title: "1. Phân biệt Ngoại động từ (Transitive) vs. Nội động từ (Intransitive)",
        points: [
          "<b>Ngoại động từ (V + O — CẤM giới từ):</b> Trút thẳng hành động lên tân ngữ. Hay bẫy nhất: <b>discuss</b> the budget (không about), <b>contact</b> IT (không with), <b>answer</b> the phone (không to), <b>attend/join</b> the meeting, <b>submit</b> the report, <b>lack</b> chairs, <b>reach</b> the office.",
          "<b>Nội động từ (V + Prep + N — BẮT BUỘC giới từ):</b> Tự túc, muốn nối danh từ phải mượn giới từ: <b>arrive at/in</b>, <b>participate in</b>, <b>reply/respond to</b>, <b>listen to</b>, <b>comply with</b>, <b>wait for</b>."
        ]
      },
      {
        title: "2. Động từ Hành động (Action) vs. Động từ Nối (Linking Verbs)",
        points: [
          "<b>Action Verbs + Trạng từ (Adv):</b> work <b>hard</b>, read <b>carefully</b>, move <b>slowly</b>, type <b>fast</b>.",
          "<b>Linking Verbs + Tính từ (Adj):</b> <i>be, seem, become, feel, look, sound, taste, smell, remain, stay</i> → tastes <b>sweet</b>, seems <b>nice</b>, looks <b>angry</b>, sounds <b>great</b>."
        ]
      },
      {
        title: "3. Cấu trúc Bổ ngữ Tân ngữ (S + V + O + C)",
        points: [
          "Nhóm động từ: <b>make, keep, find, consider, elect, appoint, leave, paint</b> + O + Adj/Noun.",
          "Ví dụ: The software makes data entry <b>easy</b> / They painted the waiting room <b>white</b>."
        ]
      }
    ]
  },
  2: {
    badge: "CHẶNG 1 • TRANG 5–8",
    summary: "Danh từ (Nouns) là mỏ neo quan trọng nhất của Tư duy Tuyến tính. Chỉ cần nhìn dấu hiệu đứng trước và hậu tố đuôi từ là chốt được đáp án Word Form trong 5 giây!",
    blocks: [
      {
        title: "1. 8 Dấu hiệu đứng trước Danh từ",
        points: [
          "Mạo từ (<b>a / an / the</b>) • Từ chỉ định (<b>this / that / these / those</b>) • Tính từ sở hữu (<b>my / our / their / Mary's</b>).",
          "Từ chỉ lượng (<b>many, much, several, some</b>) • Số đếm • Tính từ (<b>Adj + N</b>) • Giới từ (<b>Prep + N/V-ing</b>) • Cụm <b>N + of + N</b>."
        ]
      },
      {
        title: "2. Phân biệt Danh từ Đếm được & Không đếm được (Bẫy hay gặp)",
        points: [
          "<b>Không đếm được (KHÔNG thêm s/es, KHÔNG đi với a/an):</b> <i>information, equipment, luggage/baggage, furniture, advice, maintenance, compliance, access, news</i>.",
          "<b>Danh từ ghép (N + N):</b> Danh từ đứng trước thường ở dạng số ít (<i>customer service, contract agreement</i>), trừ một số cụm cố định như <i>sales figures, customs inspection</i>."
        ]
      },
      {
        title: "3. Hậu tố nhận diện nhanh Danh từ",
        points: [
          "<b>Chỉ vật/sự việc:</b> -tion/-ation (<i>installation</i>), -ment (<i>improvement</i>), -ance/-ence (<i>compliance</i>), -ity (<i>capacity</i>), -cy (<i>accuracy</i>), -ship, -age, và bẫy đuôi <b>-al</b> (<i>approval, renewal, proposal, arrival</i>).",
          "<b>Chỉ người:</b> -er/-or (<i>inspector</i>), -ant (<i>participant</i>), -ee (<i>employee</i>), -ist (<i>specialist</i>), và bẫy đuôi <b>-tive</b> (<i>representative, executive</i>)."
        ]
      }
    ]
  },
  3: {
    badge: "CHẶNG 1 • TRANG 9–11",
    summary: "Động từ (Verbs) là 'trái tim' quyết định Thì của câu. Nguyên tắc sinh tử: Một mệnh đề chỉ có duy nhất MỘT Động từ chính (V chính chia thì); To-V và V-ing đứng một mình KHÔNG bao giờ làm V chính.",
    blocks: [
      {
        title: "1. Phân biệt V chính (Finite) vs. V phụ bị giáng cấp (Non-finite)",
        points: [
          "<b>V chính:</b> Quyết định thì và hòa hợp số ít/số nhiều với Chủ ngữ (VD: <i>The CEO signs / will sign the contract</i>).",
          "<b>V phụ (To-V, V-ing):</b> Không mang thì, chỉ làm danh từ/tính từ/mục đích. Sau <b>Modal Verbs</b> (<i>will, must, should, can</i>) bắt buộc dùng <b>V0 nguyên mẫu</b>."
        ]
      },
      {
        title: "2. Hậu tố nhận diện Động từ trong TOEIC Part 5",
        points: [
          "<b>-ize / -ise:</b> <i>modernize, authorize, standardize, revitalize, harmonize</i>.",
          "<b>-en:</b> <i>lengthen, shorten, strengthen, widen</i>.",
          "<b>-ify:</b> <i>identify, classify, purify, notify, certify, beautify</i>.",
          "<b>-ate:</b> <i>compensate, communicate, automate, evaluate, accelerate, validate, allocate, formulate</i>."
        ]
      }
    ]
  },
  4: {
    badge: "CHẶNG 1 • TRANG 12–15",
    summary: "Tính từ (Adjectives) bổ nghĩa cho Danh từ hoặc đi sau Linking Verbs. Bẫy nặng nhất Part 5 là phân biệt tính từ đuôi -ING vs -ED và các cặp tính từ dễ nhầm.",
    blocks: [
      {
        title: "1. 4 Vị trí cố định của Tính từ",
        points: [
          "Trước Danh từ (<b>Adj + N</b>) • Sau Linking Verbs (<b>be, seem, look, feel, become, remain + Adj</b>).",
          "Sau Trạng từ mức độ (<b>Adv + Adj</b>: <i>highly informative</i>) • Ngay sau Đại từ bất định (<i>something special</i>)."
        ]
      },
      {
        title: "2. Quy tắc vàng phân biệt -ING vs. -ED",
        points: [
          "<b>Đuôi -ING:</b> Bản chất gây ra cảm xúc (thường tả Vật: <i>confusing instructions, tiring flight</i>) hoặc hành động đang diễn ra (<i>existing problems, remaining items, growing population</i>).",
          "<b>Đuôi -ED:</b> Cảm xúc bị tác động (tả Người: <i>confused trainees, satisfied customers</i>) hoặc vật đã chịu tác động (<i>attached document, revised schedule, damaged parts</i>)."
        ]
      },
      {
        title: "3. Các cặp Tính từ bẫy kinh điển",
        points: [
          "<b>considerable</b> (đáng kể - vật) >< <b>considerate</b> (chu đáo - người).",
          "<b>economic</b> (thuộc kinh tế) >< <b>economical</b> (tiết kiệm chi phí).",
          "<b>responsible for</b> (chịu trách nhiệm) >< <b>responsive to</b> (phản hồi nhanh nhạy).",
          "<b>timely, weekly, friendly, costly</b>: Đuôi -ly nhưng là <b>TÍNH TỪ</b>!"
        ]
      }
    ]
  },
  5: {
    badge: "CHẶNG 1 • TRANG 16–19",
    summary: "Trạng từ (Adverbs) bổ nghĩa cho Động từ, Tính từ, Trạng từ khác hoặc Cả câu. Kết hợp cùng Linear Thinking giúp bạn tìm đúng Danh từ lõi trong cụm danh từ dài.",
    blocks: [
      {
        title: "1. 4 Vị trí vàng của Trạng từ",
        points: [
          "Bổ nghĩa Động từ: đứng trước V thường, cuối câu (sau O), hoặc kẹp giữa <b>Trợ động từ + Adv + V3/ed</b> (<i>is conveniently located, was unanimously approved</i>).",
          "Bổ nghĩa Tính từ (<b>Adv + Adj</b>: <i>extremely hot, surprisingly easy</i>) • Đứng đầu câu trước dấu phẩy (<i>Originally, ... / Briefly, ...</i>)."
        ]
      },
      {
        title: "2. 4 Cặp Trạng từ BẪY NẶNG khi thêm '-ly'",
        points: [
          "<b>hard</b> (chăm chỉ: <i>work hard</i>) >< <b>hardly</b> (hầu như không: <i>could hardly hear</i>).",
          "<b>late</b> (trễ: <i>arrive late</i>) >< <b>lately</b> (gần đây = recently).",
          "<b>high</b> (cao về vị trí) >< <b>highly</b> (rất, vô cùng: <i>highly recommended</i>).",
          "<b>near</b> (gần về khoảng cách) >< <b>nearly</b> (gần như = almost)."
        ]
      }
    ]
  }
};

/* ==================== PHÂN QUYỀN HỌC THỬ BÀI 1 & BÀI 2 ==================== */
function isFreeTrialPracticeLesson(lessonId) {
  return Number(lessonId) === 1 || Number(lessonId) === 2;
}

/* ==================== TẢI KHO CÂU HỎI TỨC THÌ (0ms SEED + INDEXEDDB + ĐỒNG BỘ NGẦM SWR) ==================== */
let _practiceInitPromise = null;
let _practiceBgSyncInFlight = false;

// Khởi tạo tức thì 0ms ngay khi nạp trang nếu có gói FINN_SEED_DATA đi kèm
(function hydrateInitialPracticeSeedSync() {
  try {
    if (window.FINN_SEED_DATA && Array.isArray(window.FINN_SEED_DATA.questions) && window.FINN_SEED_DATA.questions.length > 0) {
      allPracticeQuestions = window.FINN_SEED_DATA.questions;
      practiceLoaded = true;
    }
  } catch (e) {}
})();

async function fetchLivePracticeFromRemote({ forceToast = false, isBackground = false } = {}) {
  if (typeof APPS_SCRIPT_API_URL !== "string" || !APPS_SCRIPT_API_URL.trim()) {
    practiceLoaded = true;
    return false;
  }

  try {
    const sep = APPS_SCRIPT_API_URL.includes("?") ? "&" : "?";
    const res = await fetch(`${APPS_SCRIPT_API_URL.trim()}${sep}type=practice`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.ok && Array.isArray(json.questions)) {
      allPracticeQuestions = json.questions;
      practiceLoaded = true;
      await finnCacheSet(FINN_IDB_PRACTICE_KEY, {
        questions: allPracticeQuestions,
        savedAt: Date.now()
      });
      if (forceToast) {
        showToast(`Đã đồng bộ ${allPracticeQuestions.length} câu hỏi bài tập từ Google Sheets!`, "success");
      }
      if (isBackground && mainSection === "practice" && activePracticeLessonId === null) {
        renderPracticeLessonsGrid();
      }
      return true;
    }
  } catch (err) {
    console.warn("Load practice questions error:", err);
    if (forceToast) showToast("Không thể đồng bộ kho bài tập mới từ Google Sheets.", "error");
  }
  return false;
}

function scheduleBackgroundPracticeSync() {
  if (_practiceBgSyncInFlight) return;
  _practiceBgSyncInFlight = true;
  const run = async () => {
    try {
      await fetchLivePracticeFromRemote({ forceToast: false, isBackground: true });
    } finally {
      _practiceBgSyncInFlight = false;
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => run(), { timeout: 2000 });
  } else {
    setTimeout(run, 600);
  }
}

async function loadPracticeQuestions(forceRefresh = false) {
  if (forceRefresh) {
    await migrateLegacyLocalStorageCaches();
    await fetchLivePracticeFromRemote({ forceToast: true, isBackground: false });
    practiceLoaded = true;
    return;
  }

  if (practiceLoaded && allPracticeQuestions.length > 0) {
    // Kiểm tra ngầm IndexedDB & đồng bộ mới nhất mà không chặn giao diện
    (async () => {
      await migrateLegacyLocalStorageCaches();
      const cached = await finnCacheGet(FINN_IDB_PRACTICE_KEY);
      const seedTime = Number(window.FINN_SEED_DATA?.syncedAt || 0);
      if (cached && Array.isArray(cached.questions) && cached.questions.length > 0 && Number(cached.savedAt || 0) >= seedTime) {
        allPracticeQuestions = cached.questions;
        if (mainSection === "practice" && activePracticeLessonId === null) {
          renderPracticeLessonsGrid();
        }
        if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
          scheduleBackgroundPracticeSync();
        }
      } else {
        scheduleBackgroundPracticeSync();
      }
    })();
    return;
  }

  if (_practiceInitPromise) return _practiceInitPromise;

  _practiceInitPromise = (async () => {
    await migrateLegacyLocalStorageCaches();
    const cached = await finnCacheGet(FINN_IDB_PRACTICE_KEY);
    if (cached && Array.isArray(cached.questions) && cached.questions.length > 0) {
      allPracticeQuestions = cached.questions;
      practiceLoaded = true;
      if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
        scheduleBackgroundPracticeSync();
      }
      return;
    }

    await fetchLivePracticeFromRemote({ forceToast: false, isBackground: false });
    practiceLoaded = true;
  })().finally(() => {
    _practiceInitPromise = null;
  });

  return _practiceInitPromise;
}

/* ==================== THUẬT TOÁN RANDOM KHÔNG LẶP LẠI ==================== */
function getSeenQuestionIds(lessonKey) {
  try {
    const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
    return Array.isArray(map[lessonKey]) ? map[lessonKey] : [];
  } catch (e) { return []; }
}

function markQuestionsSeen(lessonKey, ids) {
  try {
    const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
    const prev = Array.isArray(map[lessonKey]) ? map[lessonKey] : [];
    map[lessonKey] = [...new Set([...prev, ...ids])];
    localStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(map));
  } catch (e) {}
}

function pickSmartNonRepeatingQuestions(pool, count, lessonKey) {
  if (!pool.length) return [];
  const target = Math.min(count, pool.length);
  let seen = new Set(getSeenQuestionIds(lessonKey));
  let unseen = pool.filter(q => !seen.has(q.id));

  // Nếu số câu chưa làm ít hơn số câu yêu cầu, lấy hết câu chưa làm rồi reset vòng mới
  if (unseen.length < target) {
    const firstPart = shuffleArr(unseen);
    const remainingNeed = target - firstPart.length;
    const pickedIds = new Set(firstPart.map(q => q.id));
    const refill = shuffleArr(pool.filter(q => !pickedIds.has(q.id))).slice(0, remainingNeed);
    try {
      const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
      map[lessonKey] = [...firstPart, ...refill].map(q => q.id);
      localStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(map));
    } catch (e) {}
    return [...firstPart, ...refill];
  }

  const chosen = shuffleArr(unseen).slice(0, target);
  markQuestionsSeen(lessonKey, chosen.map(q => q.id));
  return chosen;
}

/* ==================== HIỂN THỊ DANH SÁCH 20 BÀI ==================== */
async function renderPracticeLessonsGrid() {
  const view = document.getElementById("practice-view");
  const grid = document.getElementById("practice-lessons-grid");
  if (!view || !grid) return;

  activePracticeLessonId = null;
  const ws = document.getElementById("practice-workspace");
  if (ws) ws.classList.add("hidden");
  const headerSec = view.querySelector("section.royal-card");
  if (headerSec) headerSec.classList.remove("hidden");
  grid.classList.remove("hidden");

  if (!practiceLoaded) {
    await loadPracticeQuestions(false);
  }

  if (headerSec) {
    let actionBar = document.getElementById("practice-header-actions");
    if (!actionBar) {
      actionBar = document.createElement("div");
      actionBar.id = "practice-header-actions";
      actionBar.className = "mt-4 flex flex-wrap items-center gap-2.5 border-t border-gold-400/15 pt-4";
      headerSec.appendChild(actionBar);
    }
    actionBar.innerHTML = `
      <button onclick="openPracticeLesson('RANDOM')" class="gold-gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">
        <span>🎲 Luyện ngẫu nhiên tổng hợp (${allPracticeQuestions.length} câu)</span>
      </button>
      <button onclick="refreshPracticeBank()" class="rounded-xl border border-gold-400/35 bg-navy-900 px-3.5 py-2.5 text-xs font-bold text-gold-200 transition hover:bg-navy-800 active:scale-95">
        ↻ Đồng bộ câu hỏi mới
      </button>
      <span class="ml-auto text-xs font-semibold text-slate-400">
        Thang thưởng: <strong class="text-emerald-300">+10 XP</strong> (Cơ bản) • <strong class="text-amber-300">+15 XP</strong> (Trung bình) • <strong class="text-rose-300">+20 XP</strong> (Nâng cao)
      </span>
    `;
  }

  const fullAccess = hasFullAccess();
  grid.innerHTML = BOOK_CURRICULUM.map(lesson => {
    const qCount = allPracticeQuestions.filter(q => Number(q.lesson_id) === lesson.id).length;
    const hasTheory = Boolean(LESSON_THEORY[lesson.id]);
    const isTrial = isFreeTrialPracticeLesson(lesson.id);
    const unlocked = fullAccess || isTrial;
    const ready = qCount > 0 || hasTheory;

    let badge = "";
    if (!fullAccess) {
      badge = isTrial
        ? `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">✨ Học thử</span>`
        : `<span class="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">🔒 Cần duyệt</span>`;
    } else if (qCount > 0) {
      badge = `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">✓ ${qCount} câu</span>`;
    } else {
      badge = `<span class="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">🚧 Đang cập nhật</span>`;
    }

    return `
      <button onclick="openPracticeLesson(${lesson.id})" class="topic-card group flex w-full flex-col justify-between rounded-2xl p-5 text-left ${unlocked ? "" : "opacity-85"}">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-lg border border-gold-400/30 bg-navy-950/85 px-2.5 py-1 font-display text-[11px] font-extrabold text-gold-200">
              ${unlocked ? `Bài ${lesson.id}` : `🔒 Bài ${lesson.id}`}
            </span>
            ${badge}
          </div>
          <h3 class="mt-3.5 font-display text-sm sm:text-base font-extrabold text-cream-50 group-hover:text-gold-200 transition leading-snug">
            ${escapeHtml(lesson.title)}
          </h3>
        </div>
        <div class="mt-5 flex items-center justify-between border-t border-gold-400/15 pt-3.5 text-xs">
          <span class="text-slate-300 font-semibold">
            ${hasTheory ? "📖 Lý thuyết" : "📘 Giáo trình"} • ✍️ ${qCount} câu
          </span>
          <span class="font-display font-extrabold ${unlocked && ready ? "text-gold-200 group-hover:translate-x-1 transition-transform" : "text-slate-400"}">
            ${!unlocked ? "🔒 Đã khóa" : (ready ? "Luyện ngay →" : "Sắp mở")}
          </span>
        </div>
      </button>
    `;
  }).join("");
}

async function refreshPracticeBank() {
  await loadPracticeQuestions(true);
  renderPracticeLessonsGrid();
}

/* ==================== MỞ KHÔNG GIAN HỌC & LÀM BÀI TẬP ==================== */
function formatPracticeExplanation(str) {
  const html = formatRichText(str);
  const parts = html.split("<br>").map(x => x.trim()).filter(Boolean);
  if (!parts.some(p => /^<b>\d\./.test(p))) return html;
  return `<div class="mt-2 space-y-2.5">${parts.map(p => {
    const m = p.match(/^<b>(\d\.[^<]*)<\/b>\s*([\s\S]*)$/);
    if (!m) return `<p>${p}</p>`;
    const title = m[1].trim();
    const body = m[2].trim();
    const isTip = /Mẹo/i.test(title);
    let inner = `<p class="mt-1 leading-relaxed">${body}</p>`;
    if (/Phân tích/i.test(title) && body.includes("•")) {
      const items = body.split(/\s*•\s*/).filter(Boolean);
      inner = `<ul class="mt-1.5 space-y-1.5">${items.map(it => {
        const ok = /→\s*Đúng/.test(it);
        const text = it.replace(/→\s*Đúng/, `<span class="font-extrabold text-emerald-300">→ Đúng</span>`);
        return `<li class="rounded-lg border px-2.5 py-1.5 leading-relaxed ${ok ? "border-emerald-400/40 bg-emerald-500/10" : "border-gold-400/15 bg-navy-900/60"}">${text}</li>`;
      }).join("")}</ul>`;
    }
    return `<div class="rounded-xl border ${isTip ? "border-gold-400/35 bg-gold-400/5" : "border-gold-400/15 bg-navy-900/40"} p-3"><div class="font-display text-[11px] font-extrabold uppercase tracking-wider text-gold-200">${title}</div>${inner}</div>`;
  }).join("")}</div>`;
}

function openPracticeLesson(lessonId) {
  const fullAccess = hasFullAccess();
  if (lessonId === "RANDOM") {
    if (!fullAccess) {
      showToast("Chế độ Luyện ngẫu nhiên tổng hợp chỉ mở cho học viên đã duyệt lớp. Bạn có thể học thử Bài 1 & Bài 2!", "gold");
      return;
    }
    if (!allPracticeQuestions.length) {
      showToast("Kho câu hỏi đang được cập nhật, hãy thử lại sau nhé!", "info");
      return;
    }
  } else {
    if (!fullAccess && !isFreeTrialPracticeLesson(lessonId)) {
      if (!currentUser) {
        openAuthModal("signup");
        showToast("Hãy đăng ký tài khoản & nhập đúng mã lớp để mở khóa từ Bài 3 trở đi. Bạn có thể học thử Bài 1 & Bài 2 ngay!", "gold");
      } else {
        showToast("Tài khoản của bạn đang chờ Giảng viên duyệt lớp. Hiện bạn có thể học thử Bài 1 & Bài 2!", "gold");
      }
      return;
    }
    const qCount = allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(lessonId)).length;
    if (qCount === 0 && !LESSON_THEORY[lessonId]) {
      const lesson = BOOK_CURRICULUM.find(b => b.id === Number(lessonId));
      showToast(`🚧 ${lesson?.title || "Bài học này"} đang được biên soạn câu hỏi và sẽ sớm mở!`, "gold");
      return;
    }
  }

  activePracticeLessonId = lessonId;
  practiceDiffFilter = "ALL";
  {
    const lessonMeta = lessonId === "RANDOM" ? null : BOOK_CURRICULUM.find(b => b.id === Number(lessonId));
    saveLastStudyActivity({ type: "practice", lessonId, title: lessonId === "RANDOM" ? "Bài tập Ngẫu nhiên Tổng hợp" : (lessonMeta ? `Bài ${lessonMeta.id}: ${lessonMeta.title.replace(/^BÀI\s*\d+:\s*/i, "")}` : `Bài ${lessonId}`) });
  }
  activePracticeTab = (lessonId !== "RANDOM" && LESSON_THEORY[lessonId] && allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(lessonId)).length === 0)
    ? "theory"
    : "quiz";

  const view = document.getElementById("practice-view");
  const headerSec = view.querySelector("section.royal-card");
  const grid = document.getElementById("practice-lessons-grid");
  if (headerSec) headerSec.classList.add("hidden");
  if (grid) grid.classList.add("hidden");

  let ws = document.getElementById("practice-workspace");
  if (!ws) {
    ws = document.createElement("div");
    ws.id = "practice-workspace";
    ws.className = "space-y-6";
    view.appendChild(ws);
  }
  ws.classList.remove("hidden");

  renderPracticeWorkspace();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getPoolForActivePracticeLesson() {
  let pool = activePracticeLessonId === "RANDOM"
    ? [...allPracticeQuestions]
    : allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(activePracticeLessonId));

  if (practiceDiffFilter !== "ALL") {
    pool = pool.filter(q => q.difficulty === practiceDiffFilter);
  }
  return pool;
}

function renderPracticeWorkspace() {
  const ws = document.getElementById("practice-workspace");
  if (!ws) return;

  const isRandom = activePracticeLessonId === "RANDOM";
  const lessonObj = !isRandom ? BOOK_CURRICULUM.find(b => b.id === Number(activePracticeLessonId)) : null;
  const title = isRandom ? "🎲 Luyện tập Ngẫu nhiên Tổng hợp" : (lessonObj?.title || `Bài ${activePracticeLessonId}`);
  const basePool = isRandom
    ? allPracticeQuestions
    : allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(activePracticeLessonId));
  const hasTheory = !isRandom && Boolean(LESSON_THEORY[activePracticeLessonId]);

  const easyCnt = basePool.filter(q => q.difficulty === "easy").length;
  const medCnt = basePool.filter(q => q.difficulty === "medium").length;
  const hardCnt = basePool.filter(q => q.difficulty === "hard").length;

  ws.innerHTML = `
    <div class="royal-card flex flex-col gap-3 rounded-2xl p-4 sm:p-5 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex flex-wrap items-center gap-3">
        <button onclick="renderPracticeLessonsGrid()" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/35 bg-navy-900/90 px-4 py-2 text-xs sm:text-sm font-bold text-gold-200 transition hover:border-gold-400 hover:bg-navy-800 active:scale-95">
          ← Danh sách 20 Bài
        </button>
        <div>
          <p class="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-200/80">Thực hành Ngữ pháp TOEIC</p>
          <h2 class="font-display text-base sm:text-xl font-black text-cream-50">${escapeHtml(title)}</h2>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        ${hasTheory ? `
          <button onclick="switchPracticeSubTab('theory')" class="rounded-xl px-4 py-2 text-xs font-extrabold transition ${activePracticeTab === "theory" ? "gold-gradient-bg text-[#0A1526] shadow" : "border border-gold-400/30 bg-navy-950 text-slate-300 hover:text-gold-200"}">
            📖 Lý thuyết trọng tâm
          </button>
        ` : ""}
        <button onclick="switchPracticeSubTab('quiz')" class="rounded-xl px-4 py-2 text-xs font-extrabold transition ${activePracticeTab === "quiz" ? "gold-gradient-bg text-[#0A1526] shadow" : "border border-gold-400/30 bg-navy-950 text-slate-300 hover:text-gold-200"}">
          ✍️ Luyện trắc nghiệm (${basePool.length} câu)
        </button>
      </div>
    </div>

    <div id="pws-theory" class="${activePracticeTab === "theory" ? "" : "hidden"} space-y-4">
      ${hasTheory ? renderTheoryHtml(activePracticeLessonId, basePool.length) : ""}
    </div>

    <div id="pws-quiz" class="${activePracticeTab === "quiz" ? "" : "hidden"} royal-card rounded-3xl p-5 sm:p-7 space-y-6">
      <div class="flex flex-col gap-3 border-b border-gold-400/20 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex flex-wrap items-center gap-1.5">
          ${[
            { k: "ALL", label: `Tất cả (${basePool.length})` },
            { k: "easy", label: `🟢 Cơ bản 300–450 (${easyCnt})` },
            { k: "medium", label: `🟡 Trung bình 500–600 (${medCnt})` },
            { k: "hard", label: `🔴 Nâng cao 650+ (${hardCnt})` }
          ].map(f => `
            <button onclick="setPracticeDiffFilter('${f.k}')" class="rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
              practiceDiffFilter === f.k
                ? "gold-gradient-bg text-[#0A1526] shadow"
                : "border border-gold-400/25 bg-navy-950 text-slate-300 hover:border-gold-400/60"
            }">${f.label}</button>
          `).join("")}
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-bold text-slate-400">Số câu/lượt:</span>
          ${[10, 15, 20].map(sz => `
            <button onclick="setPracticeSessionSize(${sz})" class="rounded-lg px-2.5 py-1 font-extrabold transition ${
              practiceSessionSize === sz
                ? "border border-gold-400 bg-gold-400/20 text-gold-200"
                : "border border-gold-400/20 bg-navy-950 text-slate-400 hover:text-cream-50"
            }">${sz}</button>
          `).join("")}
          <button onclick="startPracticeQuizSession()" class="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-extrabold text-emerald-200 hover:bg-emerald-500/25">
            🔀 Đề mới (Không lặp)
          </button>
        </div>
      </div>

      <div id="pquiz-body"></div>
    </div>
  `;

  if (activePracticeTab === "quiz") {
    startPracticeQuizSession();
  }
}

function renderTheoryHtml(lessonId, qCount) {
  const th = LESSON_THEORY[lessonId];
  if (!th) return "";
  return `
    <div class="parchment-card rounded-3xl p-6 sm:p-8 space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#0A1526]/15 pb-3">
        <span class="rounded-full bg-[#0A1526] px-3 py-1 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#F3D87F]">${escapeHtml(th.badge)}</span>
        <span class="text-xs font-bold text-[#8B6718]">Giáo trình From Zero to Hero (4th Edition)</span>
      </div>
      <p class="text-sm sm:text-base font-semibold leading-relaxed text-[#0A1526]">${escapeHtml(th.summary)}</p>
      <div class="space-y-4">
        ${th.blocks.map(b => `
          <div class="rounded-2xl border border-[#0A1526]/12 bg-[#F8F5EC] p-4 sm:p-5 space-y-2">
            <h3 class="font-display text-sm sm:text-base font-black text-[#11223D]">${escapeHtml(b.title)}</h3>
            <ul class="list-disc list-inside space-y-1.5 text-xs sm:text-sm leading-relaxed text-[#182F54]">
              ${b.points.map(pt => `<li>${pt}</li>`).join("")}
            </ul>
          </div>
        `).join("")}
      </div>
      ${qCount > 0 ? `
        <div class="pt-2 text-center">
          <button onclick="switchPracticeSubTab('quiz')" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">
            ✍️ Bắt đầu làm bài tập ngay (${qCount} câu) →
          </button>
        </div>
      ` : ""}
    </div>
  `;
}

function switchPracticeSubTab(tab) {
  activePracticeTab = tab;
  renderPracticeWorkspace();
}

function setPracticeDiffFilter(diff) {
  practiceDiffFilter = diff;
  renderPracticeWorkspace();
}

function setPracticeSessionSize(sz) {
  practiceSessionSize = sz;
  renderPracticeWorkspace();
}

/* ==================== CHẠY PHIÊN TRẮC NGHIỆM THÔNG MINH ==================== */
function shufflePracticeQuestionOptions(origQ) {
  const LETTERS = ["A", "B", "C", "D"];
  const oldOpts = Array.isArray(origQ.options) ? origQ.options : [];
  const oldAnsIdx = LETTERS.indexOf(String(origQ.answer || "A").toUpperCase());
  if (oldOpts.length !== 4 || oldAnsIdx === -1) return { ...origQ };

  const perm = shuffleArr([0, 1, 2, 3]);
  const newOpts = perm.map(oldI => oldOpts[oldI]);
  const newAnsIdx = perm.indexOf(oldAnsIdx);

  const oldToNew = {};
  perm.forEach((oldI, newPos) => { oldToNew[oldI] = newPos; });

  const remapLetters = (txt) => String(txt || "")
    .replace(/\(([A-D])\)/g, (_, l) => `((__POPT_${LETTERS.indexOf(l)}__))`)
    .replace(/\(\(__POPT_([0-3])__\)\)/g, (_, i) => `(${LETTERS[oldToNew[Number(i)]]})`);

  let newExp = String(origQ.explanation || "");
  const sec2Regex = /(<b>2\. Phân tích 4 đáp án:<\/b>\s*)([\s\S]*?)(<br>|$)/;
  const match = newExp.match(sec2Regex);

  if (match) {
    const rawChunks = match[2].split(/\s*•\s*/);
    if (rawChunks.length === 4) {
      const cleanChunks = rawChunks.map(c => c.replace(/^\([A-D]\)\s*/, "").trim());
      const reordered = perm.map((oldI, newPos) => `(${LETTERS[newPos]}) ${cleanChunks[oldI]}`).join(" • ");
      const before = remapLetters(newExp.slice(0, match.index));
      const after = remapLetters(newExp.slice(match.index + match[0].length));
      newExp = before + match[1] + reordered + match[3] + after;
    } else {
      newExp = remapLetters(newExp);
    }
  } else {
    newExp = remapLetters(newExp);
  }

  return {
    ...origQ,
    options: newOpts,
    answer: LETTERS[newAnsIdx],
    explanation: newExp
  };
}

function startPracticeQuizSession() {
  const pool = getPoolForActivePracticeLesson();
  const body = document.getElementById("pquiz-body");
  if (!body) return;

  if (!pool.length) {
    body.innerHTML = `<div class="rounded-2xl border border-gold-400/20 bg-navy-950/75 p-10 text-center text-sm text-slate-400">Chưa có câu hỏi nào ở mức độ này. Hãy chọn mức <strong>Tất cả</strong> hoặc đợi Giảng viên nạp thêm câu hỏi nhé!</div>`;
    return;
  }

  const lessonKey = `L${activePracticeLessonId}_${practiceDiffFilter}`;
  pQuizList = pickSmartNonRepeatingQuestions(pool, practiceSessionSize, lessonKey).map(shufflePracticeQuestionOptions);
  pQuizIdx = 0;
  pQuizCorrect = 0;
  pQuizXpEarned = 0;
  pQuizAnswered = false;

  renderPracticeQuestion();
}

function renderPracticeQuestion() {
  const body = document.getElementById("pquiz-body");
  if (!body || !pQuizList.length) return;

  const q = pQuizList[pQuizIdx];
  pQuizAnswered = false;
  const pct = Math.round(((pQuizIdx + 1) / pQuizList.length) * 100);
  const diffMeta = {
    easy:   { label: "🟢 Cơ bản", xp: getXpPerCorrect("practice_easy"), cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-300" },
    medium: { label: "🟡 Trung bình", xp: getXpPerCorrect("practice_medium"), cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" },
    hard:   { label: "🔴 Nâng cao", xp: getXpPerCorrect("practice_hard"), cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" }
  }[q.difficulty] || { label: "🟡 Trung bình", xp: 15, cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" };

  const letters = ["A", "B", "C", "D"];
  const formattedQ = escapeHtml(q.question).replace(/_{3,}|-{3,}/g, `<span class="inline-block min-w-[72px] border-b-2 border-gold-400 px-2 text-center text-gold-200">______</span>`);

  body.innerHTML = `
    <div class="mx-auto max-w-3xl space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-lg border border-gold-400/30 bg-navy-950 px-3 py-1 text-gold-200">Câu ${pQuizIdx + 1} / ${pQuizList.length}</span>
          <span class="rounded-lg border px-2.5 py-1 ${diffMeta.cls}">${diffMeta.label} (${escapeHtml(q.level_label)}) • +${diffMeta.xp} XP</span>
          ${q.grammar_tag ? `<span class="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-sky-200">${escapeHtml(q.grammar_tag)}</span>` : ""}
        </div>
        <span class="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-emerald-300">Đúng: ${pQuizCorrect}</span>
      </div>

      <div class="h-2 w-full overflow-hidden rounded-full bg-navy-950 border border-gold-400/20">
        <div class="h-full rounded-full gold-gradient-bg transition-all duration-300" style="width: ${pct}%"></div>
      </div>

      <div class="rounded-2xl border border-gold-400/30 bg-navy-950/85 p-5 sm:p-7">
        <p class="text-base sm:text-xl font-bold leading-relaxed text-cream-50">${formattedQ}</p>
      </div>

      <div id="pquiz-opts" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        ${q.options.map((opt, idx) => `
          <button
            data-letter="${letters[idx]}"
            onclick="handlePracticeChoice(this)"
            class="pquiz-opt-btn flex items-center gap-3 rounded-2xl border border-gold-400/25 bg-navy-900/90 p-4 text-left text-sm sm:text-base font-semibold text-cream-50 transition hover:border-gold-400/70 hover:bg-navy-800 active:scale-[0.99]">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold-400/30 bg-navy-950 text-xs font-extrabold text-gold-200">${letters[idx]}</span>
            <span>${escapeHtml(opt)}</span>
          </button>
        `).join("")}
      </div>

      <div id="pquiz-feedback" class="hidden space-y-4"></div>
    </div>
  `;
}

function handlePracticeChoice(btn) {
  if (pQuizAnswered) return;
  pQuizAnswered = true;

  const q = pQuizList[pQuizIdx];
  const chosen = btn.dataset.letter;
  const isRight = chosen === q.answer;
  const xpGain = getXpPerCorrect(`practice_${q.difficulty}`);

  if (isRight) {
    pQuizCorrect++;
    pQuizXpEarned += xpGain;
  }

  document.querySelectorAll(".pquiz-opt-btn").forEach(b => {
    b.disabled = true;
    b.classList.remove("hover:border-gold-400/70", "hover:bg-navy-800");
    if (b.dataset.letter === q.answer) {
      b.classList.add("border-emerald-400", "bg-emerald-500/20", "text-emerald-100");
    } else if (b === btn && !isRight) {
      b.classList.add("border-rose-400", "bg-rose-500/20", "text-rose-100");
    } else {
      b.classList.add("opacity-45");
    }
  });

  const fb = document.getElementById("pquiz-feedback");
  fb.classList.remove("hidden");
  fb.innerHTML = `
    <div class="rounded-2xl border p-4 sm:p-5 space-y-3 ${isRight ? "border-emerald-400/45 bg-emerald-500/10" : "border-rose-400/45 bg-rose-500/10"}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm sm:text-base font-extrabold ${isRight ? "text-emerald-300" : "text-rose-300"}">
          ${isRight ? `✅ Chính xác! (+${xpGain} XP)` : `❌ Chưa đúng! Đáp án chuẩn là (${q.answer})`}
        </p>
        <button onclick="nextPracticeQuestion()" class="gold-gradient-bg rounded-xl px-5 py-2 text-xs sm:text-sm font-extrabold text-[#0A1526] shadow transition hover:brightness-105 active:scale-95">
          ${pQuizIdx + 1 < pQuizList.length ? "Câu tiếp theo →" : "Xem tổng kết 🏆"}
        </button>
      </div>
      ${q.translation ? `<p class="text-xs sm:text-sm text-cream-100"><strong class="text-gold-200">🇻🇳 Dịch nghĩa:</strong> ${escapeHtml(q.translation)}</p>` : ""}
      ${q.explanation ? `<div class="rounded-xl border border-gold-400/20 bg-navy-950/85 p-3.5 text-xs sm:text-sm leading-relaxed text-slate-200"><strong class="text-gold-200">💡 Giải thích &amp; Mẹo TOEIC:</strong><br>${formatPracticeExplanation(q.explanation)}</div>` : ""}
    </div>
  `;
}

async function nextPracticeQuestion() {
  if (pQuizIdx + 1 < pQuizList.length) {
    pQuizIdx++;
    renderPracticeQuestion();
  } else {
    await finishPracticeQuiz();
  }
}

async function finishPracticeQuiz() {
  const total = pQuizList.length || 1;
  const acc = Math.round((pQuizCorrect / total) * 100);
  const body = document.getElementById("pquiz-body");

  const lessonObj = BOOK_CURRICULUM.find(b => b.id === Number(activePracticeLessonId));
  const label = activePracticeLessonId === "RANDOM"
    ? "Bài tập Ngẫu nhiên Tổng hợp"
    : (lessonObj ? `Bài ${lessonObj.id}: ${lessonObj.title.replace(/^BÀI\s*\d+:\s*/i, "")}` : `Bài ${activePracticeLessonId}`);

  const actType = practiceDiffFilter === "easy" ? "practice_easy" : (practiceDiffFilter === "hard" ? "practice_hard" : "practice_medium");
  await awardXPAndLog(pQuizXpEarned, actType, label, pQuizCorrect, total);

  body.innerHTML = `
    <div class="mx-auto max-w-xl rounded-3xl border border-gold-400/35 bg-navy-950/90 p-7 text-center space-y-6">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl gold-gradient-bg text-3xl shadow-xl">🏆</div>
      <div>
        <h3 class="font-display text-2xl font-black text-cream-50">Hoàn thành lượt luyện tập!</h3>
        <p class="mt-1.5 text-xs sm:text-sm text-slate-300">
          ${currentUser ? "Điểm XP & lịch sử đã tự động cộng vào Đua Rank 2 tuần và Phân tích điểm yếu!" : "Đăng nhập để lưu XP và theo dõi tiến độ trên mọi thiết bị."}
        </p>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black ${acc >= 75 ? "text-emerald-400" : "text-amber-300"}">${acc}%</p>
          <p class="text-[11px] text-slate-400">Chính xác</p>
        </div>
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black text-cream-50">${pQuizCorrect}/${total}</p>
          <p class="text-[11px] text-slate-400">Số câu đúng</p>
        </div>
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black gold-gradient-text">+${pQuizXpEarned} XP</p>
          <p class="text-[11px] text-slate-400">Điểm thưởng</p>
        </div>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        <button onclick="startPracticeQuizSession()" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] transition hover:brightness-105">
          🔀 Luyện bộ câu hỏi mới (Không lặp)
        </button>
        <button onclick="renderPracticeLessonsGrid()" class="rounded-xl border border-gold-400/30 bg-navy-900 px-6 py-3 text-sm font-bold text-gold-200 hover:bg-navy-800">
          ← Chọn bài khác
        </button>
      </div>
    </div>
  `;
}