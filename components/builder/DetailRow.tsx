// One "label: value" line. With children, pressing "Change" opens them underneath.
// <details> does the opening and closing itself, so no browser state is needed.
export function DetailRow({ label, value, children }: {
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode; // the form, if this can be changed
}) {
  const line = (
    <>
      <span className="text-muted sm:w-44 sm:shrink-0">{label}</span>
      <span className="grow">{value}</span>
    </>
  );
  const layout = "flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:gap-4";

  if (!children) return <div className={layout}>{line}</div>;
  return (
    <details>
      <summary className={`${layout} cursor-pointer list-none`}>
        {line}
        <span className="self-start rounded-md border border-border px-3 py-1 font-medium hover:bg-surface-muted">
          Change
        </span>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}
