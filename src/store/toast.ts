import { create } from "zustand";

export interface ToastAction { label: string; run: () => void }
export interface Toast { id: number; kind: "error" | "info"; text: string; action?: ToastAction }

interface ToastState {
  items: Toast[];
  push: (kind: Toast["kind"], text: string, action?: ToastAction) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

/** Short-lived banners for failures the user must not miss (e.g. an emoji reaction that did not go through). */
export const useToast = create<ToastState>((set, get) => ({
  items: [],
  push(kind, text, action) {
    const id = ++seq;
    set((s) => ({ items: [...s.items.slice(-3), { id, kind, text, action }] }));
    // A toast with a link stays long enough to be clicked.
    window.setTimeout(() => get().dismiss(id), action ? 8000 : kind === "error" ? 6000 : 3000);
  },
  dismiss(id) { set((s) => ({ items: s.items.filter((t) => t.id !== id) })); },
}));
