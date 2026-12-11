import type { Href } from 'expo-router';

import type { User } from './session-store';

/** Where each person belongs, based on the API's onboarding status. One place for this logic. */
export function routeFor(user: User | null): Href {
  if (!user) return '/welcome';
  switch (user.status) {
    case 'choose_role':
      return '/role';
    case 'patient_onboarding':
      return '/onboarding/patient';
    case 'doctor_onboarding':
      return '/onboarding/doctor';
    case 'doctor_pending':
    case 'doctor_rejected':
      return '/onboarding/doctor/status';
    case 'complete':
      if (user.role === 'admin') return '/admin/library';
      return user.role === 'doctor' ? '/doctor/queue' : '/patient/home';
    default:
      return '/welcome';
  }
}
