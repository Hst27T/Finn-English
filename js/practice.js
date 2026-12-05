/* =========================================================================
   FINN TOEIC — HỆ THỐNG LÝ THUYẾT & BÀI TẬP THỰC HÀNH (20 BÀI)
   ========================================================================= */
const PRACTICE_CACHE_KEY = "finn_toeic_practice_cache_v1";
const PRACTICE_CACHE_TIME = "finn_toeic_practice_time_v1";
const PRACTICE_SEEN_KEY = "finn_toeic_practice_seen_v1";

let allPracticeQuestions = [];
let practiceLoaded = false;
let activePracticeLessonId = null; // 1..20 or "RANDOM"
let activePracticeTab = "quiz";    // "theory" | "quiz"
let practiceDiffFilter = "ALL";    // "ALL" | "easy" | "medium" | "hard"
let practiceSessionSize = 15;      // 10 | 15 | 20

let mixedPracticeSets = [];        // [{ id: "MIX-01", questions: [...] }]
let activeMixedSetId = null;       // "MIX-01" khi đang ở chế độ Luyện tập hỗn hợp
const MIXED_BEST_KEY = "finn_toeic_mixed_best_v1";
const WRONG_KEY = "finn_toeic_wrong_v1";   // { [questionId]: timestamp } — câu làm sai, còn cần ôn

let pQuizList = [];
let pQuizIdx = 0;
let pQuizCorrect = 0;
let pQuizXpEarned = 0;
let pQuizAnswered = false;

