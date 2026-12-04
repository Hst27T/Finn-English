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

async function awardXPAndLog(xpDelta, activityType, topicName, score, totalQuestions) {
  const today = getLocalDateISO();
  studentProfile.total_xp = (studentProfile.total_xp || 0) + (xpDelta || 0);
  localTodayXP += (xpDelta || 0);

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

  if (!currentUser || !supabaseClient) return;

  try {
    const upsertPayload = {
      id: currentUser.id,
      full_name: studentProfile.full_name || currentUser.email.split("@")[0],
      email: currentUser.email,
      class_code: studentProfile.class_code || "CHƯA PHÂN LỚP",
      total_xp: studentProfile.total_xp,
      streak_days: studentProfile.streak_days,
      last_study_date: studentProfile.last_study_date,
      updated_at: new Date().toISOString()
    };
    await supabaseClient.from("profiles").upsert(upsertPayload);

    await supabaseClient.from("study_logs").insert({
      user_id: currentUser.id,
      activity_type: activityType,
      topic: topicName || "Tất cả chủ đề",
      score,
      total_questions: totalQuestions
    });

    await fetchStudyLogs(false);
    renderTopicCardsGrid();
  } catch (err) {
    console.error("Supabase sync error:", err);
  }
}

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