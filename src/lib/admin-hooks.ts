"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiJson } from "./client";
import { clearPrivateOfflineData } from "./offlineStore";
import {
  toQueryString,
  type AdminInviteDTO,
  type AdminMemberDTO,
  type AdminOverviewDTO,
  type AdminSessionDTO,
  type AdminUserDTO,
  type AdminUserListParams,
  type AuditEventDTO,
  type AuditListParams,
  type InviteCreateInput,
  type InviteCreateResult,
  type PagedDTO,
  type PasswordResetResult,
  type TenantCreateInput,
  type TenantCreateResult,
  type TenantDetailDTO,
  type TenantListParams,
  type TenantSummaryDTO,
  type TenantUpdateInput,
} from "./admin-types";

export const adminQk = {
  session: ["admin", "session"] as const,
  overview: ["admin", "overview"] as const,
  tenants: (params?: TenantListParams) => ["admin", "tenants", params ?? {}] as const,
  tenant: (id: string) => ["admin", "tenant", id] as const,
  members: (id: string) => ["admin", "tenant", id, "members"] as const,
  invitations: (id: string) => ["admin", "tenant", id, "invitations"] as const,
  audit: (params?: AuditListParams) => ["admin", "audit", params ?? {}] as const,
  users: (params?: AdminUserListParams) => ["admin", "users", params ?? {}] as const,
};

const refreshTenant = async (queryClient: ReturnType<typeof useQueryClient>, tenantId: string) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: adminQk.tenant(tenantId) }),
    queryClient.invalidateQueries({ queryKey: ["admin", "tenants"] }),
    queryClient.invalidateQueries({ queryKey: adminQk.overview }),
  ]);
};

export function useAdminSession(enabled = true) {
  return useQuery({
    queryKey: adminQk.session,
    queryFn: () => apiGet<AdminSessionDTO>("/api/auth/me"),
    staleTime: 15_000,
    retry: false,
    enabled,
  });
}

export function useAdminOverview() {
  return useQuery({
    queryKey: adminQk.overview,
    queryFn: () => apiGet<AdminOverviewDTO>("/api/admin/overview"),
  });
}

export function useAdminTenants(params: TenantListParams) {
  const query = toQueryString(params as Record<string, string | number | undefined | null>);
  return useQuery({
    queryKey: adminQk.tenants(params),
    queryFn: () => apiGet<PagedDTO<TenantSummaryDTO>>(`/api/admin/tenants${query}`),
    placeholderData: (previous) => previous,
  });
}

export function useAdminTenant(id: string) {
  return useQuery({
    queryKey: adminQk.tenant(id),
    queryFn: () => apiGet<TenantDetailDTO>(`/api/admin/tenants/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
  });
}

export function useCreateTenant() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TenantCreateInput) =>
      apiJson<TenantCreateResult>("/api/admin/tenants", "POST", body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "tenants"] }),
        queryClient.invalidateQueries({ queryKey: adminQk.overview }),
      ]);
    },
  });
}

export function useUpdateTenant(tenantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TenantUpdateInput) =>
      apiJson<TenantDetailDTO>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}`,
        "PATCH",
        body,
      ),
    onSuccess: (tenant) => {
      queryClient.setQueryData(adminQk.tenant(tenantId), tenant);
      void refreshTenant(queryClient, tenantId);
    },
    onError: () => void refreshTenant(queryClient, tenantId),
  });
}

export function useTenantLifecycle(tenantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      action: "SUSPEND" | "REACTIVATE" | "ARCHIVE" | "RESTORE";
      reason?: string;
    }) =>
      apiJson<TenantDetailDTO>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/actions`,
        "POST",
        body,
      ),
    onSuccess: (tenant) => {
      queryClient.setQueryData(adminQk.tenant(tenantId), tenant);
      void refreshTenant(queryClient, tenantId);
    },
    onError: () => void refreshTenant(queryClient, tenantId),
  });
}

export function useTenantMembers(tenantId: string) {
  return useQuery({
    queryKey: adminQk.members(tenantId),
    queryFn: () =>
      apiGet<PagedDTO<AdminMemberDTO>>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/members`,
      ),
    enabled: Boolean(tenantId),
  });
}