/* ==================== TÓM TẮT LÝ THUYẾT ĐẦY ĐỦ CHUẨN SÁCH 4TH EDITION (BÀI 1 - 22) ==================== */
const LESSON_THEORY = {
  1: {
    badge: "CHẶNG 1 • TRANG 1–4",
    summary: "Mọi câu tiếng Anh đều được dựng từ 5 thành phần (S – V – O – C – A) theo 7 mô hình câu cơ bản. Hiểu rõ ngoại/nội động từ và động từ nối sẽ giúp bạn xử lý Part 5 nhanh và chắc hơn.",
    blocks: [
      {
        title: "I. Giải nghĩa 5 Thành phần Cấu tạo câu (S – V – O – C – A)",
        points: [
          "<b>1. S (Subject – Chủ ngữ):</b> Tác nhân tạo ra hành động hoặc đối tượng mang trạng thái. Trong văn bản phức tạp thường mở rộng thành Cụm danh từ dài bằng từ hạn định, tính từ hoặc cụm giới từ phía sau.",
          "<b>2. V (Verb – Động từ):</b> Quyết định toàn bộ cấu trúc câu. Phía sau động từ có đối tượng khác hay không hoàn toàn do bản chất của chính động từ đó quyết định.",
          "<b>3. O (Object – Tân ngữ):</b> Đối tượng chịu tác động trực tiếp hoặc gián tiếp. Gồm <b>Tân ngữ trực tiếp (DO)</b> (vật/người nhận trực tiếp hành động) và <b>Tân ngữ gián tiếp (IO)</b> (vật/người nhận được DO).",
          "<b>4. C (Complement – Bổ ngữ):</b> Hoàn thiện ý nghĩa cho câu, dùng để mô tả bản chất, đặc điểm hoặc nhận dạng của Chủ ngữ hoặc Tân ngữ.",
          "<b>5. A (Adverbial / Modifiers – Trạng ngữ):</b> Bổ sung thời gian, nơi chốn, cách thức, nguyên nhân. Thường là các cụm giới từ chen vào giữa hoặc cuối câu, dễ che khuất cấu trúc lõi bên trong."
        ]
      },
      {
        title: "II. Hai nhóm Động từ cần phân biệt",
        points: [
          "<b>1. Ngoại động từ (Transitive) vs. Nội động từ (Intransitive):</b><br>• <b>Ngoại động từ (V + O — CẤM giới từ):</b> Tác động trực tiếp lên tân ngữ. Bẫy thường gặp: <b>discuss</b> the terms (không about), <b>contact</b> IT (không with), <b>answer</b> the phone (không to), <b>attend/join</b> the meeting, <b>submit</b> the report, <b>lack</b> chairs, <b>reach</b> the office.<br>• <b>Nội động từ (V + Prep + N — BẮT BUỘC giới từ):</b> Tự túc, muốn nối danh từ phải mượn giới từ: <b>arrive at/in</b>, <b>participate in</b>, <b>reply/respond to</b>, <b>listen to</b>, <b>comply with</b>, <b>wait for</b>.",
          "<b>2. Action Verbs (Hành động) vs. Linking Verbs (Động từ nối):</b><br>• <b>Action Verbs + Trạng từ (Adv):</b> work <b>hard</b>, read <b>carefully</b>, move <b>slowly</b>, type <b>fast</b>.<br>• <b>Linking Verbs + Tính từ (Adj) / Danh từ (N):</b> <i>be, seem, become, feel, look, sound, taste, smell, remain, stay</i> đóng vai trò như dấu bằng (=) nối S với đặc điểm của nó → tastes <b>sweet</b>, seems <b>nice</b>, looks <b>angry</b>, sounds <b>great</b>."
        ]
      },
      {
        title: "III. Phân tích 7 Mô hình Câu cơ bản (Từ Lõi đến Mở rộng)",
        table: {
          headers: ["Mô hình", "Bản chất", "Mức độ Cơ bản → Mở rộng"],
          rows: [
            ["<b>1. S + V</b>", "Nội động từ tự trọn nghĩa", "<i>The baby is sleeping.</i><br>→ <i>The little baby in the next room is sleeping peacefully on the bed.</i>"],
            ["<b>2. S + V + O</b>", "Ngoại động từ bắt buộc có O", "<i>The company launched a new product.</i><br>→ <i>The software company recently launched a highly innovative product for mobile users.</i>"],
            ["<b>3. S + V + C</b>", "Linking Verb phản chiếu S (S = C)", "<i>She is a teacher.</i><br>→ <i>Despite her young age, she is a dedicated and inspiring teacher at the university.</i>"],
            ["<b>4. S + V + A</b>", "Nội động từ cần bối cảnh (nơi chốn/thời gian)", "<i>He arrived late.</i><br>→ <i>The guest speaker from overseas arrived unexpectedly late due to the heavy traffic.</i>"],
            ["<b>5. S + V + IO + DO</b>", "Động từ trao nhận (<i>give, send, award, bring</i>)", "<i>My boss sent us an email.</i><br>→ <i>The university administration sent all the newly enrolled students a detailed information packet about the campus.</i>"],
            ["<b>6. S + V + O + C</b>", "Gán danh phận/biến đổi trạng thái O (<i>make, keep, find, consider, elect, appoint, leave, paint</i>)", "<i>They painted the house green.</i><br>→ <i>The local community members painted the old cultural center in the town square bright green.</i>"],
            ["<b>7. S + V + O + A</b>", "Động từ bắt buộc có điểm đến/vị trí của O", "<i>I put the book on the table.</i><br>→ <i>The head librarian carefully put the rare historical documents into the secure display cabinet.</i>"]
          ]
        }
      }
    ]
  },
  2: {
    badge: "CHẶNG 1 • TRANG 5–8",
    summary: "Danh từ gọi tên người, vật, nơi chốn, sự việc, ý tưởng và là điểm tựa của Tư duy Tuyến tính. Bài này gồm 4 nhóm danh từ, ranh giới đếm được – không đếm được, 8 dấu hiệu đứng trước danh từ và các hậu tố nhận diện để chốt câu Word Form nhanh.",
    blocks: [
      {
        title: "I. Phân loại 4 Nhóm Danh từ & Đếm được / Không đếm được",
        table: {
          headers: ["Loại danh từ", "Đặc điểm nhận diện", "Ví dụ"],
          rows: [
            ["<b>Danh từ chung</b> (Common)", "Chỉ người/vật nói chung, không viết hoa", "<i>dog, house, picture, computer</i>"],
            ["<b>Danh từ riêng</b> (Proper)", "Tên riêng người/địa danh/tổ chức, bắt buộc viết hoa", "<i>Microsoft, Mr. David Green, La Thành Street</i>"],
            ["<b>Danh từ trừu tượng</b> (Abstract)", "Ý tưởng, cảm xúc, phẩm chất (không nhìn-sờ-ngửi-nếm được)", "<i>joy, peace, wisdom, courage, love</i>"],
            ["<b>Danh từ tập hợp</b> (Collective)", "Chỉ một nhóm nhiều thành viên", "<i>team, family, crew, herd, flock</i>"]
          ]
        },
        points: [
          "<b>Lưu ý Danh từ tập hợp:</b> Chia <b>V số ít</b> khi coi là 1 tổng thể (<i>The team <b>is playing</b> well this season</i>); chia <b>V số nhiều</b> khi nhấn mạnh từng cá nhân (<i>The team <b>are arguing</b> about the best strategy</i>).",
          "<b>Danh từ đếm được (Countable):</b> Có số ít (<i>a/an/the</i>) & số nhiều (<i>-s/-es</i>). Bất quy tắc: <i>person → people; child → children; tooth → teeth; foot → feet; mouse → mice</i>. Giữ nguyên 2 dạng: <i><b>aircraft, sheep, fish</b></i> (<i>an aircraft</i> vs. <i>two aircraft</i>).",
          "<b>Danh từ không đếm được (Uncountable):</b> Không thêm <i>-s/-es</i>, không đi với <i>a/an</i>: <i>information, equipment, luggage/baggage, furniture, advice, maintenance, compliance, access, news</i>. Muốn đếm dùng đơn vị đo lường: <i>two glasses of milk / a piece of advice</i>."
        ]
      },
      {
        title: "II. 8 Vị trí Báo trước & 5 Vai trò của Danh từ trong câu",
        points: [
          "<b>8 Dấu hiệu đứng trước Danh từ:</b> (1) Mạo từ: <i>a/an/the + N</i> • (2) Từ chỉ định: <i>this/that/these/those + N</i> • (3) Từ chỉ lượng: <i>some/any/many/much/several + N</i> • (4) Số đếm: <i>two computers, twelve months</i> • (5) Tính từ sở hữu: <i>my/her/our/Mary's + N</i> • (6) Tính từ: <i>Adj + N</i> • (7) Sau giới từ: <i>Prep + N / V-ing</i> (<i>interested in learning</i>) • (8) Cụm Of: <i>N + of + N</i> (<i>a piece of advice</i>).",
          "<b>5 Vai trò của Danh từ:</b> Chủ ngữ (<i>A musician plays the piano</i>) • Tân ngữ trực tiếp (<i>He bought a book</i>) • Tân ngữ gián tiếp (<i>Tom gave Mary flowers</i>) • Danh từ ghép <code>N + N</code> (<i>a contract agreement, customer service</i>; ngoại lệ có 's': <i>sales figures, customs inspection</i>) • Bổ ngữ Tân ngữ sau <i>make, elect, call, consider, appoint</i> (<i>The board elected her father <b>president</b></i>)."
        ]
      },
      {
        title: "III. Dấu hiệu nhận diện Danh từ qua Hậu tố (Suffixes)",
        table: {
          headers: ["Hậu tố", "Ví dụ", "Hậu tố", "Ví dụ"],
          rows: [
            ["<b>-tion / -ation</b>", "<i>population, presentation, installation</i>", "<b>-ity / -ty</b>", "<i>university, possibility, capacity</i>"],
            ["<b>-ment</b>", "<i>entertainment, improvement, employment</i>", "<b>-ness</b>", "<i>carelessness, happiness, willingness</i>"],
            ["<b>-ence / -ance</b>", "<i>compliance, difference, importance, finance</i>", "<b>-cy / -ry</b>", "<i>emergency, privacy, accuracy, dictionary</i>"],
            ["<b>-er / -or</b>", "<i>teacher, employer, inspector, editor</i>", "<b>-dom / -hood</b>", "<i>freedom, likelihood, neighborhood</i>"],
            ["<b>-ant / -ee / -ist</b>", "<i>consultant, participant, employee, specialist</i>", "<b>-ing / -ship / -age</b>", "<i>building, relationship, ownership, usage</i>"],
            ["<b>⚠️ -al (Bẫy)</b>", "<i><b>approval</b>, <b>renewal</b>, <b>proposal</b>, <b>arrival</b></i>", "<b>⚠️ -tive (Bẫy)</b>", "<i><b>representative</b>, <b>executive</b>, <b>initiative</b></i>"]
          ]
        }
      }
    ]
  },
  3: {
    badge: "CHẶNG 1 • TRANG 9–11",
    summary: "Nếu chủ ngữ (S) là phần thân của câu thì động từ (V) là phần quyết định thì. Lưu ý: một mệnh đề chỉ có MỘT động từ chính được chia thì; To-V và V-ing đứng một mình không làm động từ chính.",
    blocks: [
      {
        title: "I. Phân loại Động từ theo Vai trò: V chính vs. Trợ động từ vs. V phụ bị 'giáng cấp'",
        points: [
          "<b>A. Động từ chính (Main / Finite Verbs):</b> Quyết định Thì và hòa hợp số ít/số nhiều với Chủ ngữ. Một câu có thể chứa nhiều động từ, nhưng mỗi mệnh đề chỉ có duy nhất <b>MỘT V chính</b> làm trục thời gian (VD: <i>The CEO <b>signs / will sign</b> the contract</i>).",
          "<b>B. Trợ động từ (Auxiliary / Special Verbs):</b> <i>has/have, do/does/did, am/is/are/was/were, will/would, can/could, should, must</i> — đứng trước V thường để tạo Thì, bị động hoặc nghi vấn. Sau <b>Modal Verbs</b> (<i>will, must, should, can</i>) bắt buộc dùng <b>V0 nguyên mẫu</b>.",
          "<b>C. Động từ bị 'giáng cấp' (Non-finite: To-V, V-ing):</b> Đứng trơ trọi một mình <b>KHÔNG BAO GIỜ</b> được làm V chính! Chúng không mang Thì mà làm danh từ/tính từ/mục đích.<br>• ❌ <s>The manager working in this room.</s> (Thiếu V chính)<br>• ✅ <i>The manager <b>is working</b> in this room.</i>"
        ]
      },
      {
        title: "II. Đặc biệt: Phân biệt 'To be' khi là Động từ chính vs. Trợ động từ",
        points: [
          "<b>Khi 'To be' là Động từ chính (Linking Verb):</b> Đứng độc lập như dấu bằng (=) nối S với đặc điểm. Thành phần ngay sau bắt buộc là <b>Danh từ hoặc Tính từ</b> (VD: <i>I <b>am</b> a student. / She <b>is</b> a teacher.</i>).",
          "<b>Khi 'To be' là Trợ động từ (Auxiliary Verb):</b> Đứng hỗ trợ tạo <b>Thì tiếp diễn</b> (<i>I <b>am</b> singing a song</i>) hoặc <b>Thể bị động</b> (<i>A book <b>was</b> bought</i>). Thành phần ngay sau bắt buộc là <b>V-ing hoặc V3/ed</b>."
        ]
      },
      {
        title: "III. Nội vs. Ngoại động từ & 4 Hậu tố nhận diện Động từ",
        points: [
          "<b>Nội động từ (Intransitive):</b> Tự túc, muốn nối danh từ bắt buộc dùng Giới từ (<i>participate in, respond to, apply for</i>).",
          "<b>Ngoại động từ (Transitive):</b> Đi thẳng vào Tân ngữ (O), cấm giới từ chen ngang (<i>discuss the terms, present the plan</i>).",
          "<b>4 Hậu tố Động từ bắt buộc nhớ:</b><br>• <b>-ize / -ise:</b> <i>modernize, authorize, standardize, revitalize, harmonize, organize</i><br>• <b>-en:</b> <i>lengthen, shorten, strengthen, widen, weaken</i><br>• <b>-ify:</b> <i>identify, classify, purify, notify, certify, beautify, unify</i><br>• <b>-ate:</b> <i>compensate, communicate, automate, evaluate, accelerate, validate, allocate, formulate</i>"
        ]
      }
    ]
  },
  4: {
    badge: "CHẶNG 1 • TRANG 12–15",
    summary: "Tính từ cho biết đối tượng có tính chất, trạng thái như thế nào. Bài này gồm 3 dạng tính từ, 4 vị trí thường gặp, 12 hậu tố nhận diện, 6 cặp dễ nhầm và cách phân biệt đuôi -ING với -ED.",
    blocks: [
      {
        title: "I. 3 Dạng Tính từ, 4 Vị trí cố định & Hậu tố nhận diện",
        points: [
          "<b>3 Dạng thường gặp:</b> Tính từ gốc (<i>good, expensive, useful</i>) • Dạng V-ed (<i>tired, bored, interested, surprised</i>) • Dạng V-ing (<i>tiring, boring, interesting, confusing</i>).",
          "<b>4 Vị trí cố định:</b> (1) Trước danh từ (<i>a quiet room, a surprising result</i>) • (2) Sau Linking Verbs (<i>be, become, get, look, feel, sound, taste, smell, seem, remain, stay, keep</i> → <i>The plan seems useful</i>) • (3) <b>Ngay sau Đại từ bất định</b> (<i>something special</i>) • (4) Sau Trạng từ mức độ (<i>a very interesting girl / highly informative</i>).",
          "<b>Hậu tố Tính từ:</b> <i>-able/-ible</i> (capable, eligible), <i>-al/-ial</i> (potential, essential), <i>-ive</i> (competitive, creative), <i>-ous</i> (various, famous), <i>-ent/-ant</i> (current, different), <i>-ful</i> (successful), <i>-ic</i> (economic), <i>-less</i> (careless), <i>-ory</i> (compulsory, mandatory), <i>-ate</i> (moderate, accurate), <i>-ish</i> (selfish), và <b>⚠️ -ly</b> (<i><b>timely, weekly, friendly, costly</b></i> — đuôi -ly nhưng là TÍNH TỪ!)."
        ]
      },
      {
        title: "II. Bảng 6 Cặp Tính từ dễ gây nhầm lẫn (Trang 14)",
        table: {
          headers: ["Cặp từ dễ nhầm", "Ý nghĩa & Ví dụ phân biệt"],
          rows: [
            ["<b>Responsible for</b><br>vs. <b>Responsive to</b>", "• <b>Responsible for:</b> Chịu trách nhiệm về (<i>The manager is responsible for the budget</i>).<br>• <b>Responsive to:</b> Phản hồi, đáp ứng nhanh nhạy (<i>The staff is responsive to customer requests</i>)."],
            ["<b>Considerable</b><br>vs. <b>Considerate</b>", "• <b>Considerable:</b> Đáng kể về lượng/mức độ — tả vật (<i>a considerable amount of money</i>).<br>• <b>Considerate:</b> Ân cần, chu đáo — tả người (<i>He is always considerate to others</i>)."],
            ["<b>Economic</b><br>vs. <b>Economical</b>", "• <b>Economic:</b> Thuộc kinh tế vĩ mô (<i>Economic policies affect jobs</i>).<br>• <b>Economical:</b> Tiết kiệm, ít tốn kém (<i>This car is economical to run</i>)."],
            ["<b>Successive</b><br>vs. <b>Successful</b>", "• <b>Successive:</b> Liên tiếp, nối tiếp nhau (<i>He won three successive titles</i>).<br>• <b>Successful:</b> Thành công (<i>The project was successful</i>)."],
            ["<b>Appreciable</b><br>vs. <b>Appreciative of</b>", "• <b>Appreciable:</b> Đáng kể, thấy rõ (<i>an appreciable increase in sales</i>).<br>• <b>Appreciative of:</b> Trân trọng, biết ơn (<i>She is appreciative of your support</i>)."],
            ["<b>Continual</b><br>vs. <b>Continuous</b>", "• <b>Continual:</b> Lặp đi lặp lại nhiều lần (<i>continual delays last week</i>).<br>• <b>Continuous:</b> Liên tục không ngừng nghỉ một giây (<i>continuous operations</i>)."]
          ]
        }
      },
      {
        title: "III. Phân biệt Tính từ đuôi '-ING' và '-ED' theo 2 Nhóm gốc Động từ",
        points: [
          "<b>Nhóm 1 — Động từ chỉ CẢM XÚC (<i>interest, bore, tire, surprise, frighten, confuse...</i>):</b><br>• <b>-ING (Tác nhân phát ra cảm xúc — thường tả Vật):</b> <i>The <b>frightening</b> movie</i> (bộ phim đáng sợ), <i>the <b>confusing</b> instructions</i> (hướng dẫn khó hiểu).<br>• <b>-ED (Người hứng chịu / nhận cảm xúc — thường tả Người):</b> <i>the <b>frightened</b> child</i> (đứa trẻ hoảng sợ), <i>the <b>confused</b> trainees / <b>satisfied</b> customers</i>.",
          "<b>Nhóm 2 — Động từ HÀNH ĐỘNG thông thường (<i>cry, sleep, freeze, attach, revise...</i>):</b><br>• <b>-ING (Đang diễn ra / Chỉ mục đích):</b> <i>The <b>crying</b> baby</i> (đứa bé đang khóc), <i>a <b>sleeping</b> bag</i> (túi ngủ), <i><b>existing</b> problems / <b>remaining</b> items</i>.<br>• <b>-ED (Đã hoàn tất / Bị tác động vật lý):</b> <i><b>Frozen</b> food</i>, <i><b>attached</b> document</i>, <i><b>revised</b> schedule</i>, <i><b>damaged</b> parts</i>."
        ]
      }
    ]
  },
  5: {
    badge: "CHẶNG 1 • TRANG 16–19",
    summary: "Trạng từ bổ nghĩa cho động từ, tính từ, trạng từ khác và cả câu. Kết hợp với Tư duy Tuyến tính (Linear Thinking), bạn sẽ bóc được cụm danh từ dài để tìm danh từ lõi.",
    blocks: [
      {
        title: "I. Cách thành lập, Ngoại lệ & 4 Vị trí vàng của Trạng từ",
        points: [
          "<b>Thành lập & Ngoại lệ:</b> Thông thường: <code>Adj + -ly</code> (<i>quick → quickly, happy → happily</i>). Bất quy tắc: <b>good → well</b>; giữ nguyên hình thức (vừa Adj vừa Adv): <b>fast, hard, late, early</b>.",
          "<b>4 Chức năng & Vị trí:</b><br>1. <b>Bổ nghĩa Động từ chính:</b> Trước V (<i>It will <b>probably</b> rain</i>), kẹp giữa Trợ động từ & V3/ed (<i>is <b>conveniently</b> located, was <b>unanimously</b> approved</i>), hoặc cuối câu sau O (<i>He drives his car <b>carefully</b></i>).<br>2. <b>Bổ nghĩa Tính từ:</b> Ngay trước Adj (<i>He is <b>very</b> kind / A <b>highly</b> successful project</i>).<br>3. <b>Bổ nghĩa Trạng từ khác:</b> Ngay trước Adv gốc (<i><b>surprisingly</b> smoothly / <b>remarkably</b> well</i>).<br>4. <b>Bổ nghĩa cả Câu:</b> Đầu câu trước dấu phẩy (<i><b>Unfortunately,</b> our company didn't get the contract</i>).",
          "<b>6 Nhóm Trạng từ:</b> Cách thức (<i>Manner</i>) • Mức độ (<i>Degree</i>) • Tần suất (<i>Frequency</i>) • Thời gian (<i>Time</i>) • Nơi chốn (<i>Place</i>) • Số lần (<i>Quantity: once, twice, three times</i>)."
        ]
      },
      {
        title: "II. 4 Cặp Trạng từ đặc biệt đổi nghĩa khi thêm '-LY'",
        table: {
          headers: ["Trạng từ gốc (Không có '-ly')", "Trạng từ đã thêm '-ly' (Đổi nghĩa hoàn toàn)"],
          rows: [
            ["<b>Late</b> (trễ, muộn) — <i>He arrived late.</i>", "<b>Lately</b> (gần đây = recently) — <i>Have you seen him lately?</i>"],
            ["<b>Hard</b> (chăm chỉ, khó nhọc) — <i>She works very hard.</i>", "<b>Hardly</b> (hiếm khi, hầu như không) — <i>I can hardly hear you.</i>"],
            ["<b>High</b> (cao về vị trí vật lý) — <i>The bird flew high.</i>", "<b>Highly</b> (rất, vô cùng = very) — <i>a highly successful manager.</i>"],
            ["<b>Near</b> (gần về khoảng cách) — <i>They live near the station.</i>", "<b>Nearly</b> (gần như = almost) — <i>The project is nearly finished.</i>"]
          ]
        }
      },
      {
        title: "III. Ứng dụng Tư duy Tuyến tính (Linear Application — Trang 19)",
        points: [
          "<b>Mô hình Cụm Danh từ 5 lớp:</b> <code>[Từ hạn định: a/an/the/my...] + [Trạng từ] + [Tính từ] + [DANH TỪ LÕI] + [Cụm giới từ nhiễu]</code>.",
          "<b>Thực chiến 4 bước với câu mẫu:</b> <i>\"The highly qualified candidates for the managerial position have been interviewed.\"</i><br>• <b>Bước 1:</b> Tìm điểm bắt đầu → mạo từ <i>The</i>.<br>• <b>Bước 2:</b> Bóc tách phía trước → <i>highly</i> (Adv) bổ nghĩa <i>qualified</i> (Adj) bổ nghĩa cho mỏ neo <b>candidates</b>.<br>• <b>Bước 3:</b> Gạch bỏ cụm giới từ nhiễu phía sau → <s>for the managerial position</s>.<br>• <b>Bước 4:</b> Chốt chủ ngữ lõi là <b>candidates</b> (số nhiều) → chia <b>have been</b> (không bị sập bẫy theo <i>position</i> số ít!)."
        ]
      }
    ]
  },
  6: {
    badge: "CHẶNG 1 • TRANG 20–25",
    summary: "Đại từ thay cho danh từ hoặc cụm danh từ để tránh lặp và giữ câu mạch lạc. Cần nắm bảng 5 cột đại từ nhân xưng và cách chia động từ với 3 nhóm đại từ bất định để làm tốt Part 5 & 6.",
    blocks: [
      {
        title: "I. 3 Vị trí trọng yếu & Bảng biến đổi 5 Cột Đại từ Nhân xưng",
        points: [
          "<b>3 Vị trí:</b> Chủ ngữ (<i><b>They</b> have lived here</i>) • Tân ngữ sau V hoặc Giới từ (<i>Tom likes <b>them</b> / without <b>them</b></i>) • Bổ ngữ sau Linking Verbs (<i>The winner is <b>her</b></i> [văn nói] / <i><b>she</b></i> [văn viết trang trọng]).",
          "<b>Phân biệt cốt lõi:</b> <b>Tính từ sở hữu</b> (<i>my, your, their</i>) bắt buộc có Danh từ theo sau >< <b>Đại từ sở hữu</b> (<i>mine, yours, theirs</i>) đứng độc lập (<code>ĐTSH = TTSH + N</code>: <i>mine = my car</i>). <b>Đại từ phản thân</b> dùng khi <code>S = O</code> (<i>He cut himself</i>) hoặc <b>by oneself</b> = tự làm một mình (<i>by herself</i>)."
        ],
        table: {
          headers: ["Ngôi & Số lượng", "Chủ ngữ (S)", "Tân ngữ (O)", "Tính từ SH (+N)", "Đại từ SH", "Phản thân"],
          rows: [
            ["Ngôi 1 (Ít / Nhiều)", "I / we", "me / us", "my / our", "mine / ours", "myself / ourselves"],
            ["Ngôi 2 (Ít / Nhiều)", "you", "you", "your", "yours", "yourself / yourselves"],
            ["Ngôi 3 (Nam / Nữ / Vật)", "he / she / it", "him / her / it", "his / her / its", "his / hers / (—)", "himself / herself / itself"],
            ["Ngôi 3 (Số nhiều)", "they", "them", "their", "theirs", "themselves"]
          ]
        }
      },
      {
        title: "II. Hệ thống 3 Nhóm Đại từ Bất định (Quy tắc Hòa hợp Động từ)",
        table: {
          headers: ["Nhóm Đại từ", "Từ khóa cốt lõi", "Ví dụ"],
          rows: [
            ["<b>1. Luôn chia SỐ ÍT</b>", "Đuôi <b>-one / -body / -thing</b> (<i>everyone, everything, someone, nobody, nothing...</i>), <b>either, neither, another, other, each, one, much, little, less</b>", "<i><b>Everything was</b> ready for the show.</i><br><i><b>Either is</b> fine. / <b>Neither is</b> good.</i><br><i><b>Much has</b> happened. / <b>Less is</b> more.</i>"],
            ["<b>2. Luôn chia SỐ NHIỀU</b>", "<b>both, many, few, fewer, several, others</b>", "<i><b>Many have</b> come already.</i><br><i><b>Several have</b> left the meeting.</i><br><i>Tom goes home while <b>the others go</b> shopping.</i>"],
            ["<b>3. Linh hoạt theo N sau 'of'</b>", "<b>all, some, most, any, none, more</b><br>(<code>+ of + N nhiều → V nhiều</code>; <code>+ of + N KĐĐ → V ít</code>)", "<i><b>Some of the students are</b> absent.</i><br><i><b>Some of the music was</b> terrible.</i><br><i><b>None of the pens work</b> / <b>None of the work was</b> done.</i>"]
          ]
        }
      },
      {
        title: "III. 3 Nhóm Đại từ Bổ trợ quan trọng khác",
        points: [
          "<b>1. Đại từ chỉ định (Demonstrative):</b> <i>This / That</i> (số ít) • <i>These / Those</i> (số nhiều) — chỉ khoảng cách so với người nói, hoặc thay thế tránh lặp danh từ trong so sánh (<i>that of / those of</i>).",
          "<b>2. Đại từ quan hệ (Relative):</b> <i>who, whom, which, that, whose</i> — kết nối danh từ với mệnh đề phụ bổ nghĩa phía sau.",
          "<b>3. Đại từ nghi vấn (Interrogative):</b> <i>who, whom, whose, what, which</i> — đứng đầu câu lập Wh-Questions."
        ]
      }
    ]
  },
  7: {
    badge: "CHẶNG 1 • TRANG 26–28",
    summary: "Mạo từ (a / an / the / Ø) cho biết danh từ được nhắc chung chung hay cụ thể. Chọn a/an theo ÂM đọc chứ không theo mặt chữ; ghi nhớ 10 trường hợp dùng 'the' và các trường hợp dùng Ø.",
    blocks: [
      {
        title: "I. Mạo từ Bất định A / AN (Đứng trước Danh từ Đếm được SỐ ÍT)",
        table: {
          headers: ["Quy tắc chọn theo ÂM ĐỌC", "Trường hợp cụ thể", "Ví dụ"],
          rows: [
            ["<b>Dùng AN</b><br>(Trước âm Nguyên âm)", "• Nguyên âm phát âm rõ (u, e, o, a, i)<br>• Từ có <b>âm 'h' câm</b><br>• Từ viết tắt đọc bắt đầu bằng nguyên âm", "<i>an apple, an elephant, an orange</i><br><i><b>an hour, an heir</b></i><br><i><b>an SOS, an MBA</b></i>"],
            ["<b>Dùng A</b><br>(Trước âm Phụ âm)", "• Phụ âm thông thường<br>• Bắt đầu bằng <i>u, eu, y, h</i> nhưng đọc là <b>/j/</b>", "<i>a house, a dog, a girl</i><br><i><b>a university, a European city, a uniform</b></i>"]
          ]
        },
        points: [
          "<b>Các cụm cố định đi với 'A':</b> Cụm số lượng (<i>a lot of, a great deal of, a dozen</i>) • Số đếm lớn (<i>a hundred, a thousand</i>) • Phân số (<i>a third 1/3, a fifth 1/5</i>) • Đơn vị/Tần suất (<i>a dollar, a kilometer, four times a day</i>)."
        ]
      },
      {
        title: "II. 10 Trường hợp BẮT BUỘC dùng Mạo từ Xác định THE",
        points: [
          "<b>(1) Nhắc lại lần thứ 2:</b> <i>I saw a dog. <b>The dog</b> was friendly.</i> • <b>(2) Bổ nghĩa bởi cụm giới từ/mệnh đề:</b> <i><b>The sugar</b> on the table is from Cuba; <b>The girl</b> in the red dress...</i>",
          "<b>(3) Vật thể duy nhất tự nhiên:</b> <i>the sun, the moon, the Earth, the sky, the world</i> • <b>(4) Duy nhất trong phạm vi hẹp:</b> <i>the president of the company, the capital of Vietnam</i>.",
          "<b>(5) So sánh nhất & 'only':</b> <i>the best student, the only way</i> • <b>(6) Tổ chức, báo chí, tàu biển, ban nhạc, họ gia đình số nhiều:</b> <i>The Times, The Titanic, The Beatles, The Smiths</i>.",
          "<b>(7) Danh từ số ít đại diện cả loài:</b> <i><b>The whale</b> is in danger</i> • <b>(8) The + Tính từ = Nhóm người:</b> <i>the rich, the poor, the elderly</i>.",
          "<b>(9) Thời gian xác định:</b> <i>in the 1990s, the past year</i> • <b>(10) Tên nhạc cụ khi nói chung việc chơi nhạc:</b> <i><b>The violin</b> is difficult to play / on <b>the piano</b></i>."
        ]
      },
      {
        title: "III. Không dùng Mạo từ (Zero Article – Ø) & Lưu ý quan trọng về Mục đích",
        points: [
          "<b>4 nhóm dùng Ø:</b> Tên riêng thông thường (<i>Susan, New York</i>) • Bữa ăn & Ngày lễ (<i>had Ø breakfast, Christmas, Thanksgiving</i>) • Môn thể thao & Môn học (<i>play Ø baseball, study Ø Mathematics</i>) • Danh từ trừu tượng / số nhiều nói chung (<i>Ø Love is important; Ø Dogs are friendly</i>).",
          "<b>⚠️ Lưu ý quan trọng (Sự khác biệt về Mục đích):</b><br>• <b>Đúng mục đích thiết kế ban đầu → dùng Ø:</b> <i>Students go to <b>Ø school</b> every day</i> (đi học); <i>He was taken to <b>Ø hospital</b></i> (đi chữa bệnh).<br>• <b>Khác mục đích ban đầu → dùng THE:</b> <i>The parents went to <b>the school</b> for a meeting</i> (phụ huynh đến trường để họp, không phải để học!)."
        ]
      }
    ]
  },
  8: {
    badge: "CHẶNG 1 • TRANG 29–35",
    summary: "Giới từ nối các thành phần về thời gian, nơi chốn, hướng di chuyển và cách thức. Cần nắm quy tắc 3 thành phần theo sau giới từ, 5 hình thái cấu tạo, các cặp dễ nhầm về thời gian/nơi chốn và 3 nhóm collocation cố định.",
    blocks: [
      {
        title: "I. Quy tắc nền tảng & 5 Hình thái Cấu tạo Giới từ",
        points: [
          "<b>Quy tắc cố định:</b> Sau giới từ <b>KHÔNG dùng V0</b> — chỉ dùng: (1) <b>Danh từ</b> (<i>in the office</i>), (2) <b>Đại từ tân ngữ</b> (<i>with him, for them</i>), hoặc (3) <b>V-ing</b> (<i>interested in learning, look forward to meeting you</i>).",
          "<b>5 Dạng thức Giới từ:</b><br>1. <b>Đơn:</b> <i>in, on, at, for, to, with, by, from, of, off, through, till, up</i>.<br>2. <b>Đôi:</b> <i>into, onto, upon, within, without</i>.<br>3. <b>Ghép (tiền tố a-/be-):</b> <i>across, along, among, around, before, behind, below, beneath, beside, between, beyond, underneath</i>.<br>4. <b>Phân từ (hóa thạch từ V-ing/V-ed):</b> <i>regarding, concerning, including, excluding, following, given</i>.<br>5. <b>Cụm giới từ:</b> <i>in front of, because of, in spite of, on behalf of, in accordance with, in addition to</i>."
        ]
      },
      {
        title: "II. Giới từ Thời gian & Nơi chốn (Tam giác In–On–At & Các cặp dễ nhầm)",
        table: {
          headers: ["Trục", "Quy tắc Tam giác In – On – At", "Phân biệt cặp dễ nhầm & Ghi nhớ"],
          rows: [
            ["<b>Thời gian</b><br>(Trang 31–32)", "• <b>In</b> (dài hạn): tháng, năm, mùa, buổi (<i>in November, in 2025, in the morning</i>)<br>• <b>On</b> (cụ thể): thứ, ngày (<i>on Monday, on Dec 4th</i>)<br>• <b>At</b> (điểm): giờ, mốc ngắn (<i>at 3 p.m., at noon, at night</i>)", "• <b>By</b> (deadline xong 1 lúc: <i>by Friday</i>) >< <b>Until</b> (kéo dài liên tục: <i>until 6 p.m.</i>)<br>• <b>During</b> (+ N sự kiện: <i>during the meeting</i>) >< <b>For</b> (+ tổng độ dài: <i>for 3 hours</i>)<br>• <b>Since</b> (+ mốc bắt đầu: <i>since 2019</i>) • <b>Within</b> (trong vòng) • <b>Throughout</b> (xuyên suốt)"],
            ["<b>Nơi chốn & Di chuyển</b><br>(Trang 32–34)", "• <b>In</b> (không gian 3D: <i>in the room</i>)<br>• <b>On</b> (bề mặt: <i>on the wall</i>)<br>• <b>At</b> (điểm gắn mục đích: <i>at the door</i>)<br>• Phương tiện: <i><b>in</b> the car</i> >< <i><b>on</b> a bus/train/plane/TV</i>", "• <b>Over</b> (bao phủ/băng ngang) >< <b>Above</b> (cao hơn, không chạm)<br>• <b>Between</b> (2 đối tượng) >< <b>Among</b> (≥ 3 đối tượng)<br>• <b>Through</b> (xuyên vào lòng vật thể: <i>tunnel</i>) >< <b>Across</b> (băng ngang mặt phẳng: <i>street</i>)<br>• <b>By</b> (tác nhân bị động / phương tiện) >< <b>With</b> (công cụ: <i>cut with a knife</i>)"]
          ]
        }
      },
      {
        title: "III. 3 Nhóm Collocations Giới từ Cố định (Trang 34–35)",
        points: [
          "<b>1. Động từ + Giới từ:</b> <i>participate <b>in</b>, succeed <b>in</b>, specialize <b>in</b></i> • <i>apply <b>for</b>, look <b>for</b></i> • <i>depend <b>on</b>, focus <b>on</b></i> • <i>deal <b>with</b>, provide <b>with</b></i> • <i>belong <b>to</b>, look forward <b>to</b> (+ V-ing)</i> • <i>look <b>after</b></i>.",
          "<b>2. Tính từ + Giới từ:</b> <i>interested <b>in</b></i> • <i>responsible <b>for</b>, famous <b>for</b></i> • <i>satisfied <b>with</b></i> • <i>similar <b>to</b></i> • <i>different <b>from</b></i> • <i>worried <b>about</b></i> • <i>good <b>at</b></i> • <i>proud <b>of</b>, aware <b>of</b></i>.",
          "<b>3. Danh từ + Giới từ:</b> <i>reason <b>for</b>, demand <b>for</b></i> • <i>solution <b>to</b>, access <b>to</b></i> • <i>increase <b>in</b></i> • <i>advantage <b>of</b></i>."
        ]
      }
    ]
  },
  9: {
    badge: "CHẶNG 2 • TRANG 36–41",
    summary: "Khung thì Hiện tại gồm 4 thì: hiện tại đơn, tiếp diễn, hoàn thành và hoàn thành tiếp diễn. Cần nắm nhóm động từ trạng thái (Stative Verbs), cặp gone to / been to và 7 cặp mệnh đề phối thì.",
    blocks: [
      {
        title: "I. Hiện tại đơn & Hiện tại tiếp diễn (Cách dùng, Công thức & Stative Verbs)",
        table: {
          headers: ["Tiêu chí", "Hiện tại đơn (Present Simple)", "Hiện tại tiếp diễn (Present Continuous)"],
          rows: [
            ["<b>Công thức</b>", "<code>S + V(s/es)</code> • <code>S + do/does not + V0</code><br><code>Do/Does + S + V0?</code>", "<code>S + am/is/are + V-ing</code> • <code>... + not + V-ing</code><br><code>Am/Is/Are + S + V-ing?</code>"],
            ["<b>Cách dùng cốt lõi</b>", "• Thói quen lặp lại (<i>holds a meeting every Monday</i>)<br>• Sự thật hiển nhiên (<i>Water boils at 100°C</i>)<br>• <b>Lịch trình cố định</b> (<i>The plane leaves at 12:30 p.m.</i>)<br>• Mệnh đề phụ sau <i>when, as soon as, unless, if</i>", "• Đang diễn ra ngay lúc nói (<i>are fixing the server right now</i>)<br>• Sau câu mệnh lệnh (<i>Look! / Listen!</i>)<br>• <b>Kế hoạch tương lai gần chốt 100%</b> (<i>I am meeting the regional director this Friday</i>)"],
            ["<b>Dấu hiệu</b>", "<i>always, constantly, usually, often, frequently, sometimes, occasionally, seldom, rarely, every day/week...</i>", "<i>now, right now, at the moment, at present, Look!, Listen!</i>"]
          ]
        },
        points: [
          "<b>⚠️ Lưu ý Động từ Trạng thái (Stative Verbs — KHÔNG chia tiếp diễn):</b> <i>be, become, see, hear, understand, know, like, want, feel, think, smell, love, hate, seem, remember, forget, belong to, believe</i> → Bắt buộc lùi về Hiện tại đơn (✅ <i>She <b>wants</b> to go now</i>).",
          "<b>Chính tả nhanh:</b> Thêm <i>-es</i> sau <i>o, sh, s, ch, x, z</i>; phụ âm + <i>y → ies</i>. Thêm <i>-ing</i>: bỏ <i>e</i> câm; gấp đôi phụ âm cuối dạng C-V-C (<i>run → running, begin → beginning</i>); đổi <i>-ie → y + ing</i> (<i>lie → lying, tie → tying</i>)."
        ]
      },
      {
        title: "II. Hiện tại Hoàn thành & HTHT Tiếp diễn (Kết quả vs. Quá trình)",
        points: [
          "<b>Present Perfect (<code>have/has + V3/ed</code> — Nhấn mạnh KẾT QUẢ / TRẢI NGHIỆM):</b> Quá khứ không rõ mốc (<i>We have upgraded our software</i>) • Lặp lại đến hiện tại (<i>three times today</i>) • Sau So sánh nhất (<i>the most boring book I have ever read</i>) • Sau <i>This/It is the first/second time</i> • Kéo dài đến hiện tại.<br>• <b>Dấu hiệu:</b> <i>since, for, already, yet, just, recently/lately, so far, up to now/until now, ever, never... before, in/over/during/for + the past/last + time</i>.",
          "<b>Present Perfect Continuous (<code>have/has + been + V-ing</code> — Nhấn mạnh QUÁ TRÌNH LIÊN TỤC):</b> Bắt đầu quá khứ và vẫn đang diễn ra (<i>has been working for 30 years</i>), tính tạm thời để lại dấu hiệu hiện tại (<i>It has been raining for 2 hours</i>).<br>• <b>Dấu hiệu:</b> <i>since, for, all day (long), all the morning/afternoon</i>.",
          "<b>Phân biệt <code>gone to</code> vs. <code>been to</code>:</b> <i>She has <b>gone to</b> Paris</i> (đi chưa về, vẫn ở đó) >< <i>She has <b>been to</b> Paris</i> (đã từng đi và về rồi)."
        ]
      },
      {
        title: "III. 7 Cặp Mệnh đề Hiện tại Kinh điển (Trang 40–41)",
        points: [
          "<b>1. Song song hiện tại:</b> <code>While + S + am/is/are V-ing, S + am/is/are V-ing</code> (<i>While the manager is presenting, the staff are taking notes</i>).",
          "<b>2. Thói quen / Sự thật:</b> <code>When/If + S + V(s/es), S + V(s/es)</code> (<i>When the company launches a product, sales usually increase</i>).",
          "<b>3 & 4. Phối thì với SINCE:</b> <code>S + have/has + (been V-ing / V3) + since + S + V2/ed</code> (<i>Profits have doubled since she took over</i>).",
          "<b>5 & 6. Kết quả hiện tại:</b> <code>S + have/has + V3 / been V-ing, so + S + V(HTĐ)</code> (<i>We have updated the policy, so you need to read it carefully; They have been negotiating all week, so they are exhausted</i>).",
          "<b>7. Cấu trúc Lần đầu:</b> <code>This/It is the first/second time + S + have/has + V3/ed</code>."
        ]
      }
    ]
  },
  10: {
    badge: "CHẶNG 2 • TRANG 42–46",
    summary: "Khung thì Quá khứ gồm 4 thì: quá khứ đơn, tiếp diễn, hoàn thành và hoàn thành tiếp diễn. Trọng tâm là 6 cấu trúc phối thì trên trục thời gian quá khứ, kể cả đảo ngữ Hardly / No sooner.",
    blocks: [
      {
        title: "I. Quá khứ đơn & Quá khứ tiếp diễn",
        table: {
          headers: ["Tiêu chí", "Quá khứ đơn (Past Simple)", "Quá khứ tiếp diễn (Past Continuous)"],
          rows: [
            ["<b>Công thức</b>", "<code>S + V2/ed</code> • <code>S + didn't + V0</code> • <code>Did + S + V0?</code><br>(To be: <code>S + was/were + Adj/N</code>)", "<code>S + was/were + V-ing</code><br><code>S + was/were not + V-ing</code>"],
            ["<b>Cách dùng</b>", "• Đã chấm dứt trọn vẹn trong quá khứ (<i>launched last year</i>)<br>• Chuỗi hành động nối tiếp (<i>arrived, turned on, and checked</i>)<br>• Thói quen/Tiểu sử quá khứ (<i>Albert Einstein formulated...</i>)", "• Đang diễn ra tại <b>1 giờ cụ thể</b> quá khứ (<i>At 10 a.m. yesterday, the board was having a meeting</i>)<br>• Hành động nền đang diễn ra thì việc khác xen vào<br>• Hai hành động song song quá khứ (<i>while</i>)"],
            ["<b>Dấu hiệu</b>", "<i>yesterday, last night/week/year, ... ago, in + năm quá khứ (in 1999)</i>", "<i>at this time last night, at 8 p.m. yesterday, while, when</i>"]
          ]
        },
        points: [
          "<b>Chính tả thêm -ed:</b> Tận cùng <i>e/ee</i> thêm <i>-d</i> (<i>arrive → arrived</i>); Phụ âm + <i>y → ied</i> (<i>study → studied</i>); 1 âm tiết C-V-C gấp đôi phụ âm cuối (<i>stop → stopped, plan → planned</i>)."
        ]
      },
      {
        title: "II. Quá khứ Hoàn thành & Quá khứ Hoàn thành Tiếp diễn",
        points: [
          "<b>Past Perfect (<code>S + had + V3/ed</code>):</b> Xảy ra và hoàn tất <b>TRƯỚC</b> 1 hành động quá khứ khác (<i>The CEO <b>had reviewed</b> the contract before he <b>signed</b> it</i>); trước 1 mốc quá khứ (<i><b>By 9 p.m. last night</b>, technicians <b>had fixed</b> the server</i>); hoặc trong Câu điều kiện Loại 3.",
          "<b>Past Perfect Continuous (<code>S + had been + V-ing</code>):</b> Nhấn mạnh <b>quá trình / thời lượng (How long)</b> kéo dài liên tục trước 1 mốc/hành động quá khứ (<i>She <b>had been working</b> at the company <b>for 10 years</b> before she got promoted; They <b>had been negotiating for three hours</b> by the time the agreement was reached</i>)."
        ]
      },
      {
        title: "III. 6 Cặp Mệnh đề Phối thì Quá khứ Kinh điển (Trang 46)",
        table: {
          headers: ["Trường hợp", "Cấu trúc phối thì", "Ví dụ"],
          rows: [
            ["<b>1. Đang diễn ra → Xen vào</b>", "<code>S + was/were V-ing + when + S + V2/ed</code>", "<i>We <b>were discussing</b> the budget when the boss <b>walked</b> in.</i>"],
            ["<b>2. Song song quá khứ</b>", "<code>While + S + was/were V-ing, S + was/were V-ing</code>", "<i>While the design team <b>was creating</b> the layout, the content team <b>was writing</b> the text.</i>"],
            ["<b>3. Chuỗi nối tiếp</b>", "<code>S + V2/ed + and then + S + V2/ed</code> / <code>After + V2, V2</code>", "<i>He opened the door and then walked in.</i>"],
            ["<b>4. Trước – Sau</b>", "<code>By the time / Before + S + V2/ed, S + had + V3/ed</code>", "<i>Before we <b>launched</b> the product, we <b>had conducted</b> extensive research.</i>"],
            ["<b>5. Nhấn mạnh 'bao lâu'</b>", "<code>S + had been V-ing + for + time + before/when + V2/ed</code>", "<i>The machine <b>had been running for 5 hours</b> before it <b>broke down</b>.</i>"],
            ["<b>6. Vừa mới... thì... ngay</b><br>(Đảo ngữ 800+)", "<code>Hardly / Scarcely + had + S + V3 + when + S + V2</code><br><code>No sooner + had + S + V3 + than + S + V2</code>", "<i><b>No sooner had we arrived than</b> it started to rain.</i><br><i>He had <b>hardly finished when</b> the manager called.</i>"]
          ]
        }
      }
    ]
  },
  11: {
    badge: "CHẶNG 2 • TRANG 47–50",
    summary: "Thì Tương lai phân biệt theo mức độ chắc chắn (will / be going to / be V-ing) và theo mốc hoàn tất (by + mốc tương lai). Lưu ý quan trọng: KHÔNG dùng 'will' trong mệnh đề thời gian.",
    blocks: [
      {
        title: "I. Phân biệt bản chất: Tương lai đơn, Tương lai gần & Tương lai tiếp diễn",
        table: {
          headers: ["Thì & Công thức", "Bản chất cốt lõi", "Dấu hiệu & Ví dụ"],
          rows: [
            ["<b>Tương lai đơn</b><br><code>S + will/shall + V0</code>", "• Quyết định nảy sinh <b>ngay lúc nói</b> (<i>We are out of paper? I will order some right now</i>)<br>• Dự đoán chủ quan (<i>I believe...</i>)<br>• Đề nghị, yêu cầu, lời hứa", "<i>tomorrow, next day/week/month, someday, soon</i><br><i>I promise I <b>will submit</b> the report before 5 p.m.</i>"],
            ["<b>Tương lai gần</b><br><code>S + am/is/are + going to V0</code><br><i>(hoặc <code>be + V-ing</code> chốt 100%)</i>", "• Kế hoạch/dự định sắp xếp <b>từ trước</b><br>• Dự đoán <b>có căn cứ bằng chứng</b> ở hiện tại (<i>The sky is very black. It's going to snow</i>)", "<i>Stocks are dropping rapidly; we <b>are going to face</b> a crisis.</i><br><i>My father <b>is retiring</b> next month.</i>"],
            ["<b>Tương lai tiếp diễn</b><br><code>S + will be + V-ing</code>", "• Đang diễn ra tại <b>1 giờ cụ thể</b> trong tương lai<br>• Đang diễn ra ở tương lai thì việc khác xen vào", "<i>at this time tomorrow, at 5 p.m. tomorrow, at this moment next year</i><br><i>I<b>'ll be studying</b> when you return this evening.</i>"]
          ]
        }
      },
      {
        title: "II. Tương lai Hoàn thành & TLHT Tiếp diễn (Chi phối bởi giới từ 'BY')",
        points: [
          "<b>Tương lai hoàn thành (<code>S + will have + V3/ed</code>):</b> Nhấn mạnh hành động sẽ <b>hoàn tất (xong xuôi) TRƯỚC</b> 1 mốc hoặc hành động khác trong tương lai.<br>• Dấu hiệu: <i><b>by + mốc tương lai</b> (by tomorrow, by the end of this year), by then, by the time + mệnh đề hiện tại</i>.<br>• VD: <i><b>By the time</b> the manager arrives, the team <b>will have prepared</b> all the documents.</i>",
          "<b>Tương lai hoàn thành tiếp diễn (<code>S + will have been + V-ing</code>):</b> Nhấn mạnh quá trình kéo dài <b>bao lâu</b> tính tới mốc tương lai.<br>• Dấu hiệu: <i><b>by + mốc thời gian + for + khoảng thời gian</b></i>.<br>• VD: <i><b>By the end of this month</b>, she <b>will have been working</b> on this project <b>for six months</b>.</i>"
        ]
      },
      {
        title: "III. 7 Cấu trúc Phối thì Hiện tại – Tương lai (Trang 50)",
        points: [
          "<b>⚠️ Nguyên tắc quan trọng:</b> Trong mệnh đề thời gian bắt đầu bằng <b>When, After, Before, As soon as, Until, By the time</b> → <b>KHÔNG dùng <i>will</i></b>, bắt buộc lùi về Hiện tại đơn hoặc Hiện tại hoàn thành!",
          "<b>1. Mệnh đề thời gian cơ bản:</b> <code>When/As soon as/Until + S + V(HTĐ), S + will + V0</code> (<i>I will call you as soon as I arrive</i>).",
          "<b>2. Điều kiện loại 1:</b> <code>If + S + V(HTĐ), S + will + V0</code>.",
          "<b>3. Đang diễn ra TL → Xen vào:</b> <code>S + will be V-ing + when + S + V(HTĐ)</code>.",
          "<b>4. Hoàn tất trước hành động TL:</b> <code>By the time + S + V(HTĐ), S + will have + V3/ed</code>.",
          "<b>5. Nhấn mạnh độ dài thời gian:</b> <code>By + mốc TL, S + will have been V-ing + for + khoảng thời gian</code>.",
          "<b>6. Xong hẳn rồi mới làm tiếp:</b> <code>After/When/As soon as + S + have/has + V3/ed, S + will + V0</code> (<i>After you have finished, you will feel better</i>).",
          "<b>7. Kế hoạch chắc chắn + Mốc:</b> <code>S + am/is/are V-ing + when/after + S + V(HTĐ)</code>."
        ]
      }
    ]
  },
  12: {
    badge: "CHẶNG 2 • TRANG 51–55",
    summary: "Khi hai động từ đi liền nhau, động từ sau không chia thì mà ở một trong ba dạng: V0, V-ing hoặc To-V. Cần thuộc bảng 6 động từ đổi nghĩa tùy dạng đi kèm.",
    blocks: [
      {
        title: "I. Bản đồ 3 Dạng thức: V0 — V-ing — To-V",
        table: {
          headers: ["Dạng thức", "Cấu trúc & Nhóm từ bắt buộc nhớ", "Ví dụ minh họa"],
          rows: [
            ["<b>1. V0</b><br>(Bare Infinitive)", "• Sau <b>Modal Verbs</b> (<i>can, must, should, might...</i>)<br>• Khuyên/Ưu tiên: <b>had better + V0</b>; <b>would rather + V0</b><br>• Sai khiến: <b>make / let / have + O + V0</b><br>• Giác quan: <b>see / hear / feel / notice / watch + O + V0</b><br>• Đặc biệt: <b>help + (O) + V0 / to V</b>", "<i>You'd better <b>leave</b> now.</i><br><i>The manager made him <b>redo</b> it.</i><br><i>I saw him <b>leave</b> the building.</i><br><i>She helped me <b>(to) fix</b> it.</i>"],
            ["<b>2. V-ing</b><br>(Gerund)", "• Chủ ngữ (V chia ít) & Bổ ngữ sau <i>be</i><br>• Sau mọi Giới từ + <b>cụm <i>to</i> là giới từ:</b> <i>look forward to, be used to, object to, be committed to + V-ing</i><br>• <b>Động từ + V-ing:</b> <i>avoid, mind, enjoy, admit, consider, deny, finish, keep, postpone, practise, quit, suggest, risk, miss, dislike/can't stand, recommend</i><br>• <b>Cụm cố định + V-ing:</b> <i>It's no use/no good, (not) worth, have difficulty/trouble, spend/waste (time/money), be busy, do/would you mind, what/how about, go + V-ing</i>", "<i><b>Swimming</b> helps me relax.</i><br><i>I look forward to <b>meeting</b> you.</i><br><i>He admitted <b>taking</b> the money.</i>"],
            ["<b>3. To-V</b><br>(To-Infinitive)", "• <b>V + to V:</b> <i>agree, decide, plan, hope, manage, refuse, fail, seem, tend, promise, offer, expect, want, learn</i><br>• <b>V + O + to V:</b> <i>advise, allow, ask, encourage, force, invite, order, permit, persuade, remind, request, teach, warn, want</i><br>• <b>Sau Wh-</b> (<i>how/what/when/where/which + to V</i>)<br>• <b>Cấu trúc khác:</b> mục đích (<i>in order to/so as to</i>), <i>It + be + Adj + to V</i>, <i>too... to V</i>, <i>enough... to V</i><br>• Dạng nâng cao: <i>to be V3/ed</i> (bị động), <i>to have V3/ed</i> (hoàn thành)", "<i>They decided <b>to cancel</b> the meeting.</i><br><i>They encouraged us <b>to apply</b>.</i><br><i>She showed me <b>how to use</b> it.</i><br><i>He is strong enough <b>to lift</b> this box.</i>"]
          ]
        }
      },
      {
        title: "II. Bảng 6 Động từ đi cả V-ING và TO-V nhưng THAY ĐỔI Ý NGHĨA (Trang 55)",
        table: {
          headers: ["Động từ", "Đi kèm V-ING (Gerund)", "Đi kèm TO-V (Infinitive)"],
          rows: [
            ["<b>Stop</b>", "Dừng hẳn việc đang làm (<i>He stopped <b>smoking</b></i> — bỏ thuốc)", "Dừng lại ĐỂ làm việc khác (<i>He stopped <b>to smoke</b></i> — dừng xe để hút)"],
            ["<b>Remember / Forget / Regret</b>", "Nhớ/Quên/Tiếc việc <b>đã xảy ra</b> ở quá khứ (<i>remember <b>meeting</b> you before</i>)", "Nhớ/Quên/Tiếc việc <b>sẽ phải làm</b> ở tương lai (<i>Remember <b>to lock</b> the door!</i>)"],
            ["<b>Try</b>", "Thử nghiệm cách mới xem kết quả ra sao (<i>Try <b>calling</b> his home number</i>)", "Cố gắng nỗ lực làm việc khó (<i>He tried <b>to lift</b> the heavy box</i>)"],
            ["<b>Mean</b>", "Đồng nghĩa với việc (<i>This means <b>working</b> overtime</i>)", "Có ý định làm gì (<i>I didn't mean <b>to hurt</b> you</i>)"],
            ["<b>Need</b>", "Nghĩa <b>BỊ ĐỘNG</b> = <i>need to be V3</i> (<i>The house needs <b>painting</b></i>)", "Nghĩa <b>CHỦ ĐỘNG</b> (<i>I need <b>to paint</b> the house</i>)"],
            ["<b>Go on</b>", "Tiếp tục việc đang làm dang dở (<i>He went on <b>working</b></i>)", "Chuyển sang giai đoạn/việc mới (<i>went on <b>to read</b> chapter 2</i>)"]
          ]
        }
      }
    ]
  },
  13: {
    badge: "CHẶNG 2 • TRANG 56–60",
    summary: "Câu bị động nhấn mạnh hành động hoặc đối tượng chịu tác động. Chỉ ngoại động từ mới chuyển được sang bị động; quy tắc cốt lõi: 'be' mang thì, động từ chính giữ dạng V3/ed.",
    blocks: [
      {
        title: "I. Nguyên tắc chuyển đổi & Bảng Bị động 12 Thì + Modal / V phụ",
        points: [
          "<b>Công thức cốt lõi:</b> <code>S1 + V + O1</code> → <code>S2 (O1) + Be (chia theo Thì) + V3/ed (+ by O2)</code>. Có thể lược bỏ <i>by people / by someone</i>.",
          "<b>Các thì bị động trọng tâm TOEIC:</b><br>• Hiện tại đơn: <code>am/is/are + V3/ed</code> • Hiện tại tiếp diễn: <code>am/is/are + being + V3/ed</code><br>• Hiện tại hoàn thành: <code>have/has + been + V3/ed</code> • Quá khứ đơn: <code>was/were + V3/ed</code><br>• Quá khứ tiếp diễn: <code>was/were + being + V3/ed</code> • Quá khứ hoàn thành: <code>had + been + V3/ed</code><br>• Tương lai đơn: <code>will + be + V3/ed</code> • Tương lai hoàn thành: <code>will have + been + V3/ed</code><br><i>(Các thì Hoàn thành tiếp diễn & Tương lai tiếp diễn rất ít dùng thể bị động).</i>",
          "<b>Bị động Modal Verbs & Dạng V phụ:</b><br>• <b>Modal / Semi-modals:</b> <code>can/must/should/have to/be going to + be + V3/ed</code> (Dự đoán quá khứ: <code>should have been delivered yesterday</code>).<br>• <b>To-V bị động:</b> <code>to be + V3/ed</code> (<i>needs to be inspected</i>) • <b>V-ing bị động:</b> <code>being + V3/ed</code> (<i>afraid of being misunderstood</i>)."
        ]
      },
      {
        title: "II. 5 Cấu trúc Bị động Đặc biệt thường gặp (Trang 59–60)",
        table: {
          headers: ["Cấu trúc đặc biệt", "Công thức & Quy tắc", "Ví dụ"],
          rows: [
            ["<b>1. Hai Tân ngữ</b><br>(<i>give, send, award, lend, offer, buy, show</i>)", "• Cách 1 (Ưu tiên đưa Người lên): <code>IO + be V3 + DO</code><br>• Cách 2 (Đưa Vật lên + <i>to/for</i>): <code>DO + be V3 + to/for + IO</code>", "<i><b>I was given</b> a bonus by the manager.</i><br><i><b>A bonus was given to me</b> by the manager.</i>"],
            ["<b>2. Động từ Tường thuật</b><br>(<i>say, believe, think, expect, report, consider, know</i>)", "• Cách 1: <code>It + be + V3/ed + that + MĐ</code><br>• Cách 2 (cùng thì): <code>S + be + V3/ed + to V0</code><br>• Cách 2 (trước thì): <code>S + be + V3/ed + to have V3/ed</code>", "<i><b>It is said that</b> he is very rich.</i><br><i>He <b>is said to be</b> very rich.</i><br><i>He <b>is said to have been</b> very rich.</i>"],
            ["<b>3. Bị động Cầu khiến</b><br>(Nhờ/thuê người làm)", "<code>S + have / get + Vật + V3/ed (+ by...)</code>", "<i>I <b>had my car repaired</b> yesterday.</i><br><i>The CEO <b>got the contract signed</b>.</i>"],
            ["<b>4. Bị động không dùng 'by'</b>", "• <b>in:</b> <i>interested, involved</i> • <b>with:</b> <i>filled, crowded, satisfied, bored, pleased</i><br>• <b>of:</b> <i>composed, made, tired</i> • <b>at:</b> <i>surprised, disappointed, frightened</i><br>• <b>to:</b> <i>dedicated, married</i>", "<i>be <b>composed of</b>, be <b>satisfied with</b>, be <b>dedicated to</b></i>"],
            ["<b>5. Hình thái Chủ động – Nghĩa Bị động</b>", "<code>S (Vật) + need / want / require / deserve + V-ing</code> (= <i>to be V3/ed</i>)", "<i>The old closet <b>needs painting</b></i> (= <i>needs to be painted</i>)."]
          ]
        }
      }
    ]
  },
  14: {
    badge: "CHẶNG 2 • TRANG 61–64",
    summary: "Câu hỏi gồm 4 nhóm: Yes/No, Wh- (phân biệt hỏi chủ ngữ và hỏi tân ngữ), câu hỏi lồng (Embedded Questions — hay gặp bẫy đảo ngữ ở Part 5) và câu hỏi đuôi (Tag Questions).",
    blocks: [
      {
        title: "I. Bản đồ 4 Nhóm Câu hỏi trong Tiếng Anh",
        table: {
          headers: ["Loại câu hỏi", "Công thức & Nguyên tắc cốt lõi", "Ví dụ"],
          rows: [
            ["<b>1. Yes / No Questions</b>", "<code>Trợ V / Modal + S + V?</code><br>Trả lời ngắn: <i>Yes, S + trợ V / No, S + trợ V + not</i> (hoặc trả lời gián tiếp thẳng vào vấn đề).", "<i>Will the committee decide today? → No, it won't.</i><br><i>Isn't Lan going today? → Yes, she is.</i>"],
            ["<b>2. Wh-Questions</b><br>(3 tiểu nhóm)", "• <b>Hỏi Chủ ngữ (KHÔNG mượn trợ V):</b> <code>Who / What + V?</code><br>• <b>Hỏi Tân ngữ:</b> <code>Whom / What + trợ V + S + V?</code><br>• <b>Hỏi Bổ ngữ/Trạng ngữ:</b> <code>When/Where/Why/How + trợ V + S + V?</code>", "<i><b>Who opened</b> the door? / <b>What happened</b>?</i><br><i><b>Whom does</b> Ana know from the UK?</i><br><i><b>How did</b> Maria get to school?</i>"],
            ["<b>3. Câu hỏi Lồng ghép</b><br>(Embedded Questions)", "<code>Câu chính + Wh-word + S + V</code><br>⚠️ <b>KHÔNG đảo trợ động từ</b> ở mệnh đề phụ! Mở rộng: <i>how often, how far, what time, whose + N</i>.", "✅ <i>Do you know <b>where he went</b>?</i><br>❌ <s>Do you know where did he go?</s><br>✅ <i>Could you tell me <b>what time it is</b>?</i>"],
            ["<b>4. Câu hỏi Đuôi</b><br>(Tag Questions)", "<code>MĐ chính (+), trợ V (-) + Đại từ?</code> (và ngược lại)<br>Chủ ngữ đuôi quy về Đại từ nhân xưng (hoặc <i>there</i>); trợ V khớp Thì mệnh đề chính.", "<i>He should stay in bed, <b>shouldn't he</b>?</i><br><i>You won't be leaving, <b>will you</b>?</i><br><i>There are 28 days in Feb, <b>aren't there</b>?</i>"]
          ]
        }
      }
    ]
  },
  15: {
    badge: "CHẶNG 2 • TRANG 65–68",
    summary: "Câu điều kiện có hai mệnh đề (If-clause và mệnh đề chính); If-clause đứng đầu thì có dấu phẩy, đứng sau thì bỏ. Ngoài 3 loại cơ bản, TOEIC thường hỏi câu điều kiện hỗn hợp (3–2 và 2–3), đảo ngữ bỏ IF và Unless.",
    blocks: [
      {
        title: "I. 3 Loại Cơ bản & 2 Dạng Hỗn hợp (Mixed Conditionals)",
        table: {
          headers: ["Loại", "Bản chất", "Công thức chuẩn", "Ví dụ"],
          rows: [
            ["<b>Loại 1</b><br>(Có thật HT/TL)", "Khả thi ở hiện tại/tương lai", "<code>If + S + V(HTĐ), S + will/can/may/should + V0</code> (hoặc <code>V0</code> mệnh lệnh)", "<i>If you see Mr. Nam, <b>tell</b> him to call me.</i>"],
            ["<b>Loại 2</b><br>(Trái Hiện tại)", "Tưởng tượng trái thực tế hiện tại (ưu tiên <b>were</b> cho mọi ngôi)", "<code>If + S + V2/ed (were), S + would/could/might + V0</code>", "<i>If she <b>were</b> taller, she <b>would be</b> a model.</i>"],
            ["<b>Loại 3</b><br>(Trái Quá khứ)", "Tiếc nuối/trách móc quá khứ", "<code>If + S + had + V3/ed, S + would/could/might + have + V3/ed</code>", "<i>If he <b>had left</b> earlier, he <b>would have caught</b> the bus.</i>"],
            ["<b>Hỗn hợp 3–2</b><br>(QK → Hiện tại)", "Giả định quá khứ dẫn tới kết quả hiện tại", "<code>If + S + had + V3/ed, S + would/could + V0 (now)</code>", "<i>If I <b>had learned</b> English earlier, I <b>would have</b> a better job <b>now</b>.</i>"],
            ["<b>Hỗn hợp 2–3</b><br>(Bản chất HT → QK)", "Bản chất trái hiện tại ảnh hưởng kết quả quá khứ", "<code>If + S + V2/ed (were), S + would/could + have + V3/ed</code>", "<i>If he <b>were</b> more careful, he <b>wouldn't have lost</b> his phone yesterday.</i>"]
          ]
        }
      },
      {
        title: "II. Đảo ngữ Câu Điều kiện (Bỏ IF) & Thay thế bằng UNLESS",
        table: {
          headers: ["Loại", "Công thức Đảo ngữ (Inversion)", "Ví dụ"],
          rows: [
            ["<b>Loại 1</b>", "<code>Should + S + V0, S + will + V0 / V0</code>", "<i><b>Should you need</b> help, call me.</i>"],
            ["<b>Loại 2</b>", "<code>Were + S + to V0 / (Adj/N), S + would + V0</code>", "<i><b>Were I to have</b> more time, I would learn French.</i>"],
            ["<b>Loại 3</b>", "<code>Had + S + V3/ed, S + would have + V3/ed</code>", "<i><b>Had they known</b> the truth, they would have changed the plan.</i>"]
          ]
        },
        points: [
          "<b>Quy tắc UNLESS (= Trừ phi / Nếu không):</b> <code>Unless + Mệnh đề Khẳng định = If + Mệnh đề Phủ định</code>. Vì <i>Unless</i> đã mang nghĩa phủ định nên <b>CẤM dùng 'not'</b> ngay sau <i>Unless</i>!<br>→ VD: <i>If you don't hurry, you will be late.</i> = <i><b>Unless you hurry</b>, you will be late.</i>"
        ]
      }
    ]
  },
  16: {
    badge: "CHẶNG 2 • TRANG 69–74",
    summary: "Câu so sánh đi từ 3 cấp độ cơ bản (bằng – hơn/kém – nhất) đến các cấu trúc nâng cao ở mức 700–900+: so sánh với danh từ, từ nhấn mạnh mức độ, so sánh bội số, so sánh kép và so sánh tăng tiến.",
    blocks: [
      {
        title: "I. So sánh Bằng, Không bằng, 'The same... as' & 'Different from'",
        points: [
          "<b>Khẳng định & Phủ định:</b> <code>as + Adj/Adv + as</code> • <code>not as/so + Adj/Adv + as</code> (<i>This dress is not as expensive as that one</i>).",
          "<b>Biến thể Danh từ:</b> <code>the same + (Noun) + as</code> (<i>My house is <b>the same height as</b> his</i>) • <b>Tương phản:</b> <code>different from</code> (<i>My management style is <b>different from</b> hers</i>).",
          "<b>Bảng 6 cặp đổi Adj ↔ Noun:</b> <i>high/tall ↔ <b>height</b></i> • <i>long ↔ <b>length</b></i> • <i>wide ↔ <b>width</b></i> • <i>deep ↔ <b>depth</b></i> • <i>heavy ↔ <b>weight</b></i> • <i>big/small ↔ <b>size</b></i>."
        ]
      },
      {
        title: "II. So sánh Hơn/Kém, So sánh Nhất & Bảng Bất quy tắc",
        table: {
          headers: ["Cấp độ", "Công thức & Mở rộng", "Lưu ý & Từ bổ trợ"],
          rows: [
            ["<b>So sánh Hơn / Kém</b>", "• Ngắn (1 âm tiết): <code>Adj/Adv-er + than</code><br>• Dài (≥ 2 âm tiết & trạng từ <i>-ly</i>): <code>more/less + Adj/Adv + than</code><br>• Với Danh từ: <code>more + N</code> • <code>fewer + N đếm được nhiều</code> • <code>less + N không đếm được</code>", "• <b>Chênh lệch lớn:</b> <i>much, far, a lot, even, still</i> + SS hơn<br>• <b>Chênh lệch nhỏ:</b> <i>a bit, a little, slightly</i> + SS hơn<br>(<i>much faster / far more expensive / a little cheaper</i>)"],
            ["<b>So sánh Nhất</b><br>(≥ 3 đối tượng)", "• Ngắn: <code>the + Adj/Adv-est + in/of</code><br>• Dài: <code>the most / the least + Adj/Adv + in/of</code><br>• <code>one of the + SS nhất + N số nhiều + V SỐ ÍT</code><br>• Kết hợp HTHT: <i>the most boring book I have ever read</i>", "• <b>in</b> + N số ít chỉ phạm vi/tổ chức (<i>in the class/world/company</i>)<br>• <b>of</b> + khoảng thời gian / nhóm N số nhiều (<i>of all candidates, of the year</i>)"],
            ["<b>Bất quy tắc</b>", "<i>good/well → <b>better → the best</b></i> • <i>bad/badly → <b>worse → the worst</b></i><br><i>many/much → <b>more → the most</b></i> • <i>little → <b>less → the least</b></i>", "• <i>far → <b>farther/the farthest</b></i> (khoảng cách địa lý)<br>• <i>far → <b>further/the furthest</b></i> (sâu xa hơn, thông tin/mức độ)"]
          ]
        }
      },
      {
        title: "III. 3 Dạng So sánh Đặc biệt & Nâng cao (Trang 74)",
        points: [
          "<b>1. So sánh Bội số (Multipliers):</b> <code>once / twice / three times / half + as + Adj/Adv + as</code> (<i>twice as big as</i>) hoặc <code>multiplier + as many/much + N + as</code> (<i>three times as many applications as last year</i>).",
          "<b>2. So sánh Kép ('Càng... càng...'):</b> <code>The + SS hơn + S + V, the + SS hơn + S + V</code> (<i>The sooner you finish the report, the earlier you can leave; The more you practice, the better you become</i>).",
          "<b>3. So sánh Tăng tiến ('Càng ngày càng...'):</b> <code>Adj/Adv-er and Adj/Adv-er</code> (<i>colder and colder</i>) • <code>more and more + Adj/Adv</code> (<i>more and more intense</i>)."
        ]
      }
    ]
  },
  17: {
    badge: "CHẶNG 3 • TRANG 75–80",
    summary: "Giới từ nối các thành phần trong một mệnh đề, còn liên từ nối các mệnh đề thành câu ghép, câu phức. Cần nắm FANBOYS, 5 cặp liên từ tương quan, 5 nhóm liên từ phụ thuộc, trạng từ liên kết và cách phân biệt liên từ với giới từ.",
    blocks: [
      {
        title: "I. Liên từ Kết hợp (FANBOYS) & 5 Cặp Liên từ Tương quan",
        points: [
          "<b>1. FANBOYS (Nối thành phần ngang hàng):</b> <b>F</b>or (vì) • <b>A</b>nd (và) • <b>N</b>or (cũng không — đảo ngữ: <i>nor did he send an email</i>) • <b>B</b>ut (nhưng) • <b>O</b>r (hoặc) • <b>Y</b>et (tuy nhiên = but) • <b>S</b>o (vì vậy).",
          "<b>2. Liên từ Tương quan & Quy tắc chia Động từ:</b><br>• <code>Both A and B</code> → <b>Luôn chia Số nhiều</b>.<br>• <code>Either A or B</code> / <code>Neither A nor B</code> / <code>Not only A but also B</code> → <b>Chia theo chủ ngữ B</b> (<i>Neither the employees nor the boss <b>is</b> happy</i>).<br>• <code>Whether A or B</code> (<i>decide whether to invest or to save</i>)."
        ]
      },
      {
        title: "II. Hệ thống 5 Nhóm Liên từ Phụ thuộc (+ S+V) & Trạng từ Liên kết (. Adv,)",
        table: {
          headers: ["Nhóm nghĩa", "Liên từ phụ thuộc (Nối 2 MĐ trong 1 câu)", "Trạng từ liên kết (Nối 2 câu độc lập: . Adv,)"],
          rows: [
            ["<b>A. Nguyên nhân – Kết quả</b>", "<i>because, since, as, now that, seeing that, inasmuch as</i>", "<i>therefore, consequently, as a result, hence, thus, accordingly</i>"],
            ["<b>B. Nhượng bộ – Tương phản</b>", "<i>although, even though, though, while, whereas</i>", "<i>however, nevertheless, nonetheless, on the other hand, on the contrary</i>"],
            ["<b>C. Điều kiện</b>", "<i>if, unless, provided/providing that, as/so long as, in case, assuming that</i>", "<i>otherwise</i> (= nếu không thì: <i>Pay now. Otherwise, your account will be locked</i>)"],
            ["<b>D. Thời gian – Trình tự</b>", "<i>when, while, before, after, until/till, as soon as, once, by the time</i>", "<i>meanwhile, afterward(s), then</i>"],
            ["<b>E. Bổ sung & Mục đích</b>", "Mục đích: <i>so that, in order that</i>", "Bổ sung: <i>moreover, furthermore, in addition, besides, additionally</i>"]
          ]
        }
      },
      {
        title: "III. Ranh giới & 5 Từ mang 'Hai thân phận' (Trang 79–80)",
        points: [
          "<b>Liên từ (+ S + V) vs. Giới từ (+ Cụm N / V-ing):</b><br>• Bởi vì: <i>Because / Since / As + S+V</i> >< <i><b>Because of / Due to / Owing to / On account of</b> + Cụm N</i>.<br>• Mặc dù: <i>Although / Even though + S+V</i> >< <i><b>Despite / In spite of</b> + Cụm N</i>.<br>• Trong khi: <i>While + S+V</i> >< <i><b>During</b> + Cụm N</i>.",
          "<b>5 Từ vừa là Liên từ (+ S+V) vừa là Giới từ (+ N/V-ing):</b> <b>Before, After, Until/Till, Since, As</b>.<br>• Đặc biệt lưu ý từ <b>AS:</b> Khi là Giới từ (+ N) chỉ có 1 nghĩa <b>'Với tư cách là / bằng nghề'</b> (<i>He works as a manager</i>); khi là Liên từ (+ S+V) dịch là <i>Khi / Bởi vì / Như là</i>."
        ]
      }
    ]
  },
  18: {
    badge: "CHẶNG 3 • TRANG 81–84",
    summary: "Mệnh đề quan hệ là một 'mệnh đề tính từ' đứng sau danh từ để giải thích cho danh từ đó. Bài gồm 5 đại từ, 3 trạng từ quan hệ, 5 hình thức rút gọn và kỹ thuật Linear Thinking 4 bước để không nhầm V rút gọn với V chính.",
    blocks: [
      {
        title: "I. Hệ thống Đại từ & Trạng từ Quan hệ + Quy tắc mở rộng",
        table: {
          headers: ["Từ quan hệ", "Chức năng & Tương đương", "Ví dụ"],
          rows: [
            ["<b>WHO / WHOM</b>", "• <b>WHO:</b> Chỉ người (S hoặc O)<br>• <b>WHOM:</b> Chỉ người (chỉ làm O)", "<i>The man <b>who</b> is standing over there...</i><br><i>The woman <b>whom</b> you talked to yesterday...</i>"],
            ["<b>WHICH / THAT</b>", "• <b>WHICH:</b> Chỉ vật (hoặc thay cả mệnh đề trước sau dấu phẩy)<br>• <b>THAT:</b> Người & Vật (<b>⚠️ CẤM dùng sau dấu phẩy!</b>)", "<i>She can't come, <b>which</b> makes me sad.</i><br><i>The woman <b>that</b> lived here before us...</i>"],
            ["<b>WHOSE + N</b>", "Chỉ sở hữu — bắt buộc có Danh từ ngay sau", "<i>The boy <b>whose bicycle</b> you borrowed is Tom.</i>"],
            ["<b>WHEN / WHERE / WHY</b>", "• <b>WHEN</b> = on/in/at + which (Thời gian)<br>• <b>WHERE</b> = on/in/at/to + which (Nơi chốn)<br>• <b>WHY</b> = for which (Lý do sau <i>the reason</i>)", "<i>the day <b>when</b> (on which) people hold a meeting</i><br><i>the country <b>where</b> (in which) I was born</i><br><i>the reason <b>why</b> (for which) you are sad</i>"]
          ]
        },
        points: [
          "<b>Quy tắc mở rộng:</b> (1) Từ chỉ số lượng đứng trước <i>whom/which</i>: <i>He has two cars, <b>both of which</b> are expensive</i> • (2) Sau đại từ bất định (<i>someone, anything, nothing...</i>) ưu tiên dùng <b>that</b>."
        ]
      },
      {
        title: "II. 5 Hình thức Giản lược Mệnh đề Quan hệ (Trang 83)",
        points: [
          "<b>1. Rút gọn Chủ động → V-ing:</b> <i>the famous man <s>who visited</s> → <b>visiting</b> him.</i>",
          "<b>2. Rút gọn Bị động → V3/ed:</b> <i>The book <s>which is</s> <b>written</b> by Mr. A is interesting.</i>",
          "<b>3. Rút gọn sau <i>the first, last, only, second...</i> → To-V:</b> <i>He is the only man <b>to solve</b> this problem.</i>",
          "<b>4. Rút gọn thành Cụm Giới từ:</b> <i>The beaker <s>that is</s> <b>on the counter</b> contains a solution.</i>",
          "<b>5. Rút gọn thành Cụm Tính từ:</b> <i>The woman, <s>who is very</s> <b>clever and beautiful</b>, is my aunt.</i>"
        ]
      },
      {
        title: "III. Ứng dụng Linear Thinking 4 bước tránh bẫy V rút gọn (Trang 84)",
        points: [
          "<b>Câu mẫu:</b> <i>\"The financial report _______ by the accounting department yesterday reveals a significant drop in revenue.\"</i> (A. prepare / B. preparing / C. <b>prepared</b> / D. prepares).",
          "• <b>Bước 1 (Tìm mỏ neo V chính):</b> Chủ ngữ <i>The financial report</i> đã có V chính là <b>reveals</b> → khoảng trống KHÔNG chia thì (loại A, D).<br>• <b>Bước 2 (Xét Chủ động/Bị động):</b> Báo cáo tài chính ĐƯỢC chuẩn bị (<i>by the accounting department</i>) → chọn rút gọn bị động <b>(C) prepared</b> (= <i>which was prepared</i>)!"
        ]
      }
    ]
  },
  19: {
    badge: "CHẶNG 3 • TRANG 85–87",
    summary: "Mệnh đề danh ngữ (Noun Clause) là cách 'đóng gói' một câu hoàn chỉnh bằng từ nối để nó hoạt động như một cụm danh từ ở 4 vị trí. Đây cũng là nền tảng của câu tường thuật và câu hỏi lồng.",
    blocks: [
      {
        title: "I. 3 Nhóm Từ nối & 4 Vị trí cốt lõi của Mệnh đề Danh ngữ",
        table: {
          headers: ["Từ nối", "Bản chất thông tin đóng gói", "Ví dụ"],
          rows: [
            ["<b>THAT</b>", "Sự thật hiển nhiên, thông báo, nhận định chắc chắn", "<i>The manager confirmed <b>that</b> the project was successful.</i>"],
            ["<b>Nhóm WH-</b>", "Thông tin còn bỏ ngỏ, nghi vấn hoặc giải thích", "<i>Nobody knows <b>how</b> the system was hacked.</i>"],
            ["<b>WHETHER / IF</b>", "Sự lựa chọn hoặc lưỡng lự giữa các khả năng", "<i>We must decide <b>whether</b> we should invest in this software.</i>"]
          ]
        },
        points: [
          "<b>4 Vị trí cốt lõi:</b><br>1. <b>Chủ ngữ (luôn chia V SỐ ÍT):</b> <i><b>What he said</b> makes me angry.</i><br>2. <b>Tân ngữ cho Động từ:</b> <i>I didn't know <b>where the meeting was held</b>.</i><br>3. <b>Tân ngữ cho Giới từ:</b> <i>We are talking about <b>how we can increase sales</b>.</i><br>4. <b>Bổ ngữ sau To be:</b> <i>The problem is <b>that we don't have enough budget</b>.</i>"
        ]
      },
      {
        title: "II. Nguyên tắc Lùi thì Câu Tường thuật & Câu hỏi Lồng ghép",
        table: {
          headers: ["Thì gốc", "Động từ lùi thì (khi V dẫn ở Quá khứ)", "Ví dụ chuẩn sách"],
          rows: [
            ["Hiện tại đơn", "→ <b>Quá khứ đơn (V2/ed)</b>", "<i>The CEO announced that profits <b>increased</b>.</i>"],
            ["Hiện tại tiếp diễn", "→ <b>Quá khứ tiếp diễn (was/were V-ing)</b>", "<i>She told me that the team <b>was working</b>.</i>"],
            ["Quá khứ đơn / HTHT", "→ <b>Quá khứ hoàn thành (had V3/ed)</b>", "<i>They reported that the shipment <b>had arrived</b>.</i>"],
            ["Tương lai đơn / Modal", "→ <b>would / could / might + V0</b>", "<i>He stated that the policy <b>would start</b>; said he <b>could fix</b> the server.</i>"]
          ]
        },
        points: [
          "<b>2 Trường hợp KHÔNG ĐƯỢC lùi thì:</b> (1) Động từ dẫn chia ở Hiện tại (<i>The memo <b>says</b> that the meeting <b>will start</b> at 9 AM</i>) • (2) Chân lý luôn đúng (<i>proved that water <b>boils</b> at 100°C</i>).",
          "<b>Câu hỏi lồng ghép:</b> Mệnh đề phụ sau Wh- bắt buộc giữ trật tự xuôi <code>S + V</code> (✅ <i>Do you know <b>where he went</b>?</i> / ❌ <s>where did he go</s>)."
        ]
      }
    ]
  },
  20: {
    badge: "CHẶNG 3 • TRANG 88–90",
    summary: "Câu giả định (Subjunctive) và đảo ngữ (Inversion) là hai điểm ngữ pháp nâng cao, phá quy tắc chia thì và trật tự từ thông thường; xuất hiện nhiều ở mức 800–990 và trong thư tín thương mại.",
    blocks: [
      {
        title: "I. Câu Giả định (The Subjunctive) & Bẫy Thể Bị động 'be + V3/ed'",
        table: {
          headers: ["Nhóm dấu hiệu kích hoạt", "Từ vựng bắt buộc nhớ", "Ví dụ"],
          rows: [
            ["<b>Động từ yêu cầu, đề xuất</b>", "<i>suggest, recommend, require, request, mandate, ask, advise, insist</i>", "<i>The manager <b>requested that</b> Ms. Lan <b>submit</b> the report today.</i>"],
            ["<b>Tính từ cấp bách, quan trọng</b>", "<i>imperative, essential, important, necessary, crucial, vital</i>", "<i>It is <b>vital that</b> the machine <b>be inspected</b> regularly.</i>"]
          ]
        },
        points: [
          "<b>Công thức bất biến:</b> <code>S1 + V (suggest/recommend...) / It is + Adj (essential...) + THAT + S2 + V0</code> (bất chấp S2 là số ít hay số nhiều!).",
          "<b>⚠️ Trường hợp đặc biệt — Thể Bị động trong Câu Giả định (Trang 90):</b> Động từ 'to be' KHÔNG chia <i>is/are/was/were</i> mà bắt buộc giữ nguyên thể <b><code>be + V3/ed</code></b>!<br>• ❌ <s>The board mandated that safety protocols are strictly followed.</s><br>• ✅ <i>The board mandated that safety protocols <b>be strictly followed</b>.</i>"
        ]
      },
      {
        title: "II. Đảo ngữ Phủ định (Negative) & Đảo ngữ Vị trí (Locative Inversion)",
        table: {
          headers: ["Loại Đảo ngữ", "Công thức chuẩn", "Ví dụ"],
          rows: [
            ["<b>Not only</b> (Không những)", "<code>Not only + Trợ V + S + V, but ... also</code>", "<i><b>Not only did they finish</b> the project, but they also saved money.</i>"],
            ["<b>Hardly / Scarcely</b>", "<code>Hardly / Scarcely + had + S + V3 + when + V2</code>", "<i><b>Hardly had I arrived</b> at the office when the phone rang.</i>"],
            ["<b>Never / Seldom / Little</b>", "<code>Never / Seldom / Little + Trợ V + S + V</code>", "<i><b>Little did we know</b> about the upcoming merger.</i>"],
            ["<b>Attached / Enclosed / Included</b><br>(Đảo ngữ Vị trí thư từ)", "<code>V3/ed (chỉ sự đính kèm) + is/are + S thật</code><br><i>(Chia is/are theo Danh từ đứng SAU!)</i>", "<i><b>Attached is</b> the revised contract.</i><br><i><b>Enclosed are</b> the documents you requested.</i><br><i><b>Included</b> in the package <b>is</b> a user manual.</i>"]
          ]
        }
      }
    ]
  },
  21: {
    badge: "CHẶNG 4 • TRANG 91–93 (KỸ NĂNG NGHE)",
    summary: "ETS thường đặt phương án gây nhiễu dựa vào thói quen nghe từng từ riêng lẻ. Cách xử lý: chủ động loại phương án sai cấu trúc/chủ thể/thì, áp dụng quy trình 3 bước ở Part 1 và bắt 3 từ khóa trong 1,5 giây đầu của Part 2.",
    blocks: [
      {
        title: "I. Chiến thuật xử lý PART 1 (Photographs — 6 bức tranh)",
        points: [
          "<b>1. Phân loại tranh & Từ vựng trọng tâm:</b><br>• <b>Tranh tả người:</b> Tập trung <code>V-ing</code>, hướng nhìn và tư thế: <i>holding/grasping</i> (cầm nắm), <i>reaching for</i> (vươn tay), <i>examining/inspecting</i> (kiểm tra), <i>carrying/pushing</i> (mang/đẩy).<br>• <b>Tranh tả vật/phong cảnh:</b> Tập trung <code>Be + V3/ed</code> & giới từ vị trí (trạng thái tĩnh): <i>have been arranged</i> (được sắp xếp), <i>stacked up / scattered</i> (chất đống / vương vãi), <i>leaning against</i> (dựa vào).",
          "<b>2. Quy trình 3 bước:</b> (1) Phân tích bối cảnh (văn phòng, công trường, đường phố) → (2) Dự đoán sẵn 2 danh từ chính & 2 động từ trước khi băng chạy → (3) Nghe trọn cả 4 phương án và chủ động loại trừ.",
          "<b>3. Bốn bẫy đặc trưng & ⚠️ Quy tắc từ 'BEING':</b> Sai động từ • Sai chủ thể (đảo ngược S và O) • Sai trạng thái (<i>putting on</i> [đang mặc vào] vs. <i>wearing</i> [đang mặc sẵn]) • <b>Quy tắc 'BEING':</b> <code>is/are being + V3/ed</code> mô tả hành động đang có người thực hiện → nếu tranh <b>vắng bóng người</b> thì các phương án chứa <b>being</b> phần lớn là SAI (ngoại lệ cực hiếm: <i>A shadow is being cast</i>)."
        ]
      },
      {
        title: "II. Chiến thuật xử lý PART 2 (Question & Response — 25 câu)",
        points: [
          "<b>1. Bắt 3 từ khóa trong 1.5 giây đầu:</b> (1) Từ để hỏi (<i>Who, Where, When, Why, How, What</i> hoặc Trợ V <i>Do, Is, Will, Have</i>) • (2) Trợ V chỉ Thì (<i>Will, Did, Have</i>) • (3) Động từ chính.",
          "<b>2. Bốn nhóm câu hỏi:</b><br>• <b>Wh-Questions:</b> Loại ngay đáp án bắt đầu bằng <i>Yes, No, Sure, Of course, Definitely</i>.<br>• <b>Yes/No & Tag Questions:</b> Đề hiện đại chuộng <b>phản hồi gián tiếp</b> hơn Yes/No trực diện.<br>• <b>Alternative (A or B):</b> Loại Yes/No; đáp án chọn 1 trong 2 hoặc linh hoạt (<i>Either is fine, Neither, Whichever you prefer</i>).<br>• <b>Statement (Trần thuật):</b> Đáp án đưa ra giải pháp, đồng tình/phản đối hoặc lý do.",
          "<b>3. Ba bẫy đặc trưng:</b> Bẫy đồng âm/gần âm (<i>work–walk, copy–coffee, mail–male</i>) • Bẫy lặp từ nguyên văn • Bẫy sai Thì và Đại từ (hỏi nam nhưng trả lời <i>she</i>)."
        ]
      }
    ]
  },
  22: {
    badge: "CHẶNG 4 • TRANG 94–96 (KỸ NĂNG NGHE)",
    summary: "Part 3 (hội thoại 2–3 người) và Part 4 (bài nói một người) đòi hỏi đọc lướt nhanh, nghe theo trình tự thời gian và nhận ra 4 dạng paraphrase, cùng 2 dạng câu hỏi nâng cao (ngụ ý và biểu đồ).",
    blocks: [
      {
        title: "I. Quy trình xử lý 3 Bước (Skimming & Nghe đồng thời)",
        points: [
          "<b>Bước 1 — Phân tích nhanh câu hỏi (Skimming):</b> Đọc trước khi băng phát để chốt (1) <b>Chủ thể</b> đang hỏi ai (<i>the man, the woman, the speaker, the listener</i>) và (2) <b>Loại thông tin</b> (chủ đề chung, chi tiết giờ/nơi chốn, hay hành động tiếp theo <i>What will ... do next?</i>).",
          "<b>Bước 2 — Gạch chân từ khóa ở 4 phương án (Highlighting):</b> Chỉ giữ lại các danh từ hoặc động từ mang nghĩa <b>khác biệt nhất</b> giữa A/B/C/D, bỏ qua phần ngữ pháp lặp lại.",
          "<b>Bước 3 — Nghe & Đối chiếu theo trình tự:</b> Thông tin cho 3 câu hỏi xuất hiện theo đúng thứ tự bài nghe. Mắt tập trung câu 1 → nghe trúng chốt ngay và chuyển mắt xuống câu 2, <b>không chờ hết băng mới chọn</b>."
        ]
      },
      {
        title: "II. Kỹ năng cốt lõi: 4 Hình thức Nhận diện Paraphrase (Trang 95)",
        table: {
          headers: ["Hình thức Paraphrase", "Nội dung Audio nghe được", "Đáp án đúng trên đề thi"],
          rows: [
            ["<b>1. Từ đồng nghĩa</b> (Synonyms)", "<i>The price has dropped significantly.</i>", "<i>A decrease in cost.</i>"],
            ["<b>2. Thay đổi Từ loại</b> (Word Families)", "<i>We need to organize the files.</i>", "<i>File organization is required.</i>"],
            ["<b>3. Từ khái quát thay cụ thể</b> (Hypernyms)", "<i>I will bring the apples, bananas, and oranges.</i>", "<i>Bringing some fruits.</i>"],
            ["<b>4. Mô tả hành động thay thuật ngữ</b>", "<i>I'm going to look at some apartments tomorrow.</i>", "<i>Relocating to a new place.</i>"]
          ]
        }
      },
      {
        title: "III. Chiến thuật 2 Dạng Câu hỏi Đặc thù Nâng cao (Trang 96)",
        points: [
          "<b>1. Câu hỏi Ngụ ý / Trích dẫn (Implied Meaning Questions):</b> Trích 1 câu trong ngoặc kép thường mang nghĩa bóng hoặc từ chối/đồng ý gián tiếp.<br>• <b>Chiến thuật:</b> KHÔNG dịch nghĩa đen câu trích dẫn — tập trung nghe kỹ <b>câu thoại ngay trước và ngay sau</b> câu trích dẫn để giải mã mục đích thực sự của người nói.",
          "<b>2. Câu hỏi Kết hợp Hình ảnh / Biểu đồ (Graphic Questions):</b> Đề cho hóa đơn, lịch trình, biểu đồ cột, sơ đồ phòng.<br>• <b>Chiến thuật cốt lõi:</b> <b>KHÔNG nhìn vào thông tin đã liệt kê sẵn trong 4 đáp án A/B/C/D</b>! Hãy nhìn sang <b>cột thông tin đối chiếu tương ứng</b> trên biểu đồ — băng nghe sẽ đọc thông tin ở cột đối chiếu đó để bạn gióng ngang sang suy ra đáp án đúng!"
        ]
      }
    ]
  }
};

