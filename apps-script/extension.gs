/**
 * MỞ RỘNG APPS SCRIPT WEB APP — thêm 2 endpoint: ?type=theory và ?type=mixed
 *
 * Cách dùng (làm 1 lần trong Apps Script của file "Finn Vocabulary Topic"):
 *  1. Dán toàn bộ file này vào 1 file mới (vd. extension.gs).
 *  2. Trong hàm doGet(e) hiện có, thêm 2 dòng ĐẦU hàm:
 *       var t = e && e.parameter && e.parameter.type;
 *       if (t === "theory") return finnTheoryResponse_();
 *       if (t === "mixed")  return finnMixedResponse_();
 *  3. Deploy → Manage deployments → Edit → New version (giữ nguyên URL /exec).
 * Các endpoint cũ (từ vựng, ?type=practice) không bị đụng tới.
 */
function finnJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function finnRows_(tabName) {
  var sh = SpreadsheetApp.getActive().getSheetByName(tabName);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  return values.slice(1)
    .filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); })
    .map(function (r, i) {
      var o = { _row: i + 2 };
      head.forEach(function (h, c) { o[h] = r[c] === null || r[c] === undefined ? "" : String(r[c]); });
      return o;
    });
}

/** Tab `_Lesson_Theory`: lesson_id | badge | title | summary | content_html */
function finnTheoryResponse_() {
  var theory = finnRows_("_Lesson_Theory")
    .map(function (r) {
      return { lesson_id: Number(r.lesson_id), badge: r.badge, title: r.title, summary: r.summary, content_html: r.content_html };
    })
    .filter(function (r) { return r.lesson_id >= 1 && r.lesson_id <= 20 && String(r.content_html).trim() !== ""; });
  return finnJson_({ ok: true, theory: theory, updatedAt: new Date().toISOString() });
}

/** Tab `_Mixed_Practice`: cùng 12 cột như `_Practice_Questions`, cột `lesson_id` = mã bộ MIX-01, MIX-02... */
function finnMixedResponse_() {
  var questions = finnRows_("_Mixed_Practice")
    .map(function (r, i) {
      var code = String(r.lesson_id || r.set_id || "").trim().toUpperCase();
      return {
        id: "mx-" + r._row,
        set_id: code,
        lesson_id: code,
        difficulty: String(r.difficulty).trim().toLowerCase(),
        level_label: r.level_label,
        question: r.question,
        options: [r.option_a, r.option_b, r.option_c, r.option_d],
        answer: String(r.answer).trim().toUpperCase(),
        translation: r.translation,
        explanation: r.explanation,
        grammar_tag: r.grammar_tag
      };
    })
    .filter(function (q) { return /^MIX-\d+$/.test(q.set_id) && q.question; });
  return finnJson_({ ok: true, questions: questions, updatedAt: new Date().toISOString() });
}
