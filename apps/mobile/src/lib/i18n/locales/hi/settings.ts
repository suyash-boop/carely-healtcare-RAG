import type { Translation } from '../../types';
import type en from '../en/settings';

const hi: Translation<typeof en> = {
  title: 'सेटिंग्स',
  signedInAs: 'इस खाते से साइन इन है',
  notSignedIn: 'साइन इन नहीं है',
  doctorAccount: 'डॉक्टर खाता',
  patientAccount: 'मरीज़ खाता',
  adminAccount: 'एडमिन खाता',
  appLanguage: 'ऐप की भाषा',
  appLanguageHint: 'आप जिस भी भाषा में लिखें या बोलें, केयर असिस्टेंट उसी भाषा में जवाब देगा।',
  signOut: 'साइन आउट करें',
  privacy: 'प्राइवेसी',
  personalisedTitle: 'आपके लिए खास जवाब',
  personalisedBody:
    'केयर असिस्टेंट और आपके डॉक्टरों का AI कोपायलट आपकी एलर्जी, दवाइयाँ और रिकॉर्ड पढ़ सकें, ताकि जवाब आपके बारे में हों और आपके डॉक्टरों को सारांश बनाने और दवा की पर्ची जाँचने में मदद मिले। सुझाया गया।',
  saved: 'सेव हो गया',
};

export default hi;
