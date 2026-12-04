import { create } from "zustand";

type UIState = {
  composer: boolean;
  menu: boolean;
  feedTick: number;
  openComposer: () => void;
  closeComposer: () => void;
  setMenu: (open: boolean) => void;
  bumpFeed: () => void;
};

export const useUI = create<UIState>((set) => ({
  composer: false,
  menu: false,
  feedTick: 0,
  openComposer: () => set({ composer: true, menu: false }),
  closeComposer: () => set({ composer: false }),
  setMenu: (menu) => set({ menu }),
  bumpFeed: () => set((state) => ({ feedTick: state.feedTick + 1 })),
}));
