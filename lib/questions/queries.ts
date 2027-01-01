import { createClient } from "@/lib/supabase/server";

export type Question = {
  id: string;
  packageName: string | null; // null = about the whole tender
  question: string;
  publishedQuestion: string | null; // the reworded version, for the builder and asker only
  answer: string | null;
  visibility: "EVERYONE" | "ASKER" | null;
  askedAt: string;
  answeredAt: string | null;
  companyName: string | null; // who asked: the builder only
  isMine: boolean;
  notes: { body: string; createdAt: string }[];
};

// The database function returns only what the signed-in person may see.
export async function getQuestions(tenderId: string): Promise<Question[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_tender_questions", { p_tender_id: tenderId });
  if (error) throw new Error(`Could not load the questions: ${error.message}`);

  return (data as {
    id: string;
    package_name: string | null;
    question: string;
    published_question: string | null;
    answer: string | null;
    visibility: Question["visibility"];
    asked_at: string;
    answered_at: string | null;
    company_name: string | null;
    is_mine: boolean;
    notes: Question["notes"];
  }[]).map((row) => ({
    id: row.id,
    packageName: row.package_name,
    question: row.question,
    publishedQuestion: row.published_question,
    answer: row.answer,
    visibility: row.visibility,
    askedAt: row.asked_at,
    answeredAt: row.answered_at,
    companyName: row.company_name,
    isMine: row.is_mine,
    notes: row.notes,
  }));
}
