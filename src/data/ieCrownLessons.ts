// d:\App\english\src\data\ieCrownLessons.ts
// TypeScript / ieCrownLessons.ts / Browser & Vitest / 18 Bài Học 4 Kỹ Năng IE CROWN (4 Listening, 4 Reading, 4 Writing, 6 Speaking)

import type {
  ListeningLesson,
  ReadingLesson,
  SpeakingLesson,
  WritingLesson,
} from '../types';

// =============================================================================
// 1. LISTENING (4 BÀI — BÁM SÁT BASIC IELTS LISTENING)
// =============================================================================
export const IE_CROWN_LISTENING_LESSONS: ListeningLesson[] = [
  {
    id: 'iec_lis_act1_names',
    act: 1,
    bandTarget: 'Band 3.5 – 4.5',
    title: '[IE CROWN] Basic Listening: Đánh Vần Tên & Địa Điểm',
    subtitle: 'Luyện bắt chính xác tên riêng, đánh vần chữ cái và địa chỉ theo Basic IELTS Listening.',
    mode: 'ielts-part',
    accent: 'en-GB',
    durationLabel: '4 phút',
    xpReward: 60,
    transcriptLines: [
      {
        speaker: 'Receptionist',
        en: 'Good morning, Crown Language Centre. May I take your surname to register for the foundation course?',
        vi: 'Chào buổi sáng, Trung tâm Ngôn ngữ Crown. Tôi có thể xin họ của bạn để đăng ký khóa nền tảng không?',
      },
      {
        speaker: 'Student',
        en: 'Sure, my name is Claire Thornton. That is spelled T-H-O-R-N-T-O-N.',
        vi: 'Vâng, tên tôi là Claire Thornton. Đánh vần là T-H-O-R-N-T-O-N.',
      },
      {
        speaker: 'Receptionist',
        en: 'Thank you, Ms Thornton. And where do you currently live?',
        vi: 'Cảm ơn cô Thornton. Và hiện tại cô đang sống ở đâu?',
      },
      {
        speaker: 'Student',
        en: 'I live at 42 Maple Avenue, near the central bus station. My postcode is CB4 2LN.',
        vi: 'Tôi sống ở số 42 Đại lộ Maple, gần bến xe buýt trung tâm. Mã bưu chính của tôi là CB4 2LN.',
      },
    ],
    questions: [
      {
        id: 'iec_lq1_1',
        type: 'fill',
        prompt: 'Điền chính xác HỌ (surname) của học viên:',
        answer: 'Thornton',
        acceptedAnswers: ['thornton', 'THORNTON'],
        explanationVi: 'Học viên đánh vần rõ ràng từng chữ cái: T-H-O-R-N-T-O-N.',
      },
      {
        id: 'iec_lq1_2',
        type: 'mcq',
        prompt: 'Địa chỉ nhà của học viên nằm ở đâu?',
        options: ['24 Maple Street', '42 Maple Avenue', '42 Market Avenue', '14 Maple Road'],
        answer: '42 Maple Avenue',
        explanationVi: 'Học viên nói rõ: "I live at 42 Maple Avenue, near the central bus station."',
      },
      {
        id: 'iec_lq1_3',
        type: 'fill',
        prompt: 'Điền mã bưu chính (postcode) của học viên:',
        answer: 'CB4 2LN',
        acceptedAnswers: ['cb4 2ln', 'CB42LN', 'cb42ln'],
        explanationVi: 'Câu cuối nhắc rõ: "My postcode is CB4 2LN."',
      },
    ],
  },
  {
    id: 'iec_lis_act2_dates',
    act: 2,
    bandTarget: 'Band 4.5 – 5.5',
    title: '[IE CROWN] Basic Listening: Thời Gian, Ngày Tháng & Giá Tiền',
    subtitle: 'Bắt bẫy con số, ngày khởi hành, giờ mở cửa và chi phí theo Unit 2 Basic IELTS Listening.',
    mode: 'ielts-part',
    accent: 'en-GB',
    durationLabel: '4 phút',
    xpReward: 75,
    transcriptLines: [
      {
        speaker: 'Agent',
        en: 'Welcome to Riverside Travel. Our coastal day trip departs on Saturday the 18th of July.',
        vi: 'Chào mừng đến Riverside Travel. Chuyến đi biển trong ngày của chúng tôi khởi hành vào thứ Bảy ngày 18 tháng 7.',
      },
      {
        speaker: 'Caller',
        en: 'Great! What time does the coach leave, and how much is a student ticket?',
        vi: 'Tuyệt! Xe khách khởi hành lúc mấy giờ và vé sinh viên giá bao nhiêu?',
      },
      {
        speaker: 'Agent',
        en: 'We used to leave at 8:15, but this summer the coach leaves earlier at 7:45 a.m. A standard ticket is 45 pounds, while students pay 32 pounds including lunch.',
        vi: 'Trước đây chúng tôi xuất phát lúc 8:15, nhưng mùa hè này xe chạy sớm hơn lúc 7:45 sáng. Vé tiêu chuẩn là 45 bảng, còn sinh viên trả 32 bảng đã gồm bữa trưa.',
      },
      {
        speaker: 'Caller',
        en: 'Lovely. Please reserve two student seats for me.',
        vi: 'Tuyệt vời. Vui lòng đặt cho tôi hai suất sinh viên nhé.',
      },
    ],
    questions: [
      {
        id: 'iec_lq2_1',
        type: 'mcq',
        prompt: 'Chuyến đi biển khởi hành vào ngày nào?',
        options: ['Saturday 8th July', 'Saturday 18th July', 'Sunday 18th June', 'Friday 18th July'],
        answer: 'Saturday 18th July',
        explanationVi: 'Nhân viên nói rõ: "departs on Saturday the 18th of July".',
      },
      {
        id: 'iec_lq2_2',
        type: 'fill',
        prompt: 'Mùa hè này xe khách khởi hành lúc mấy giờ sáng? (VD: 7:45)',
        answer: '7:45',
        acceptedAnswers: ['7:45', '7:45 am', '7:45 a.m.', '07:45'],
        explanationVi: 'Chú ý bẫy tự sửa (distractor): 8:15 là giờ cũ, giờ mới mùa hè là 7:45 a.m.',
      },
      {
        id: 'iec_lq2_3',
        type: 'fill',
        prompt: 'Giá một vé sinh viên là bao nhiêu bảng Anh? (chỉ điền số)',
        answer: '32',
        acceptedAnswers: ['32', '32 pounds', '£32'],
        explanationVi: 'Vé tiêu chuẩn 45 bảng, còn sinh viên trả 32 bảng ("students pay 32 pounds").',
      },
    ],
  },
  {
    id: 'iec_lis_act3_body',
    act: 3,
    bandTarget: 'Band 5.5 – 6.0',
    title: '[IE CROWN] Basic Listening: Hệ Thống Cơ Thể & Sức Khỏe',
    subtitle: 'Bài giảng ngắn về hệ miễn dịch, giấc ngủ và dinh dưỡng theo chủ đề Body Systems.',
    mode: 'ielts-part',
    accent: 'en-US',
    durationLabel: '5 phút',
    xpReward: 95,
    transcriptLines: [
      {
        speaker: 'Lecturer',
        en: 'Today we examine how daily habits protect the human immune system. Many students underestimate the power of deep sleep.',
        vi: 'Hôm nay chúng ta tìm hiểu cách thói quen hằng ngày bảo vệ hệ miễn dịch con người. Nhiều sinh viên đánh giá thấp sức mạnh của giấc ngủ sâu.',
      },
      {
        speaker: 'Lecturer',
        en: 'During seven to eight hours of restful sleep, the body releases special proteins that repair damaged cells and fight off infections.',
        vi: 'Trong 7 đến 8 tiếng ngủ sâu, cơ thể tiết ra các protein đặc biệt giúp phục hồi tế bào tổn thương và chống lại nhiễm trùng.',
      },
      {
        speaker: 'Lecturer',
        en: 'In addition, drinking roughly two litres of water and eating a balanced diet rich in leafy greens helps maintain steady energy levels throughout the day.',
        vi: 'Ngoài ra, uống khoảng hai lít nước và ăn chế độ cân bằng giàu rau xanh giúp duy trì mức năng lượng ổn định suốt cả ngày.',
      },
    ],
    questions: [
      {
        id: 'iec_lq3_1',
        type: 'mcq',
        prompt: 'Trong lúc ngủ sâu, cơ thể tiết ra chất gì để phục hồi tế bào?',
        options: ['Hormones', 'Special proteins', 'Vitamins', 'Antibiotics'],
        answer: 'Special proteins',
        explanationVi: 'Bài giảng nêu rõ: "the body releases special proteins that repair damaged cells".',
      },
      {
        id: 'iec_lq3_2',
        type: 'fill',
        prompt: 'Giảng viên khuyên uống khoảng bao nhiêu lít nước mỗi ngày? (điền số)',
        answer: '2',
        acceptedAnswers: ['2', 'two', '2 litres', 'two litres', '2 liters'],
        explanationVi: 'Đoạn cuối nhắc: "drinking roughly two litres of water".',
      },
    ],
  },
  {
    id: 'iec_lis_act4_inventions',
    act: 4,
    bandTarget: 'Band 6.0 – 7.0',
    title: '[IE CROWN] Basic Listening: Những Phát Minh Thay Đổi Thế Giới',
    subtitle: 'Luyện nghe học thuật IELTS Part 4 về lịch sử phát minh theo chủ đề Famous Inventions.',
    mode: 'ielts-part',
    accent: 'en-GB',
    durationLabel: '5 phút',
    xpReward: 115,
    transcriptLines: [
      {
        speaker: 'Professor',
        en: 'Few inventions transformed human knowledge as dramatically as the printing press, developed by Johannes Gutenberg around 1440.',
        vi: 'Rất ít phát minh làm thay đổi tri thức nhân loại mạnh mẽ như máy in do Johannes Gutenberg phát triển vào khoảng năm 1440.',
      },
      {
        speaker: 'Professor',
        en: 'Before this breakthrough, books had to be copied entirely by hand, which made them extraordinarily expensive and accessible only to wealthy elites.',
        vi: 'Trước bước đột phá này, sách phải được chép hoàn toàn bằng tay, khiến chúng cực kỳ đắt đỏ và chỉ tầng lớp giàu có mới tiếp cận được.',
      },
      {
        speaker: 'Professor',
        en: 'By using movable metal type, Gutenberg drastically reduced production costs, sparking a rapid rise in literacy and scientific exchange across Europe.',
        vi: 'Bằng cách dùng chữ in kim loại rời, Gutenberg đã giảm mạnh chi phí sản xuất, châm ngòi cho sự gia tăng nhanh chóng tỷ lệ biết chữ và trao đổi khoa học khắp châu Âu.',
      },
    ],
    questions: [
      {
        id: 'iec_lq4_1',
        type: 'fill',
        prompt: 'Máy in của Johannes Gutenberg được phát triển vào khoảng năm nào?',
        answer: '1440',
        acceptedAnswers: ['1440', 'around 1440'],
        explanationVi: 'Câu mở đầu nêu rõ: "developed by Johannes Gutenberg around 1440".',
      },
      {
        id: 'iec_lq4_2',
        type: 'mcq',
        prompt: 'Công nghệ cốt lõi nào giúp Gutenberg giảm mạnh chi phí in sách?',
        options: ['Wooden blocks', 'Hand-carved stone', 'Movable metal type', 'Steam power'],
        answer: 'Movable metal type',
        explanationVi: 'Đoạn cuối nói rõ: "By using movable metal type, Gutenberg drastically reduced production costs".',
      },
    ],
  },
];

