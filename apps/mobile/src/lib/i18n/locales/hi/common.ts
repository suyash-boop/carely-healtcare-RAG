import type { Translation } from '../../types';
import type en from '../en/common';

const hi: Translation<typeof en> = {
  tryAgain: 'फिर से कोशिश करें',
  back: 'वापस',
  close: 'बंद करें',
  cancel: 'रद्द करें',
  continue: 'आगे बढ़ें',
  save: 'सेव करें',
  done: 'हो गया',
  today: 'आज',
  tomorrow: 'कल',
  yesterday: 'कल',
  inDays_one: '{{count}} दिन में',
  inDays_other: '{{count}} दिन में',
  daysAgo_one: '{{count}} दिन पहले',
  daysAgo_other: '{{count}} दिन पहले',
  am: 'am',
  pm: 'pm',
  morning: 'सुबह',
  afternoon: 'दोपहर',
  evening: 'शाम',
  inPerson: 'अस्पताल में',
  videoCall: 'वीडियो कॉल',
  emergencyFooter: 'यह डॉक्टर की जगह नहीं है। आपात स्थिति में 108 या 112 पर कॉल करें।',
};

export default hi;
