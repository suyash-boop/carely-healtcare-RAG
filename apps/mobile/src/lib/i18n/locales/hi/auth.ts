import type { Translation } from '../../types';
import type en from '../en/auth';

const hi: Translation<typeof en> = {
  welcome: {
    badge: 'केयर असिस्टेंट',
    title: 'आपकी देखभाल, सब एक जगह',
    body: 'डॉक्टर से मिलने का समय बुक करें, अपने हेल्थ रिकॉर्ड एक साथ रखें और भरोसेमंद जवाब पाएँ।',
    google: 'Google से जारी रखें',
    email: 'ईमेल से जारी रखें',
    terms: 'जारी रखकर, आप इस्तेमाल की शर्तों और प्राइवेसी नोटिस से सहमत होते हैं।',
    devTools: 'डेवलपर टूल्स',
    googleFailed: 'Google से साइन-इन नहीं हो पाया। फिर से कोशिश करें।',
  },
  googleNotSetUp: 'इस ऐप में अभी Google साइन-इन चालू नहीं है। अभी के लिए अपना ईमेल इस्तेमाल करें।',
  role: {
    title: 'आप ऐप का इस्तेमाल कैसे करेंगे?',
    subtitle: 'इससे ऐप आपके हिसाब से तैयार होगा। इसे बाद में बदला नहीं जा सकता।',
    differentEmail: 'दूसरा ईमेल इस्तेमाल करें',
    patientTitle: 'मैं मरीज़ हूँ',
    patientBody: 'सेहत से जुड़े सवाल पूछें, डॉक्टर से मिलने का समय बुक करें और अपने रिकॉर्ड एक जगह रखें।',
    doctorTitle: 'मैं डॉक्टर हूँ',
    doctorBody: 'अपने मरीज़, शेड्यूल और कोपायलट देखें। पहले हम आपका रजिस्ट्रेशन जाँचेंगे।',
  },
  email: {
    title: 'आपका ईमेल क्या है?',
    subtitle: 'हम आपको 6 अंकों का कोड भेजेंगे। पासवर्ड की ज़रूरत नहीं।',
    sendCode: 'कोड भेजें',
    label: 'ईमेल',
    placeholder: 'you@example.com',
    invalid: 'सही ईमेल पता डालें।',
  },
  code: {
    title: 'अपना ईमेल देखें',
    subtitle: 'हमने {{email}} पर 6 अंकों का कोड भेजा है।',
    triesLeft_one: '{{count}} कोशिश बाकी है।',
    triesLeft_other: '{{count}} कोशिशें बाकी हैं।',
    notReceived: 'कोड नहीं मिला?',
    sendAgainIn: '{{seconds}} सेकंड में फिर भेजें',
    sendNew: 'नया कोड भेजें',
    devCode: 'डेवलपमेंट कोड: {{code}}। भरने के लिए दबाएँ।',
  },
  ui: {
    loading: 'लोड हो रहा है',
    codeDigits: '{{length}} अंकों का कोड',
  },
};

export default hi;