// =============================================================================
// 2. READING (4 BÀI — VOCABULARY FOR IELTS + FOUNDATION GRAMMARBOOK)
// =============================================================================
export const IE_CROWN_READING_LESSONS: ReadingLesson[] = [
  {
    id: 'iec_read_act1_health',
    act: 1,
    bandTarget: 'Band 4.0 – 4.5',
    title: '[IE CROWN] Chế Độ Ăn Cân Bằng & Lối Sống Năng Động',
    topic: 'IE CROWN · Health & Lifestyle',
    readingMinutes: 5,
    xpReward: 65,
    paragraphs: [
      'In modern cities, many young adults rely heavily on processed food because of their busy work schedules. Although ready-made meals save time, eating too much sugar and salt gradually weakens the immune system and lowers daily stamina.',
      'Health experts emphasize that adopting a balanced diet does not require expensive ingredients. Simple home-cooked meals with fresh vegetables, whole grains, and lean protein are far more nutritious than packaged snacks.',
      'Equally important is breaking away from a sedentary lifestyle. Walking for thirty minutes a day or cycling to work can significantly improve both physical health and mental well-being.',
    ],
    glossary: {
      'processed food': { ipa: '/ˈprəʊ.sest fuːd/', meaningVi: 'thực phẩm chế biến sẵn', vocabId: 'iec_v_56' },
      'immune system': { ipa: '/ɪˈmjuːn ˌsɪs.təm/', meaningVi: 'hệ miễn dịch', vocabId: 'iec_v_55' },
      'balanced diet': { ipa: '/ˌbæl.ənst ˈdaɪ.ət/', meaningVi: 'chế độ ăn cân bằng', vocabId: 'iec_v_51' },
      nutritious: { ipa: '/njuːˈtrɪʃ.əs/', meaningVi: 'giàu dinh dưỡng', vocabId: 'iec_v_53' },
      'sedentary lifestyle': { ipa: '/ˈsed.ən.tər.i ˈlaɪf.staɪl/', meaningVi: 'lối sống ít vận động', vocabId: 'iec_v_52' },
    },
    questions: [
      {
        id: 'iec_rq1_1',
        type: 'tfng',
        prompt: 'Eating a balanced diet always requires buying expensive imported ingredients.',
        options: ['TRUE', 'FALSE', 'NOT GIVEN'],
        answer: 'FALSE',
        evidenceQuote: 'Health experts emphasize that adopting a balanced diet does not require expensive ingredients.',
        explanationVi: 'Đoạn 2 khẳng định rõ chế độ ăn cân bằng KHÔNG đòi hỏi nguyên liệu đắt tiền -> FALSE.',
      },
      {
        id: 'iec_rq1_2',
        type: 'mcq',
        prompt: 'Theo bài đọc, việc đi bộ 30 phút mỗi ngày giúp cải thiện điều gì?',
        options: [
          'Chỉ cải thiện thể lực',
          'Cả sức khỏe thể chất lẫn tinh thần',
          'Chỉ giúp ngủ ngon hơn',
          'Thay thế hoàn toàn chế độ ăn',
        ],
        answer: 'Cả sức khỏe thể chất lẫn tinh thần',
        evidenceQuote: 'Walking for thirty minutes a day or cycling to work can significantly improve both physical health and mental well-being.',
        explanationVi: 'Câu cuối đoạn 3 nêu rõ "both physical health and mental well-being".',
      },
    ],
  },
  {
    id: 'iec_read_act2_relationships',
    act: 2,
    bandTarget: 'Band 4.5 – 5.5',
    title: '[IE CROWN] Gia Đình Hiện Đại & Khoảng Cách Thế Hệ',
    topic: 'IE CROWN · Friends & Relationships',
    readingMinutes: 6,
    xpReward: 80,
    paragraphs: [
      'Over the past three decades, family structures in many Asian countries have shifted noticeably. While earlier generations commonly lived in an extended family under one roof, young couples today are more likely to form smaller nuclear households in urban areas.',
      'This change brings greater independence, yet it can also widen the generation gap between parents and children. Older family members often value traditional routines, whereas younger people prioritize flexible careers and digital communication.',
      'Nevertheless, sociologists note that a tight-knit bond does not depend solely on physical distance. Regular phone calls, weekend visits, and honest conversations help relatives stay trustworthy pillars of emotional support.',
    ],
    glossary: {
      'extended family': { ipa: '/ɪkˌsten.dɪd ˈfæm.əl.i/', meaningVi: 'đại gia đình nhiều thế hệ', vocabId: 'iec_v_48' },
      'generation gap': { ipa: '/ˌdʒen.əˈreɪ.ʃən ɡæp/', meaningVi: 'khoảng cách thế hệ', vocabId: 'iec_v_50' },
      'tight-knit': { ipa: '/ˌtaɪtˈnɪt/', meaningVi: 'gắn bó khăng khít', vocabId: 'iec_v_45' },
      trustworthy: { ipa: '/ˈtrʌstˌwɜː.ði/', meaningVi: 'đáng tin cậy', vocabId: 'iec_v_42' },
    },
    questions: [
      {
        id: 'iec_rq2_1',
        type: 'tfng',
        prompt: 'Young couples today are more likely to live in smaller nuclear households than earlier generations.',
        options: ['TRUE', 'FALSE', 'NOT GIVEN'],
        answer: 'TRUE',
        evidenceQuote: 'young couples today are more likely to form smaller nuclear households in urban areas.',
        explanationVi: 'Đoạn 1 xác nhận trực tiếp xu hướng chuyển từ đại gia đình sang gia đình hạt nhân -> TRUE.',
      },
      {
        id: 'iec_rq2_2',
        type: 'tfng',
        prompt: 'All sociologists agree that living far apart permanently destroys family bonds.',
        options: ['TRUE', 'FALSE', 'NOT GIVEN'],
        answer: 'FALSE',
        evidenceQuote: 'sociologists note that a tight-knit bond does not depend solely on physical distance.',
        explanationVi: 'Đoạn 3 nêu rõ sự gắn bó không phụ thuộc duy nhất vào khoảng cách địa lý -> FALSE.',
      },
    ],
  },
  {
    id: 'iec_read_act3_education',
    act: 3,
    bandTarget: 'Band 5.5 – 6.5',
    title: '[IE CROWN] Kinh Nghiệm Thực Tế & Chương Trình Học Hiện Đại',
    topic: 'IE CROWN · Studies & School',
    readingMinutes: 7,
    xpReward: 100,
    paragraphs: [
      'Universities worldwide are rethinking how their curriculum prepares graduates for a rapidly changing job market. For decades, academic performance was measured almost exclusively through written exams that rewarded memorization.',
      'Today, employers increasingly look for candidates who combine theoretical knowledge with hands-on experience. Students who participate in internships or extracurricular projects tend to develop stronger communication skills and self-discipline.',
      'Moreover, studying alongside peers from diverse backgrounds helps learners broaden their horizons, enabling them to adapt smoothly when they transition into demanding professional environments.',
    ],
    glossary: {
      curriculum: { ipa: '/kəˈrɪk.jə.ləm/', meaningVi: 'chương trình giảng dạy', vocabId: 'iec_v_12' },
      'academic performance': { ipa: '/ˌæk.əˈdem.ɪk pəˈfɔː.məns/', meaningVi: 'thành tích học tập', vocabId: 'iec_v_20' },
      'hands-on experience': { ipa: '/ˌhændzˈɒn ɪkˈspɪə.ri.əns/', meaningVi: 'kinh nghiệm thực hành trực tiếp', vocabId: 'iec_v_18' },
      'self-discipline': { ipa: '/ˌselfˈdɪs.ə.plɪn/', meaningVi: 'tính kỷ luật tự giác', vocabId: 'iec_v_17' },
    },
    questions: [
      {
        id: 'iec_rq3_1',
        type: 'mcq',
        prompt: 'Nhà tuyển dụng ngày nay ưu tiên ứng viên có sự kết hợp giữa hai yếu tố nào?',
        options: [
          'Điểm thi viết cao và học bổng toàn phần',
          'Kiến thức lý thuyết và kinh nghiệm thực hành trực tiếp',
          'Bằng cấp nước ngoài và nhiều năm kinh nghiệm quản lý',
          'Khả năng ghi nhớ nhanh và làm việc độc lập',
        ],
        answer: 'Kiến thức lý thuyết và kinh nghiệm thực hành trực tiếp',
        evidenceQuote: 'employers increasingly look for candidates who combine theoretical knowledge with hands-on experience.',
        explanationVi: 'Đoạn 2 nói rõ: "combine theoretical knowledge with hands-on experience".',
      },
      {
        id: 'iec_rq3_2',
        type: 'tfng',
        prompt: 'Written exams have been completely abolished by every university worldwide.',
        options: ['TRUE', 'FALSE', 'NOT GIVEN'],
        answer: 'NOT GIVEN',
        evidenceQuote: 'Universities worldwide are rethinking how their curriculum prepares graduates for a rapidly changing job market.',
        explanationVi: 'Bài chỉ nói các trường đang xem xét lại chương trình học, không hề nhắc tới việc bãi bỏ hoàn toàn thi viết -> NOT GIVEN.',
      },
    ],
  },
  {
    id: 'iec_read_act4_travel',
    act: 4,
    bandTarget: 'Band 6.5 – 7.0',
    title: '[IE CROWN] Du Lịch Bền Vững & Tránh Quá Tải Mùa Cao Điểm',
    topic: 'IE CROWN · Travel & Holiday',
    readingMinutes: 8,
    xpReward: 120,
    paragraphs: [
      'As international flights have become more affordable, popular coastal towns and historic landmarks have struggled with overtourism during the peak season. Crowded streets and inflated accommodation prices often turn once-charming destinations into commercialized tourist traps.',
      'In response, a growing number of travellers are designing slower itineraries that take them off the beaten track. Instead of rushing through five cities in a week, they choose to stay longer in smaller communities, tasting local delicacies and supporting family-run homestays.',
      'This shift towards mindful travel not only allows visitors to immerse themselves in authentic traditions, but also distributes economic benefits more evenly across rural regions while reducing environmental strain.',
    ],
    glossary: {
      'peak season': { ipa: '/piːk ˈsiː.zən/', meaningVi: 'mùa cao điểm du lịch', vocabId: 'iec_v_26' },
      accommodation: { ipa: '/əˌkɒm.əˈdeɪ.ʃən/', meaningVi: 'chỗ ở, lưu trú', vocabId: 'iec_v_25' },
      'tourist trap': { ipa: '/ˈtʊə.rɪst træp/', meaningVi: 'điểm du lịch bị thương mại hóa quá mức', vocabId: 'iec_v_29' },
      'off the beaten track': { ipa: '/ɒf ðə ˌbiː.tən ˈtræk/', meaningVi: 'nơi hoang sơ ít khách du lịch', vocabId: 'iec_v_24' },
    },
    questions: [
      {
        id: 'iec_rq4_1',
        type: 'mcq',
        prompt: 'Lợi ích kinh tế của xu hướng "du lịch chậm" (mindful travel) là gì?',
        options: [
          'Giảm hoàn toàn chi phí vé máy bay quốc tế',
          'Phân bổ lợi ích kinh tế đồng đều hơn cho các vùng nông thôn',
          'Giúp các chuỗi khách sạn lớn tăng giá phòng',
          'Loại bỏ hoàn toàn nhu cầu đặt chỗ ở trước',
        ],
        answer: 'Phân bổ lợi ích kinh tế đồng đều hơn cho các vùng nông thôn',
        evidenceQuote: 'distributes economic benefits more evenly across rural regions while reducing environmental strain.',
        explanationVi: 'Câu cuối đoạn 3 chỉ rõ lợi ích phân bổ kinh tế cho vùng nông thôn và giảm áp lực môi trường.',
      },
      {
        id: 'iec_rq4_2',
        type: 'tfng',
        prompt: 'Slower itineraries usually involve visiting as many major cities as possible within a single week.',
        options: ['TRUE', 'FALSE', 'NOT GIVEN'],
        answer: 'FALSE',
        evidenceQuote: 'Instead of rushing through five cities in a week, they choose to stay longer in smaller communities.',
        explanationVi: 'Đoạn 2 nói ngược lại: thay vì chạy vội qua 5 thành phố, họ ở lâu hơn tại cộng đồng nhỏ -> FALSE.',
      },
    ],
  },
];

