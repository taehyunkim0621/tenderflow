import type { WatchlistItem } from "@/types/watchlist-item";

// Rule: each (subcontractorId, tenderId) pair may appear only once.
export const watchlistItems: WatchlistItem[] = [
  // Two different companies saved the SAME tender: two rows, one tender.
  {
    id: "watch-brightspark-docklands-apex",
    subcontractorId: "org-brightspark",
    tenderId: "tender-docklands-apex",
    savedAt: "2026-12-05T10:30:00+11:00",
  },
  {
    id: "watch-southerncross-docklands-apex",
    subcontractorId: "org-southerncross",
    tenderId: "tender-docklands-apex",
    savedAt: "2026-12-12T14:15:00+11:00",
  },
];
