/* =========================================================================
   PRACTICE & THEORY CURRICULUM (20 BÀI GIÁO TRÌNH SÁCH CỨNG)
   ========================================================================= */
function renderPracticeLessonsGrid() {
  const grid = document.getElementById("practice-lessons-grid");
  if (!grid) return;

  grid.innerHTML = BOOK_CURRICULUM.map(lesson => `
    <button onclick="openPracticeLesson(${lesson.id})" class="topic-card group flex w-full flex-col justify-between rounded-2xl p-5 text-left">
      <div>
        <div class="flex items-center justify-between gap-2">
          <span class="rounded-lg border border-gold-400/30 bg-navy-950/85 px-2.5 py-1 font-display text-[11px] font-extrabold text-gold-200">
            Trang ${lesson.page}
          </span>
          <span class="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
            🚧 Đang hoàn thiện
          </span>
        </div>

        <h3 class="mt-3.5 font-display text-sm sm:text-base font-extrabold text-cream-50 group-hover:text-gold-200 transition leading-snug">
          ${escapeHtml(lesson.title)}
        </h3>
      </div>

      <div class="mt-5 flex items-center justify-between border-t border-gold-400/15 pt-3.5 text-xs">
        <span class="text-slate-400 font-medium">Lý thuyết &amp; Bài tập (+10 → +20 XP)</span>
        <span class="font-display font-bold text-gold-200/80">Bổ sung sau</span>
      </div>
    </button>
  `).join("");
}

function openPracticeLesson(lessonId) {
  const lesson = BOOK_CURRICULUM.find(b => b.id === lessonId);
  if (!lesson) return;
  showToast(`🚧 ${lesson.title} (Trang ${lesson.page}): Nội dung Lý thuyết & Bài tập đang được hoàn thiện và sẽ bổ sung sau!`, "gold");
}
