export type Lang = 'en' | 'hi' | 'mr' | 'gu';

export const LANG_LABELS: Record<Lang, { code: string; name: string; speechLang: string }> = {
  en: { code: 'EN', name: 'English', speechLang: 'en-IN' },
  hi: { code: 'हि', name: 'हिन्दी', speechLang: 'hi-IN' },
  mr: { code: 'म', name: 'मराठी', speechLang: 'mr-IN' },
  gu: { code: 'ગુ', name: 'ગુજરાતી', speechLang: 'gu-IN' },
};

const TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    // Nav
    'nav.findTrain': 'Find train',
    'nav.helpPlan': 'Help me plan',
    'nav.myTrip': 'My trip',
    'nav.voiceGuide': 'Voice guide',
    'nav.sampleJourney': 'Sample journey',

    // Search
    'search.eyebrow': 'Mumbai – Ahmedabad Corridor',
    'search.title': 'Plan your door-to-door journey',
    'search.subtitle': 'Compare bullet and regular rail options with first- and last-mile connections.',
    'search.from': 'From',
    'search.to': 'To',
    'search.date': 'Date',
    'search.trainType': 'Train type',
    'search.bulletOnly': 'Bullet only',
    'search.regularOnly': 'Regular only',
    'search.bothFallback': 'Both (with fallback)',
    'search.scopeNote': '12-station corridor (Mumbai BKC – Sabarmati); live booking covers Boisar, Surat, and Ahmedabad.',
    'search.planningOnly': 'Planning only',
    'search.planningOnlyNote': 'Booking is enabled for Boisar (BSR), Surat (SRT), and Ahmedabad (ADI). Other corridor pairs show planning-only timetable previews.',
    'station.M': 'Mumbai BKC',
    'station.THN': 'Thane',
    'station.VIR': 'Virar',
    'station.BSR': 'Boisar',
    'station.VAP': 'Vapi',
    'station.BLM': 'Bilimora',
    'station.SRT': 'Surat',
    'station.BRC': 'Bharuch',
    'station.VDD': 'Vadodara',
    'station.AND': 'Anand',
    'station.ADI': 'Ahmedabad',
    'station.SBR': 'Sabarmati',
    'search.startFromHome': 'Start from home (first mile)',
    'search.onwardTravel': 'Onward travel (last mile)',
    'search.findJourneys': 'Find journeys',
    'search.describeWords': 'Describe your trip in your own words',

    // Results
    'results.title': 'Available journeys',
    'results.cheapest': 'Cheapest',
    'results.earliest': 'Earliest',
    'results.effort': 'Least effort',
    'results.continueSeats': 'Continue to seats',
    'results.railPayable': 'Rail fare (payable)',
    'results.doorTotal': 'Door-to-door total (est.)',

    // Trip / Station / Onboard / Arrival
    'trip.platformZone': 'Platform & zone',
    'trip.takeLift': 'Take the lift',
    'trip.walkSpare': 'Walk at a comfortable pace — plenty of time',
    'trip.superseded': 'Superseded',
    'trip.stationMapBtn': 'Open station map',
    'trip.openTicketBtn': 'Open ticket',
    'trip.speak': 'Read aloud',
    'trip.stopReading': 'Stop reading',
    'station.title': 'At the station',
    'station.imOnBoard': "I'm on board",
    'onboard.nextStop': 'Next stop',
    'onboard.onSchedule': 'On schedule',
    'onboard.runningLate': 'Running late',
    'onboard.arriveBtn': "I've arrived",
    'arrival.title': "You've arrived",
    'arrival.exitWalk': 'Exit & pickup walk',
    'arrival.imHome': "I'm home",
    'arrival.openRapido': 'Open Rapido',
    'arrival.copyPickup': 'Copy pickup point',
  },

  hi: {
    // Nav
    'nav.findTrain': 'ट्रेन खोजें',
    'nav.helpPlan': 'योजना में मदद',
    'nav.myTrip': 'मेरी यात्रा',
    'nav.voiceGuide': 'आवाज़ मार्गदर्शन',
    'nav.sampleJourney': 'नमूना यात्रा',

    // Search
    'search.eyebrow': 'मुंबई – अहमदाबाद कॉरिडोर',
    'search.title': 'अपनी घर-से-घर यात्रा की योजना बनाएं',
    'search.subtitle': 'पहले और अंतिम मील के विकल्पों के साथ बुलेट और नियमित ट्रेन की तुलना करें।',
    'search.from': 'कहाँ से',
    'search.to': 'कहाँ तक',
    'search.date': 'तारीख',
    'search.trainType': 'ट्रेन का प्रकार',
    'search.bulletOnly': 'केवल बुलेट',
    'search.regularOnly': 'केवल नियमित',
    'search.bothFallback': 'दोनों (विकल्प सहित)',
    'search.scopeNote': '12-स्टेशन कॉरिडोर (मुंबई बीकेसी – साबरमती); लाइव बुकिंग बोइसर, सूरत और अहमदाबाद के लिए उपलब्ध है।',
    'search.planningOnly': 'केवल योजना',
    'search.planningOnlyNote': 'बुकिंग बोइसर (BSR), सूरत (SRT) और अहमदाबाद (ADI) के बीच उपलब्ध है। अन्य स्टेशन जोड़े केवल योजना के लिए हैं।',
    'station.M': 'मुंबई बीकेसी',
    'station.THN': 'ठाणे',
    'station.VIR': 'विरार',
    'station.BSR': 'बोइसर',
    'station.VAP': 'वापी',
    'station.BLM': 'बिलिमोरा',
    'station.SRT': 'सूरत',
    'station.BRC': 'भरूच',
    'station.VDD': 'वडोदरा',
    'station.AND': 'आनंद',
    'station.ADI': 'अहमदाबाद',
    'station.SBR': 'साबरमती',
    'search.startFromHome': 'घर से शुरुआत (पहला मील)',
    'search.onwardTravel': 'आगे की यात्रा (अंतिम मील)',
    'search.findJourneys': 'यात्राएं खोजें',
    'search.describeWords': 'अपनी यात्रा को अपने शब्दों में बताएं',

    // Results
    'results.title': 'उपलब्ध यात्राएं',
    'results.cheapest': 'सबसे सस्ती',
    'results.earliest': 'सबसे पहले',
    'results.effort': 'सबसे कम मेहनत',
    'results.continueSeats': 'सीट चुनने आगे बढ़ें',
    'results.railPayable': 'रेल किराया (देय)',
    'results.doorTotal': 'घर-से-घर कुल (अनुमानित)',

    // Trip / Station / Onboard / Arrival
    'trip.platformZone': 'प्लेटफ़ॉर्म और ज़ोन',
    'trip.takeLift': 'लिफ्ट का उपयोग करें',
    'trip.walkSpare': 'आराम से चलें — पर्याप्त समय है',
    'trip.superseded': 'बदला गया',
    'trip.stationMapBtn': 'स्टेशन नक्शा खोलें',
    'trip.openTicketBtn': 'टिकट खोलें',
    'trip.speak': 'बोलकर सुनाएं',
    'trip.stopReading': 'पढ़ना बंद करें',
    'station.title': 'स्टेशन पर',
    'station.imOnBoard': 'मैं ट्रेन में चढ़ गया हूँ',
    'onboard.nextStop': 'अगला स्टॉप',
    'onboard.onSchedule': 'समय पर',
    'onboard.runningLate': 'देरी से चल रही है',
    'onboard.arriveBtn': 'मैं पहुँच गया हूँ',
    'arrival.title': 'आप पहुँच गए हैं',
    'arrival.exitWalk': 'निकास और पिकअप पैदल मार्ग',
    'arrival.imHome': 'मैं घर पहुँच गया हूँ',
    'arrival.openRapido': 'रैपिडो खोलें',
    'arrival.copyPickup': 'पिकअप पॉइंट कॉपी करें',
  },

  mr: {
    // Nav
    'nav.findTrain': 'गाडी शोधा',
    'nav.helpPlan': 'नियोजनात मदत',
    'nav.myTrip': 'माझा प्रवास',
    'nav.voiceGuide': 'आवाज मार्गदर्शन',
    'nav.sampleJourney': 'नमुना प्रवास',

    // Search
    'search.eyebrow': 'मुंबई – अहमदाबाद कॉरिडॉर',
    'search.title': 'तुमच्या घर-ते-घर प्रवासाचे नियोजन करा',
    'search.subtitle': 'पहिल्या आणि शेवटच्या टप्प्यातील वाहतुकीसह बुलेट आणि नियमित गाड्यांची तुलना करा.',
    'search.from': 'कुठून',
    'search.to': 'कुठे',
    'search.date': 'तारीख',
    'search.trainType': 'गाडीचा प्रकार',
    'search.bulletOnly': 'फक्त बुलेट',
    'search.regularOnly': 'फक्त नियमित',
    'search.bothFallback': 'दोन्ही (पर्यायासह)',
    'search.scopeNote': '12-स्थानकांचा कॉरिडॉर (मुंबई बीकेसी – साबरमती); बुकिंग बोईसर, सुरत आणि अहमदाबादसाठी उपलब्ध आहे.',
    'search.planningOnly': 'फक्त नियोजन',
    'search.planningOnlyNote': 'बुकिंग बोईसर (BSR), सुरत (SRT) आणि अहमदाबाद (ADI) दरम्यान उपलब्ध आहे. इतर स्थानके फक्त नियोजनासाठी आहेत.',
    'station.M': 'मुंबई बीकेसी',
    'station.THN': 'ठाणे',
    'station.VIR': 'विरार',
    'station.BSR': 'बोईसर',
    'station.VAP': 'वापी',
    'station.BLM': 'बिलिमोरा',
    'station.SRT': 'सुरत',
    'station.BRC': 'भरूच',
    'station.VDD': 'वडोदरा',
    'station.AND': 'आनंद',
    'station.ADI': 'अहमदाबाद',
    'station.SBR': 'साबरमती',
    'search.startFromHome': 'घरातून सुरुवात (पहिला टप्पा)',
    'search.onwardTravel': 'पुढील प्रवास (शेवटचा टप्पा)',
    'search.findJourneys': 'प्रवास शोधा',
    'search.describeWords': 'तुमचा प्रवास तुमच्या शब्दांत सांगा',

    // Results
    'results.title': 'उपलब्ध प्रवास',
    'results.cheapest': 'सर्वात स्वस्त',
    'results.earliest': 'सर्वात लवकर',
    'results.effort': 'सर्वात कमी श्रम',
    'results.continueSeats': 'आसने निवडण्यासाठी पुढे जा',
    'results.railPayable': 'रेल्वे भाडे (देय)',
    'results.doorTotal': 'घर-ते-घर एकूण (अंदाजे)',

    // Trip / Station / Onboard / Arrival
    'trip.platformZone': 'प्लॅटफॉर्म आणि झोन',
    'trip.takeLift': 'लिफ्टचा वापर करा',
    'trip.walkSpare': 'आरामात चाला — पुरेसा वेळ आहे',
    'trip.superseded': 'बदललेले',
    'trip.stationMapBtn': 'स्टेशन नकाशा उघडा',
    'trip.openTicketBtn': 'तिकीट उघडा',
    'trip.speak': 'मोठ्याने वाचा',
    'trip.stopReading': 'वाचणे थांबवा',
    'station.title': 'स्टेशनवर',
    'station.imOnBoard': 'मी गाडीत चढलो आहे',
    'onboard.nextStop': 'पुढचा थांबा',
    'onboard.onSchedule': 'वेळेवर',
    'onboard.runningLate': 'उशिराने धावत आहे',
    'onboard.arriveBtn': 'मी पोहोचलो आहे',
    'arrival.title': 'तुम्ही पोहोचला आहात',
    'arrival.exitWalk': 'बाहेर पडण्याचा आणि पिकअप मार्ग',
    'arrival.imHome': 'मी घरी पोहोचलो आहे',
    'arrival.openRapido': 'रॅपिडो उघडा',
    'arrival.copyPickup': 'पिकअप ठिकाण कॉपी करा',
  },

  gu: {
    // Nav
    'nav.findTrain': 'ટ્રેન શોધો',
    'nav.helpPlan': 'આયોજનમાં મદદ',
    'nav.myTrip': 'મારી મુસાફરી',
    'nav.voiceGuide': 'અવાજ માર્ગદર્શન',
    'nav.sampleJourney': 'નમૂના મુસાફરી',

    // Search
    'search.eyebrow': 'મુંબઈ – અમદાવાદ કોરિડોર',
    'search.title': 'તમારી ઘર-થી-ઘર મુસાફરીનું આયોજન કરો',
    'search.subtitle': 'પ્રથમ અને અંતિમ માઇલ કનેક્શન સાથે બુલેટ અને નિયમિત ટ્રેન વિકલ્પોની તુલના કરો.',
    'search.from': 'ક્યાંથી',
    'search.to': 'ક્યાં સુધી',
    'search.date': 'તારીખ',
    'search.trainType': 'ટ્રેનનો પ્રકાર',
    'search.bulletOnly': 'ફક્ત બુલેટ',
    'search.regularOnly': 'ફક્ત નિયમિત',
    'search.bothFallback': 'બંને (વિકલ્પ સાથે)',
    'search.scopeNote': '12-સ્ટેશન કોરિડોર (મુંબઈ બીકેસી – સાબરમતી); બુકિંગ બોઇસર, સુરત અને અમદાવાદ માટે ઉપલબ્ધ છે.',
    'search.planningOnly': 'ફક્ત આયોજન',
    'search.planningOnlyNote': 'બુકિંગ બોઇસર (BSR), સુરત (SRT) અને અમદાવાદ (ADI) વચ્ચે ઉપલબ્ધ છે. અન્ય સ્ટેશનો ફક્ત આયોજન માટે છે.',
    'station.M': 'મુંબઈ બીકેસી',
    'station.THN': 'થાણે',
    'station.VIR': 'વિરાર',
    'station.BSR': 'બોઇસર',
    'station.VAP': 'વાપી',
    'station.BLM': 'બિલિમોરા',
    'station.SRT': 'સુરત',
    'station.BRC': 'ભરૂચ',
    'station.VDD': 'વડોદરા',
    'station.AND': 'આણંદ',
    'station.ADI': 'અમદાવાદ',
    'station.SBR': 'સાબરમતી',
    'search.startFromHome': 'ઘરેથી શરૂઆત (પ્રથમ માઇલ)',
    'search.onwardTravel': 'આગળની મુસાફરી (અંતિમ માઇલ)',
    'search.findJourneys': 'મુસાફરી શોધો',
    'search.describeWords': 'તમારી મુસાફરી તમારા શબ્દોમાં જણાવો',

    // Results
    'results.title': 'ઉપલબ્ધ મુસાફરીઓ',
    'results.cheapest': 'સૌથી સસ્તું',
    'results.earliest': 'સૌથી વહેલું',
    'results.effort': 'સૌથી ઓછો પ્રયાસ',
    'results.continueSeats': 'સીટ પસંદ કરવા આગળ વધો',
    'results.railPayable': 'રેલ ભાડું (ચૂકવવાપાત્ર)',
    'results.doorTotal': 'ઘર-થી-ઘર કુલ (અંદાજિત)',

    // Trip / Station / Onboard / Arrival
    'trip.platformZone': 'પ્લેટફોર્મ અને ઝોન',
    'trip.takeLift': 'લિફ્ટનો ઉપયોગ કરો',
    'trip.walkSpare': 'આરામથી ચાલો — પૂરતો સમય છે',
    'trip.superseded': 'બદલાયેલ',
    'trip.stationMapBtn': 'સ્ટેશન નકશો ખોલો',
    'trip.openTicketBtn': 'ટિકિટ ખોલો',
    'trip.speak': 'મોટેથી વાંચો',
    'trip.stopReading': 'વાંચવાનું બંધ કરો',
    'station.title': 'સ્ટેશન પર',
    'station.imOnBoard': 'હું ટ્રેનમાં બેસી ગયો છું',
    'onboard.nextStop': 'આગળનું સ્ટોપ',
    'onboard.onSchedule': 'સમયસર',
    'onboard.runningLate': 'મોડી ચાલી રહી છે',
    'onboard.arriveBtn': 'હું પહોંચી ગયો છું',
    'arrival.title': 'તમે પહોંચી ગયા છો',
    'arrival.exitWalk': 'બહાર નીકળવાનો અને પિકઅપ રસ્તો',
    'arrival.imHome': 'હું ઘરે પહોંચી ગયો છું',
    'arrival.openRapido': 'રેપિડો ખોલો',
    'arrival.copyPickup': 'પિકઅપ પોઇન્ટ કોપી કરો',
  },
};

export const ALL_STATION_CODES = [
  'M',
  'THN',
  'VIR',
  'BSR',
  'VAP',
  'BLM',
  'SRT',
  'BRC',
  'VDD',
  'AND',
  'ADI',
  'SBR',
] as const;

export const PLAYABLE_STATION_CODES = new Set(['BSR', 'SRT', 'ADI']);

export function isPlayablePair(from: string, to: string): boolean {
  return PLAYABLE_STATION_CODES.has(from) && PLAYABLE_STATION_CODES.has(to);
}

export function translateStation(lang: Lang, code: string, fallback?: string): string {
  const key = `station.${code}`;
  const dict = TRANSLATIONS[lang] ?? TRANSLATIONS.en;
  return dict[key] ?? TRANSLATIONS.en[key] ?? fallback ?? code;
}

export function translate(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>
): string {
  const dict = TRANSLATIONS[lang] ?? TRANSLATIONS.en;
  let text = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}