/* ==================== PHÂN QUYỀN HỌC THỬ BÀI 1 & BÀI 2 ==================== */
function isFreeTrialPracticeLesson(lessonId) {
  if (isStudentRevoked()) return false;
  return Number(lessonId) === 1 || Number(lessonId) === 2;
}

/* ==================== TẢI KHO CÂU HỎI TỨC THÌ (0ms SEED + INDEXEDDB + ĐỒNG BỘ NGẦM SWR) ==================== */
let _practiceInitPromise = null;
let _practiceBgSyncInFlight = false;

// Khởi tạo tức thì 0ms ngay khi nạp trang nếu có gói FINN_SEED_DATA đi kèm
(function hydrateInitialPracticeSeedSync() {
  try {
    if (window.FINN_SEED_DATA && Array.isArray(window.FINN_SEED_DATA.questions) && window.FINN_SEED_DATA.questions.length > 0) {
      allPracticeQuestions = window.FINN_SEED_DATA.questions;
      practiceLoaded = true;
    }
  } catch (e) {}
})();

/* ==================== NGUỒN PHỤ: LÝ THUYẾT (_Lesson_Theory) & BỘ HỖN HỢP (_Mixed_Practice) ==================== */
// Lọc HTML do giảng viên nhập từ Google Sheet: bỏ script/iframe, thuộc tính on*, javascript: URL.
function sanitizeTheoryHtml(html) {
  return String(html || "")
    .replace(/<\s*(script|iframe|object|embed|style|link|meta)[\s\S]*?(<\/\s*\1\s*>|$)/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("|')?\s*javascript:[^"'>\s]*\2?/gi, "$1=\"#\"");
}

// Ghi đè/bổ sung LESSON_THEORY từ tab `_Lesson_Theory`. Chỉ nhận dòng có content_html; bài đã có trong code vẫn giữ nếu Sheet trống.
function applyTheoryRows(rows) {
  if (!Array.isArray(rows)) return;
  rows.forEach(r => {
    const id = Number(r && r.lesson_id);
    const html = sanitizeTheoryHtml(r && (r.content_html || r.content));
    if (!Number.isInteger(id) || id < 1 || id > 20 || !html.trim()) return;
    LESSON_THEORY[id] = {
      badge: String(r.badge || `BÀI ${id}`),
      title: String(r.title || ""),
      summary: String(r.summary || ""),
      blocks: [],
      html
    };
  });
}

// Chuẩn hóa dòng thô từ `_Mixed_Practice` thành các bộ { id, questions }. Mã bộ nằm ở cột set_id (hoặc lesson_id) dạng MIX-01.
function normalizeMixedSets(rows) {
  if (!Array.isArray(rows)) return [];
  const map = new Map();
  rows.forEach((r, i) => {
    const code = String((r && (r.set_id || r.lesson_id)) || "").trim().toUpperCase();
    if (!/^MIX-\d+$/.test(code)) return;
    const options = Array.isArray(r.options) ? r.options : [r.option_a, r.option_b, r.option_c, r.option_d];
    const answer = String(r.answer || "").trim().toUpperCase();
    if (options.length !== 4 || options.some(o => !String(o ?? "").trim()) || !/^[A-D]$/.test(answer) || !r.question) return;
    if (!map.has(code)) map.set(code, []);
    map.get(code).push({
      id: r.id || `mx-${code}-${map.get(code).length + 1}`,
      lesson_id: code,
      difficulty: ["easy", "medium", "hard"].includes(r.difficulty) ? r.difficulty : "medium",
      level_label: r.level_label || "",
      question: String(r.question),
      options: options.map(String),
      answer,
      translation: r.translation || "",
      explanation: r.explanation || "",
      grammar_tag: r.grammar_tag || ""
    });
  });
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))
    .map(([id, questions]) => ({ id, questions }));
}

