/* =========================================================================
   SUPABASE AUTH, PROFILES & STUDY LOGS
   ========================================================================= */
function openAuthModal(mode = "login") {
  setAuthModalMode(mode);
  const modal = document.getElementById("auth-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.getElementById("auth-message-box").classList.add("hidden");
}

function closeAuthModal() {
  const modal = document.getElementById("auth-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

function setAuthModalMode(mode) {
  authModalMode = mode;
  const pwdInput = document.getElementById("auth-password");
  if (pwdInput) pwdInput.autocomplete = mode === "signup" ? "new-password" : "current-password";
  const loginTab = document.getElementById("auth-tab-login");
  const signupTab = document.getElementById("auth-tab-signup");
  const nameGroup = document.getElementById("auth-fullname-group");
  const nameInput = document.getElementById("auth-fullname");
  const classGroup = document.getElementById("auth-classcode-group");
  const classInput = document.getElementById("auth-classcode");
  const title = document.getElementById("auth-modal-title");
  const submitBtn = document.getElementById("auth-submit-btn");

  if (mode === "signup") {
    signupTab.className = "rounded-lg py-2 text-xs font-extrabold gold-gradient-bg text-[#0A1526]";
    loginTab.className = "rounded-lg py-2 text-xs font-extrabold text-slate-400 hover:text-cream-50";
    nameGroup.classList.remove("hidden");
    nameInput.required = true;
    classGroup.classList.remove("hidden");
    classInput.required = true;
    title.textContent = "Tạo tài khoản Finn TOEIC";
    submitBtn.textContent = "Đăng ký & Bắt đầu học";
  } else {
    loginTab.className = "rounded-lg py-2 text-xs font-extrabold gold-gradient-bg text-[#0A1526]";
    signupTab.className = "rounded-lg py-2 text-xs font-extrabold text-slate-400 hover:text-cream-50";
    nameGroup.classList.add("hidden");
    nameInput.required = false;
    classGroup.classList.add("hidden");
    classInput.required = false;
    title.textContent = "Đăng nhập học viên";
    submitBtn.textContent = "Đăng nhập";
  }
  document.getElementById("auth-message-box").classList.add("hidden");
}

function showAuthBoxMessage(text, isError = true) {
  const box = document.getElementById("auth-message-box");
  box.className = isError
    ? "rounded-xl border border-rose-400/45 bg-rose-500/15 p-3 text-xs font-medium text-rose-200"
    : "rounded-xl border border-emerald-400/45 bg-emerald-500/15 p-3 text-xs font-medium text-emerald-200";
  box.textContent = text;
  box.classList.remove("hidden");
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  if (!supabaseClient) {
    showAuthBoxMessage("Không thể kết nối máy chủ đăng nhập.");
    return;
  }

  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const fullName = document.getElementById("auth-fullname").value.trim();
  const classCode = (document.getElementById("auth-classcode").value || "").trim().toUpperCase() || "CHƯA PHÂN LỚP";
  const btn = document.getElementById("auth-submit-btn");
  const orig = btn.textContent;

  btn.disabled = true;
  btn.textContent = "Đang xử lý...";

  try {
    if (authModalMode === "signup") {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName, class_code: classCode } }
      });
      if (error) throw error;

      if (data.user) {
        const profilePayload = {
          id: data.user.id,
          full_name: fullName || email.split("@")[0],
          email,
          class_code: classCode,
          is_approved: false,
          total_xp: 0,
          streak_days: 0,
          updated_at: new Date().toISOString()
        };
        const { error: upsertErr } = await supabaseClient.from("profiles").upsert(profilePayload);
        if (upsertErr) {
          delete profilePayload.is_approved;
          await supabaseClient.from("profiles").upsert(profilePayload);
        }
      }

      if (data.session) {
        currentUser = data.session.user;
        await loadUserProfileAndLogs();
        closeAuthModal();
        showToast(`Chào mừng ${fullName || "bạn"} (${classCode})! Bạn có thể học thử Topic 1 & 2 trong khi chờ duyệt lớp.`, "gold");
      } else {
        showAuthBoxMessage("Đăng ký thành công! Vui lòng mở email bấm link xác nhận rồi đăng nhập.", false);
      }
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      currentUser = data.user;
      await loadUserProfileAndLogs();
      closeAuthModal();
      showToast(`Chào mừng trở lại, ${studentProfile.full_name}!`, "gold");
    }
  } catch (err) {
    let msg = err.message || "Đã có lỗi xảy ra.";
    if (msg.includes("Invalid login credentials")) msg = "Email hoặc mật khẩu chưa chính xác.";
    if (msg.includes("User already registered")) msg = "Email này đã tồn tại. Hãy chuyển sang mục Đăng nhập.";
    showAuthBoxMessage(msg, true);
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
}

