import { create } from 'zustand';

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

export const NOTICE_TEXT: Record<VisitNotice | 'bookedSoon', string> = {
  booked: 'We’ve emailed you a confirmation, and we’ll remind you the day before.',
  bookedSoon: 'We’ve emailed you a confirmation.',
  moved: 'Visit moved. We’ve emailed you the new time.',
  cancelled: 'Visit cancelled. The time is free for someone else now.',
};
