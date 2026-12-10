import { create } from "zustand";

/** The chats that have their own window right now (main window only): marked with an icon in the list. Last = most recently opened. */
export const usePopouts = create<{ open: number[]; add: (id: number) => void; remove: (id: number) => void }>((set) => ({
  open: [],
  add: (id) => set((s) => ({ open: [...s.open.filter((x) => x !== id), id] })),
  remove: (id) => set((s) => ({ open: s.open.filter((x) => x !== id) })),
}));
