import Link from "next/link";

// The two views under "Subcontractors". Plain links, so the address says which one is open.
export function SubcontractorTabs({ current }: { current: "mine" | "directory" }) {
  const tabs = [
    { key: "mine", label: "My subcontractors", href: "/builder/subcontractors" },
    { key: "directory", label: "Directory", href: "/builder/subcontractors/directory" },
  ];
  return (
    <nav aria-label="Subcontractor views" className="mt-6 flex gap-2 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${
            tab.key === current ? "border-primary" : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
