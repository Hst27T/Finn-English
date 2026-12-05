// Đóng dấu phiên bản (?v=...) vào các file JS/CSS trong index.html mỗi lần Vercel build.
// Nhờ đó trình duyệt/dấu trang trên điện thoại luôn tải bản mới sau mỗi lần deploy.
// Chạy: node scripts/stamp-version.mjs  (Vercel gọi qua vercel.json -> buildCommand)
// Tham số tuỳ chọn: đường dẫn file HTML khác (để thử).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2] || join(root, "index.html");

const sha = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 8);
const version = sha || Date.now().toString(36);

const html = readFileSync(file, "utf8");
// Chỉ đổi ?v= của css/, js/, data/ (không đụng tới URL ngoài như CDN/Google Fonts)
const stamped = html.replace(
  /((?:href|src)="(?:css|js|data)\/[^"?]+\.(?:css|js))(?:\?v=[A-Za-z0-9._-]*)?"/g,
  `$1?v=${version}"`
);
if (stamped !== html) writeFileSync(file, stamped);
console.log(`[stamp-version] v=${version} (${(stamped.match(/\?v=/g) || []).length} tài nguyên)`);