function applyExtraPracticeSources(theoryRows, mixedRows) {
  if (Array.isArray(theoryRows)) applyTheoryRows(theoryRows);
  if (Array.isArray(mixedRows)) {
    const sets = normalizeMixedSets(mixedRows);
    if (sets.length) mixedPracticeSets = sets;
  }
}

(function hydrateExtraSourcesFromSeed() {
  try {
    const d = window.FINN_SEED_DATA;
    if (d) applyExtraPracticeSources(d.theory, d.mixed);
  } catch (e) {}
})();

/* ==================== NẠP NGẦM data/seed-practice.js (câu hỏi + lý thuyết + bộ hỗn hợp) ====================
   Tách khỏi seed-bundle.js để trang mở nhanh (từ vựng ra trước). Tự nạp lúc trình duyệt rảnh; nếu học viên vào phần
   Bài tập sớm hơn thì các lối vào gọi ensurePracticeSeed() và chờ. Định dạng cũ (questions nằm trong FINN_SEED_DATA)
   vẫn chạy nhờ hydrateInitialPracticeSeedSync ở trên. Lỗi tải → trả false, đường Apps Script/IndexedDB tự gánh. */
let _practiceSeedPromise = null;
function ensurePracticeSeed() {
  if (practiceLoaded && allPracticeQuestions.length > 0) return Promise.resolve(true);
  if (_practiceSeedPromise) return _practiceSeedPromise;
  _practiceSeedPromise = new Promise(resolve => {
    const apply = () => {
      const d = window.FINN_PRACTICE_SEED;
      if (d && Array.isArray(d.questions) && d.questions.length > 0) {
        if (!allPracticeQuestions.length) allPracticeQuestions = d.questions;
        applyExtraPracticeSources(d.theory, d.mixed);
        practiceLoaded = true;
        return true;
      }
      return false;
    };
    if (apply()) { resolve(true); return; }
    // Dùng chung chuỗi ?v= của seed-bundle.js để cache-busting theo từng lần deploy
    const ref = document.querySelector('script[src*="seed-bundle.js"]');
    const q = ref ? (ref.getAttribute("src").split("?")[1] || "") : "";
    const s = document.createElement("script");
    s.src = "data/seed-practice.js" + (q ? "?" + q : "");
    s.async = true;
    s.onload = () => resolve(apply());
    s.onerror = () => { _practiceSeedPromise = null; resolve(false); };
    document.head.appendChild(s);
  });
  return _practiceSeedPromise;
}

