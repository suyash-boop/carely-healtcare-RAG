/** English text for visits: the list, booking, rescheduling and visit details. */
export default {
  title: 'Visits',
  bookVisit: 'Book a visit',
  show: 'Show',
  upcoming: 'Upcoming',
  pastAndCancelled: 'Past and cancelled',
  loadError: "Couldn't load your visits",
  noneBooked: 'No visits booked',
  noneBookedBody: 'Book a visit with a doctor and it will show up here, with a reminder the day before.',
  nothingYet: 'Nothing here yet',
  nothingYetBody: "Visits you've had or cancelled will show up here.",
  next: 'Next',
  later: 'Later',

  // Booking: choose a doctor
  chooseWho: "Choose who you'd like to see.",
  search: 'Search',
  searchPlaceholder: 'Doctor or specialty',
  all: 'All',
  doctorsError: "Couldn't load doctors",
  noMatch: 'No doctors match',
  noMatchQuery: 'Try a different name or specialty.',
  noDoctors: 'No doctors are taking bookings yet.',

  // Booking: pick a time
  pickTime: 'Pick a time',
  chooseTime: 'Choose a time',
  confirmBooking: 'Confirm booking',
  kindOfVisit: 'Kind of visit',
  reasonLabel: 'Reason for the visit (optional)',
  reasonHelper: 'A few words help the doctor prepare.',
  reasonPlaceholder: 'e.g. Sugar levels follow-up',

  // Visit details
  youreBooked: 'You’re booked',
  yourVisit: 'Your visit',
  statusTitle: {
    booked: 'Booked visit',
    cancelled: 'Cancelled visit',
    completed: 'Completed visit',
    no_show: 'Missed visit',
  },
  cancelVisit: 'Cancel visit',
  reschedule: 'Reschedule',
  bookAgain: 'Book again',
  when: 'When',
  videoBooked: 'The doctor will call you in the app at this time.',
  fromHome: 'From home, on your phone',
  atClinic: 'At the clinic',
  reason: 'Reason',
  whyCancelled: 'Why it was cancelled',
  cancelTitle: 'Cancel this visit?',
  cancelBody: '{{doctor}}, {{date}} at {{time}}. The time goes back on the doctor’s list.',
  reasonOptional: 'Reason (optional)',
  keepVisit: 'Keep visit',
  cancelReasons: {
    better: 'Feeling better',
    cantMake: "Can't make it",
    mistake: 'Booked by mistake',
    someoneElse: 'Seeing someone else',
  },
  notice: {
    booked: 'We’ve emailed you a confirmation, and we’ll remind you the day before.',
    bookedSoon: 'We’ve emailed you a confirmation.',
    moved: 'Visit moved. We’ve emailed you the new time.',
    cancelled: 'Visit cancelled. The time is free for someone else now.',
  },

  // Reschedule
  moveTitle: 'Move your visit',
  moveSubtitle: "With {{name}}. We'll email you the new time.",
  newTime: 'New time',
  moveVisit: 'Move visit',
  now: 'Now',

  // Time picker
  loadingTimes: 'Loading free times',
  timesError: "Couldn't load free times",
  noFreeTimes: 'No free times in the next 2 weeks',
  noFreeTimesBody: 'Try another doctor in the same specialty, or check back later.',
  daysShown: '{{n}} days shown',
  day: 'Day',
  time: 'Time',
  freeTimes: '{{n}} free times',
  noFreeTimesShort: 'no free times',
  partTimes: {
    morning: 'Morning times',
    afternoon: 'Afternoon times',
    evening: 'Evening times',
  },

  // Shared pieces (ticket, doctor row)
  status: {
    booked: 'Booked',
    cancelled: 'Cancelled',
    completed: 'Completed',
    no_show: 'Missed',
  },
  ticketA11y: '{{status}} visit with {{doctor}}, {{date}} at {{time}}, {{type}}',
  years: '{{n}} yrs',
  nextFree: 'Next free {{when}}',
  doctorA11yNext: '{{name}}, {{details}}, next free {{when}}',
} as const;
