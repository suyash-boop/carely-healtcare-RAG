import { create } from 'zustand';

import { i18n } from '@/lib/i18n';

/** What just happened to a visit, shown once as a banner on its details screen. */
export type VisitNotice = 'booked' | 'moved' | 'cancelled';

type State = {
  notices: Record<string, VisitNotice>;
  set: (id: string, notice: VisitNotice) => void;
  clear: (id: string) => void;
};

export const useVisitNotices = create<State>((set) => ({
  notices: {},
  set: (id, notice) => set((s) => ({ notices: { ...s.notices, [id]: notice } })),
  clear: (id) =>
    set((s) => {
      const { [id]: _removed, ...rest } = s.notices;
      return { notices: rest };
    }),
}));

/** The banner's text, in the current language. */
export function noticeText(notice: VisitNotice | 'bookedSoon'): string {
  return i18n.t(`visits:notice.${notice}`);
}
