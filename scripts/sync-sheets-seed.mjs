#!/usr/bin/env node
/**
 * Đồng bộ dữ liệu Kho Từ Vựng & Kho Bài Tập từ Google Apps Script API
 * ra gói `data/seed-bundle.js` (nạp đồng bộ 0ms ngay khi mở trang, hỗ trợ cả GitHub Pages & mở file trực tiếp).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");

const APPS_SCRIPT_API_URL =
  process.env.FINN_APPS_SCRIPT_URL ||
  "https://script.google.com/macros/s/AKfycbzpRcPfZMwf0ql0-V5CsBTdx_qW8V54dRojVlzxByhpX9IdXG2eJztgTb6Jv-wh4zvr/exec";

async function fetchJson(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} when fetching ${url}`);
  }
  return res.json();
}

/** Đọc 1 file seed dạng `window.<NAME> = {...};` (null nếu chưa có / lỗi). */
async function readSeedFile(file, globalName) {
  try {
    const txt = await fs.readFile(path.join(DATA_DIR, file), "utf8");
    const m = txt.match(new RegExp("window\\." + globalName + "\\s*=\\s*([\\s\\S]*?);\\s*$"));
    return m ? JSON.parse(m[1]) : null;
  } catch {
    return null;
  }
}

/** Đọc dữ liệu lần đồng bộ trước (từ vựng ở seed-bundle.js; câu hỏi/lý thuyết/bộ hỗn hợp ở seed-practice.js, hoặc
 *  còn nằm trong seed-bundle.js nếu là định dạng cũ) để so sánh chốt chặn và giữ lại theory/mixed khi Apps Script chưa trả. */
async function readPreviousBundle() {
  const main = await readSeedFile("seed-bundle.js", "FINN_SEED_DATA");
  if (!main) return null;
  const practice = await readSeedFile("seed-practice.js", "FINN_PRACTICE_SEED");
  return { ...main, questions: practice?.questions ?? main.questions, theory: practice?.theory ?? main.theory, mixed: practice?.mixed ?? main.mixed };
}

async function fetchOptional(url, label) {
  try {
    const json = await fetchJson(url);
    if (json?.ok) return json;
    console.warn(`! ${label}: Apps Script chưa trả ok (chưa triển khai type tương ứng?) — giữ dữ liệu cũ.`);
  } catch (err) {
    console.warn(`! ${label}: ${err.message} — giữ dữ liệu cũ.`);
  }
  return null;
}

const LESSON_MIN = 1;
const LESSON_MAX = 20;
const EXPECTED_PER_LESSON = 200;
const MIXED_SET_SIZE = 20;

/** Kiểm tra chất lượng câu hỏi; trả về danh sách cảnh báo (không chặn sync). */
function validateQuestions(questions, { mixed = false } = {}) {
  const warnings = [];
  const seenKey = new Set();
  questions.forEach((q, i) => {
    const where = `dòng ${i + 2}`;
    const key = mixed ? String(q.set_id ?? q.lesson_id ?? "") : Number(q.lesson_id);
    if (mixed) {
      if (!/^MIX-\d+$/i.test(key)) warnings.push(`${where}: mã bộ "${key}" không đúng dạng MIX-01`);
    } else if (!Number.isInteger(key) || key < LESSON_MIN || key > LESSON_MAX) {
      warnings.push(`${where}: lesson_id "${q.lesson_id}" ngoài khoảng ${LESSON_MIN}–${LESSON_MAX}`);
    }
    if (!/^[A-D]$/.test(String(q.answer || ""))) warnings.push(`${where}: answer "${q.answer}" phải là A/B/C/D`);
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o ?? "").trim()))
      warnings.push(`${where}: thiếu đáp án option_a..option_d`);
    if (!["easy", "medium", "hard"].includes(q.difficulty)) warnings.push(`${where}: difficulty "${q.difficulty}" phải là easy/medium/hard`);
    if (!String(q.explanation || "").trim()) warnings.push(`${where}: thiếu explanation`);
    const dup = `${key}|${String(q.question || "").trim().toLowerCase()}`;
    if (seenKey.has(dup)) warnings.push(`${where}: câu hỏi trùng trong cùng ${mixed ? "bộ" : "bài"}`);
    seenKey.add(dup);
  });
  return warnings;
}