export function useTenantInvitations(tenantId: string) {
  return useQuery({
    queryKey: adminQk.invitations(tenantId),
    queryFn: () =>
      apiGet<PagedDTO<AdminInviteDTO>>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/invitations`,
      ),
    enabled: Boolean(tenantId),
  });
}

export function useCreateInvitation(tenantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: InviteCreateInput) =>
      apiJson<InviteCreateResult>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/invitations`,
        "POST",
        body,
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminQk.members(tenantId) }),
        queryClient.invalidateQueries({ queryKey: adminQk.invitations(tenantId) }),
        refreshTenant(queryClient, tenantId),
      ]);
    },
  });
}

export function useRevokeInvitation(tenantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      apiJson<{ ok: true }>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/invitations/${encodeURIComponent(invitationId)}`,
        "DELETE",
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminQk.invitations(tenantId) }),
  });
}

export function useUpdateMember(tenantId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      membershipId,
      ...body
    }: {
      membershipId: string;
      role?: AdminMemberDTO["role"];
      status?: AdminMemberDTO["status"];
    }) =>
      apiJson<AdminMemberDTO>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(membershipId)}`,
        "PATCH",
        body,
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminQk.members(tenantId) }),
  });
}

export function useCreatePasswordReset(tenantId: string) {
  return useMutation({
    mutationFn: (membershipId: string) =>
      apiJson<PasswordResetResult>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(membershipId)}/password-reset`,
        "POST",
      ),
  });
}

export function useRevokeMemberSessions(tenantId: string) {
  return useMutation({
    mutationFn: (membershipId: string) =>
      apiJson<{ revoked: number }>(
        `/api/admin/tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(membershipId)}/revoke-sessions`,
        "POST",
      ),
  });
}

export function useAdminAudit(params: AuditListParams) {
  const query = toQueryString(params as Record<string, string | number | undefined | null>);
  return useQuery({
    queryKey: adminQk.audit(params),
    queryFn: () => apiGet<PagedDTO<AuditEventDTO>>(`/api/admin/audit${query}`),
    placeholderData: (previous) => previous,
  });
}

export function useAdminUsers(params: AdminUserListParams) {
  const query = toQueryString(params as Record<string, string | number | undefined | null>);
  return useQuery({
    queryKey: adminQk.users(params),
    queryFn: () => apiGet<PagedDTO<AdminUserDTO>>(`/api/admin/users${query}`),
    placeholderData: (previous) => previous,
  });
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, ...body }: { userId: string; status?: AdminUserDTO["status"]; isSuperAdmin?: boolean }) =>
      apiJson<AdminUserDTO>(`/api/admin/users/${encodeURIComponent(userId)}`, "PATCH", body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
}

export function useRevokeAdminUserSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      apiJson<{ revoked: number }>(
        `/api/admin/users/${encodeURIComponent(userId)}/revoke-sessions`,
        "POST",
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
}

export function useStartImpersonation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { tenantId: string; userId: string }) => {
      const session = await apiJson<{ ok: true; redirectTo?: string }>("/api/admin/impersonation", "POST", body);
      try {
        await clearPrivateOfflineData();
      } finally {
        queryClient.clear();
        window.location.assign(session.redirectTo?.startsWith("/") ? session.redirectTo : "/parent");
      }
      return session;
    },
  });
}

export function useStopImpersonation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const session = await apiJson<{ ok: true; redirectTo?: string }>("/api/admin/impersonation", "DELETE");
      try {
        await clearPrivateOfflineData();
      } finally {
        queryClient.clear();
        window.location.replace(session.redirectTo?.startsWith("/") ? session.redirectTo : "/admin");
      }
      return session;
    },
  });
}

export type { AdminInviteDTO };
