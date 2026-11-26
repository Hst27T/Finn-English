/* =========================================================================
   APPLICATION STATE (BIẾN TRẠNG THÁI DÙNG CHUNG)
   ========================================================================= */
let mainSection = "vocab"; // "vocab" | "practice" | "account"
let accountActiveTab = "overview"; // "overview" | "history" | "profile"

let allVocab = [];
let activeTopic = null; // null = Home View, "ALL" or topic string = Study View
let activeTopicWords = [];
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