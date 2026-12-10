// Sample content for the patient home until Phase 3 connects it to the API.
export const sampleHome = {
  firstName: 'Vikram',
  fullName: 'Vikram Nair',
  dosesTaken: 12,
  dosesPlanned: 14,
  heartRate: 72,
  sleep: { hours: 7, minutes: 45 },
  fastingSugar: 126,
};

export type HomeData = typeof sampleHome;
