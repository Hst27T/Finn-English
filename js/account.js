/* =========================================================================
   STUDENT ACCOUNT VIEW (WEAKNESS ANALYSIS, HISTORY, PROFILE)
   ========================================================================= */
function openAccountView(tab = "overview") {
  if (!currentUser) {
    openAuthModal("login");
    return;
  }
  switchMainSection("account");
  switchAccountTab(tab);
}

function switchAccountTab(tab) {
  accountActiveTab = tab;
  ["overview", "history", "profile"].forEach(t => {
    document.getElementById(`atab-${t}`).classList.toggle("hidden", t !== tab);
  });

  document.querySelectorAll(".acc-tab-btn").forEach(btn => {
    const active = btn.dataset.atab === tab;
    btn.className = active
      ? "acc-tab-btn rounded-xl px-4 py-2.5 text-xs font-extrabold transition gold-gradient-bg text-[#0A1526] shadow-md"
      : "acc-tab-btn rounded-xl px-4 py-2.5 text-xs font-extrabold transition border border-gold-400/20 bg-navy-950/70 text-slate-300 hover:border-gold-400/50 hover:text-gold-200";
  });

  renderAccountView();
}

function renderAccountView() {
  if (!currentUser) return;
  const name = studentProfile.full_name || currentUser.email.split("@")[0];
  const classCode = studentProfile.class_code || "CHƯA PHÂN LỚP";
  const todayXP = getTodayEarnedXP();

  document.getElementById("acc-avatar").textContent = name.charAt(0).toUpperCase();
  document.getElementById("acc-display-name").textContent = name;
  document.getElementById("acc-class-pill").textContent = classCode;
  document.getElementById("acc-email").textContent = currentUser.email;

  const approvalPill = document.getElementById("acc-approval-pill");
  if (isTeacherUser()) {
    approvalPill.className = "rounded-lg border border-gold-400/50 bg-gold-400/20 px-2.5 py-0.5 text-xs font-extrabold text-gold-200";
    approvalPill.textContent = "👑 Giảng viên";
  } else if (studentProfile.is_approved) {
    approvalPill.className = "rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-extrabold text-emerald-300";
    approvalPill.textContent = "✅ Đã duyệt lớp";
  } else {
    approvalPill.className = "rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-extrabold text-amber-200";
    approvalPill.textContent = "⏳ Chờ duyệt (Học thử Topic 1 & 2)";
  }

  let totScore = 0, totQ = 0;
  studyLogs.forEach(l => {
    totScore += Number(l.score || 0);
    totQ += Number(l.total_questions || 0);
  });
  const avgAcc = totQ > 0 ? Math.round((totScore / totQ) * 100) : 0;

  document.getElementById("acc-stat-today").textContent = `${todayXP} XP`;
  document.getElementById("acc-stat-total").textContent = `${studentProfile.total_xp || 0} XP`;
  document.getElementById("acc-stat-streak").textContent = `🔥 ${studentProfile.streak_days || 0}`;
  document.getElementById("acc-stat-acc").textContent = `${avgAcc}%`;

  document.getElementById("acc-input-fullname").value = name;
  document.getElementById("acc-input-email").value = currentUser.email;
  document.getElementById("acc-input-classcode").value = classCode === "CHƯA PHÂN LỚP" ? "" : classCode;

  const topicStats = {};
  const modeStats = {};
  studyLogs.forEach(l => {
    const t = l.topic || "Tất cả chủ đề";
    if (!topicStats[t]) topicStats[t] = { score: 0, total: 0, count: 0 };
    topicStats[t].score += Number(l.score || 0);
    topicStats[t].total += Number(l.total_questions || 0);
    topicStats[t].count++;

    const m = l.activity_type || "other";
    if (!modeStats[m]) modeStats[m] = { score: 0, total: 0, count: 0 };
    modeStats[m].score += Number(l.score || 0);
    modeStats[m].total += Number(l.total_questions || 0);
    modeStats[m].count++;
  });

  const weakTopics = Object.entries(topicStats)
    .map(([topic, st]) => ({
      topic,
      acc: st.total > 0 ? Math.round((st.score / st.total) * 100) : 100,
      count: st.count
    }))
    .filter(item => item.acc < 75)
    .sort((a, b) => a.acc - b.acc);

  const weakListEl = document.getElementById("acc-weak-list");
  if (!studyLogs.length) {
    weakListEl.innerHTML = `<div class="rounded-2xl border border-gold-400/15 bg-navy-950/70 p-6 text-center text-xs text-slate-400">Hãy hoàn thành ít nhất 1 bài luyện tập để hệ thống bắt đầu phân tích điểm yếu của bạn!</div>`;
  } else if (!weakTopics.length) {
    weakListEl.innerHTML = `<div class="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-6 text-center text-xs font-semibold text-emerald-200">🎉 Tuyệt vời! Hiện tại bạn không có chủ đề nào dưới 75%. Hãy tiếp tục duy trì phong độ nhé!</div>`;
  } else {
    weakListEl.innerHTML = weakTopics.map(w => `
      <div class="flex items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-navy-950/80 px-4 py-3">
        <div class="min-w-0">
          <p class="truncate text-sm font-bold text-cream-50">${escapeHtml(w.topic)}</p>
          <p class="text-[11px] text-slate-400">${w.count} lượt luyện • Độ chính xác: <strong class="text-rose-300">${w.acc}%</strong></p>
        </div>
        <button data-topic="${escapeHtml(w.topic)}" onclick="openTopic(this.dataset.topic === 'Tất cả chủ đề' ? 'ALL' : this.dataset.topic)" class="shrink-0 rounded-xl border border-gold-400/40 bg-gold-400/15 px-3 py-1.5 text-xs font-extrabold text-gold-200 hover:bg-gold-400/25">
          Ôn lại →
        </button>
      </div>
    `).join("");
  }

  const modeLabels = {
    typing: "⌨️ Luyện gõ từ",
    flashcard: "🃏 Flashcards 3D",
    "quiz_en-vi": "⚡ Trắc nghiệm Anh → Việt",
    "quiz_vi-en": "⚡ Trắc nghiệm Việt → Anh",
    quiz_listen: "🎧 Trắc nghiệm Nghe → Từ",
    practice_easy: "📘 Bài tập Cơ bản",
    practice_medium: "📘 Bài tập Trung bình",
    practice_hard: "📘 Bài tập Nâng cao"
  };

  const modeEl = document.getElementById("acc-mode-breakdown");
  const modeEntries = Object.entries(modeStats);
  if (!modeEntries.length) {
    modeEl.innerHTML = `<div class="rounded-2xl border border-gold-400/15 bg-navy-950/70 p-6 text-center text-xs text-slate-400">Chưa có dữ liệu các chế độ luyện tập.</div>`;
  } else {
    modeEl.innerHTML = modeEntries.map(([m, st]) => {
      const pct = st.total > 0 ? Math.round((st.score / st.total) * 100) : 100;
      const barColor = pct >= 75 ? "bg-emerald-400" : pct >= 50 ? "bg-amber-400" : "bg-rose-400";
      return `
        <div class="space-y-1.5 rounded-xl border border-gold-400/15 bg-navy-950/75 p-3.5">
          <div class="flex items-center justify-between text-xs font-bold">
            <span class="text-cream-100">${escapeHtml(modeLabels[m] || m)}</span>
            <span class="${pct >= 75 ? "text-emerald-300" : "text-amber-200"}">${pct}% (${st.count} lượt)</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-navy-900">
            <div class="h-full rounded-full ${barColor}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  const histEl = document.getElementById("acc-history-list");
  if (!studyLogs.length) {
    histEl.innerHTML = `<div class="rounded-2xl border border-gold-400/20 bg-navy-950/70 p-8 text-center text-sm text-slate-400">Bạn chưa có bài luyện tập nào được lưu.</div>`;
  } else {
    histEl.innerHTML = studyLogs.map(log => {
      const pct = log.total_questions > 0 ? Math.round((log.score / log.total_questions) * 100) : 100;
      return `
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-400/20 bg-navy-950/75 px-4 py-3.5">
          <div>
            <p class="text-sm font-bold text-cream-50">${escapeHtml(modeLabels[log.activity_type] || log.activity_type)}</p>
            <p class="mt-0.5 text-xs text-slate-400">Chủ đề: <span class="text-gold-200">${escapeHtml(log.topic || "Tất cả")}</span> • ${escapeHtml(formatShortDateTime(log.created_at))}</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="rounded-lg border border-gold-400/30 bg-navy-900 px-3 py-1 text-xs font-extrabold text-cream-50">${log.score}/${log.total_questions}</span>
            <span class="rounded-lg px-2.5 py-1 text-xs font-extrabold ${pct >= 75 ? "border border-emerald-400/35 bg-emerald-500/20 text-emerald-300" : "border border-amber-400/35 bg-amber-500/20 text-amber-200"}">${pct}%</span>
          </div>
        </div>
      `;
    }).join("");
  }
}

async function saveAccountProfile() {
  if (!currentUser || !supabaseClient) return;
  const newName = document.getElementById("acc-input-fullname").value.trim();
  const newCode = (document.getElementById("acc-input-classcode").value || "").trim().toUpperCase() || "CHƯA PHÂN LỚP";
  const btn = document.getElementById("acc-save-profile-btn");
  btn.disabled = true;
  btn.textContent = "Đang lưu...";

  try {
    const { error } = await supabaseClient.from("profiles").upsert({
      id: currentUser.id,
      full_name: newName || currentUser.email.split("@")[0],
      email: currentUser.email,
      class_code: newCode,
      total_xp: studentProfile.total_xp || 0,
      streak_days: studentProfile.streak_days || 0,
      last_study_date: studentProfile.last_study_date,
      updated_at: new Date().toISOString()
    });
    if (error) throw error;

    studentProfile.full_name = newName || studentProfile.full_name;
    studentProfile.class_code = newCode;
    renderAuthAndHero();
    renderAccountView();
    showToast("Đã lưu thông tin & mã lớp thành công!", "success");
  } catch (err) {
    console.error("Save profile error:", err);
    showToast("Không thể lưu thông tin. Vui lòng thử lại.", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Lưu thay đổi";
  }
}