const T = {
  en: {
    hi: "Hi, we could not deliver your parcel.",
    when: 'When should we try again? For example "tomorrow evening".',
    ADDRESS_ISSUE:
      "Please send your full address with landmark and pincode, separated by commas.",
    CUSTOMER_REFUSED: "Do you still want this order?",
    COD_NOT_READY: 'Reply "prepaid" to pay online, or give a day and time.',
    stop: "Reply STOP to opt out.",
    remind: "Reminder: your parcel is waiting. Reply with a day and time.",
  },
  hinglish: {
    hi: "Namaste, aapka parcel deliver nahi ho paya.",
    when: 'Dobara kab bhejein? Jaise "kal shaam".',
    ADDRESS_ISSUE:
      "Poora address, landmark aur pincode comma ke saath bhejiye.",
    CUSTOMER_REFUSED: "Kya aapko ye order chahiye?",
    COD_NOT_READY:
      'Online pay karne ke liye "prepaid" likhiye, ya din aur time batayiye.',
    stop: "Band karne ke liye STOP likhiye.",
    remind: "Reminder: aapka parcel ruka hua hai. Din aur time batayiye.",
  },
  hi: {
    hi: "नमस्ते, आपका पार्सल डिलीवर नहीं हो पाया।",
    when: 'दोबारा कब भेजें? जैसे "कल शाम"।',
    ADDRESS_ISSUE: "पूरा पता, लैंडमार्क और पिनकोड कॉमा के साथ भेजें।",
    CUSTOMER_REFUSED: "क्या आपको यह ऑर्डर चाहिए?",
    COD_NOT_READY: 'ऑनलाइन भुगतान के लिए "prepaid" लिखें, या दिन और समय बताएँ।',
    stop: "संदेश बंद करने के लिए STOP लिखें।",
    remind: "रिमाइंडर: आपका पार्सल रुका हुआ है। दिन और समय बताएँ।",
  },
  ta: {
    hi: "வணக்கம், உங்கள் பார்சலை வழங்க முடியவில்லை.",
    when: 'மீண்டும் எப்போது அனுப்பலாம்? உதாரணம்: "நாளை மாலை".',
    ADDRESS_ISSUE:
      "முழு முகவரி, அடையாளம், பின்கோடு ஆகியவற்றை காற்புள்ளியுடன் அனுப்பவும்.",
    CUSTOMER_REFUSED: "இந்த ஆர்டர் இன்னும் வேண்டுமா?",
    COD_NOT_READY:
      'ஆன்லைனில் செலுத்த "prepaid" என அனுப்பவும், அல்லது நாள் மற்றும் நேரம் சொல்லவும்.',
    stop: "செய்திகளை நிறுத்த STOP என அனுப்பவும்.",
    remind:
      "நினைவூட்டல்: உங்கள் பார்சல் காத்திருக்கிறது. நாள் மற்றும் நேரம் சொல்லவும்.",
  },
};
const pick = (lang) => T[lang] ?? T.en;
export const opening = (reason, lang) => {
  const m = pick(lang);
  return `${m.hi} ${m[reason] ?? m.when} ${m.stop}`;
};
export const reminder = (lang) => `${pick(lang).remind} ${pick(lang).stop}`;
