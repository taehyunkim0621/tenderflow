import { textOn } from "@/lib/brand";

// A tiny picture of where the brand colour appears on a proposal.
export function BrandPreview({ colour }: { colour: string }) {
  const text = textOn(colour);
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
