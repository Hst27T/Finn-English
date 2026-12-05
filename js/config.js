/* =========================================================================
   1. CẤU HÌNH KẾT NỐI (APPS SCRIPT API ĐA TAB + GOOGLE SHEETS + SUPABASE)
   ========================================================================= */
const APPS_SCRIPT_API_URL = "https://script.google.com/macros/s/AKfycbzpRcPfZMwf0ql0-V5CsBTdx_qW8V54dRojVlzxByhpX9IdXG2eJztgTb6Jv-wh4zvr/exec";
const DEFAULT_GOOGLE_SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSaapf4fBG2BfLlMDwPhTA8RwaZ1h83_TkF9kydvhUzt07PPPUHpyoURQMqKZsPc7z7RTk3ddyxwoWB/pub?gid=0&single=true&output=tsv";

const SUPABASE_URL = "https://xxclyrgleznppaoodrqz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_H9bubGB0OsRVV7gnKVSLKQ_U4C9dG2V";
const TEACHER_EMAILS = ["thinhho004@gmail.com"];
const DAILY_XP_GOAL = 150; // Mục tiêu luyện tập mỗi ngày

// ==================== CHƯƠNG TRÌNH HỌC (TOEIC / VSTEP) & FEATURE FLAG ====================
// Bật VSTEP: đổi ENABLE_VSTEP = true và nạp dữ liệu có program = "VSTEP". Không cần sửa lõi.
const ENABLE_VSTEP = false;
const DEFAULT_PROGRAM = "TOEIC";
// sections: các mục cấp 2 (id trùng với switchMainSection) theo thứ tự hiển thị
const PROGRAMS = {
  TOEIC: { id: "TOEIC", label: "TOEIC", enabled: true, sections: ["vocab", "practice", "listening"] },
  VSTEP: { id: "VSTEP", label: "VSTEP", enabled: ENABLE_VSTEP, comingSoonLabel: "Sắp ra mắt", sections: ["listening"] }
};

// CẤU HÌNH MÙA ĐUA RANK 2 TUẦN (14 NGÀY TỰ ĐỘNG RESET)
const SEASON_ANCHOR_DATE = "2026-11-23";
const SEASON_LENGTH_DAYS = 14;

const SEASON_RANKS = [
  { min: 0,    name: "Tân Binh",      icon: "🌱", color: "text-slate-300" },
  { min: 150,  name: "Hạng Đồng",     icon: "🥉", color: "text-amber-600" },
  { min: 350,  name: "Hạng Bạc",      icon: "🥈", color: "text-slate-200" },
  { min: 650,  name: "Hạng Vàng",     icon: "🥇", color: "text-gold-200" },
  { min: 1000, name: "Kim Cương",     icon: "💎", color: "text-sky-300" },
  { min: 1400, name: "Thách Đấu 990", icon: "👑", color: "text-amber-300" }
];

// Bảng quy đổi XP phân cấp: Từ vựng < Bài tập thực hành | Câu dễ < Câu phức tạp
const XP_RULES = {
  flashcard: 1,
  "quiz_en-vi": 1,
  "quiz_vi-en": 2,
  quiz_listen: 3,
  typing: 2,
  practice_easy: 3,
  practice_medium: 5,
  practice_hard: 8,
  listening_part: 4,      // Luyện nghe theo Part (1–4): mỗi câu chọn đúng
  listening_dictation: 5  // Nghe chép thực chiến: hoàn thành cả chọn đáp án + nghe chép của 1 câu/đoạn
};

// DANH MỤC HOẠT ĐỘNG — nguồn duy nhất cho nhãn hiển thị & kỹ năng (lịch sử học viên, bảng giảng viên, CSV).
// Thêm loại bài mới: khai báo ở đây + đặt XP trong XP_RULES ở trên. `score` trong study_logs = số câu đúng
// (hoặc số câu/đoạn hoàn thành với listening_dictation); XP đợt = score × XP_RULES[type].
const SKILLS = {
  vocab:     { label: "Từ vựng",  icon: "📖" },
  grammar:   { label: "Ngữ pháp", icon: "✍️" },
  listening: { label: "Nghe",     icon: "🎧" }
};
const ACTIVITY_META = {
  flashcard:             { label: "🃏 Flashcards 3D",              short: "🃏 Flashcards (cũ)", skill: "vocab" },
  typing:                { label: "⌨️ Luyện gõ từ",                short: "⌨️ Gõ từ",           skill: "vocab" },
  "quiz_en-vi":          { label: "⚡ Trắc nghiệm Anh → Việt",     short: "⚡ Quiz Anh-Việt",    skill: "vocab" },
  "quiz_vi-en":          { label: "⚡ Trắc nghiệm Việt → Anh",     short: "⚡ Quiz Việt-Anh",    skill: "vocab" },
  quiz_listen:           { label: "🎧 Trắc nghiệm Nghe → Từ",      short: "🎧 Quiz Nghe từ",     skill: "vocab" },
  practice_easy:         { label: "📘 Bài tập Cơ bản",             short: "📘 Bài tập Cơ bản",   skill: "grammar" },
  practice_medium:       { label: "📘 Bài tập Trung bình",         short: "📘 Bài tập Trung bình", skill: "grammar" },
  practice_hard:         { label: "📘 Bài tập Nâng cao",           short: "📘 Bài tập Nâng cao", skill: "grammar" },
  listening_part:        { label: "🎯 Luyện nghe theo Part",       short: "🎯 Luyện nghe theo Part", skill: "listening" },
  listening_dictation:   { label: "🎧 Nghe chép thực chiến",       short: "🎧 Nghe chép từng câu",   skill: "listening" }
};

