import type { Contact } from "@/types/contact";

// One person's name, role and how to reach them. Used for tenders and packages.
export function ContactDetails({ contact }: { contact: Contact }) {
  const linkClass = "text-primary underline";

  return (
    <div className="text-sm">
      <p className="font-medium">
        {contact.name}
        {contact.jobTitle && <span className="font-normal text-muted"> · {contact.jobTitle}</span>}
      </p>
      <p className="mt-0.5 flex flex-wrap gap-x-4">
        {/* mailto: and tel: links open the device's email or phone app. */}
        <a href={`mailto:${contact.email}`} className={linkClass}>
          {contact.email}
        </a>
        {contact.phone && (
          <a href={`tel:${contact.phone.replace(/[^+0-9]/g, "")}`} className={linkClass}>
            {contact.phone}
          </a>
        )}
      </p>
    </div>
  );
}
