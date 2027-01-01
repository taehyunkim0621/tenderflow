import type { ReactNode } from "react";
import { SiteHeader } from "@/components/SiteHeader";

const points = [
  "Find tenders by trade, location and value",
  "Send and revise quotes before they close",
  "Head contractors compare quotes and build their bid",
];

// The frame for log in, sign up and "forgot password": the form on the right, and on wide
// screens a short note on the left about what TenderFlow is.
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-md flex-1 content-start gap-16 px-6 py-16 lg:max-w-5xl lg:grid-cols-[1fr_28rem]">
        <div className="hidden self-start rounded-card bg-[light-dark(#1b3a5c,#182c45)] p-10 text-white lg:block">
          <p className="text-2xl font-bold">Construction tenders, from invitation to award.</p>
          <ul className="mt-8 flex flex-col gap-4">
            {points.map((point) => (
              <li key={point} className="flex gap-3">
                <span aria-hidden>✓</span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div>{children}</div>
      </main>
    </>
  );
}