function summarizeByKey(items, keyFn) {
  const counts = new Map();
  items.forEach((q) => counts.set(keyFn(q), (counts.get(keyFn(q)) || 0) + 1));
  return counts;
}

/** Ghi báo cáo vào trang kết quả của GitHub Actions (nếu có). */
async function writeStepSummary({ lines, theoryIds, mixedCounts, warnings, blockers, bundle }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const md = [
    "## Báo cáo đồng bộ Google Sheets",
    `- Từ vựng: **${bundle.vocab.length}** • Câu hỏi: **${bundle.questions.length}** • Bộ hỗn hợp: **${mixedCounts.size}** • Lý thuyết từ Sheet: **${theoryIds.length}** bài`,
    blockers.length ? "\n### ⛔ Bị chặn\n" + blockers.map((b) => `- ${b}`).join("\n") : "\n✅ Không có dấu hiệu bất thường.",
    "\n### Số câu theo bài\n```\n" + lines.join("\n") + "\n```",
    warnings.length ? `\n### ⚠ ${warnings.length} cảnh báo (tối đa 30)\n` + warnings.slice(0, 30).map((w) => `- ${w}`).join("\n") : "",
  ].join("\n");
  await fs.appendFile(file, md + "\n", "utf8");
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const sep = APPS_SCRIPT_API_URL.includes("?") ? "&" : "?";
  const [vocabJson, practiceJson, theoryJson, mixedJson, prev] = await Promise.all([
    fetchJson(APPS_SCRIPT_API_URL),
    fetchJson(`${APPS_SCRIPT_API_URL}${sep}type=practice`),
    fetchOptional(`${APPS_SCRIPT_API_URL}${sep}type=theory`, "_Lesson_Theory"),
    fetchOptional(`${APPS_SCRIPT_API_URL}${sep}type=mixed`, "_Mixed_Practice"),
    readPreviousBundle(),
  ]);

  if (!vocabJson?.ok || !Array.isArray(vocabJson.vocab) || vocabJson.vocab.length === 0) {
    throw new Error("Invalid or empty vocabulary payload from Apps Script API.");
  }
  if (!practiceJson?.ok || !Array.isArray(practiceJson.questions)) {
    throw new Error("Invalid practice payload from Apps Script API.");
  }

  const bundle = {
    syncedAt: Date.now(),
    updatedAt: vocabJson.updatedAt || new Date().toISOString(),
    folders: Array.isArray(vocabJson.folders) ? vocabJson.folders : [],
    vocab: vocabJson.vocab,
    questions: practiceJson.questions,
    // Lý thuyết Bài 1–20 (ghi đè LESSON_THEORY trong code) & các bộ hỗn hợp MIX-xx. Giữ bản cũ nếu Apps Script chưa trả.
    theory: Array.isArray(theoryJson?.theory) ? theoryJson.theory : prev?.theory || [],
    mixed: Array.isArray(mixedJson?.questions) ? mixedJson.questions : prev?.mixed || [],
  };

  // ---- Báo cáo & kiểm tra dữ liệu ----
  const perLesson = summarizeByKey(bundle.questions, (q) => Number(q.lesson_id));
  const lines = [];
  for (let id = LESSON_MIN; id <= LESSON_MAX; id++) {
    const n = perLesson.get(id) || 0;
    const flag = n === 0 ? "—" : n === EXPECTED_PER_LESSON ? "✓" : "≠";
    lines.push(`  Bài ${String(id).padStart(2)}: ${String(n).padStart(3)} câu ${flag}`);
  }
  console.log("Phân bổ câu hỏi theo bài (✓ = đủ 200, ≠ = lệch, — = chưa có):\n" + lines.join("\n"));

  const warnings = validateQuestions(bundle.questions);
  const practiceWarnCount = warnings.length;
  const mixedCounts = summarizeByKey(bundle.mixed, (q) => String(q.set_id ?? q.lesson_id ?? "").toUpperCase());
  mixedCounts.forEach((n, code) => {
    if (n !== MIXED_SET_SIZE) warnings.push(`bộ ${code}: có ${n} câu, kỳ vọng ${MIXED_SET_SIZE}`);
  });
  warnings.push(...validateQuestions(bundle.mixed, { mixed: true }).map((w) => `[mixed] ${w}`));
  const theoryIds = bundle.theory.map((t) => Number(t.lesson_id)).filter((n) => n >= LESSON_MIN && n <= LESSON_MAX);
  console.log(`Lý thuyết từ Sheet: ${theoryIds.length} bài (${theoryIds.join(", ") || "không có"}) • Bộ hỗn hợp: ${mixedCounts.size} bộ`);
  if (warnings.length) {
    console.warn(`⚠ ${warnings.length} cảnh báo dữ liệu (hiển thị tối đa 30):\n` + warnings.slice(0, 30).map((w) => "  - " + w).join("\n"));
  }

  // ---- Chốt chặn: không ghi đè bundle nếu dữ liệu mới có vẻ bị hỏng/mất (ép ghi: FINN_SYNC_FORCE=1) ----
  const blockers = [];
  if (prev?.questions?.length) {
    const prevPer = summarizeByKey(prev.questions, (q) => Number(q.lesson_id));
    prevPer.forEach((before, id) => {
      const now = perLesson.get(id) || 0;
      if (before >= 20 && now < before * 0.8) blockers.push(`Bài ${id}: ${before} → ${now} câu (giảm hơn 20%)`);
    });
    if (bundle.questions.length < prev.questions.length * 0.9)
      blockers.push(`Tổng câu: ${prev.questions.length} → ${bundle.questions.length} (giảm hơn 10%)`);
  }
  if (bundle.questions.length > 0 && practiceWarnCount / bundle.questions.length > 0.05)
    blockers.push(`${practiceWarnCount} cảnh báo trên ${bundle.questions.length} câu (hơn 5% dòng lỗi)`);
  if (prev?.vocab?.length && bundle.vocab.length < prev.vocab.length * 0.9)
    blockers.push(`Từ vựng: ${prev.vocab.length} → ${bundle.vocab.length} (giảm hơn 10%)`);

  await writeStepSummary({ lines, theoryIds, mixedCounts, warnings, blockers, bundle });

  if (blockers.length && process.env.FINN_SYNC_FORCE !== "1") {
    console.error("✗ DỪNG SYNC — dữ liệu mới có dấu hiệu bất thường, KHÔNG ghi đè seed-bundle.js:\n" + blockers.map((b) => "  - " + b).join("\n") +
      "\nNếu thay đổi này là chủ ý, chạy lại workflow với force_sync=true (hoặc FINN_SYNC_FORCE=1).");
    process.exit(1);
  }

  // Tách 2 file: từ vựng nạp chặn ngay đầu trang (seed-bundle.js); bài tập nạp ngầm/khi cần (seed-practice.js).
  const { questions, theory, mixed, ...vocabPart } = bundle;
  await fs.writeFile(
    path.join(DATA_DIR, "seed-bundle.js"),
    "/* Auto-generated from Google Sheets — Instant 0ms Seed Bundle (từ vựng) */\n" +
      "window.FINN_SEED_DATA = " + JSON.stringify(vocabPart) + ";\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(DATA_DIR, "seed-practice.js"),
    "/* Auto-generated from Google Sheets — Practice Seed (câu hỏi, lý thuyết, bộ hỗn hợp; nạp ngầm) */\n" +
      "window.FINN_PRACTICE_SEED = " + JSON.stringify({ syncedAt: bundle.syncedAt, questions, theory, mixed }) + ";\n",
    "utf8"
  );

  console.log(
    `✓ Synced ${bundle.vocab.length} words (${bundle.folders.length} folders) + ${bundle.questions.length} practice questions + ${bundle.mixed.length} mixed questions -> data/seed-bundle.js + data/seed-practice.js`
  );
}

main().catch((err) => {
  console.error("Sync failed:", err);
  process.exit(1);
});