// Chạy fn sau khi kho bài tập sẵn sàng. Seed lỗi → thử Apps Script/IndexedDB; rồi chạy fn đúng 1 lần (không lặp vô hạn).
function whenPracticeReady(fn) {
  ensurePracticeSeed()
    .then(ok => ok ? true : loadPracticeQuestions(false))
    .catch(() => {})
    .then(() => { practiceLoaded = true; fn(); });
}

// Lấy ngầm theory/mixed trực tiếp từ Apps Script (nếu phiên bản Apps Script đã hỗ trợ; lỗi thì bỏ qua, giữ dữ liệu seed).
async function fetchExtraPracticeFromRemote() {
  if (typeof APPS_SCRIPT_API_URL !== "string" || !APPS_SCRIPT_API_URL.trim()) return;
  const sep = APPS_SCRIPT_API_URL.includes("?") ? "&" : "?";
  const get = async (type) => {
    try {
      const res = await fetch(`${APPS_SCRIPT_API_URL.trim()}${sep}type=${type}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json && json.ok ? json : null;
    } catch (e) { return null; }
  };
  const [th, mx] = await Promise.all([get("theory"), get("mixed")]);
  applyExtraPracticeSources(th && th.theory, mx && mx.questions);
}

async function fetchLivePracticeFromRemote({ forceToast = false, isBackground = false } = {}) {
  if (typeof APPS_SCRIPT_API_URL !== "string" || !APPS_SCRIPT_API_URL.trim()) {
    practiceLoaded = true;
    return false;
  }

  try {
    const sep = APPS_SCRIPT_API_URL.includes("?") ? "&" : "?";
    const res = await fetch(`${APPS_SCRIPT_API_URL.trim()}${sep}type=practice`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.ok && Array.isArray(json.questions)) {
      allPracticeQuestions = json.questions;
      practiceLoaded = true;
      await finnCacheSet(FINN_IDB_PRACTICE_KEY, {
        questions: allPracticeQuestions,
        savedAt: Date.now()
      });
      await fetchExtraPracticeFromRemote();
      if (forceToast) {
        showToast(`Đã đồng bộ ${allPracticeQuestions.length} câu hỏi bài tập từ Google Sheets!`, "success");
      }
      if (isBackground && mainSection === "practice" && activePracticeLessonId === null) {
        renderPracticeLessonsGrid();
      }
      return true;
    }
  } catch (err) {
    console.warn("Load practice questions error:", err);
    if (forceToast) showToast("Không thể đồng bộ kho bài tập mới từ Google Sheets.", "error");
  }
  return false;
}

function scheduleBackgroundPracticeSync() {
  if (_practiceBgSyncInFlight) return;
  _practiceBgSyncInFlight = true;
  const run = async () => {
    try {
      await fetchLivePracticeFromRemote({ forceToast: false, isBackground: true });
    } finally {
      _practiceBgSyncInFlight = false;
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => run(), { timeout: 2000 });
  } else {
    setTimeout(run, 600);
  }
}

async function loadPracticeQuestions(forceRefresh = false) {
  if (forceRefresh) {
    await migrateLegacyLocalStorageCaches();
    await fetchLivePracticeFromRemote({ forceToast: true, isBackground: false });
    practiceLoaded = true;
    return;
  }

  await ensurePracticeSeed();

  if (practiceLoaded && allPracticeQuestions.length > 0) {
    // Kiểm tra ngầm IndexedDB & đồng bộ mới nhất mà không chặn giao diện
    (async () => {
      await migrateLegacyLocalStorageCaches();
      const cached = await finnCacheGet(FINN_IDB_PRACTICE_KEY);
      const seedTime = Number(window.FINN_SEED_DATA?.syncedAt || 0);
      if (cached && Array.isArray(cached.questions) && cached.questions.length > 0 && Number(cached.savedAt || 0) >= seedTime) {
        allPracticeQuestions = cached.questions;
        if (mainSection === "practice" && activePracticeLessonId === null) {
          renderPracticeLessonsGrid();
        }
        if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
          scheduleBackgroundPracticeSync();
        }
      } else {
        scheduleBackgroundPracticeSync();
      }
    })();
    return;
  }

  if (_practiceInitPromise) return _practiceInitPromise;

  _practiceInitPromise = (async () => {
    await migrateLegacyLocalStorageCaches();
    const cached = await finnCacheGet(FINN_IDB_PRACTICE_KEY);
    if (cached && Array.isArray(cached.questions) && cached.questions.length > 0) {
      allPracticeQuestions = cached.questions;
      practiceLoaded = true;
      if (Date.now() - Number(cached.savedAt || 0) >= CACHE_TTL_MS) {
        scheduleBackgroundPracticeSync();
      }
      return;
    }

    await fetchLivePracticeFromRemote({ forceToast: false, isBackground: false });
    practiceLoaded = true;
  })().finally(() => {
    _practiceInitPromise = null;
  });

  return _practiceInitPromise;
}

/* ==================== THUẬT TOÁN RANDOM KHÔNG LẶP LẠI ==================== */
function getSeenQuestionIds(lessonKey) {
  try {
    const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
    return Array.isArray(map[lessonKey]) ? map[lessonKey] : [];
  } catch (e) { return []; }
}

function markQuestionsSeen(lessonKey, ids) {
  try {
    const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
    const prev = Array.isArray(map[lessonKey]) ? map[lessonKey] : [];
    map[lessonKey] = [...new Set([...prev, ...ids])];
    localStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(map));
  } catch (e) {}
}

function pickSmartNonRepeatingQuestions(pool, count, lessonKey) {
  if (!pool.length) return [];
  const target = Math.min(count, pool.length);
  let seen = new Set(getSeenQuestionIds(lessonKey));
  let unseen = pool.filter(q => !seen.has(q.id));

  // Nếu số câu chưa làm ít hơn số câu yêu cầu, lấy hết câu chưa làm rồi reset vòng mới
  if (unseen.length < target) {
    const firstPart = shuffleArr(unseen);
    const remainingNeed = target - firstPart.length;
    const pickedIds = new Set(firstPart.map(q => q.id));
    const refill = shuffleArr(pool.filter(q => !pickedIds.has(q.id))).slice(0, remainingNeed);
    try {
      const map = JSON.parse(localStorage.getItem(PRACTICE_SEEN_KEY) || "{}");
      map[lessonKey] = [...firstPart, ...refill].map(q => q.id);
      localStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(map));
    } catch (e) {}
    return [...firstPart, ...refill];
  }

  const chosen = shuffleArr(unseen).slice(0, target);
  markQuestionsSeen(lessonKey, chosen.map(q => q.id));
  return chosen;
}

/* ==================== HIỂN THỊ DANH SÁCH 20 BÀI ==================== */
async function renderPracticeLessonsGrid() {
  const view = document.getElementById("practice-view");
  const grid = document.getElementById("practice-lessons-grid");
  if (!view || !grid) return;

  activePracticeLessonId = null;
  activeMixedSetId = null;
  activeAssignment = null;
  const ws = document.getElementById("practice-workspace");
  if (ws) ws.classList.add("hidden");
  if (typeof renderStudentAssignments === "function") renderStudentAssignments();
  const headerSec = view.querySelector("section.royal-card");
  if (headerSec) headerSec.classList.remove("hidden");
  grid.classList.remove("hidden");

  if (!practiceLoaded) {
    grid.innerHTML = `<div class="col-span-full rounded-2xl border border-gold-400/20 bg-navy-950/70 p-8 text-center text-sm text-slate-300">⏳ Đang tải kho bài tập…</div>`;
    await loadPracticeQuestions(false);
    if (activePracticeLessonId !== null || mainSection !== "practice") return; // học viên đã chuyển đi trong lúc chờ
  }

  if (headerSec) {
    let actionBar = document.getElementById("practice-header-actions");
    if (!actionBar) {
      actionBar = document.createElement("div");
      actionBar.id = "practice-header-actions";
      actionBar.className = "mt-4 flex flex-wrap items-center gap-2.5 border-t border-gold-400/15 pt-4";
      headerSec.appendChild(actionBar);
    }
    const wrongCount = getWrongQuestions().length;
    actionBar.innerHTML = `
      <button onclick="openPracticeLesson('RANDOM')" class="gold-gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">
        <span>🎲 Luyện ngẫu nhiên tổng hợp</span>
      </button>
      <button onclick="openMixedPractice()" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/45 bg-navy-900/90 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-gold-200 shadow transition hover:border-gold-400 hover:bg-navy-800 active:scale-95">
        <span>🧩 Luyện tập hỗn hợp (20 câu/bộ)</span>
      </button>
      ${wrongCount > 0 ? `<button onclick="openWrongReview()" class="inline-flex items-center gap-2 rounded-xl border border-rose-400/45 bg-rose-500/10 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-rose-200 shadow transition hover:bg-rose-500/20 active:scale-95"><span>🔁 Ôn câu đã sai (${wrongCount})</span></button>` : ""}
      <span class="ml-auto text-xs font-semibold text-slate-400">
        Thang thưởng: <strong class="text-emerald-300">+3 XP</strong> (Cơ bản) • <strong class="text-amber-300">+5 XP</strong> (Trung bình) • <strong class="text-rose-300">+8 XP</strong> (Nâng cao)
      </span>
    `;
  }

  const fullAccess = hasFullAccess();
  grid.innerHTML = BOOK_CURRICULUM.map(lesson => {
    const qCount = allPracticeQuestions.filter(q => Number(q.lesson_id) === lesson.id).length;
    const hasTheory = Boolean(LESSON_THEORY[lesson.id]);
    const isTrial = isFreeTrialPracticeLesson(lesson.id);
    const unlocked = fullAccess || isTrial;
    const ready = qCount > 0 || hasTheory;

    let badge = "";
    if (!fullAccess) {
      badge = isTrial
        ? `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">✨ Học thử</span>`
        : `<span class="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">🔒 Cần duyệt</span>`;
    } else if (qCount > 0) {
      badge = `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">✓ Có bài tập</span>`;
    } else if (hasTheory) {
      badge = `<span class="rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold text-sky-200">📖 Có lý thuyết</span>`;
    } else {
      badge = `<span class="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">🚧 Đang cập nhật</span>`;
    }

    return `
      <button onclick="openPracticeLesson(${lesson.id})" class="topic-card group flex w-full flex-col justify-between rounded-2xl p-5 text-left ${unlocked ? "" : "opacity-85"}">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-lg border border-gold-400/30 bg-navy-950/85 px-2.5 py-1 font-display text-[11px] font-extrabold text-gold-200">
              ${unlocked ? `Bài ${lesson.id}` : `🔒 Bài ${lesson.id}`}
            </span>
            ${badge}
          </div>
          <h3 class="mt-3.5 font-display text-sm sm:text-base font-extrabold text-cream-50 group-hover:text-gold-200 transition leading-snug">
            ${escapeHtml(lesson.title)}
          </h3>
        </div>
        <div class="mt-5 flex items-center justify-between border-t border-gold-400/15 pt-3.5 text-xs">
          <span class="text-slate-300 font-semibold">
            ${hasTheory ? "📖 Lý thuyết" : "📘 Giáo trình"}${qCount > 0 ? " • ✍️ Bài tập" : ""}
          </span>
          <span class="font-display font-extrabold ${unlocked && ready ? "text-gold-200 group-hover:translate-x-1 transition-transform" : "text-slate-400"}">
            ${!unlocked ? "🔒 Đã khóa" : (qCount > 0 ? (hasTheory ? "Học & luyện →" : "Luyện ngay →") : (ready ? "Xem lý thuyết →" : "Sắp mở"))}
          </span>
        </div>
      </button>
    `;
  }).join("");
}

