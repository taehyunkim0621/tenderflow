"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { ProjectFields, TenderTimeFields } from "@/components/builder/fields";
import { createTender } from "@/lib/builder/actions";
import type { ProjectChoice } from "@/lib/builder/queries";
import { fieldClass, primaryClass } from "@/components/styles";

// A client component because the form changes as you use it: the project fields only
// appear when "New project" is chosen, so the browser has to remember that choice.
export function NewTenderForm({ projects }: { projects: ProjectChoice[] }) {
  const [projectId, setProjectId] = useState("new");

  return (
    <ActionForm action={createTender} className="flex flex-col gap-6">
      <label className="block">
        <span className="mb-1 block text-sm text-muted">Project</span>
        <select
          name="projectId"
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          className={fieldClass}
        >
          <option value="new">New project…</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}, {project.suburb}
            </option>
          ))}
        </select>
      </label>

      {projectId === "new" && <ProjectFields />}
      <TenderTimeFields />

      <div>
        <button type="submit" className={primaryClass}>Create draft tender</button>
      </div>
    </ActionForm>
  );
}
