import { signInWithGoogle } from "@/lib/auth/actions";

export function GoogleButton({ next }: { next?: string }) {
  return (
    <form action={signInWithGoogle}>
      {next && <input type="hidden" name="next" value={next} />}
      <button
        type="submit"
        className="w-full rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-surface-muted"
      >
        Continue with Google
      </button>
    </form>
  );
}