async function refreshPracticeBank() {
  await loadPracticeQuestions(true);
  renderPracticeLessonsGrid();
}

/* ==================== MỞ KHÔNG GIAN HỌC & LÀM BÀI TẬP ==================== */
function formatPracticeExplanation(str) {
  const html = formatRichText(str);
  const parts = html.split("<br>").map(x => x.trim()).filter(Boolean);
  if (!parts.some(p => /^<b>\d\./.test(p))) return html;
  return `<div class="mt-2 space-y-2.5">${parts.map(p => {
    const m = p.match(/^<b>(\d\.[^<]*)<\/b>\s*([\s\S]*)$/);
    if (!m) return `<p>${p}</p>`;
    const title = m[1].trim();
    const body = m[2].trim();
    const isTip = /Mẹo/i.test(title);
    let inner = `<p class="mt-1 leading-relaxed">${body}</p>`;
    if (/Phân tích/i.test(title) && body.includes("•")) {
      const items = body.split(/\s*•\s*/).filter(Boolean);
      inner = `<ul class="mt-1.5 space-y-1.5">${items.map(it => {
        const ok = /→\s*Đúng/.test(it);
        const text = it.replace(/→\s*Đúng/, `<span class="font-extrabold text-emerald-300">→ Đúng</span>`);
        return `<li class="rounded-lg border px-2.5 py-1.5 leading-relaxed ${ok ? "border-emerald-400/40 bg-emerald-500/10" : "border-gold-400/15 bg-navy-900/60"}">${text}</li>`;
      }).join("")}</ul>`;
    }
    return `<div class="rounded-xl border ${isTip ? "border-gold-400/35 bg-gold-400/5" : "border-gold-400/15 bg-navy-900/40"} p-3"><div class="font-display text-[11px] font-extrabold uppercase tracking-wider text-gold-200">${title}</div>${inner}</div>`;
  }).join("")}</div>`;
}

