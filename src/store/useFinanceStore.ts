import { create } from "zustand";

export type Page =
  | "dashboard"
  | "accounts"
  | "credit"
  | "transactions"
  | "fds"
  | "planner"
  | "plannerDetails"
  | "plannerTracker"
  | "plannerAnalytics"
  | "subs"
  | "settings"
  | "loans";

interface FinanceState {
  refreshKey: number;
  refresh: () => void;

  page: Page;
  /** Page the user came from, so back buttons return there. */
  previousPage: Page;
  selectedPlanId?: string;

  setPage: (page: Page) => void;
  goBack: (fallback?: Page) => void;
  setSelectedPlan: (id: string) => void;
  /** Card whose edit sheet Settings should open on arrival (from the card info sheet). */
  editCardId?: string;
  openCardEditor: (id: string) => void;
  clearCardEditor: () => void;

  /** Number of open sheets/modals; the bottom nav hides while any are open. */
  modalCount: number;
  isModalOpen: boolean;
  pushModal: () => void;
  popModal: () => void;
  setModalOpen: (val: boolean) => void;
}

export const useFinanceStore = create<FinanceState>((set) => ({
  refreshKey: 0,
  refresh: () => set((s) => ({ refreshKey: s.refreshKey + 1 })),

  page: "dashboard",
  previousPage: "dashboard",
  selectedPlanId: undefined,

  setPage: (page) =>
    set((s) => (s.page === page ? s : { page, previousPage: s.page })),
  goBack: (fallback = "dashboard") =>
    set((s) => {
      const target = s.previousPage && s.previousPage !== s.page ? s.previousPage : fallback;
      return { page: target, previousPage: s.page };
    }),
  setSelectedPlan: (id) => set({ selectedPlanId: id }),
  openCardEditor: (id) => set((s) => ({ editCardId: id, page: "settings", previousPage: s.page })),
  clearCardEditor: () => set({ editCardId: undefined }),

  modalCount: 0,
  isModalOpen: false,
  pushModal: () => set((s) => ({ modalCount: s.modalCount + 1, isModalOpen: true })),
  popModal: () =>
    set((s) => {
      const modalCount = Math.max(0, s.modalCount - 1);
      return { modalCount, isModalOpen: modalCount > 0 };
    }),
  setModalOpen: (val) => set({ isModalOpen: val, modalCount: val ? 1 : 0 }),
}));
