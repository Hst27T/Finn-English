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

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const sep = APPS_SCRIPT_API_URL.includes("?") ? "&" : "?";
  const [vocabJson, practiceJson] = await Promise.all([
    fetchJson(APPS_SCRIPT_API_URL),
    fetchJson(`${APPS_SCRIPT_API_URL}${sep}type=practice`),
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
  };

  const bundleJsPath = path.join(DATA_DIR, "seed-bundle.js");
  const jsContent =
    "/* Auto-generated from Google Sheets — Instant 0ms Seed Bundle */\n" +
    "window.FINN_SEED_DATA = " +
    JSON.stringify(bundle) +
    ";\n";

  await fs.writeFile(bundleJsPath, jsContent, "utf8");

  console.log(
    `✓ Synced ${bundle.vocab.length} words (${bundle.folders.length} folders) + ${bundle.questions.length} practice questions -> data/seed-bundle.js`
  );
}

main().catch((err) => {
  console.error("Sync failed:", err);
  process.exit(1);
});