function openPracticeLesson(lessonId) {
  if (!practiceLoaded) { whenPracticeReady(() => openPracticeLesson(lessonId)); return; }
  if (lessonId === "MIXED") { openMixedPractice(); return; }
  if (isStudentRevoked()) { showRevokedNotice(); return; }
  const fullAccess = hasFullAccess();
  if (lessonId === "RANDOM") {
    if (!fullAccess) {
      showToast("Chế độ Luyện ngẫu nhiên tổng hợp chỉ mở cho học viên đã duyệt lớp. Bạn có thể học thử Bài 1 & Bài 2!", "gold");
      return;
    }
    if (!allPracticeQuestions.length) {
      showToast("Kho câu hỏi đang được cập nhật, hãy thử lại sau nhé!", "info");
      return;
    }
  } else {
    if (!fullAccess && !isFreeTrialPracticeLesson(lessonId)) {
      if (!currentUser) {
        openAuthModal("signup");
        showToast("Hãy đăng ký tài khoản & nhập đúng mã lớp để mở khóa từ Bài 3 trở đi. Bạn có thể học thử Bài 1 & Bài 2 ngay!", "gold");
      } else {
        showToast("Tài khoản của bạn đang chờ Giảng viên duyệt lớp. Hiện bạn có thể học thử Bài 1 & Bài 2!", "gold");
      }
      return;
    }
    const qCount = allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(lessonId)).length;
    if (qCount === 0 && !LESSON_THEORY[lessonId]) {
      const lesson = BOOK_CURRICULUM.find(b => b.id === Number(lessonId));
      showToast(`🚧 ${lesson?.title || "Bài học này"} đang được biên soạn câu hỏi và sẽ sớm mở!`, "gold");
      return;
    }
  }

  activePracticeLessonId = lessonId;
  activeMixedSetId = null;
  practiceDiffFilter = "ALL";
  {
    const lessonMeta = lessonId === "RANDOM" ? null : BOOK_CURRICULUM.find(b => b.id === Number(lessonId));
    saveLastStudyActivity({ type: "practice", lessonId, title: lessonId === "RANDOM" ? "Bài tập Ngẫu nhiên Tổng hợp" : (lessonMeta ? `Bài ${lessonMeta.id}: ${lessonMeta.title.replace(/^BÀI\s*\d+:\s*/i, "")}` : `Bài ${lessonId}`) });
  }
  // Có lý thuyết thì mở lý thuyết trước để học viên ôn lại rồi mới làm bài
  activePracticeTab = (lessonId !== "RANDOM" && LESSON_THEORY[lessonId]) ? "theory" : "quiz";

  const view = document.getElementById("practice-view");
  const headerSec = view.querySelector("section.royal-card");
  const grid = document.getElementById("practice-lessons-grid");
  if (headerSec) headerSec.classList.add("hidden");
  if (grid) grid.classList.add("hidden");

  let ws = document.getElementById("practice-workspace");
  if (!ws) {
    ws = document.createElement("div");
    ws.id = "practice-workspace";
    ws.className = "space-y-6";
    view.appendChild(ws);
  }
  ws.classList.remove("hidden");

  renderPracticeWorkspace();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getPoolForActivePracticeLesson() {
  let pool = activePracticeLessonId === "RANDOM"
    ? [...allPracticeQuestions]
    : allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(activePracticeLessonId));

  if (practiceDiffFilter !== "ALL") {
    pool = pool.filter(q => q.difficulty === practiceDiffFilter);
  }
  return pool;
}

function renderPracticeWorkspace() {
  const ws = document.getElementById("practice-workspace");
  if (!ws) return;

  const isRandom = activePracticeLessonId === "RANDOM";
  const lessonObj = !isRandom ? BOOK_CURRICULUM.find(b => b.id === Number(activePracticeLessonId)) : null;
  const title = isRandom ? "🎲 Luyện tập Ngẫu nhiên Tổng hợp" : (lessonObj?.title || `Bài ${activePracticeLessonId}`);
  const basePool = isRandom
    ? allPracticeQuestions
    : allPracticeQuestions.filter(q => Number(q.lesson_id) === Number(activePracticeLessonId));
  const hasTheory = !isRandom && Boolean(LESSON_THEORY[activePracticeLessonId]);

  const easyCnt = basePool.filter(q => q.difficulty === "easy").length;
  const medCnt = basePool.filter(q => q.difficulty === "medium").length;
  const hardCnt = basePool.filter(q => q.difficulty === "hard").length;

  ws.innerHTML = `
    <div class="royal-card flex flex-col gap-3 rounded-2xl p-4 sm:p-5 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex flex-wrap items-center gap-3">
        <button onclick="renderPracticeLessonsGrid()" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/35 bg-navy-900/90 px-4 py-2 text-xs sm:text-sm font-bold text-gold-200 transition hover:border-gold-400 hover:bg-navy-800 active:scale-95">
          ← Danh sách bài
        </button>
        <div>
          <p class="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-200/80">Thực hành Ngữ pháp TOEIC</p>
          <h2 class="font-display text-base sm:text-xl font-black text-cream-50">${escapeHtml(title)}</h2>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        ${hasTheory ? `
          <button onclick="switchPracticeSubTab('theory')" class="rounded-xl px-4 py-2 text-xs font-extrabold transition ${activePracticeTab === "theory" ? "gold-gradient-bg text-[#0A1526] shadow" : "border border-gold-400/30 bg-navy-950 text-slate-300 hover:text-gold-200"}">
            📖 Lý thuyết trọng tâm
          </button>
        ` : ""}
        <button onclick="switchPracticeSubTab('quiz')" class="rounded-xl px-4 py-2 text-xs font-extrabold transition ${activePracticeTab === "quiz" ? "gold-gradient-bg text-[#0A1526] shadow" : "border border-gold-400/30 bg-navy-950 text-slate-300 hover:text-gold-200"}">
          ✍️ Luyện trắc nghiệm
        </button>
      </div>
    </div>

    <div id="pws-theory" class="${activePracticeTab === "theory" ? "" : "hidden"} space-y-4">
      ${hasTheory ? renderTheoryHtml(activePracticeLessonId, basePool.length) : ""}
    </div>

    <div id="pws-quiz" class="${activePracticeTab === "quiz" ? "" : "hidden"} royal-card rounded-3xl p-5 sm:p-7 space-y-6">
      <div class="flex flex-col gap-3 border-b border-gold-400/20 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex flex-wrap items-center gap-1.5">
          ${[
            { k: "ALL", label: `Tất cả (${basePool.length})` },
            { k: "easy", label: `🟢 Cơ bản 300–450 (${easyCnt})` },
            { k: "medium", label: `🟡 Trung bình 500–600 (${medCnt})` },
            { k: "hard", label: `🔴 Nâng cao 650+ (${hardCnt})` }
          ].map(f => `
            <button onclick="setPracticeDiffFilter('${f.k}')" class="rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
              practiceDiffFilter === f.k
                ? "gold-gradient-bg text-[#0A1526] shadow"
                : "border border-gold-400/25 bg-navy-950 text-slate-300 hover:border-gold-400/60"
            }">${f.label}</button>
          `).join("")}
        </div>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="font-bold text-slate-400">Số câu/lượt:</span>
          ${[10, 15, 20].map(sz => `
            <button onclick="setPracticeSessionSize(${sz})" class="rounded-lg px-2.5 py-1 font-extrabold transition ${
              practiceSessionSize === sz
                ? "border border-gold-400 bg-gold-400/20 text-gold-200"
                : "border border-gold-400/20 bg-navy-950 text-slate-400 hover:text-cream-50"
            }">${sz}</button>
          `).join("")}
          <button onclick="startPracticeQuizSession()" class="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-extrabold text-emerald-200 hover:bg-emerald-500/25">
            🔀 Đề mới (Không lặp)
          </button>
        </div>
      </div>

      <div id="pquiz-body"></div>
    </div>
  `;

  if (activePracticeTab === "quiz") {
    startPracticeQuizSession();
  }
}

/* ==================== LUYỆN TẬP HỖN HỢP (20 CÂU/BỘ) ==================== */
function getMixedBest() {
  try { return JSON.parse(localStorage.getItem(MIXED_BEST_KEY) || "{}"); } catch (e) { return {}; }
}
function saveMixedBest(setId, correct, total) {
  try {
    const map = getMixedBest();
    const prev = map[setId];
    if (!prev || correct / total >= prev.correct / prev.total) map[setId] = { correct, total, at: Date.now() };
    localStorage.setItem(MIXED_BEST_KEY, JSON.stringify(map));
  } catch (e) {}
}

/* ==================== ÔN CÂU ĐÃ SAI ==================== */
function getWrongMap() {
  try { return JSON.parse(localStorage.getItem(WRONG_KEY) || "{}"); } catch (e) { return {}; }
}
function recordPracticeResult(q, isRight) {
  if (!q || !q.id) return;
  try {
    const map = getWrongMap();
    if (isRight) delete map[q.id]; else map[q.id] = Date.now();
    localStorage.setItem(WRONG_KEY, JSON.stringify(map));
  } catch (e) {}
}
function getWrongQuestions() {
  const map = getWrongMap();
  const byId = new Map();
  allPracticeQuestions.forEach(q => byId.set(q.id, q));
  mixedPracticeSets.forEach(set => set.questions.forEach(q => byId.set(q.id, q)));
  return Object.keys(map).sort((a, b) => map[b] - map[a]).map(id => byId.get(id)).filter(Boolean);
}
function getMixedSetById(id) {
  if (id === "WRONG") return { id, questions: getWrongQuestions() };
  return mixedPracticeSets.find(x => x.id === id);
}
function openWrongReview() {
  if (!practiceLoaded) { whenPracticeReady(() => openWrongReview()); return; }
  if (isStudentRevoked()) { showRevokedNotice(); return; }
  if (!getWrongQuestions().length) {
    showToast("Bạn chưa có câu nào cần ôn lại. Hãy làm thêm bài tập nhé!", "info");
    return;
  }
  const view = document.getElementById("practice-view");
  const headerSec = view.querySelector("section.royal-card");
  const grid = document.getElementById("practice-lessons-grid");
  if (headerSec) headerSec.classList.add("hidden");
  if (grid) grid.classList.add("hidden");
  let ws = document.getElementById("practice-workspace");
  if (!ws) {
    ws = document.createElement("div");
    ws.id = "practice-workspace";
    ws.className = "space-y-6";
    view.appendChild(ws);
  }
  ws.classList.remove("hidden");
  startMixedSet("WRONG");
}