// =============================================================================
// 3. WRITING (4 BÀI — 11 LESSON SLIDES + FOUNDATION GRAMMARBOOK + EXTRA)
// =============================================================================
export const IE_CROWN_WRITING_LESSONS: WritingLesson[] = [
  {
    id: 'iec_wri_act1_grammar_core',
    act: 1,
    bandTarget: 'Band 3.5 – 4.5',
    taskType: 'Foundation',
    title: '[IE CROWN] Luyện Câu Chuẩn: Tính Từ -ed/-ing, Giới Từ & Mạo Từ',
    promptEn:
      'Write a short paragraph (80–110 words) describing an interesting class or workshop you attended recently. Use at least two -ed/-ing adjectives, accurate prepositions of time/place (in/on/at), and correct articles (a/an/the).',
    promptVi:
      'Viết một đoạn văn ngắn (80–110 từ) mô tả một buổi học hoặc hội thảo thú vị bạn vừa tham gia. Ứng dụng trực tiếp Lesson 2 (tính từ -ed/-ing) và Lesson 3 (giới từ in/on/at & mạo từ a/an/the).',
    minWords: 80,
    recommendedMinutes: 15,
    xpReward: 70,
    outlineVi: [
      'Câu 1: Giới thiệu buổi học diễn ra khi nào (at/on/in) và ở đâu (at/in).',
      'Câu 2–3: Mô tả nội dung buổi học (dùng tính từ -ing: interesting, fascinating) và cảm xúc của bạn (dùng -ed: excited, inspired).',
      'Câu 4–5: Nêu một kiến thức cụ thể bạn học được (chú ý mạo từ a/an khi nhắc lần đầu, the khi nhắc lại).',
    ],
    usefulPhrases: [
      { en: 'On Saturday morning, I attended a workshop at...', vi: 'Sáng thứ Bảy, tôi tham gia một hội thảo tại...' },
      { en: 'The lesson was truly fascinating, so I felt inspired.', vi: 'Bài học thực sự cuốn hút nên tôi cảm thấy đầy cảm hứng.' },
      { en: 'At first, I was a bit confused, but later...', vi: 'Ban đầu tôi hơi bối rối, nhưng sau đó...' },
    ],
    sampleAnswer:
      'On Saturday morning, I attended an English grammar workshop at a small language centre in my city. At first, I felt a bit nervous because I had not studied in a group for months. However, the teacher gave a fascinating explanation about articles and prepositions, so the whole class felt relaxed and motivated. During the session, I practiced writing short sentences with a partner sitting next to me. By the end of the lesson at 11 a.m., I was amazed by how clear the rules had become.',
    sampleHighlightsVi: [
      'Dùng chính xác bộ giới từ thời gian & nơi chốn: On Saturday morning, at a small language centre, in my city, at 11 a.m.',
      'Phân biệt chuẩn -ing (fascinating explanation) và -ed (nervous, relaxed, motivated, amazed).',
      'Dùng đúng mạo từ a/an lần đầu (an English grammar workshop, a partner) và the khi đã xác định (the teacher, the lesson).',
    ],
    checklistVi: [
      'Có ít nhất 2 cặp tính từ -ed và -ing dùng đúng chủ thể (vật -ing / người -ed).',
      'Kiểm tra giới từ thời gian: IN (tháng/năm), ON (thứ/ngày), AT (giờ).',
      'Kiểm tra mạo từ trước mọi danh từ đếm được số ít.',
    ],
  },
  {
    id: 'iec_wri_act2_comparison_tenses',
    act: 2,
    bandTarget: 'Band 4.5 – 5.5',
    taskType: 'Foundation',
    title: '[IE CROWN] Viết Đoạn So Sánh & Các Thì Hoàn Thành',
    promptEn:
      'Write a paragraph (110–140 words) comparing how you studied English two years ago with how you study today. Use comparative structures (Lesson 4) and Present Perfect / Past Perfect tenses (Lesson 7).',
    promptVi:
      'Viết một đoạn văn (110–140 từ) so sánh cách bạn học tiếng Anh 2 năm trước với hiện tại. Ứng dụng Lesson 4 (So sánh hơn, so sánh kép) và Lesson 7 (Hiện tại hoàn thành / Quá khứ hoàn thành).',
    minWords: 110,
    recommendedMinutes: 18,
    xpReward: 85,
    outlineVi: [
      'Câu chủ đề: Khẳng định thói quen học hiện tại hiệu quả hơn nhiều so với trước đây.',
      'Quá khứ: Kể ngắn gọn trước khi theo khóa IE CROWN bạn từng học thế nào (Past Perfect / Past Simple).',
      'So sánh hiện tại: Dùng so sánh hơn (much more structured than...) và Hiện tại hoàn thành (I have built...).',
      'Kết đoạn: Dùng 1 câu so sánh kép (The more..., the more...).',
    ],
    usefulPhrases: [
      { en: 'Before I joined this course, I had rarely practiced...', vi: 'Trước khi tham gia khóa này, tôi hiếm khi luyện...' },
      { en: 'My current routine is far more effective than...', vi: 'Lịch học hiện tại của tôi hiệu quả hơn nhiều so với...' },
      { en: 'The more regularly I revise, the faster I remember...', vi: 'Tôi ôn tập càng đều thì tôi nhớ càng nhanh...' },
    ],
    sampleAnswer:
      'My approach to learning English today is far more systematic and productive than it was two years ago. Before I joined a structured foundation course, I had only memorized random vocabulary lists without practicing real speaking or writing tasks. As a result, my overall progress was much slower than I had expected, and I often felt discouraged during mock exams. Since last year, however, I have built a disciplined daily study routine that combines active listening, grammar review, and spaced-repetition flashcard revision. Although balancing evening study with a demanding workload is still challenging, I have noticed significant improvement in both my accuracy and fluency. Indeed, the more consistently I practice each week, the more natural and enjoyable English feels to me.',
    sampleHighlightsVi: [
      'Dùng chuẩn Quá khứ hoàn thành (Before I joined..., I had only memorized...) cho hành động xảy ra trước.',
      'Dùng Hiện tại hoàn thành (Since last year, I have built / have noticed) cho kết quả kéo dài tới nay.',
      'Kết đoạn bằng cấu trúc so sánh kép ăn điểm (The more consistently..., the more natural...).',
    ],
    checklistVi: [
      'Không dùng Quá khứ đơn khi có "since + mốc thời gian" (phải dùng Present Perfect).',
      'Có ít nhất 1 cấu trúc so sánh hơn nhấn mạnh (much/far more...) và 1 câu so sánh kép.',
      'Kiểm tra sự hòa hợp chủ - vị (Subject-Verb Agreement).',
    ],
  },
  {
    id: 'iec_wri_act3_quantifiers_relative',
    act: 3,
    bandTarget: 'Band 5.5 – 6.5',
    taskType: 'Task 1',
    title: '[IE CROWN] Task 1: Lượng Từ & Mệnh Đề Quan Hệ Mô Tả Xu Hướng',
    promptEn:
      'Write an overview and one body paragraph (140–170 words) describing a survey showing how university students spend their leisure time: 45% use smartphones, 28% play sports, 18% read books, and only 9% attend cultural clubs. Use quantifiers (Lesson 10) and relative clauses (Lesson 16+17).',
    promptVi:
      'Viết phần Tổng quan (Overview) và 1 đoạn Thân bài (140–170 từ) mô tả khảo sát cách sinh viên dùng thời gian rảnh (45% điện thoại, 28% thể thao, 18% đọc sách, 9% CLB văn hóa). Ứng dụng Lesson 10 (Lượng từ) và Lesson 16+17 (Mệnh đề quan hệ).',
    minWords: 140,
    recommendedMinutes: 20,
    xpReward: 105,
    outlineVi: [
      'Overview: Nêu xu hướng nổi bật nhất (phần lớn sinh viên chọn điện thoại, rất ít tham gia CLB văn hóa).',
      'Body: Trình bày nhóm cao nhất (45% & 28%) dùng mệnh đề quan hệ xác định/không xác định (, which accounts for...).',
      'So sánh nhóm thấp hơn (18% & 9%) dùng lượng từ chính xác (a smaller proportion, relatively few students).',
    ],
    usefulPhrases: [
      { en: 'Overall, the vast majority of respondents...', vi: 'Nhìn chung, phần lớn người tham gia khảo sát...' },
      { en: '..., which accounts for nearly half of the total.', vi: '..., chiếm gần một nửa tổng số.' },
      { en: 'In contrast, relatively few students choose...', vi: 'Ngược lại, tương đối ít sinh viên chọn...' },
    ],
    sampleAnswer:
      'Overall, digital entertainment is by far the most dominant pastime among university students, whereas relatively few participants spend their free time attending cultural clubs. In addition, the combined share of smartphone use and sports accounts for nearly three-quarters of all respondents.\n\nLooking at the figures in detail, using smartphones ranks first at 45%, which represents almost half of all students who took part in the survey. Playing sports is the second most common activity, chosen by 28% of respondents who prefer staying physically active and relieving academic pressure after lectures. In comparison, a smaller proportion of learners (18%) enjoy reading books during their leisure hours, either for personal pleasure or self-improvement. Finally, cultural clubs attract the lowest figure, with only 9% of students participating in these organized events, suggesting that traditional group hobbies are considerably less appealing than screen-based or athletic pursuits.',
    sampleHighlightsVi: [
      'Dùng Mệnh đề quan hệ không xác định (, which represents...) và rút gọn mệnh đề quan hệ (chosen by 28%, taking part in).',
      'Dùng chính xác lượng từ học thuật: relatively few participants, a smaller proportion of learners.',
      'Tránh hoàn toàn văn phong thân mật (không viết "a lot of kids").',
    ],
    checklistVi: [
      'Có đoạn Overview không chứa số liệu chi tiết.',
      'Có ít nhất 2 mệnh đề quan hệ (1 đầy đủ, 1 rút gọn V-ing hoặc V3/ed).',
      'Dùng đúng sắc thái lượng từ (few / a smaller proportion / the majority of).',
    ],
  },
  {
    id: 'iec_wri_act4_academic_style',
    act: 4,
    bandTarget: 'Band 6.5 – 7.0',
    taskType: 'Task 2',
    title: '[IE CROWN] Task 2: Phong Cách Học Thuật, Câu Phức & Hedging',
    promptEn:
      'Many people believe that maintaining a healthy lifestyle is entirely an individual responsibility, while others argue that governments should play a larger role. Discuss both views and give your own opinion (220–260 words). Apply formal style, nominalization, and hedging (Lesson 12 & Lesson 19).',
    promptVi:
      'Nhiều người cho rằng duy trì lối sống lành mạnh hoàn toàn là trách nhiệm cá nhân, trong khi người khác cho rằng chính phủ nên đóng vai trò lớn hơn. Thảo luận hai quan điểm (220–260 từ), áp dụng Lesson 12 (Phrases & Clauses) và Lesson 19 (Phong cách học thuật & Hedging).',
    minWords: 220,
    recommendedMinutes: 35,
    xpReward: 135,
    outlineVi: [
      'Mở bài: Paraphrase đề bài bằng văn phong trang trọng (tránh I think / a lot of people) + nêu rõ quan điểm cân bằng.',
      'Thân bài 1 (Trách nhiệm cá nhân): Lựa chọn chế độ ăn cân bằng và tập luyện mỗi ngày phụ thuộc vào tự giác cá nhân.',
      'Thân bài 2 (Vai trò chính phủ): Đầu tư y tế dự phòng, không gian công cộng và quy định nhãn thực phẩm chế biến sẵn.',
      'Kết bài: Khẳng định cả hai phía đều thiết yếu (dùng câu phức & hedging: tends to, is likely to).',
    ],
    usefulPhrases: [
      { en: 'While personal discipline is undeniable, public policy...', vi: 'Dù kỷ luật cá nhân là không thể phủ nhận, chính sách công...' },
      { en: 'This measure is likely to encourage healthier habits.', vi: 'Biện pháp này có khả năng khuyến khích thói quen lành mạnh hơn.' },
      { en: 'Despite widespread awareness of health risks, ...', vi: 'Mặc dù nhận thức về rủi ro sức khỏe rất phổ biến, ...' },
    ],
    sampleAnswer:
      'Whether public health depends primarily on personal choices or state intervention remains a widely debated issue in contemporary society. While individual habits undeniably shape everyday well-being, I believe that governments also bear a significant responsibility for creating a health-conscious environment in which positive choices are realistic and affordable.\n\nOn the one hand, maintaining physical fitness and mental balance largely relies on daily personal decisions. Despite widespread awareness of basic nutrition, no authority can force citizens to prepare nutritious home-cooked meals, sleep adequately, or exercise regularly. Individuals who cultivate strong self-discipline tend to avoid a sedentary lifestyle, limit sugary snacks, and manage occupational stress far more effectively than those who rely solely on external regulations. Without personal commitment, even the most generous public health campaigns are unlikely to yield lasting results.\n\nOn the other hand, systemic factors often restrict what ordinary people can achieve on their own. In densely populated cities, the rapid expansion of fast-food chains, long working hours, and the shortage of safe green parks make healthy living considerably harder for low-income families. Therefore, governments should invest proactively in preventive healthcare, subsidize fresh local produce, and enforce clearer nutritional labelling on processed food. Such well-targeted measures are likely to curb rising rates of chronic diseases and ease long-term financial pressure on public hospitals.\n\nIn conclusion, although personal accountability is essential for sustaining good health, meaningful and lasting improvements across society require active collaboration between disciplined individuals and supportive governments.',
    sampleHighlightsVi: [
      'Chuẩn Lesson 19 (Formal Style): không dùng từ viết tắt, dùng danh từ hóa (the rapid expansion of..., state intervention, personal accountability).',
      'Chuẩn Lesson 12 (Phrases vs Clauses): dùng đúng Despite + cụm danh từ (Despite widespread awareness...) và While/Although + mệnh đề.',
      'Dùng ngôn ngữ rào đón học thuật (Hedging): tend to, are likely to, largely relies on.',
    ],
    checklistVi: [
      'Không có từ viết tắt (don’t, can’t) hay từ ngữ quá thân mật (kids, stuff, lots of).',
      'Phân biệt đúng Despite/Because of (+ cụm danh từ) và Although/Because (+ S + V).',
      'Có sử dụng ngôn ngữ rào đón (tend to / may / is likely to) thay vì khẳng định tuyệt đối.',
    ],
  },
];