const CACHE_KEY_DATA = "finn_toeic_vocab_cache_v5";
const CACHE_KEY_FOLDERS = "finn_toeic_folders_cache_v5";
const CACHE_KEY_TIME = "finn_toeic_vocab_cache_time_v5";
const CUSTOM_SHEET_KEY = "finn_toeic_sheet_url";
const LEGACY_SHEET_KEY = "finn_toeic_custom_sheet_url_v1";
const CACHE_TTL_MS = 5 * 60 * 1000;

let supabaseClient = null;
try {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (err) {
  console.error("Supabase init error:", err);
}

/* =========================================================================
   2. MỤC LỤC 20 BÀI GIÁO TRÌNH SÁCH CỨNG + DỮ LIỆU MẪU DỰ PHÒNG
   ========================================================================= */
const BOOK_CURRICULUM = [
  { id: 1, title: "BÀI 1: CẤU TRÚC CÂU & BẢN CHẤT CỦA ĐỘNG TỪ", page: 1 },
  { id: 2, title: "BÀI 2: DANH TỪ", page: 2 },
  { id: 3, title: "BÀI 3: ĐỘNG TỪ", page: 5 },
  { id: 4, title: "BÀI 4: TÍNH TỪ", page: 8 },
  { id: 5, title: "BÀI 5: TRẠNG TỪ", page: 12 },
  { id: 6, title: "BÀI 6: ĐẠI TỪ", page: 15 },
  { id: 7, title: "BÀI 7: MẠO TỪ", page: 18 },
  { id: 8, title: "BÀI 8: GIỚI TỪ", page: 21 },
  { id: 9, title: "BÀI 9: KHUNG THÌ HIỆN TẠI (PRESENT TENSES)", page: 24 },
  { id: 10, title: "BÀI 10: KHUNG THÌ QUÁ KHỨ (PAST TENSES)", page: 26 },
  { id: 11, title: "BÀI 11: KHUNG THÌ TƯƠNG LAI", page: 29 },
  { id: 12, title: "BÀI 12: DẠNG THỨC CỦA ĐỘNG TỪ THEO SAU (V0/V-ING/TO-V)", page: 32 },
  { id: 13, title: "BÀI 13: THỂ BỊ ĐỘNG", page: 34 },
  { id: 14, title: "BÀI 14: CÁC LOẠI CÂU HỎI (TYPES OF QUESTIONS)", page: 37 },
  { id: 15, title: "BÀI 15: CÂU ĐIỀU KIỆN", page: 38 },
  { id: 16, title: "BÀI 16: CÁC DẠNG CÂU SO SÁNH", page: 41 },
  { id: 17, title: "BÀI 17: LIÊN TỪ", page: 44 },
  { id: 18, title: "BÀI 18: MỆNH ĐỀ QUAN HỆ VÀ RÚT GỌN MỆNH ĐỀ", page: 48 },
  { id: 19, title: "BÀI 19: MỆNH ĐỀ DANH NGỮ VÀ CÂU TƯỜNG THUẬT", page: 51 },
  { id: 20, title: "BÀI 20: CÂU GIẢ ĐỊNH VÀ ĐẢO NGỮ", page: 54 }
];

const SAMPLE_VOCAB = [
  {
    id: "s1", folder: "27 Chủ đề nền tảng", topic: "Topic 1: Recruitment", word: "applicant", phonetic: "/ˈæp.lɪ.kənt/", part_of_speech: "n",
    meaning: "ứng viên, người nộp đơn xin việc", level: "500+", part: "",
    example: "Successful applicants will be notified by email.",
    synonyms: "apply (v): ứng tuyển, nộp đơn\napplication (n): đơn xin việc\ncandidate (n): ứng cử viên",
    notes: "• TOEIC Part 5 Bẫy Word Form: Rất dễ nhầm giữa applicant (chỉ người) và application (chỉ đơn từ/vật)."
  },
  {
    id: "s2", folder: "27 Chủ đề nền tảng", topic: "Topic 1: Recruitment", word: "qualified", phonetic: "/ˈkwɒl.ɪ.faɪd/", part_of_speech: "adj",
    meaning: "đủ điều kiện, đủ tiêu chuẩn", level: "500+", part: "",
    example: "We are seeking a highly qualified marketing director.",
    synonyms: "qualify (v): đủ điều kiện\nqualification (n): bằng cấp, năng lực\ncompetent (adj): có năng lực",
    notes: "• TOEIC Bẫy Giới Từ: Luôn đi với FOR (be qualified for = đủ tiêu chuẩn cho vị trí gì)."
  },
  {
    id: "s3", folder: "27 Chủ đề nền tảng", topic: "Topic 2: Regulations", word: "comply", phonetic: "/kəmˈplaɪ/", part_of_speech: "v",
    meaning: "tuân thủ, tuân theo (quy định)", level: "550+", part: "",
    example: "All building materials must comply with safety regulations.",
    synonyms: "observe (v), obey (v): tuân theo\nadhere to (v): tuân thủ\ncompliance (n): sự tuân thủ",
    notes: "• TOEIC Bẫy Giới Từ Cực Nặng: comply là nội động từ, BẮT BUỘC đi với giới từ WITH."
  }
];

// Nhóm lớp dùng nhanh khi Giảng viên giao bài (chọn 1 lần là tick đủ các lớp trong nhóm).
const ASSIGN_GROUPS = [
  { label: "Lớp T16", classes: ["T16"] },
  { label: "Nhóm luyện đề (T12 + T15)", classes: ["T12", "T15"] }
];
