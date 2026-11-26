/* =========================================================================
   1. CẤU HÌNH KẾT NỐI (GOOGLE SHEETS TSV & SUPABASE)
   ========================================================================= */
const DEFAULT_GOOGLE_SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSaapf4fBG2BfLlMDwPhTA8RwaZ1h83_TkF9kydvhUzt07PPPUHpyoURQMqKZsPc7z7RTk3ddyxwoWB/pub?gid=0&single=true&output=tsv";

const SUPABASE_URL = "https://xxclyrgleznppaoodrqz.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_H9bubGB0OsRVV7gnKVSLKQ_U4C9dG2V";
const TEACHER_EMAILS = ["thinhho004@gmail.com"];
const DAILY_XP_GOAL = 300; // Mục tiêu luyện tập mỗi ngày

// CẤU HÌNH MÙA ĐUA RANK 2 TUẦN (14 NGÀY TỰ ĐỘNG RESET)
const SEASON_ANCHOR_DATE = "2026-11-23"; // Ngày Thứ Hai bắt đầu Đợt 1 (YYYY-MM-DD)
const SEASON_LENGTH_DAYS = 14;           // Chu kỳ 14 ngày (2 tuần)

// Mốc danh hiệu leo Rank trong 2 tuần (dễ chỉnh sửa tùy độ khó lớp)
const SEASON_RANKS = [
  { min: 0,    name: "Tân Binh",     icon: "🌱", color: "text-slate-300" },
  { min: 400,  name: "Hạng Đồng",    icon: "🥉", color: "text-amber-600" },
  { min: 1000, name: "Hạng Bạc",     icon: "🥈", color: "text-slate-200" },
  { min: 1800, name: "Hạng Vàng",    icon: "🥇", color: "text-gold-200" },
  { min: 2800, name: "Kim Cương",    icon: "💎", color: "text-sky-300" },
  { min: 4000, name: "Thách Đấu 990",icon: "👑", color: "text-amber-300" }
];

// Bảng quy đổi XP phân cấp: Từ vựng < Bài tập thực hành | Câu dễ < Câu phức tạp
const XP_RULES = {
  // 1. Nhóm Học Từ Vựng
  flashcard: 2,
  "quiz_en-vi": 3,
  "quiz_vi-en": 5,
  quiz_listen: 6,
  typing: 8,

  // 2. Nhóm Bài Tập Thực Hành 20 Bài
  practice_easy: 10,
  practice_medium: 15,
  practice_hard: 20
};

const CACHE_KEY_DATA = "finn_toeic_vocab_cache_v4";
const CACHE_KEY_TIME = "finn_toeic_vocab_cache_time_v4";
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
    id: "s1", topic: "Topic 1: Recruitment", word: "applicant", phonetic: "/ˈæp.lɪ.kənt/", part_of_speech: "n",
    meaning: "ứng viên, người nộp đơn xin việc", level: "500+",
    example: "Successful applicants will be notified by email.",
    synonyms: "apply (v): ứng tuyển, nộp đơn<br>application (n): đơn xin việc<br>candidate (n): ứng cử viên",
    notes: "• <b>TOEIC Part 5 Bẫy Word Form:</b> Rất dễ nhầm giữa <b>applicant</b> (chỉ người) và <b>application</b> (chỉ đơn từ/vật)."
  },
  {
    id: "s2", topic: "Topic 1: Recruitment", word: "qualified", phonetic: "/ˈkwɒl.ɪ.faɪd/", part_of_speech: "adj",
    meaning: "đủ điều kiện, đủ tiêu chuẩn", level: "500+",
    example: "We are seeking a highly qualified marketing director.",
    synonyms: "qualify (v): đủ điều kiện<br>qualification (n): bằng cấp, năng lực<br>competent (adj): có năng lực",
    notes: "• <b>TOEIC Bẫy Giới Từ:</b> Luôn đi với <b>FOR</b> (be qualified for = đủ tiêu chuẩn cho vị trí gì)."
  },
  {
    id: "s3", topic: "Topic 1: Recruitment", word: "eligible", phonetic: "/ˈel.ɪ.dʒə.bəl/", part_of_speech: "adj",
    meaning: "đủ tư cách, đủ điều kiện hưởng quyền lợi", level: "600+",
    example: "Only full-time employees are eligible for paid leave.",
    synonyms: "eligibility (n): sự đủ tư cách<br>qualified (adj): đủ tiêu chuẩn",
    notes: "• <b>TOEIC Cấu trúc:</b> <b>be eligible FOR sth</b> hoặc <b>be eligible TO DO sth</b>."
  },
  {
    id: "s4", topic: "Topic 2: Regulations", word: "comply", phonetic: "/kəmˈplaɪ/", part_of_speech: "v",
    meaning: "tuân thủ, tuân theo (quy định)", level: "550+",
    example: "All building materials must comply with safety regulations.",
    synonyms: "observe (v), obey (v): tuân theo<br>adhere to (v): tuân thủ<br>compliance (n): sự tuân thủ",
    notes: "• <b>TOEIC Bẫy Giới Từ Cực Nặng:</b> <b>comply</b> là nội động từ, BẮT BUỘC đi với giới từ <b>WITH</b>."
  },
  {
    id: "s5", topic: "Topic 2: Regulations", word: "attire", phonetic: "/əˈtaɪər/", part_of_speech: "n",
    meaning: "quần áo, trang phục, cách ăn mặc", level: "600+",
    example: "Jeans are not appropriate attire for a formal gala.",
    synonyms: "clothing (n): quần áo<br>apparel (n): trang phục",
    notes: "• <b>TOEIC Part 7:</b> Danh từ KHÔNG đếm được. Cụm hay gặp: <b>business attire</b> (trang phục công sở), <b>formal attire</b>."
  },
  {
    id: "s6", topic: "Topic 2: Regulations", word: "refrain", phonetic: "/rɪˈfreɪn/", part_of_speech: "v",
    meaning: "kiềm chế, hạn chế, tránh làm gì", level: "650+",
    example: "Please refrain from smoking in the laboratory.",
    synonyms: "abstain (v): kiêng cữ<br>avoid (v): tránh",
    notes: "• <b>TOEIC Bẫy Giới Từ:</b> Bắt buộc đi với <b>FROM + V-ing</b>. Thường xuất hiện trong biển báo nội quy lịch sự."
  }
];