async function handleSignOut() {
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentUser = null;
  studentProfile = { full_name: "", email: "", class_code: "", is_approved: false, total_xp: 0, streak_days: 0, last_study_date: null };
  studyLogs = [];
  localTodayXP = 0;
  masteredIds.clear();
  loadPersistedMasteredIds();
  if (mainSection === "account") switchMainSection("vocab");
  renderAuthAndHero();
  renderTopicCardsGrid();
  showToast("Bạn đã đăng xuất tài khoản.", "info");
}

async function loadUserProfileAndLogs() {
  if (!currentUser || !supabaseClient) return;
  {
    const guestMastered = new Set(masteredIds);
    loadPersistedMasteredIds();
    guestMastered.forEach(id => masteredIds.add(id));
    savePersistedMasteredIds();
  }
  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) throw error;

    const metaClass = (currentUser.user_metadata?.class_code || "").trim().toUpperCase();
    if (data) {
      studentProfile = {
        full_name: data.full_name || currentUser.user_metadata?.full_name || currentUser.email.split("@")[0],
        email: data.email || currentUser.email,
        class_code: (data.class_code || metaClass || "").trim().toUpperCase(),
        is_approved: Boolean(data.is_approved),
        role: data.role,       // undefined nếu chưa chạy migration
        status: data.status,   // undefined nếu chưa chạy migration
        total_xp: data.total_xp || 0,
        streak_days: data.streak_days || 0,
        last_study_date: data.last_study_date || null
      };
    } else {
      const fallbackName = currentUser.user_metadata?.full_name || currentUser.email.split("@")[0];
      studentProfile = { full_name: fallbackName, email: currentUser.email, class_code: metaClass, is_approved: false, total_xp: 0, streak_days: 0, last_study_date: null };
      const insertPayload = {
        id: currentUser.id,
        full_name: fallbackName,
        email: currentUser.email,
        class_code: metaClass || "CHƯA PHÂN LỚP",
        is_approved: false,
        total_xp: 0,
        streak_days: 0,
        updated_at: new Date().toISOString()
      };
      const { error: insErr } = await supabaseClient.from("profiles").upsert(insertPayload);
      if (insErr) {
        delete insertPayload.is_approved;
        await supabaseClient.from("profiles").upsert(insertPayload);
      }
    }
  } catch (err) {
    console.error("Load profile error:", err);
  }

  await fetchStudyLogs(false);
  renderAuthAndHero();
  renderTopicCardsGrid();
  if (mainSection === "account") renderAccountView();
  if (isStudentRevoked()) showRevokedNotice();
  else flushPendingXp();
}

