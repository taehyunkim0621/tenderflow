// A tiny picture of where the brand colour appears on a proposal.
export function BrandPreview({ colour }: { colour: string }) {
  // White text disappears on a pale colour, so use dark text there.
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16));
  const text = r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#17202b" : "#ffffff";
  const filled = { backgroundColor: colour, color: text };

  return (
    <div aria-hidden className="mt-3 flex flex-wrap gap-3 text-xs">
      <figure>
        <div style={filled} className="flex h-32 w-24 items-center rounded-sm border border-border p-2 font-bold">
          Tender Proposal
        </div>
        <figcaption className="mt-1 text-muted">Cover</figcaption>
      </figure>
      <figure>
        <div className="h-32 w-40 rounded-sm border border-border bg-white p-2">
          {/* Headings stay readable: a pale colour is not used for text on white. */}
          <p className="font-bold" style={{ color: text === "#ffffff" ? colour : "#17202b" }}>Price</p>
          <div className="mt-1 h-1 w-8" style={{ backgroundColor: colour }} />
          <p className="mt-2 px-1 py-0.5 font-semibold" style={filled}>Item</p>
          <div className="mt-2 h-px bg-border" />
          <div className="mt-3 h-px bg-border" />
        </div>
        <figcaption className="mt-1 text-muted">Headings and tables</figcaption>
      </figure>
    </div>
  );
}
