// The row of boxes at the top of a tender page.
export function SummaryBoxes({ boxes }: {
  boxes: { label: string; value: React.ReactNode; note: string }[];
}) {
  return (
    // <dl> is a list of name and value pairs. Two columns on a phone, four on wider screens.
    <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {boxes.map((box) => (
        <div key={box.label} className="rounded-card border border-border bg-surface p-4 text-sm">
          <dt className="text-muted">{box.label}</dt>
          <dd className="text-2xl font-bold">{box.value}</dd>
          <dd>{box.note}</dd>
        </div>
      ))}
    </dl>
  );
}
