import { request } from "./api";

type Member = { id: string; name: string; email: string };
type Invite = { id: string; email: string; expires_at: string };

export type Team = {
  role: "owner" | "member";
  owner: Member;
  members: Member[];
  invites: Invite[];
  limit: number;
};

export const fetchTeam = (): Promise<Team> => request("/team");

/** The link is only ever returned here, once. */
export const inviteMember = (
  email: string,
): Promise<Invite & { url: string; emailed: boolean }> =>
  request("/team/invites", "POST", { email });

export const cancelInvite = (id: string): Promise<void> =>
  request(`/team/invites/${id}`, "DELETE");

export const removeMember = (id: string): Promise<void> =>
  request(`/team/members/${id}`, "DELETE");

export const leaveTeam = (): Promise<void> => request("/team/leave", "POST");

export const fetchInvite = (
  token: string,
): Promise<{ owner_name: string; email: string }> =>
  request(`/team/invite?token=${encodeURIComponent(token)}`);

export const joinTeam = (token: string): Promise<void> =>
  request("/team/join", "POST", { token });

export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  last_used_at: string | null;
  created_at: string;
};

export const listKeys = (): Promise<ApiKey[]> => request("/api-keys");

/** `key` is the whole key, and is only ever returned here, once. */
export const createKey = (name: string): Promise<ApiKey & { key: string }> =>
  request("/api-keys", "POST", { name });

export const deleteKey = (id: string): Promise<void> =>
  request(`/api-keys/${id}`, "DELETE");
