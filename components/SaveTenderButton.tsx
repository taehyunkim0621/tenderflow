import { setTenderSaved } from "@/lib/watchlist/actions";

type SaveTenderButtonProps = {
  tenderId: string;
  saved: boolean; // is it on the watchlist right now?
};

// A form with one button. Clicking it runs setTenderSaved on the server.
export function SaveTenderButton({ tenderId, saved }: SaveTenderButtonProps) {
  return (
    <form action={setTenderSaved}>
      <input type="hidden" name="tenderId" value={tenderId} />
      {/* The button asks for the opposite of the current state. */}
      <input type="hidden" name="save" value={saved ? "false" : "true"} />
      <button
        type="submit"
        className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted"
      >
        {saved ? "Unsave" : "Save tender"}
      </button>
    </form>
  );
}
