"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getCurrentHeadContractor, getCurrentSubcontractorId } from "@/lib/current-organisation";
import { sendNotificationEmails } from "@/lib/notifications/email";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

const MAX_LENGTH = 2000; // same limit as the database

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

// Runs one of the database functions, then sends the emails it queued.
async function run(name: string, args: Record<string, unknown>): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(name, args);
  if (error) {
    // P0001 = a message our own function raised, which is safe to show.
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`${name} failed: ${error.message}`);
  }
  after(sendNotificationEmails);
  // "layout" rebuilds every page under the address.
  revalidatePath("/tenders", "layout");
  revalidatePath("/builder", "layout");
  return { error: null };
}

function tooLong(value: string): ActionState | null {
  if (!value) return { error: "Write something first." };
  if (value.length > MAX_LENGTH) return { error: `Use ${MAX_LENGTH} characters or fewer.` };
  return null;
}

export async function askQuestion(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentSubcontractorId(); // anyone else is sent away
  const tenderId = formData.get("tenderId");
  const packageId = formData.get("packageId");
  if (!isUuid(tenderId)) throw new Error("Invalid tender id.");
  const question = text(formData, "question");
  return tooLong(question) ?? run("ask_question", {
    p_tender_id: tenderId,
    p_package_id: isUuid(packageId) ? packageId : null,
    p_question: question,
  });
}

export async function answerQuestion(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const id = formData.get("questionId");
  if (!isUuid(id)) throw new Error("Invalid question id.");
  const answer = text(formData, "answer");
  const visibility = text(formData, "visibility");
  if (visibility !== "EVERYONE" && visibility !== "ASKER") return { error: "Choose who sees the answer." };
  return tooLong(answer) ?? run("answer_question", {
    p_question_id: id,
    p_answer: answer,
    p_visibility: visibility,
    p_published_question: text(formData, "publishedQuestion").slice(0, MAX_LENGTH),
  });
}

export async function addQuestionNote(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const id = formData.get("questionId");
  if (!isUuid(id)) throw new Error("Invalid question id.");
  const body = text(formData, "note");
  return tooLong(body) ?? run("add_question_note", { p_question_id: id, p_body: body });
}
