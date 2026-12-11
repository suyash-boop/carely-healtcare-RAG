/** English text for the auth screens. Keys are camelCase; values are what people read. */
export default {
  welcome: {
    badge: 'Care assistant',
    title: 'Your care, all in one place',
    body: 'Book visits, keep your health records together and get answers you can trust.',
    google: 'Continue with Google',
    email: 'Continue with email',
    terms: 'By continuing, you agree to the terms of use and privacy notice.',
    devTools: 'Developer tools',
    googleFailed: 'Google sign-in failed. Try again.',
  },
  googleNotSetUp: "Google sign-in isn't set up in this build yet. Use your email for now.",
  role: {
    title: 'How will you use the app?',
    subtitle: "This sets up the right experience for you. You can't change it later.",
    differentEmail: 'Use a different email',
    patientTitle: "I'm a patient",
    patientBody: 'Ask health questions, book visits and keep your records in one place.',
    doctorTitle: "I'm a doctor",
    doctorBody: "See your patients, schedule and copilot. We'll verify your registration first.",
  },
  email: {
    title: "What's your email?",
    subtitle: "We'll send you a 6-digit code. No password needed.",
    sendCode: 'Send code',
    label: 'Email',
    placeholder: 'you@example.com',
    invalid: 'Enter a valid email address.',
  },
  code: {
    title: 'Check your email',
    subtitle: 'We sent a 6-digit code to {{email}}.',
    triesLeft_one: '{{count}} try left.',
    triesLeft_other: '{{count}} tries left.',
    notReceived: "Didn't get it?",
    sendAgainIn: 'Send again in {{seconds}}s',
    sendNew: 'Send a new code',
    devCode: 'Development code: {{code}}. Tap to fill.',
  },
  /** Built-in text of shared components (loading screen, code boxes). */
  ui: {
    loading: 'Loading',
    codeDigits: '{{length}}-digit code',
  },
} as const;
