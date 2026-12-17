import { create } from "zustand";
import type { ToastItem, ToastTone } from "@/ui";

export type { ToastItem, ToastTone };

export interface ToastInput {
  title: string;
  detail?: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ToastState {
  toasts: ToastItem[];
  pushToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATION_MS = 3500;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: ({ title, detail, tone = "neutral", durationMs = DEFAULT_DURATION_MS }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, title, detail, tone }],
    }));
    if (durationMs > 0 && typeof setTimeout !== "undefined") {
      const handle = setTimeout(() => {
        timers.delete(id);
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, durationMs);
      timers.set(id, handle);
    }
    return id;
  },
  dismissToast: (id) => {
    const handle = timers.get(id);
    if (handle !== undefined) {
      clearTimeout(handle);
      timers.delete(id);
    }
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
  clearToasts: () => {
    for (const handle of timers.values()) clearTimeout(handle);
    timers.clear();
    set({ toasts: [] });
  },
}));

export function pushToast(input: ToastInput): string {
  return useToastStore.getState().pushToast(input);
}
