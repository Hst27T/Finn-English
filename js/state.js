/* =========================================================================
   APPLICATION STATE (BIẾN TRẠNG THÁI DÙNG CHUNG)
   ========================================================================= */
let mainSection = "vocab"; // "vocab" | "practice" | "listening" | "account"
let currentProgram = DEFAULT_PROGRAM; // "TOEIC" | "VSTEP" (xem PROGRAMS trong config.js)
let accountActiveTab = "overview"; // "overview" | "history" | "profile"

let allVocab = [];
let allFolders = [];       // Danh sách các Trang tính (VD: 27 Chủ đề nền tảng, ETS 2022, ETS 2023...)
let activeFolder = "";     // Thư mục đang chọn ngoài trang chủ
let activeTopic = null;    // null = Home View, "ALL" or topic string = Study View
let activeTopicBaseWords = []; // Toàn bộ từ của chủ đề/đề test đang mở
let activeTopicWords = [];     // Từ của chủ đề sau khi lọc theo Part
let activePartFilter = "ALL";  // "ALL" | "Part 5" | "Part 6" | "Part 7"...
let currentStudyTab = "table";
let slowSpeech = false;
let allVocabExpanded = false;

// Student Auth & Progress State
let currentUser = null;
let studentProfile = {
  full_name: "",
  email: "",
  class_code: "",
  is_approved: false,
  total_xp: 0,
  streak_days: 0,
  last_study_date: null
};
let studyLogs = [];
let localTodayXP = 0;
let masteredIds = new Set();
let authModalMode = "login";

// Teacher Dashboard State
let teacherProfiles = [];
let teacherLogs = [];
let teacherActiveTab = "students";
let teacherSelectedStudentId = null;

// Tab 2: Typing State
let typingDeck = [];
let typingIdx = 0;
let typingCorrect = 0;
let typingShowingResult = false;

// Tab 3: Flashcard State
let fcDeck = [];
let fcIdx = 0;
let fcFlipped = false;

// Tab 4: Quiz State
let quizMode = "en-vi";
let quizQuestions = [];
let quizIdx = 0;
let quizCorrect = 0;
let quizAnswered = false;

// Admin HTML -> CSV Converter State
let convertedRows = [];