import { PROPOSAL_TEMPLATES, proposalTemplates, type ProposalTemplate } from "@/lib/proposal-templates";

// A tiny drawing of each design's first page.
function Sketch({ cover, colour }: { cover: "full" | "band" | "centred"; colour: string }) {
  const line = "h-0.5 rounded bg-slate-300";
  return (
    <span aria-hidden className="flex h-20 w-14 flex-col overflow-hidden rounded-sm border border-border bg-white">
      {cover === "full" && (
        <span className="flex h-full flex-col justify-center gap-1 p-1.5" style={{ backgroundColor: colour }}>
          <span className="h-1 w-8 bg-white" />
          <span className="h-1 w-6 bg-white" />
        </span>
      )}
      {cover === "band" && (
        <>
          <span className="h-6 shrink-0" style={{ backgroundColor: colour }} />
          <span className="flex flex-col gap-1.5 p-1.5">
            {[0, 1, 2, 3, 4].map((n) => <span key={n} className={line} />)}
          </span>
        </>
      )}
      {cover === "centred" && (
        <span className="flex h-full flex-col items-center justify-center gap-1.5 p-1.5">
          <span className="h-2 w-5 rounded-sm bg-slate-300" />
          <span className="h-1 w-9 bg-slate-500" />
          <span className="h-px w-6" style={{ backgroundColor: colour }} />
          <span className={`${line} w-7`} />
        </span>
      )}
    </span>
  );
}

// Plain radio buttons inside the proposal form, so no state and no "use client" is needed.
export function TemplatePicker({ chosen, colour }: { chosen: ProposalTemplate; colour: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {PROPOSAL_TEMPLATES.map((key) => (
        <label
          key={key}
          className="flex cursor-pointer gap-3 rounded-md border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-surface-muted"
        >
          <Sketch cover={proposalTemplates[key].cover} colour={colour} />
          <span>
            <span className="flex items-center gap-1.5 font-semibold">
              <input type="radio" name="template" value={key} defaultChecked={key === chosen} />
              {proposalTemplates[key].label}
            </span>
            <span className="mt-1 block text-muted">{proposalTemplates[key].hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
