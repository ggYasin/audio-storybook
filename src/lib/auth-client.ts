export type WorkspaceRole = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
export type WorkspaceStatus = "ACTIVE" | "SUSPENDED" | "ARCHIVED";
export type MembershipStatus = "ACTIVE" | "SUSPENDED";

export type WorkspaceSummary = {
  id: string;
  slug: string;
  name: string;
  status: WorkspaceStatus;
  plan: "FREE" | "STANDARD" | "PREMIUM" | "ENTERPRISE";
  suspendedReason: string | null;
};

export type AuthStateDTO = {
  user: {
    id: string;
    username: string;
    displayName: string;
    isSuperAdmin: boolean;
  };
  activeTenant: (WorkspaceSummary & { role: WorkspaceRole | null }) | null;
  memberships: Array<{
    id: string;
    role: WorkspaceRole;
    status: MembershipStatus;
    tenant: WorkspaceSummary;
    selected: boolean;
  }>;
  session: { id: string; expiresAt: string };
  impersonation: null | {
    actor: { id: string; username: string; displayName: string };
    tenantId: string | null;
    startedAt: string;
    expiresAt: string;
  };
  capabilities: {
    platformAdmin: boolean;
    manageTenant: boolean;
    manageMembers: boolean;
    editContent: boolean;
    viewContent: boolean;
    switchTenant: boolean;
    changePassword: boolean;
    impersonating: boolean;
  };
};

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  EDITOR: "ویرایشگر",
  VIEWER: "مشاهده‌گر",
};

export function workspaceRoleLabel(role: WorkspaceRole): string {
  return ROLE_LABELS[role];
}