async function fetchStudyLogs(showFeedback = false) {
  if (!currentUser || !supabaseClient) return;
  try {
    let data = [];
    if (typeof fetchAllTableRows === "function") {
      data = await fetchAllTableRows(() =>
        supabaseClient
          .from("study_logs")
          .select("id, activity_type, topic, score, total_questions, created_at")
          .eq("user_id", currentUser.id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
      );
    } else {
      const res = await supabaseClient
        .from("study_logs")
        .select("id, activity_type, topic, score, total_questions, created_at")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (res.error) throw res.error;
      data = res.data || [];
    }

    studyLogs = data || [];
    renderAuthAndHero();
    if (mainSection === "account") renderAccountView();
    if (showFeedback) {
      showToast(`Đã làm mới lịch sử học tập (${studyLogs.length.toLocaleString("vi-VN")} lượt)!`, "success");
    }
  } catch (err) {
    console.error("Fetch study logs error:", err);
    if (showFeedback) showToast("Không thể tải lịch sử học tập.", "error");
  }
}

/* ==================== GHI XP AN TOÀN (HÀNG ĐỢI + LÀM MỚI PHIÊN + CỘNG NGUYÊN TỬ) ==================== */
// Mọi lần cộng XP đi qua 1 hàng đợi tuần tự trong tab: thao tác nhanh không ghi đè nhau.
// Ưu tiên RPC `award_xp` (cộng nguyên tử trên Supabase); nếu chưa chạy migration thì đọc số dư
// MỚI NHẤT từ server rồi cộng dồn (không dùng số dư cũ trong tab). Lỗi mạng/phiên được lưu để tự thử lại.
let _finnXpQueue = Promise.resolve();
let _finnAwardRpcMissing = false;
const FINN_PENDING_XP_KEY = "finn_pending_xp_v1";

function _pendingXpKey(uid) { return `${FINN_PENDING_XP_KEY}_${uid}`; }
function _readPendingXp(uid) {
  try {
    const arr = JSON.parse(localStorage.getItem(_pendingXpKey(uid)) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function _writePendingXp(uid, list) {
  try {
    if (list.length) localStorage.setItem(_pendingXpKey(uid), JSON.stringify(list.slice(-200)));
    else localStorage.removeItem(_pendingXpKey(uid));
  } catch (e) {}
}

async function ensureFreshSession() {
  if (!supabaseClient) return null;
  const { data } = await supabaseClient.auth.getSession();
  let session = data?.session || null;
  const expMs = (session?.expires_at || 0) * 1000;
  if (!session || (expMs && expMs - Date.now() < 60 * 1000)) {
    const res = await supabaseClient.auth.refreshSession();
    session = res?.data?.session || null;
  }
  if (session?.user && (!currentUser || currentUser.id !== session.user.id)) currentUser = session.user;
  return session;
}

function _xpRevokedError() { return Object.assign(new Error("account_revoked"), { code: "REVOKED" }); }

async function _persistXpEntry(entry, session) {
  const uid = session.user.id;
  if (entry.uid && entry.uid !== uid) return; // phiên đã đổi sang tài khoản khác: bỏ qua

  if (!_finnAwardRpcMissing) {
    const { data, error } = await supabaseClient.rpc("award_xp", {
      p_delta: entry.xp,
      p_activity_type: entry.activityType,
      p_topic: entry.topicName || "Tất cả chủ đề",
      p_score: entry.score,
      p_total_questions: entry.totalQuestions,
      p_today: entry.today
    });
    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.total_xp === "number") {
        studentProfile.total_xp = row.total_xp;
        if (typeof row.streak_days === "number") studentProfile.streak_days = row.streak_days;
        if (row.last_study_date) studentProfile.last_study_date = row.last_study_date;
      }
      return;
    }
    const msg = String(error.message || "");
    if (/account_revoked/i.test(msg)) throw _xpRevokedError();
    const missing = error.code === "PGRST202" || error.code === "42883" || /could not find the function|does not exist/i.test(msg);
    if (!missing) throw error;
    _finnAwardRpcMissing = true; // chưa chạy migration -> dùng đường dự phòng bên dưới
  }

  // Đường dự phòng: đọc số dư mới nhất trên server rồi cộng dồn
  const { data: cur, error: readErr } = await supabaseClient
    .from("profiles").select("*").eq("id", uid).maybeSingle();
  if (readErr) throw readErr;
  if (cur && cur.status === "revoked") throw _xpRevokedError();

  const baseXp = Number(cur?.total_xp || 0);
  let streak = Number(cur?.streak_days || 0);
  const lastDay = cur?.last_study_date ? String(cur.last_study_date).slice(0, 10) : null;
  if (lastDay !== entry.today) {
    const y = new Date(entry.today + "T00:00:00");
    y.setDate(y.getDate() - 1);
    streak = lastDay === getLocalDateISO(y) ? streak + 1 : 1;
  }
  const newTotal = baseXp + (entry.xp || 0);

  const { error: upErr } = await supabaseClient.from("profiles").upsert({
    id: uid,
    full_name: cur?.full_name || studentProfile.full_name || currentUser.email.split("@")[0],
    email: currentUser.email,
    class_code: cur?.class_code || studentProfile.class_code || "CHƯA PHÂN LỚP",
    total_xp: newTotal,
    streak_days: streak,
    last_study_date: entry.today,
    updated_at: new Date().toISOString()
  });
  if (upErr) throw upErr;

  const { error: logErr } = await supabaseClient.from("study_logs").insert({
    user_id: uid,
    activity_type: entry.activityType,
    topic: entry.topicName || "Tất cả chủ đề",
    score: entry.score,
    total_questions: entry.totalQuestions
  });
  if (logErr) throw logErr;

  studentProfile.total_xp = newTotal;
  studentProfile.streak_days = streak;
  studentProfile.last_study_date = entry.today;
}

async function _processXpEntry(entry) {
  const session = await ensureFreshSession();
  if (!session) throw Object.assign(new Error("no_session"), { code: "NO_SESSION" });
  await _persistXpEntry(entry, session);
}

async function flushPendingXp() {
  if (!currentUser || !supabaseClient) return;
  const uid = currentUser.id;
  const list = _readPendingXp(uid);
  if (!list.length) return;
  let done = 0;
  for (const entry of list) {
    try {
      await _processXpEntry(entry);
      done++;
    } catch (e) {
      if (e && e.code === "REVOKED") { _writePendingXp(uid, []); return; }
      break; // vẫn lỗi mạng/phiên: giữ lại phần còn lại, thử sau
    }
  }
  _writePendingXp(uid, list.slice(done));
  if (done > 0) {
    renderAuthAndHero();
    showToast(`Đã đồng bộ ${done} lượt XP chưa lưu trước đó.`, "success");
  }
}

function awardXPAndLog(xpDelta, activityType, topicName, score, totalQuestions) {
  if (isStudentRevoked()) {
    showRevokedNotice();
    return Promise.resolve();
  }
  const today = getLocalDateISO();
  const delta = xpDelta || 0;
  const prevStreak = studentProfile.streak_days;
  const prevLastDay = studentProfile.last_study_date;
  studentProfile.total_xp = (studentProfile.total_xp || 0) + delta;
  localTodayXP += delta;

  if (studentProfile.last_study_date !== today) {
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yIso = getLocalDateISO(yesterdayDate);
    if (studentProfile.last_study_date === yIso) {
      studentProfile.streak_days = (studentProfile.streak_days || 0) + 1;
    } else {
      studentProfile.streak_days = 1;
    }
    studentProfile.last_study_date = today;
  }

  renderAuthAndHero();

  if (!currentUser || !supabaseClient) return Promise.resolve();

  const entry = {
    xp: delta, activityType, topicName, score, totalQuestions,
    today, uid: currentUser.id, ts: Date.now()
  };

  _finnXpQueue = _finnXpQueue.then(async () => {
    try {
      await flushPendingXp();
      await _processXpEntry(entry);
      await fetchStudyLogs(false);
      renderTopicCardsGrid();
    } catch (err) {
      console.error("Supabase XP sync error:", err);
      if (err && err.code === "REVOKED") {
        studentProfile.status = "revoked";
        studentProfile.total_xp = Math.max(0, (studentProfile.total_xp || 0) - delta);
        localTodayXP = Math.max(0, localTodayXP - delta);
        studentProfile.streak_days = prevStreak;
        studentProfile.last_study_date = prevLastDay;
        renderAuthAndHero();
        showRevokedNotice();
        return;
      }
      const pending = _readPendingXp(entry.uid);
      pending.push(entry);
      _writePendingXp(entry.uid, pending);
      const why = err && err.code === "NO_SESSION"
        ? "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để lưu XP."
        : "Chưa lưu được XP lên máy chủ (mạng chập chờn). Hệ thống sẽ tự thử lại.";
      showToast(why, "error");
    }
  });
  return _finnXpQueue;
}

window.addEventListener("online", () => { flushPendingXp(); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && currentUser) flushPendingXp();
});

function renderAuthAndHero() {
  const openBtn = document.getElementById("auth-open-btn");
  const navPill = document.getElementById("student-nav-pill");
  const teacherBtn = document.getElementById("teacher-dashboard-btn");
  const classBadge = document.getElementById("nav-class-badge");
  const xp = studentProfile.total_xp || 0;
  const streak = studentProfile.streak_days || 0;
  const todayXP = getTodayEarnedXP();

  // Tính XP Đua Rank 2 tuần & Danh hiệu hiện tại
  const seasonInfo = getSeasonInfo(0);
  const seasonXP = currentUser ? Math.max(getSeasonEarnedXP(studyLogs, 0), localTodayXP) : localTodayXP;
  const { current: rankNow, next: rankNext } = getRankFromSeasonXP(seasonXP);

  if (currentUser) {
    openBtn.classList.add("hidden");
    navPill.classList.remove("hidden");
    navPill.classList.add("flex");
    const name = studentProfile.full_name || currentUser.email.split("@")[0];
    document.getElementById("nav-student-name").textContent = name;
    document.getElementById("nav-avatar-initials").textContent = name.charAt(0).toUpperCase();
    document.getElementById("nav-student-xp").textContent = xp;
    document.getElementById("nav-student-streak").textContent = streak;

    if (studentProfile.class_code && studentProfile.class_code !== "CHƯA PHÂN LỚP") {
      classBadge.textContent = studentProfile.class_code;
      classBadge.classList.remove("hidden");
    } else {
      classBadge.classList.add("hidden");
    }

    if (isTeacherUser()) {
      teacherBtn.classList.remove("hidden");
      teacherBtn.classList.add("inline-flex");
    } else {
      teacherBtn.classList.add("hidden");
      teacherBtn.classList.remove("inline-flex");
    }
  } else {
    openBtn.classList.remove("hidden");
    navPill.classList.add("hidden");
    navPill.classList.remove("flex");
    teacherBtn.classList.add("hidden");
    teacherBtn.classList.remove("inline-flex");
  }

  document.getElementById("hero-xp").textContent = `${xp} XP`;
  document.getElementById("hero-today-xp").textContent = `${todayXP} XP`;
  document.getElementById("hero-streak").textContent = streak;

  // Cập nhật ô Đua Rank 2 tuần trên Hero (tái sử dụng ô thứ 4 hoặc ô riêng nếu có)
  const heroSeasonEl = document.getElementById("hero-season-xp");
  const heroSeasonMetaEl = document.getElementById("hero-season-meta");
  if (heroSeasonEl) {
    heroSeasonEl.textContent = `${seasonXP} XP`;
  }
  if (heroSeasonMetaEl) {
    heroSeasonMetaEl.textContent = `${rankNow.icon} ${rankNow.name} • Còn ${seasonInfo.daysLeft} ngày`;
  }
  const heroSessEl = document.getElementById("hero-sessions-count");
  if (heroSessEl) {
    heroSessEl.textContent = `${seasonXP} XP`;
  }
  const heroSeasonLabel = document.getElementById("hero-season-label");
  if (heroSeasonLabel) {
    heroSeasonLabel.textContent = `🏆 Đợt ${seasonInfo.seasonNumber} (${seasonInfo.rangeText})`;
  }

  // Daily XP Goal Progress Bar
  const pct = Math.min(100, Math.round((todayXP / DAILY_XP_GOAL) * 100));
  const remaining = Math.max(0, DAILY_XP_GOAL - todayXP);
  document.getElementById("daily-xp-badge").textContent = todayXP >= DAILY_XP_GOAL
    ? `🎉 Đạt mục tiêu (${todayXP} XP)`
    : `🎯 ${todayXP} / ${DAILY_XP_GOAL} XP hôm nay`;
  document.getElementById("daily-xp-bar").style.width = `${Math.max(3, pct)}%`;
  document.getElementById("daily-xp-pct").textContent = `${pct}%`;

  const nextHint = rankNext
    ? ` • ${rankNow.icon} ${rankNow.name} (cần thêm ${rankNext.min - seasonXP} XP lên ${rankNext.icon} ${rankNext.name})`
    : ` • ${rankNow.icon} Đã đạt đỉnh ${rankNow.name}!`;

  document.getElementById("daily-xp-status").textContent = (remaining === 0
    ? "Hoàn thành mục tiêu hôm nay 🔥"
    : `Còn ${remaining} XP để đạt mục tiêu ngày`) + nextHint;
}