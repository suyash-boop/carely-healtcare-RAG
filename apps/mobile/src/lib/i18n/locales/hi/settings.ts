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
};

export default hi;
