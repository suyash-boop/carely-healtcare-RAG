import { create } from 'zustand';

/**
 * The email being signed in with, kept in memory between the email and code screens,
 * so neither the address nor a development code ends up in a URL or browser history.
 */
type PendingSignIn = {
  email: string | null;
  resendAfter: number;
  devCode: string | null;
  set: (value: { email: string; resendAfter: number; devCode: string | null }) => void;
  clear: () => void;
};

export const usePendingSignIn = create<PendingSignIn>((set) => ({
  email: null,
  resendAfter: 30,
  devCode: null,
  set: (value) => set(value),
  clear: () => set({ email: null, resendAfter: 30, devCode: null }),
}));