function openMixedPractice() {
  if (!practiceLoaded) { whenPracticeReady(() => openMixedPractice()); return; }
  if (isStudentRevoked()) { showRevokedNotice(); return; }
  if (!hasFullAccess()) {
    showToast("Luyện tập hỗn hợp chỉ mở cho học viên đã duyệt lớp. Bạn có thể học thử Bài 1 & Bài 2!", "gold");
    return;
  }
  if (!mixedPracticeSets.length) {
    showToast("Các bộ luyện tập hỗn hợp đang được cập nhật, hãy thử lại sau nhé!", "info");
    return;
  }
  activeMixedSetId = null;
  activePracticeLessonId = "MIXED";

  const view = document.getElementById("practice-view");
  const headerSec = view.querySelector("section.royal-card");
  const grid = document.getElementById("practice-lessons-grid");
  if (headerSec) headerSec.classList.add("hidden");
  if (grid) grid.classList.add("hidden");
  let ws = document.getElementById("practice-workspace");
  if (!ws) {
    ws = document.createElement("div");
    ws.id = "practice-workspace";
    ws.className = "space-y-6";
    view.appendChild(ws);
  }
  ws.classList.remove("hidden");

  const best = getMixedBest();
  ws.innerHTML = `
    <div class="royal-card flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
      <button onclick="renderPracticeLessonsGrid()" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/35 bg-navy-900/90 px-4 py-2 text-xs sm:text-sm font-bold text-gold-200 transition hover:border-gold-400 hover:bg-navy-800 active:scale-95">← Danh sách bài</button>
      <div>
        <p class="text-[10px] font-extrabold uppercase tracking-[0.18em] text-gold-200/80">Thực hành Ngữ pháp & Từ vựng TOEIC</p>
        <h2 class="font-display text-base sm:text-xl font-black text-cream-50">🧩 Luyện tập hỗn hợp (20 câu/bộ)</h2>
      </div>
    </div>
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      ${mixedPracticeSets.map(set => {
        const b = best[set.id];
        return `
          <button onclick="startMixedSet('${set.id}')" class="topic-card group flex w-full flex-col justify-between rounded-2xl p-5 text-left">
            <div class="flex items-center justify-between gap-2">
              <span class="rounded-lg border border-gold-400/30 bg-navy-950/85 px-2.5 py-1 font-display text-[11px] font-extrabold text-gold-200">${escapeHtml(set.id)}</span>
              ${b ? `<span class="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300">Tốt nhất ${b.correct}/${b.total}</span>` : ""}
            </div>
            <div class="mt-5 flex items-center justify-between border-t border-gold-400/15 pt-3.5 text-xs">
              <span class="font-semibold text-slate-300">✍️ Nhiều chủ điểm</span>
              <span class="font-display font-extrabold text-gold-200 transition-transform group-hover:translate-x-1">Làm bài →</span>
            </div>
          </button>`;
      }).join("")}
    </div>
  `;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function startMixedSet(setId) {
  const set = getMixedSetById(setId);
  if (!set) return;
  activeMixedSetId = setId;
  activePracticeLessonId = "MIXED";
  practiceDiffFilter = "ALL";
  if (setId !== "WRONG") saveLastStudyActivity({ type: "practice", lessonId: "MIXED", title: `Luyện tập hỗn hợp ${setId}` });
  const ws = document.getElementById("practice-workspace");
  ws.innerHTML = `
    <div class="royal-card flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
      <button onclick="${setId === "WRONG" ? "renderPracticeLessonsGrid()" : "openMixedPractice()"}" class="inline-flex items-center gap-2 rounded-xl border border-gold-400/35 bg-navy-900/90 px-4 py-2 text-xs sm:text-sm font-bold text-gold-200 transition hover:border-gold-400 hover:bg-navy-800 active:scale-95">${setId === "WRONG" ? "← Danh sách bài" : "← Danh sách bộ"}</button>
      <h2 class="font-display text-base sm:text-xl font-black text-cream-50">${setId === "WRONG" ? "🔁 Ôn câu đã sai" : "🧩 " + escapeHtml(setId)}</h2>
    </div>
    <div class="royal-card rounded-3xl p-5 sm:p-7"><div id="pquiz-body"></div></div>
  `;
  startPracticeQuizSession();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---- Trình bày lý thuyết: tách dòng/gạch đầu dòng, công thức, cảnh báo (nội dung giữ nguyên) ----
function thMarks(h) {
  return String(h)
    .replace(/✅\s*/g, '<span class="th-mk th-ok" aria-label="Đúng">✓</span> ')
    .replace(/❌\s*/g, '<span class="th-mk th-no" aria-label="Sai">✗</span> ')
    .replace(/⚠️\s*|⚠\s*/g, "")
    .replace(/\s{2,}/g, " ").trim();
}
// Tách 1 chuỗi HTML thành [dòng chính, ...dòng phụ]: cắt tại <br> và dấu " • " nội dòng
function thLines(html) {
  const out = [];
  String(html).split(/<br\s*\/?>/i).forEach(seg => {
    seg.split(/\s•\s|(?<=>)•\s*|^•\s*/).forEach(part => {
      const t = part.replace(/^\s*•\s*/, "").trim();
      if (t) out.push(t);
    });
  });
  return out;
}
function thCell(html) {
  const raw = String(html);
  const lines = thLines(raw);
  if (lines.length <= 1) return `<div class="th-cell">${thMarks(raw.replace(/^\s*•\s*/, ""))}</div>`;
  const bulleted = /•/.test(raw);
  return `<div class="th-cell">${lines.map((l, i) =>
    `<div class="${bulleted && i > 0 || /^\s*•/.test(raw) ? "th-li" : "th-ln"}">${thMarks(l)}</div>`).join("")}</div>`;
}
function thPoint(html) {
  const raw = String(html);
  const warn = /^\s*<b>\s*(⚠️|⚠|🚨)/.test(raw) || /^\s*<b>\s*(Lưu ý|Mẹo|Bẫy|Chú ý)/i.test(raw);
  const lines = thLines(raw);
  const lead = lines.shift() || "";
  const subs = lines.length ? `<ul class="th-sub">${lines.map(l => `<li>${thMarks(l)}</li>`).join("")}</ul>` : "";
  return `<li class="th-item${warn ? " th-warn-item" : ""}"><div class="th-lead">${thMarks(lead)}</div>${subs}</li>`;
}

function renderTheoryTableHtml(tbl) {
  if (!tbl || !Array.isArray(tbl.headers) || !Array.isArray(tbl.rows)) return "";
  return `
    <div class="th-table-wrap">
      <table class="th-table">
        <thead><tr>${tbl.headers.map(h => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
        <tbody>
          ${tbl.rows.map(r => `<tr>${r.map((cell, ci) => `<td data-label="${escapeHtml(tbl.headers[ci] || "")}">${thCell(cell)}</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderTheoryHtml(lessonId, qCount) {
  const th = LESSON_THEORY[lessonId];
  if (!th) return "";
  return `
    <div class="parchment-card th-card rounded-3xl p-5 sm:p-8 space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#0A1526]/15 pb-3">
        <span class="rounded-full bg-[#0A1526] px-3 py-1 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#F3D87F]">${escapeHtml(th.badge)}</span>
        <span class="text-xs font-bold text-[#8B6718]">Giáo trình From Zero to Hero (4th Edition)</span>
      </div>
      <p class="th-summary">${escapeHtml(th.summary)}</p>
      ${th.html ? `<div class="theory-html th-block">${th.html}</div>` : ""}
      <div class="space-y-4">
        ${(th.blocks || []).map(b => `
          <section class="th-block">
            <h3 class="th-title">${escapeHtml(b.title)}</h3>
            ${b.table ? renderTheoryTableHtml(b.table) : ""}
            ${Array.isArray(b.points) && b.points.length ? `<ul class="th-list">${b.points.map(thPoint).join("")}</ul>` : ""}
          </section>
        `).join("")}
      </div>
      ${qCount > 0 ? `
        <div class="pt-2 text-center">
          <button onclick="switchPracticeSubTab('quiz')" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] shadow-lg transition hover:brightness-105 active:scale-95">
            ✍️ Đã xem xong, làm bài tập →
          </button>
        </div>
      ` : ""}
    </div>
  `;
}

function switchPracticeSubTab(tab) {
  activePracticeTab = tab;
  renderPracticeWorkspace();
}

function setPracticeDiffFilter(diff) {
  practiceDiffFilter = diff;
  renderPracticeWorkspace();
}

function setPracticeSessionSize(sz) {
  practiceSessionSize = sz;
  renderPracticeWorkspace();
}

/* ==================== CHẠY PHIÊN TRẮC NGHIỆM THÔNG MINH ==================== */
function shufflePracticeQuestionOptions(origQ) {
  const LETTERS = ["A", "B", "C", "D"];
  const oldOpts = Array.isArray(origQ.options) ? origQ.options : [];
  const oldAnsIdx = LETTERS.indexOf(String(origQ.answer || "A").toUpperCase());
  if (oldOpts.length !== 4 || oldAnsIdx === -1) return { ...origQ };

  const perm = shuffleArr([0, 1, 2, 3]);
  const newOpts = perm.map(oldI => oldOpts[oldI]);
  const newAnsIdx = perm.indexOf(oldAnsIdx);

  const oldToNew = {};
  perm.forEach((oldI, newPos) => { oldToNew[oldI] = newPos; });

  const remapLetters = (txt) => String(txt || "")
    .replace(/\(([A-D])\)/g, (_, l) => `((__POPT_${LETTERS.indexOf(l)}__))`)
    .replace(/\(\(__POPT_([0-3])__\)\)/g, (_, i) => `(${LETTERS[oldToNew[Number(i)]]})`);

  let newExp = String(origQ.explanation || "");
  const sec2Regex = /(<b>2\. Phân tích 4 đáp án:<\/b>\s*)([\s\S]*?)(<br>|$)/;
  const match = newExp.match(sec2Regex);

  if (match) {
    const rawChunks = match[2].split(/\s*•\s*/);
    if (rawChunks.length === 4) {
      const cleanChunks = rawChunks.map(c => c.replace(/^\([A-D]\)\s*/, "").trim());
      const reordered = perm.map((oldI, newPos) => `(${LETTERS[newPos]}) ${cleanChunks[oldI]}`).join(" • ");
      const before = remapLetters(newExp.slice(0, match.index));
      const after = remapLetters(newExp.slice(match.index + match[0].length));
      newExp = before + match[1] + reordered + match[3] + after;
    } else {
      newExp = remapLetters(newExp);
    }
  } else {
    newExp = remapLetters(newExp);
  }

  return {
    ...origQ,
    options: newOpts,
    answer: LETTERS[newAnsIdx],
    explanation: newExp
  };
}

function startPracticeQuizSession() {
  const body = document.getElementById("pquiz-body");
  if (!body) return;

  if (activeAssignment) {
    pQuizList = shuffleArr(activeAssignment.questions).map(shufflePracticeQuestionOptions);
    pQuizIdx = 0; pQuizCorrect = 0; pQuizXpEarned = 0; pQuizAnswered = false;
    renderPracticeQuestion();
    return;
  }

  if (activeMixedSetId) {
    const set = getMixedSetById(activeMixedSetId);
    if (!set || !set.questions.length) {
      body.innerHTML = `<div class="rounded-2xl border border-gold-400/20 bg-navy-950/75 p-10 text-center text-sm text-slate-400">Bộ câu hỏi này chưa có dữ liệu.</div>`;
      return;
    }
    pQuizList = shuffleArr(set.questions).slice(0, activeMixedSetId === "WRONG" ? 20 : undefined).map(shufflePracticeQuestionOptions);
    pQuizIdx = 0; pQuizCorrect = 0; pQuizXpEarned = 0; pQuizAnswered = false;
    renderPracticeQuestion();
    return;
  }

  const pool = getPoolForActivePracticeLesson();

  if (!pool.length) {
    body.innerHTML = `<div class="rounded-2xl border border-gold-400/20 bg-navy-950/75 p-10 text-center text-sm text-slate-400">Chưa có câu hỏi nào ở mức độ này. Hãy chọn mức <strong>Tất cả</strong> hoặc đợi Giảng viên nạp thêm câu hỏi nhé!</div>`;
    return;
  }

  const lessonKey = `L${activePracticeLessonId}_${practiceDiffFilter}`;
  pQuizList = pickSmartNonRepeatingQuestions(pool, practiceSessionSize, lessonKey).map(shufflePracticeQuestionOptions);
  pQuizIdx = 0;
  pQuizCorrect = 0;
  pQuizXpEarned = 0;
  pQuizAnswered = false;

  renderPracticeQuestion();
}

function renderPracticeQuestion() {
  const body = document.getElementById("pquiz-body");
  if (!body || !pQuizList.length) return;

  const q = pQuizList[pQuizIdx];
  pQuizAnswered = false;
  const pct = Math.round(((pQuizIdx + 1) / pQuizList.length) * 100);
  const diffMeta = {
    easy:   { label: "🟢 Cơ bản", xp: getXpPerCorrect("practice_easy"), cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-300" },
    medium: { label: "🟡 Trung bình", xp: getXpPerCorrect("practice_medium"), cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" },
    hard:   { label: "🔴 Nâng cao", xp: getXpPerCorrect("practice_hard"), cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" }
  }[q.difficulty] || { label: "🟡 Trung bình", xp: 15, cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" };

  const letters = ["A", "B", "C", "D"];
  const formattedQ = escapeHtml(q.question).replace(/_{3,}|-{3,}/g, `<span class="inline-block min-w-[72px] border-b-2 border-gold-400 px-2 text-center text-gold-200">______</span>`);

  body.innerHTML = `
    <div class="mx-auto max-w-3xl space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded-lg border border-gold-400/30 bg-navy-950 px-3 py-1 text-gold-200">Câu ${pQuizIdx + 1} / ${pQuizList.length}</span>
          <span class="rounded-lg border px-2.5 py-1 ${diffMeta.cls}">${diffMeta.label} (${escapeHtml(q.level_label)}) • +${diffMeta.xp} XP</span>
          ${q.grammar_tag ? `<span class="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-sky-200">${escapeHtml(q.grammar_tag)}</span>` : ""}
        </div>
        <span class="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-emerald-300">Đúng: ${pQuizCorrect}</span>
      </div>

      <div class="h-2 w-full overflow-hidden rounded-full bg-navy-950 border border-gold-400/20">
        <div class="h-full rounded-full gold-gradient-bg transition-all duration-300" style="width: ${pct}%"></div>
      </div>

      <div class="rounded-2xl border border-gold-400/30 bg-navy-950/85 p-5 sm:p-7">
        <p class="text-base sm:text-xl font-bold leading-relaxed text-cream-50">${formattedQ}</p>
      </div>

      <div id="pquiz-opts" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        ${q.options.map((opt, idx) => `
          <button
            data-letter="${letters[idx]}"
            onclick="handlePracticeChoice(this)"
            class="pquiz-opt-btn flex items-center gap-3 rounded-2xl border border-gold-400/25 bg-navy-900/90 p-4 text-left text-sm sm:text-base font-semibold text-cream-50 transition hover:border-gold-400/70 hover:bg-navy-800 active:scale-[0.99]">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold-400/30 bg-navy-950 text-xs font-extrabold text-gold-200">${letters[idx]}</span>
            <span>${escapeHtml(opt)}</span>
          </button>
        `).join("")}
      </div>

      <div id="pquiz-feedback" class="hidden space-y-4"></div>
    </div>
  `;
}

function handlePracticeChoice(btn) {
  if (pQuizAnswered) return;
  pQuizAnswered = true;

  const q = pQuizList[pQuizIdx];
  const chosen = btn.dataset.letter;
  const isRight = chosen === q.answer;
  const xpGain = getXpPerCorrect(`practice_${q.difficulty}`);
  recordPracticeResult(q, isRight);

  if (isRight) {
    pQuizCorrect++;
    pQuizXpEarned += xpGain;
  }

  document.querySelectorAll(".pquiz-opt-btn").forEach(b => {
    b.disabled = true;
    b.classList.remove("hover:border-gold-400/70", "hover:bg-navy-800");
    if (b.dataset.letter === q.answer) {
      b.classList.add("border-emerald-400", "bg-emerald-500/20", "text-emerald-100");
    } else if (b === btn && !isRight) {
      b.classList.add("border-rose-400", "bg-rose-500/20", "text-rose-100");
    } else {
      b.classList.add("opacity-45");
    }
  });

  const fb = document.getElementById("pquiz-feedback");
  fb.classList.remove("hidden");
  fb.innerHTML = `
    <div class="rounded-2xl border p-4 sm:p-5 space-y-3 ${isRight ? "border-emerald-400/45 bg-emerald-500/10" : "border-rose-400/45 bg-rose-500/10"}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm sm:text-base font-extrabold ${isRight ? "text-emerald-300" : "text-rose-300"}">
          ${isRight ? `✅ Chính xác! (+${xpGain} XP)` : `❌ Chưa đúng! Đáp án chuẩn là (${q.answer})`}
        </p>
        <button onclick="nextPracticeQuestion()" class="gold-gradient-bg rounded-xl px-5 py-2 text-xs sm:text-sm font-extrabold text-[#0A1526] shadow transition hover:brightness-105 active:scale-95">
          ${pQuizIdx + 1 < pQuizList.length ? "Câu tiếp theo →" : "Xem tổng kết 🏆"}
        </button>
      </div>
      ${q.translation ? `<p class="text-xs sm:text-sm text-cream-100"><strong class="text-gold-200">🇻🇳 Dịch nghĩa:</strong> ${escapeHtml(q.translation)}</p>` : ""}
      ${q.explanation ? `<div class="rounded-xl border border-gold-400/20 bg-navy-950/85 p-3.5 text-xs sm:text-sm leading-relaxed text-slate-200"><strong class="text-gold-200">💡 Giải thích &amp; Mẹo TOEIC:</strong><br>${formatPracticeExplanation(q.explanation)}</div>` : ""}
    </div>
  `;
}

async function nextPracticeQuestion() {
  if (pQuizIdx + 1 < pQuizList.length) {
    pQuizIdx++;
    renderPracticeQuestion();
  } else {
    await finishPracticeQuiz();
  }
}

async function finishPracticeQuiz() {
  const total = pQuizList.length || 1;
  const acc = Math.round((pQuizCorrect / total) * 100);
  const body = document.getElementById("pquiz-body");

  const lessonObj = BOOK_CURRICULUM.find(b => b.id === Number(activePracticeLessonId));
  const label = activeAssignment
    ? `Bài được giao: ${activeAssignment.title}`
    : activeMixedSetId === "WRONG"
    ? "Ôn câu đã sai"
    : activeMixedSetId
    ? `Luyện tập hỗn hợp ${activeMixedSetId}`
    : activePracticeLessonId === "RANDOM"
    ? "Bài tập Ngẫu nhiên Tổng hợp"
    : (lessonObj ? `Bài ${lessonObj.id}: ${lessonObj.title.replace(/^BÀI\s*\d+:\s*/i, "")}` : `Bài ${activePracticeLessonId}`);

  const actType = practiceDiffFilter === "easy" ? "practice_easy" : (practiceDiffFilter === "hard" ? "practice_hard" : "practice_medium");
  await awardXPAndLog(pQuizXpEarned, actType, label, pQuizCorrect, total);
  if (activeMixedSetId && activeMixedSetId !== "WRONG") saveMixedBest(activeMixedSetId, pQuizCorrect, total);
  if (activeAssignment && typeof submitAssignmentResult === "function") await submitAssignmentResult(pQuizCorrect, total);

  body.innerHTML = `
    <div class="mx-auto max-w-xl rounded-3xl border border-gold-400/35 bg-navy-950/90 p-7 text-center space-y-6">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl gold-gradient-bg text-3xl shadow-xl">🏆</div>
      <div>
        <h3 class="font-display text-2xl font-black text-cream-50">Hoàn thành lượt luyện tập!</h3>
        <p class="mt-1.5 text-xs sm:text-sm text-slate-300">
          ${currentUser ? "Điểm XP & lịch sử đã tự động cộng vào Đua Rank 2 tuần và Phân tích điểm yếu!" : "Đăng nhập để lưu XP và theo dõi tiến độ trên mọi thiết bị."}
        </p>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black ${acc >= 75 ? "text-emerald-400" : "text-amber-300"}">${acc}%</p>
          <p class="text-[11px] text-slate-400">Chính xác</p>
        </div>
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black text-cream-50">${pQuizCorrect}/${total}</p>
          <p class="text-[11px] text-slate-400">Số câu đúng</p>
        </div>
        <div class="rounded-xl border border-gold-400/25 bg-navy-900 p-3.5">
          <p class="font-display text-xl font-black gold-gradient-text">+${pQuizXpEarned} XP</p>
          <p class="text-[11px] text-slate-400">Điểm thưởng</p>
        </div>
      </div>
      <div class="flex flex-wrap justify-center gap-3">
        ${activeMixedSetId !== "WRONG" && getWrongQuestions().length ? `<button onclick="openWrongReview()" class="rounded-xl border border-rose-400/45 bg-rose-500/10 px-6 py-3 text-sm font-extrabold text-rose-200 hover:bg-rose-500/20">🔁 Ôn câu đã sai (${getWrongQuestions().length})</button>` : ""}
        ${activeAssignment ? `<button onclick="leaveAssignment()" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] transition hover:brightness-105">← Về danh sách bài</button>` : `<button onclick="startPracticeQuizSession()" class="gold-gradient-bg rounded-xl px-6 py-3 text-sm font-extrabold text-[#0A1526] transition hover:brightness-105">
          ${activeMixedSetId === "WRONG" ? "🔁 Ôn tiếp câu còn sai" : activeMixedSetId ? "🔁 Làm lại bộ này" : "🔀 Luyện bộ câu hỏi mới (Không lặp)"}
        </button>`}
        ${activeAssignment ? "" : `<button onclick="${activeMixedSetId && activeMixedSetId !== "WRONG" ? "openMixedPractice()" : "renderPracticeLessonsGrid()"}" class="rounded-xl border border-gold-400/30 bg-navy-900 px-6 py-3 text-sm font-bold text-gold-200 hover:bg-navy-800">
          ${activeMixedSetId && activeMixedSetId !== "WRONG" ? "← Chọn bộ khác" : "← Chọn bài khác"}
        </button>`}
      </div>
    </div>
  `;
}