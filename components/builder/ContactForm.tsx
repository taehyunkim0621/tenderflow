"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/builder/fields";
import { saveContact } from "@/lib/builder/actions";
import { buttonClass, fieldClass } from "@/components/styles";

// A client component for the same reason as NewTenderForm: the boxes for a new person only
// appear when "New contact" is chosen, so the browser has to remember that choice.
export function ContactForm({ tenderId, version, contacts, currentId }: {
  tenderId: string;
  version: string; // the tender's updated_at
  contacts: { id: string; name: string; email: string }[];
  currentId?: string;
}) {
  const [contactId, setContactId] = useState(currentId ?? "new");

  // After a save the tender has a new version: show the saved contact as the chosen one.
  // (Updating state while rendering is React's way to react to a changed prop.)
  const [seenVersion, setSeenVersion] = useState(version);
  if (seenVersion !== version) {
    setSeenVersion(version);
    setContactId(currentId ?? "new");
  }

  return (
    <ActionForm resetKey={version} success="Contact saved." action={saveContact} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="tenderId" value={tenderId} />
      <input type="hidden" name="updatedAt" value={version} />
      <label className="block">
        <span className="mb-1 block text-sm text-muted">Contact person</span>
        <select
          name="contactId"
          value={contactId}
          onChange={(event) => setContactId(event.target.value)}
          className={fieldClass}
        >
          {contacts.map((contact) => (
            <option key={contact.id} value={contact.id}>
              {contact.name} ({contact.email})
            </option>
          ))}
          <option value="new">New contact…</option>
        </select>
      </label>

      {contactId === "new" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" name="contactName" required maxLength={200} />
          <Field label="Email" name="contactEmail" type="email" required maxLength={320} />
          <Field label="Job title (optional)" name="contactJobTitle" maxLength={100} />
          <Field label="Phone (optional)" name="contactPhone" type="tel" maxLength={30} />
        </div>
      )}

      <div><button type="submit" className={buttonClass}>Save contact</button></div>
    </ActionForm>
  );
}