// =============================================================================
// 4. SPEAKING (6 BÀI — BÁM SÁT ĐÚNG 6 TOPIC SLIDES IE CROWN)
// =============================================================================
export const IE_CROWN_SPEAKING_LESSONS: SpeakingLesson[] = [
  {
    id: 'iec_spk_act1_job',
    act: 1,
    bandTarget: 'Band 4.0 – 5.0',
    part: 'Part 1',
    title: '[IE CROWN] Topic 1: Giới Thiệu Bản Thân & Công Việc (Intro & Job)',
    topic: 'IE CROWN · Intro & Job',
    prepSeconds: 15,
    speakSeconds: 60,
    xpReward: 65,
    questions: [
      'Do you work or are you a student?',
      'What do you like most about your job or daily routine?',
      'Is your workload usually heavy? How do you manage it?',
      'What kind of job would you like to do in the future?',
    ],
    sampleAnswerEn:
      'Currently, I work full-time in an office while preparing for my IELTS certificate in the evenings. Although my workload can be quite demanding at the start of the week, I really enjoy working with supportive colleagues. In the future, I hope to find an international occupation that offers both strong career prospects and a healthy work-life balance.',
    sampleAnswerVi:
      'Hiện tại tôi làm việc toàn thời gian tại văn phòng và ôn thi IELTS vào buổi tối. Dù khối lượng công việc đầu tuần có thể khá áp lực, tôi rất thích làm việc cùng những đồng nghiệp luôn hỗ trợ nhau. Trong tương lai, tôi hy vọng tìm được một công việc quốc tế có triển vọng phát triển tốt và cân bằng được với cuộc sống.',
    keyVocab: [
      { word: 'workload', ipa: '/ˈwɜːk.ləʊd/', meaningVi: 'khối lượng công việc' },
      { word: 'supportive colleagues', ipa: '/səˈpɔː.tɪv ˈkɒl.iːɡz/', meaningVi: 'đồng nghiệp luôn hỗ trợ' },
      { word: 'work-life balance', ipa: '/ˌwɜːk.laɪf ˈbæl.əns/', meaningVi: 'cân bằng công việc - cuộc sống' },
    ],
    tipsVi: [
      'Trả lời theo công thức A.R.E (Answer – Reason – Example), tránh trả lời cộc lốc 1 câu.',
      'Dùng từ nối tự nhiên như Currently, Although, In the future để câu mượt hơn.',
    ],
  },
  {
    id: 'iec_spk_act1_studies',
    act: 1,
    bandTarget: 'Band 4.0 – 5.0',
    part: 'Part 1',
    title: '[IE CROWN] Topic 3: Học Tập & Trường Học (Studies & School)',
    topic: 'IE CROWN · Studies & School',
    prepSeconds: 15,
    speakSeconds: 60,
    xpReward: 65,
    questions: [
      'What subject or major did you enjoy most at school?',
      'Do you prefer studying alone or in a group?',
      'How do you usually revise before an important exam?',
      'Did you join any extracurricular activities at school?',
    ],
    sampleAnswerEn:
      'I have always been keen on English because it helps me broaden my horizons and connect with people worldwide. When I need to revise for a big test, I prefer studying alone in a quiet room so I can stay focused. However, for creative group assignments, working with classmates gives me fresh ideas and hands-on experience.',
    sampleAnswerVi:
      'Tôi luôn rất thích môn tiếng Anh vì nó giúp tôi mở mang tầm hiểu biết và kết nối với mọi người khắp thế giới. Khi cần ôn thi lớn, tôi thích học một mình trong phòng yên tĩnh để tập trung. Tuy nhiên, với các bài tập nhóm sáng tạo, làm cùng bạn học mang lại cho tôi nhiều ý tưởng mới và kinh nghiệm thực tế.',
    keyVocab: [
      { word: 'revise', ipa: '/rɪˈvaɪz/', meaningVi: 'ôn tập kiến thức' },
      { word: 'broaden my horizons', ipa: '/ˈbrɔː.dən maɪ həˈraɪ.zənz/', meaningVi: 'mở mang tầm hiểu biết' },
      { word: 'hands-on experience', ipa: '/ˌhændzˈɒn ɪkˈspɪə.ri.əns/', meaningVi: 'kinh nghiệm thực tế' },
    ],
    tipsVi: [
      'Nêu rõ hai vế đối lập (học một mình vs học nhóm) bằng "However" giúp tự nhiên tăng độ dài câu trả lời.',
      'Chú ý chia đúng thì Hiện tại đơn cho thói quen và Quá khứ đơn khi kể chuyện hồi đi học.',
    ],
  },
  {
    id: 'iec_spk_act2_holiday',
    act: 2,
    bandTarget: 'Band 5.0 – 5.5',
    part: 'Part 1',
    title: '[IE CROWN] Topic 4: Kỳ Nghỉ & Du Lịch (Travel Holiday)',
    topic: 'IE CROWN · Travel & Holiday',
    prepSeconds: 20,
    speakSeconds: 75,
    xpReward: 80,
    questions: [
      'What do you usually do during public holidays?',
      'Do you prefer relaxing at home or going away on holiday?',
      'Do you like travelling during peak season or off-season?',
      'What is the most memorable holiday you have had?',
    ],
    sampleAnswerEn:
      'During long public holidays like Tet, I love returning to my hometown to reunite with my extended family and enjoy local delicacies. For shorter breaks, I prefer going on a quiet trip to the coast or mountains to recharge my batteries. I try to avoid peak season because accommodation gets pricey and popular beaches become far too crowded.',
    sampleAnswerVi:
      'Vào những kỳ nghỉ lễ dài như Tết, tôi thích về quê sum họp với đại gia đình và thưởng thức đặc sản địa phương. Với những kỳ nghỉ ngắn hơn, tôi thích đi một chuyến yên tĩnh ra biển hoặc lên núi để nạp lại năng lượng. Tôi cố gắng tránh mùa cao điểm vì chỗ ở đắt đỏ và các bãi biển nổi tiếng quá đông đúc.',
    keyVocab: [
      { word: 'recharge my batteries', ipa: '/ˌriːˈtʃɑːdʒ maɪ ˈbæt.ər.iz/', meaningVi: 'nạp lại năng lượng' },
      { word: 'local delicacies', ipa: '/ˈləʊ.kəl ˈdel.ɪ.kə.siz/', meaningVi: 'đặc sản địa phương' },
      { word: 'peak season', ipa: '/piːk ˈsiː.zən/', meaningVi: 'mùa cao điểm du lịch' },
    ],
    tipsVi: [
      'Kết hợp từ vựng về quê hương (ví dụ đặc sản hủ tiếu Mỹ Tho, bánh xèo...) giúp câu trả lời chân thật và dễ nhớ.',
      'Nhớ rằng "accommodation" không đếm được — không thêm -s.',
    ],
  },
  {
    id: 'iec_spk_act2_travel',
    act: 2,
    bandTarget: 'Band 5.0 – 6.0',
    part: 'Part 2',
    title: '[IE CROWN] Topic 5: Kể Về Một Chuyến Du Lịch Đáng Nhớ (Travel)',
    topic: 'IE CROWN · Travel & Holiday',
    prepSeconds: 60,
    speakSeconds: 120,
    xpReward: 95,
    questions: ['Describe a memorable trip you took recently.'],
    cueCardBullets: [
      'Where you went and who you travelled with',
      'How you planned the itinerary and what you saw there',
      'What local food or activities stood out the most',
      'And explain why this trip was so memorable to you',
    ],
    sampleAnswerEn:
      'One of the most memorable trips I have ever taken was a three-day getaway to Da Lat with two close university friends last autumn. We planned a flexible itinerary so we would not feel rushed. Instead of visiting crowded tourist traps, we rented motorbikes and rode off the beaten track to see pine forests and breathtaking mountain scenery at sunrise. In the evenings, we wandered around small neighbourhood stalls to try local delicacies like grilled rice paper and hot soy milk. That trip was unforgettable because it allowed me to completely unwind, immerse myself in nature, and strengthen my bond with my friends.',
    sampleAnswerVi:
      'Một trong những chuyến đi đáng nhớ nhất tôi từng có là chuyến nghỉ dưỡng ba ngày ở Đà Lạt cùng hai người bạn đại học thân thiết vào mùa thu năm ngoái. Chúng tôi lên lịch trình linh hoạt để không bị vội vàng. Thay vì ghé những điểm du lịch đông đúc, chúng tôi thuê xe máy đi vào những cung đường hoang sơ ngắm rừng thông và cảnh núi non ngoạn mục lúc bình minh. Buổi tối, chúng tôi dạo quanh các quán nhỏ thưởng thức đặc sản như bánh tráng nướng và sữa đậu nành nóng. Chuyến đi thật khó quên vì nó giúp tôi thư giãn trọn vẹn, hòa mình vào thiên nhiên và gắn kết hơn với bạn bè.',
    keyVocab: [
      { word: 'itinerary', ipa: '/aɪˈtɪn.ər.ər.i/', meaningVi: 'lịch trình du lịch' },
      { word: 'off the beaten track', ipa: '/ɒf ðə ˌbiː.tən ˈtræk/', meaningVi: 'nơi hoang sơ ít khách' },
      { word: 'breathtaking scenery', ipa: '/ˈbreθˌteɪ.kɪŋ ˈsiː.nər.i/', meaningVi: 'phong cảnh đẹp ngoạn mục' },
    ],
    tipsVi: [
      'Trong Part 2, kể theo trục thời gian: Trước chuyến đi (lên lịch trình) → Trong chuyến đi (cảnh đẹp, đồ ăn) → Cảm xúc đọng lại.',
      'Dùng thì Quá khứ đơn nhất quán khi kể sự kiện đã diễn ra, kết hợp 1 câu Hiện tại hoàn thành ở câu mở đầu.',
    ],
  },
  {
    id: 'iec_spk_act3_hobbies',
    act: 3,
    bandTarget: 'Band 5.5 – 6.5',
    part: 'Part 2',
    title: '[IE CROWN] Topic 6: Sở Thích & Cách Thư Giãn (Hobbies)',
    topic: 'IE CROWN · Hobbies',
    prepSeconds: 60,
    speakSeconds: 120,
    xpReward: 100,
    questions: ['Describe a hobby or leisure activity you enjoy doing in your free time.'],
    cueCardBullets: [
      'What the hobby is and when you took it up',
      'How often you do it and what equipment you need',
      'How it helps you unwind or stay healthy',
      'And explain why you would recommend this pastime to others',
    ],
    sampleAnswerEn:
      'A pastime that I am genuinely passionate about is evening jogging combined with listening to English podcasts. I took it up about a year ago when I realized my desk job was turning me into a couch potato. Nowadays, I try to run for thirty minutes four times a week in a leafy park near my house. All I need is a good pair of running shoes and my wireless earphones. Honestly, this routine feels deeply therapeutic because it lets me kill two birds with one stone: I build physical stamina while naturally improving my listening skills. I would definitely recommend it to anyone looking for a low-cost way to unwind.',
    sampleAnswerVi:
      'Một thú vui mà tôi thực sự đam mê là chạy bộ buổi tối kết hợp nghe podcast tiếng Anh. Tôi bắt đầu thói quen này khoảng một năm trước khi nhận ra công việc bàn giấy đang biến tôi thành người lười vận động. Hiện nay, tôi cố chạy 30 phút bốn lần mỗi tuần ở công viên nhiều cây xanh gần nhà. Tất cả những gì tôi cần là một đôi giày chạy tốt và tai nghe không dây. Thật lòng mà nói, thói quen này rất xoa dịu tinh thần vì giúp tôi một công đôi việc: vừa tăng sức bền thể chất vừa tự nhiên cải thiện kỹ năng nghe. Tôi chắc chắn sẽ gợi ý nó cho bất kỳ ai muốn tìm cách thư giãn ít tốn kém.',
    keyVocab: [
      { word: 'take up', ipa: '/teɪk ʌp/', meaningVi: 'bắt đầu theo đuổi sở thích' },
      { word: 'therapeutic', ipa: '/ˌθer.əˈpjuː.tɪk/', meaningVi: 'xoa dịu, chữa lành tinh thần' },
      { word: 'kill two birds with one stone', ipa: '/kɪl tuː bɜːdz wɪð wʌn stəʊn/', meaningVi: 'một công đôi việc' },
    ],
    tipsVi: [
      'Dùng 1–2 cụm động từ tự nhiên (take up, unwind) và 1 thành ngữ đúng ngữ cảnh (kill two birds with one stone) để ghi điểm Lexical Resource.',
      'Tránh chỉ liệt kê "I like running because it is good" — hãy giải thích cụ thể tác động lên cả thể chất và tinh thần.',
    ],
  },
  {
    id: 'iec_spk_act3_friends',
    act: 3,
    bandTarget: 'Band 5.5 – 6.5',
    part: 'Part 3',
    title: '[IE CROWN] Topic 7: Bạn Bè & Các Mối Quan Hệ (Friends)',
    topic: 'IE CROWN · Friends & Relationships',
    prepSeconds: 20,
    speakSeconds: 90,
    xpReward: 105,
    questions: [
      'What qualities do you think make someone a truly trustworthy friend?',
      'Why do childhood friends sometimes drift apart as they grow older?',
      'Do you think online friendships can be as meaningful as face-to-face ones?',
    ],
    sampleAnswerEn:
      'In my view, loyalty and honesty are the most vital qualities in a close friend. You need someone you can confide in without worrying about being judged. As people enter adulthood, it is quite common for old friends to drift apart, mainly because demanding careers or moving to new cities leave less time to meet in person. While social media is fantastic for keeping in touch across long distances, I still believe face-to-face conversations build deeper trust, since body language and shared real-life experiences are hard to replace online.',
    sampleAnswerVi:
      'Theo quan điểm của tôi, sự trung thành và chân thành là hai phẩm chất quan trọng nhất của một người bạn thân. Bạn cần một người để có thể tâm sự mà không sợ bị phán xét. Khi bước vào tuổi trưởng thành, việc bạn cũ dần xa cách khá phổ biến, chủ yếu vì công việc áp lực hoặc chuyển sang thành phố khác khiến họ ít thời gian gặp mặt trực tiếp. Dù mạng xã hội rất tuyệt để giữ liên lạc từ xa, tôi vẫn tin các cuộc trò chuyện mặt đối mặt tạo dựng niềm tin sâu sắc hơn, vì ngôn ngữ cơ thể và trải nghiệm thực tế khó có thể thay thế hoàn toàn qua mạng.',
    keyVocab: [
      { word: 'confide in', ipa: '/kənˈfaɪd ɪn/', meaningVi: 'tâm sự, chia sẻ bí mật' },
      { word: 'drift apart', ipa: '/drɪft əˈpɑːt/', meaningVi: 'dần xa cách nhau' },
      { word: 'keep in touch', ipa: '/kiːp ɪn tʌtʃ/', meaningVi: 'giữ liên lạc' },
    ],
    tipsVi: [
      'Part 3 cần góc nhìn khái quát xã hội (As people enter adulthood...) thay vì chỉ kể chuyện cá nhân.',
      'Dùng cấu trúc nhượng bộ "While..., I still believe..." để lập luận cân bằng đạt Band 6.5+.',
    ],
  },
];
