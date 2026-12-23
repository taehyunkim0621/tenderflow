export type TeamRole = "ADMIN" | "MEMBER";

export type TeamMember = {
  userId: string;
  email: string;
  role: TeamRole;
  isYou: boolean;
};

export type PendingInvitation = {
  id: string;
  email: string;
  expiresAt: string;
};

// What the invite form gets back. `invitePath` is the one-time link, shown once.
export type InviteFormState = {
  error: string | null;
  email: string;
  invitePath: string | null;
};
