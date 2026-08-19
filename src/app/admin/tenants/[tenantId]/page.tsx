"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import {
  Archive,
  ArrowRight,
  BookOpen,
  CirclePause,
  Database,
  Eye,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  UserCog,
  UsersRound,
} from "lucide-react";
import { Banner, FieldLabel, Num, TextArea, TextField } from "@/components/forms";
import { BottomSheet, ConfirmDialog } from "@/components/overlays";
import {
  AdminCard,
  AdminError,
  AdminLoading,
  CopyOnceBox,
  TenantPlanBadge,
  TenantStatusBadge,
  UsageMeter,
} from "@/components/admin/AdminUi";
import {
  useAdminTenant,
  useCreateInvitation,
  useCreatePasswordReset,
  useRevokeInvitation,
  useRevokeMemberSessions,
  useStartImpersonation,
  useTenantInvitations,
  useTenantLifecycle,
  useTenantMembers,
  useUpdateMember,
  useUpdateTenant,
} from "@/lib/admin-hooks";
import {
  formatBytesFa,
  formatDateTimeFa,
  hasAdminCapability,
  memberRoleLabel,
  quotaPercent,
  tenantPlanLabel,
  type AdminInviteDTO,
  type AdminMemberDTO,
  type AdminMemberRole,
  type InviteCreateInput,
  type TenantDetailDTO,
  type TenantPlan,
} from "@/lib/admin-types";

type Tab = "summary" | "members" | "settings";
type TenantAction = "SUSPEND" | "REACTIVATE" | "ARCHIVE" | "RESTORE";

export default function AdminTenantDetailPage() {
  const params = useParams<{ tenantId: string }>();
  const tenantId = Array.isArray(params.tenantId) ? params.tenantId[0] : params.tenantId;
  const tenant = useAdminTenant(tenantId);
  const [tab, setTab] = useState<Tab>("summary");

  if (tenant.isLoading) return <div className="mx-auto max-w-[1280px]"><AdminLoading /></div>;
  if (tenant.isError || !tenant.data) {
    return <div className="mx-auto max-w-[1280px]"><AdminError message={tenant.error instanceof Error ? tenant.error.message : "سازمان پیدا نشد."} retry={() => void tenant.refetch()} /></div>;
  }

  const data = tenant.data;
  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <Link href="/admin/tenants" className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[11px] font-bold text-muted-2"><ArrowRight className="h-4 w-4" />بازگشت به سازمان‌ها</Link>
      <header className="flex flex-col gap-4 rounded-[24px] bg-[#22201f] p-5 text-white shadow-card sm:p-6 lg:flex-row lg:items-center">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px] bg-white/10 font-display text-[25px] font-extrabold">{data.name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h1 className="truncate font-display text-[23px] font-extrabold sm:text-[28px]">{data.name}</h1><TenantStatusBadge status={data.status} /><TenantPlanBadge plan={data.plan} /></div>
          <p dir="ltr" className="mt-1 truncate text-left font-mono text-[10px] text-white/50">{data.slug} · {data.id}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-[10px] sm:min-w-[300px]">
          <HeaderStat label="عضو" value={data.usage.memberCount} />
          <HeaderStat label="کتاب" value={data.usage.bookCount} />
          <HeaderStat label="فضا" value={formatBytesFa(data.usage.storageBytes)} />
        </div>
      </header>

      <TenantExceptions tenant={data} />

      <nav className="no-scrollbar mt-4 flex gap-2 overflow-x-auto" aria-label="بخش‌های سازمان">
        <TabButton active={tab === "summary"} onClick={() => setTab("summary")} icon={<ShieldCheck className="h-4 w-4" />} label="خلاصه و ظرفیت" />
        <TabButton active={tab === "members"} onClick={() => setTab("members")} icon={<UsersRound className="h-4 w-4" />} label="اعضا و دعوت‌ها" />
        <TabButton active={tab === "settings"} onClick={() => setTab("settings")} icon={<Settings2 className="h-4 w-4" />} label="تنظیمات و وضعیت" />
      </nav>

      <div className="mt-4">
        {tab === "summary" ? <TenantSummary tenant={data} onManageMembers={() => setTab("members")} onSettings={() => setTab("settings")} /> : null}
        {tab === "members" ? <MembersPanel tenant={data} /> : null}
        {tab === "settings" ? <SettingsPanel tenant={data} /> : null}
      </div>
    </div>
  );
}

function HeaderStat({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-[14px] bg-white/8 px-2 py-3"><p className="truncate text-[12px] font-extrabold">{typeof value === "number" ? <Num>{value}</Num> : value}</p><p className="mt-1 text-white/50">{label}</p></div>;
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className={clsx("flex min-h-12 shrink-0 items-center gap-2 rounded-full px-4 text-[12px] font-extrabold", active ? "bg-[#22201f] text-white" : "bg-white text-ink shadow-soft")}>{icon}{label}</button>;
}

function TenantExceptions({ tenant }: { tenant: TenantDetailDTO }) {
  const warnings: string[] = [];
  if (tenant.status === "SUSPENDED") warnings.push("دسترسی اعضای این سازمان تعلیق شده است.");
  if (tenant.status === "ARCHIVED") warnings.push("این سازمان بایگانی و از استفادهٔ روزمره خارج شده است.");
  if (quotaPercent(tenant.usage.storageBytes, tenant.quotas.maxStorageBytes) >= 90) warnings.push("مصرف فضای ذخیره‌سازی به مرز ظرفیت رسیده است.");
  if (quotaPercent(tenant.usage.bookCount, tenant.quotas.maxBooks) >= 90) warnings.push("تعداد کتاب‌ها به مرز ظرفیت رسیده است.");
  if (quotaPercent(tenant.usage.memberCount, tenant.quotas.maxMembers) >= 90) warnings.push("تعداد اعضا به مرز ظرفیت رسیده است.");
  if (warnings.length === 0) return null;
  return <div role="status" className="mt-4 rounded-[18px] border border-amber-300 bg-amber-50 p-4 text-amber-950"><p className="text-[12px] font-extrabold">نیازمند توجه</p><ul className="mt-1 list-inside list-disc space-y-1 text-[11px] leading-5">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>;
}

function TenantSummary({ tenant, onManageMembers, onSettings }: { tenant: TenantDetailDTO; onManageMembers: () => void; onSettings: () => void }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
      <AdminCard>
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-[16px] font-extrabold">مصرف و سقف فعلی</h2><p className="mt-1 text-[10px] leading-5 text-muted-2">مصرف فعلی از داده‌های زندهٔ همین سازمان محاسبه می‌شود؛ سقف‌ها محدودیت مجاز طرح‌اند.</p></div><button type="button" onClick={onSettings} className="min-h-11 rounded-full bg-fill-2 px-4 text-[11px] font-bold">ویرایش سقف‌ها</button></div>
        <div className="mt-5 space-y-5">
          <UsageMeter label="فضای ذخیره‌سازی" used={tenant.usage.storageBytes} limit={tenant.quotas.maxStorageBytes} format="bytes" />
          <UsageMeter label="کتاب‌ها" used={tenant.usage.bookCount} limit={tenant.quotas.maxBooks} />
          <UsageMeter label="اعضا" used={tenant.usage.memberCount} limit={tenant.quotas.maxMembers} />
        </div>
      </AdminCard>
      <div className="grid gap-4">
        <AdminCard>
          <h2 className="text-[16px] font-extrabold">اطلاعات حساب</h2>
          <dl className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2 xl:grid-cols-1">
            <InfoRow label="طرح" value={tenantPlanLabel(tenant.plan)} />
            <InfoRow label="مالک" value={tenant.ownerDisplayName || tenant.ownerUsername || "تعیین نشده"} />
            <InfoRow label="ساخته‌شده" value={formatDateTimeFa(tenant.createdAt)} />
            <InfoRow label="آخرین تغییر" value={formatDateTimeFa(tenant.updatedAt)} />
          </dl>
          {tenant.notes ? <div className="mt-3 rounded-[14px] bg-fill-2 p-3 text-[11px] leading-6 text-muted-2"><p className="mb-1 text-[9px] font-bold text-muted">یادداشت داخلی</p>{tenant.notes}</div> : null}
        </AdminCard>
        <button type="button" onClick={onManageMembers} className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-violet-100 px-5 text-[12px] font-extrabold text-violet-900"><UsersRound className="h-5 w-5" />مدیریت اعضا و دعوت‌ها</button>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4 rounded-[13px] bg-fill-2 px-3 py-2.5"><dt className="text-muted-2">{label}</dt><dd className="truncate font-bold">{value}</dd></div>;
}

function SettingsPanel({ tenant }: { tenant: TenantDetailDTO }) {
  const update = useUpdateTenant(tenant.id);
  const lifecycle = useTenantLifecycle(tenant.id);
  const [action, setAction] = useState<TenantAction | null>(null);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    name: tenant.name,
    slug: tenant.slug,
    plan: tenant.plan,
    notes: tenant.notes || "",
    maxMembers: String(tenant.quotas.maxMembers),
    maxBooks: String(tenant.quotas.maxBooks),
    maxStorageGb: String(Math.max(0, tenant.quotas.maxStorageBytes / 1024 ** 3)),
  });

  useEffect(() => {
    setForm({ name: tenant.name, slug: tenant.slug, plan: tenant.plan, notes: tenant.notes || "", maxMembers: String(tenant.quotas.maxMembers), maxBooks: String(tenant.quotas.maxBooks), maxStorageGb: String(Math.max(0, tenant.quotas.maxStorageBytes / 1024 ** 3)) });
  }, [tenant]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(false);
    try {
      await update.mutateAsync({
        name: form.name.trim(),
        slug: form.slug.trim(),
        plan: form.plan,
        internalNotes: form.notes.trim(),
        quotas: {
          maxMembers: Math.max(1, Math.floor(Number(form.maxMembers))),
          maxBooks: Math.max(1, Math.floor(Number(form.maxBooks))),
          maxStorageBytes: Math.max(1, Math.round(Number(form.maxStorageGb) * 1024 ** 3)),
        },
      });
      setSaved(true);
    } catch {
      // The mutation error remains visible in the form.
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <AdminCard>
        <div className="flex items-center gap-2"><Pencil className="h-5 w-5 text-violet-700" /><h2 className="text-[16px] font-extrabold">مشخصات، طرح و ظرفیت</h2></div>
        <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2"><TextField label="نام سازمان" required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /><TextField label="شناسهٔ کوتاه" required dir="ltr" value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} /></div>
          <div><FieldLabel htmlFor="detail-plan">طرح</FieldLabel><select id="detail-plan" value={form.plan} onChange={(event) => setForm((current) => ({ ...current, plan: event.target.value as TenantPlan }))} className="h-12 w-full rounded-[14px] border-2 border-field-border bg-white px-3 text-[13px] outline-none focus:border-accent">{(["FREE", "STANDARD", "PREMIUM", "ENTERPRISE"] as const).map((value) => <option key={value} value={value}>{tenantPlanLabel(value)}</option>)}</select></div>
          <fieldset><legend className="mb-2 text-[13px] font-extrabold">سقف‌های استفاده</legend><p className="mb-3 text-[10px] leading-5 text-muted-2">کاهش سقف به کمتر از مصرف فعلی ممکن است توسط سرور رد شود تا داده‌ها یا دسترسی‌ها ناخواسته مختل نشوند.</p><div className="grid gap-3 sm:grid-cols-3"><TextField label="حداکثر اعضا" type="number" min={1} inputMode="numeric" value={form.maxMembers} onChange={(event) => setForm((current) => ({ ...current, maxMembers: event.target.value }))} /><TextField label="حداکثر کتاب‌ها" type="number" min={1} inputMode="numeric" value={form.maxBooks} onChange={(event) => setForm((current) => ({ ...current, maxBooks: event.target.value }))} /><TextField label="حداکثر فضا (گیگابایت)" type="number" min={0.1} step={0.1} inputMode="decimal" value={form.maxStorageGb} onChange={(event) => setForm((current) => ({ ...current, maxStorageGb: event.target.value }))} /></div></fieldset>
          <TextArea label="یادداشت داخلی" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
          {update.isError ? <Banner>{update.error instanceof Error ? update.error.message : "ذخیرهٔ تغییرات انجام نشد."}</Banner> : null}
          {saved ? <Banner tone="info">تغییرات ذخیره شد.</Banner> : null}
          <button type="submit" disabled={update.isPending || !form.name.trim() || !form.slug.trim()} className="min-h-12 rounded-full bg-[#22201f] px-6 text-[12px] font-extrabold text-white disabled:opacity-50">{update.isPending ? "در حال ذخیره…" : "ذخیرهٔ تغییرات"}</button>
        </form>
      </AdminCard>

      <AdminCard className="self-start border-amber-200">
        <h2 className="text-[16px] font-extrabold">وضعیت و چرخهٔ عمر</h2>
        <p className="mt-1 text-[10px] leading-5 text-muted-2">تعلیق موقت است. بایگانی حذف نرم و قابل بازگردانی است؛ داده‌ها در این مرحله پاک نمی‌شوند.</p>
        <div className="mt-4 grid gap-2">
          {tenant.status === "ACTIVE" ? <button type="button" onClick={() => setAction("SUSPEND")} className="flex min-h-12 items-center gap-2 rounded-[14px] bg-amber-100 px-4 text-[12px] font-bold text-amber-950"><CirclePause className="h-4 w-4" />تعلیق سازمان</button> : null}
          {tenant.status === "SUSPENDED" ? <button type="button" onClick={() => setAction("REACTIVATE")} className="flex min-h-12 items-center gap-2 rounded-[14px] bg-emerald-100 px-4 text-[12px] font-bold text-emerald-900"><RefreshCw className="h-4 w-4" />فعال‌سازی دوباره</button> : null}
          {tenant.status !== "ARCHIVED" ? <button type="button" onClick={() => setAction("ARCHIVE")} className="flex min-h-12 items-center gap-2 rounded-[14px] bg-danger-bg px-4 text-[12px] font-bold text-danger-text"><Archive className="h-4 w-4" />بایگانی (حذف نرم)</button> : null}
          {tenant.status === "ARCHIVED" ? <button type="button" onClick={() => setAction("RESTORE")} className="flex min-h-12 items-center gap-2 rounded-[14px] bg-sky-100 px-4 text-[12px] font-bold text-sky-900"><RotateCcw className="h-4 w-4" />بازگردانی سازمان</button> : null}
        </div>
      </AdminCard>
      <TenantActionSheet tenant={tenant} action={action} onClose={() => setAction(null)} mutation={lifecycle} />
    </div>
  );
}

function TenantActionSheet({ tenant, action, onClose, mutation }: { tenant: TenantDetailDTO; action: TenantAction | null; onClose: () => void; mutation: ReturnType<typeof useTenantLifecycle> }) {
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => { setReason(""); setConfirmation(""); mutation.reset(); }, [action]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!action) return null;
  const copy = {
    SUSPEND: { title: "تعلیق سازمان", body: "اعضا تا زمان فعال‌سازی دوباره نمی‌توانند از فضای کاری استفاده کنند.", label: "تعلیق", danger: true },
    REACTIVATE: { title: "فعال‌سازی دوباره", body: "اعضای فعال دوباره به فضای کاری دسترسی خواهند داشت.", label: "فعال‌سازی", danger: false },
    ARCHIVE: { title: "بایگانی سازمان", body: "این حذف نرم است: سازمان از استفاده خارج می‌شود اما برای بازگردانی حفظ خواهد شد.", label: "بایگانی", danger: true },
    RESTORE: { title: "بازگردانی سازمان", body: "سازمان از بایگانی خارج می‌شود. اگر پیش‌تر تعلیق شده باشد، سیاست سرور وضعیت درست را اعمال می‌کند.", label: "بازگردانی", danger: false },
  }[action];
  const requiresName = action === "ARCHIVE";
  const canSubmit = (!requiresName || confirmation === tenant.name) && (action !== "SUSPEND" || reason.trim().length >= 3);
  const submit = async () => {
    try {
      await mutation.mutateAsync({ action, reason: reason.trim() || undefined });
      onClose();
    } catch {
      // Keep the sheet open so the safe server error can be acted on.
    }
  };
  return <BottomSheet open onClose={onClose} title={copy.title}><p className="rounded-[14px] bg-fill-2 p-3 text-[12px] leading-6 text-muted-2">{copy.body}</p><div className="mt-4"><TextArea label={action === "SUSPEND" ? "دلیل تعلیق (الزامی)" : "دلیل یا یادداشت (اختیاری)"} value={reason} onChange={(event) => setReason(event.target.value)} /></div>{requiresName ? <div className="mt-4"><p className="mb-2 text-[11px] leading-5 text-danger-text">برای جلوگیری از اشتباه، نام «{tenant.name}» را دقیق وارد کنید.</p><TextField label="تأیید نام سازمان" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></div> : null}{mutation.isError ? <Banner className="mt-3">{mutation.error instanceof Error ? mutation.error.message : "تغییر وضعیت انجام نشد."}</Banner> : null}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row"><button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-full bg-fill-2 px-4 text-[12px] font-bold">انصراف</button><button type="button" onClick={() => void submit()} disabled={!canSubmit || mutation.isPending} className={clsx("min-h-12 flex-1 rounded-full px-4 text-[12px] font-extrabold text-white disabled:opacity-40", copy.danger ? "bg-danger-text" : "bg-emerald-700")}>{mutation.isPending ? "در حال انجام…" : copy.label}</button></div></BottomSheet>;
}

function MembersPanel({ tenant }: { tenant: TenantDetailDTO }) {
  const members = useTenantMembers(tenant.id);
  const invitations = useTenantInvitations(tenant.id);
  const update = useUpdateMember(tenant.id);
  const resetPassword = useCreatePasswordReset(tenant.id);
  const revokeSessions = useRevokeMemberSessions(tenant.id);
  const revokeInvite = useRevokeInvitation(tenant.id);
  const impersonate = useStartImpersonation();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editMember, setEditMember] = useState<AdminMemberDTO | null>(null);
  const [pending, setPending] = useState<null | { kind: "reset" | "sessions" | "impersonate" | "invite"; member?: AdminMemberDTO; invite?: AdminInviteDTO }>(null);
  const [oneTime, setOneTime] = useState<{ label: string; value: string; expiresAt?: string } | null>(null);

  const memberItems = members.data?.items ?? [];
  const inviteItems = invitations.data?.items ?? [];
  const busy = update.isPending || resetPassword.isPending || revokeSessions.isPending || revokeInvite.isPending || impersonate.isPending;

  const confirm = async () => {
    if (!pending) return;
    try {
      if (pending.kind === "reset" && pending.member) {
        const result = await resetPassword.mutateAsync(pending.member.id);
        setOneTime({ label: `پیوند بازنشانی ${pending.member.displayName || pending.member.username}`, value: result.resetUrl, expiresAt: result.expiresAt });
      } else if (pending.kind === "sessions" && pending.member) {
        await revokeSessions.mutateAsync(pending.member.id);
      } else if (pending.kind === "impersonate" && pending.member) {
        await impersonate.mutateAsync({ tenantId: tenant.id, userId: pending.member.userId });
      } else if (pending.kind === "invite" && pending.invite) {
        await revokeInvite.mutateAsync(pending.invite.id);
      }
      setPending(null);
    } catch {
      // Keep the confirmation open. Mutation errors are rendered below it.
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-[16px] font-extrabold">اعضای سازمان</h2><p className="mt-1 text-[10px] text-muted-2">نقش‌ها، وضعیت دسترسی و نشست‌های هر عضو</p></div><button type="button" onClick={() => setInviteOpen(true)} disabled={tenant.status === "ARCHIVED"} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#22201f] px-5 text-[12px] font-extrabold text-white disabled:opacity-40"><Plus className="h-4 w-4" />دعوت عضو</button></div>
        {members.isLoading ? <AdminLoading /> : null}
        {members.isError ? <AdminError message={members.error instanceof Error ? members.error.message : undefined} retry={() => void members.refetch()} /> : null}
        {members.data ? <div className="mt-4 grid gap-3"><div className="hidden grid-cols-[minmax(180px,1fr)_110px_110px_100px_minmax(250px,auto)] gap-3 border-b border-black/5 px-3 pb-2 text-[9px] font-bold text-muted lg:grid"><span>عضو</span><span>نقش</span><span>وضعیت</span><span>نشست</span><span>عملیات</span></div>{memberItems.map((member) => <MemberRow key={member.id} member={member} onEdit={() => setEditMember(member)} onReset={() => setPending({ kind: "reset", member })} onSessions={() => setPending({ kind: "sessions", member })} onImpersonate={() => setPending({ kind: "impersonate", member })} />)}</div> : null}
      </AdminCard>

      <AdminCard>
        <div className="flex items-center gap-2"><Send className="h-5 w-5 text-sky-700" /><h2 className="text-[16px] font-extrabold">دعوت‌های در انتظار</h2></div>
        {invitations.isLoading ? <AdminLoading /> : null}
        {invitations.isError ? <AdminError message={invitations.error instanceof Error ? invitations.error.message : undefined} retry={() => void invitations.refetch()} /> : null}
        {invitations.data && inviteItems.length === 0 ? <p className="mt-4 rounded-[14px] bg-fill-2 p-4 text-center text-[11px] text-muted-2">دعوت فعالی وجود ندارد.</p> : null}
        {inviteItems.length > 0 ? <div className="mt-4 divide-y divide-black/5">{inviteItems.map((invite) => <div key={invite.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="truncate text-[12px] font-extrabold">{invite.displayName || invite.username}</p><p dir="ltr" className="truncate text-left text-[9px] text-muted">{invite.username}</p></div><span className="text-[10px] text-muted-2">{memberRoleLabel(invite.role)} · انقضا {formatDateTimeFa(invite.expiresAt)}</span><button type="button" onClick={() => setPending({ kind: "invite", invite })} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-danger-bg px-4 text-[11px] font-bold text-danger-text"><Trash2 className="h-4 w-4" />لغو دعوت</button></div>)}</div> : null}
      </AdminCard>

      <InviteMemberSheet tenantId={tenant.id} open={inviteOpen} onClose={() => setInviteOpen(false)} onCreated={(value) => setOneTime(value)} />
      <EditMemberSheet tenantId={tenant.id} member={editMember} onClose={() => setEditMember(null)} mutation={update} />
      <ConfirmDialog open={Boolean(pending)} title={pending?.kind === "reset" ? "ساخت پیوند بازنشانی" : pending?.kind === "sessions" ? "خروج از همهٔ دستگاه‌ها" : pending?.kind === "impersonate" ? "مشاهده به‌جای این عضو" : "لغو دعوت"} message={<>{pending?.kind === "reset" ? "پیوند یک‌بارنمایش ساخته می‌شود؛ آن را فقط از مسیر امن برای عضو بفرستید." : pending?.kind === "sessions" ? "همهٔ نشست‌های فعال این کاربر در همهٔ سازمان‌ها باطل می‌شوند و باید دوباره وارد شود." : pending?.kind === "impersonate" ? "یک نشست کوتاه و ثبت‌شونده آغاز می‌شود. در تمام صفحات نوار هشدار ثابت خواهید دید." : "پیوند فعلی دیگر قابل استفاده نخواهد بود."}{resetPassword.isError || revokeSessions.isError || revokeInvite.isError || impersonate.isError ? <span className="mt-2 block font-bold text-danger-text">{(resetPassword.error || revokeSessions.error || revokeInvite.error || impersonate.error) instanceof Error ? (resetPassword.error || revokeSessions.error || revokeInvite.error || impersonate.error)?.message : "عملیات انجام نشد."}</span> : null}</>} confirmLabel={pending?.kind === "reset" ? "ساخت پیوند" : pending?.kind === "sessions" ? "باطل‌کردن نشست‌ها" : pending?.kind === "impersonate" ? "شروع مشاهده" : "لغو دعوت"} danger={pending?.kind !== "impersonate"} loading={busy} onConfirm={() => void confirm()} onCancel={() => !busy && setPending(null)} />
      <BottomSheet open={Boolean(oneTime)} onClose={() => setOneTime(null)} title="پیوند امنیتی آماده است">{oneTime ? <><CopyOnceBox label={oneTime.label} value={oneTime.value} onDone={() => setOneTime(null)} />{oneTime.expiresAt ? <p className="mt-2 text-[10px] text-muted-2">انقضا: {formatDateTimeFa(oneTime.expiresAt)}</p> : null}</> : null}</BottomSheet>
    </div>
  );
}

function MemberRow({ member, onEdit, onReset, onSessions, onImpersonate }: { member: AdminMemberDTO; onEdit: () => void; onReset: () => void; onSessions: () => void; onImpersonate: () => void }) {
  const canReset = hasAdminCapability(member.capabilities, "RESET_PASSWORD");
  const canRevoke = hasAdminCapability(member.capabilities, "REVOKE_SESSIONS");
  const canImpersonate = hasAdminCapability(member.capabilities, "IMPERSONATE");
  return <div className="grid gap-3 rounded-[16px] bg-fill-2/60 p-3 lg:grid-cols-[minmax(180px,1fr)_110px_110px_100px_minmax(250px,auto)] lg:items-center"><div className="min-w-0"><p className="truncate text-[12px] font-extrabold">{member.displayName || member.username}</p><p dir="ltr" className="truncate text-left text-[9px] text-muted">{member.username}</p><p className="mt-1 text-[9px] text-muted">آخرین فعالیت: {member.lastActiveAt ? formatDateTimeFa(member.lastActiveAt) : "ثبت نشده"}</p></div><p className="text-[11px] font-bold">{memberRoleLabel(member.role)}</p><span className={clsx("w-fit rounded-full px-2.5 py-1.5 text-[9px] font-extrabold", member.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900")}>{member.status === "ACTIVE" ? "فعال" : "تعلیق"}</span><p className="text-[10px] text-muted-2"><Num>{member.sessionCount}</Num> فعال</p><div className="flex flex-wrap gap-1.5"><button type="button" onClick={onEdit} className="min-h-11 rounded-full bg-white px-3 text-[10px] font-bold"><UserCog className="ml-1 inline h-3.5 w-3.5" />دسترسی</button>{canReset ? <button type="button" onClick={onReset} className="grid h-11 w-11 place-items-center rounded-full bg-white" aria-label={`ساخت پیوند بازنشانی برای ${member.username}`}><KeyRound className="h-4 w-4" /></button> : null}{canRevoke && member.sessionCount > 0 ? <button type="button" onClick={onSessions} className="grid h-11 w-11 place-items-center rounded-full bg-white text-danger-text" aria-label={`ابطال نشست‌های ${member.username}`}><RefreshCw className="h-4 w-4" /></button> : null}{canImpersonate && member.status === "ACTIVE" ? <button type="button" onClick={onImpersonate} className="flex min-h-11 items-center gap-1 rounded-full bg-violet-100 px-3 text-[10px] font-bold text-violet-900"><Eye className="h-3.5 w-3.5" />مشاهده</button> : null}</div></div>;
}

function EditMemberSheet({ tenantId, member, onClose, mutation }: { tenantId: string; member: AdminMemberDTO | null; onClose: () => void; mutation: ReturnType<typeof useUpdateMember> }) {
  const [role, setRole] = useState<AdminMemberRole>("VIEWER");
  const [status, setStatus] = useState<AdminMemberDTO["status"]>("ACTIVE");
  useEffect(() => { if (member) { setRole(member.role); setStatus(member.status); mutation.reset(); } }, [member]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!member) return null;
  const owner = member.role === "OWNER";
  const submit = async () => { try { await mutation.mutateAsync({ membershipId: member.id, role, status }); onClose(); } catch { /* Keep the safe error visible. */ } };
  return <BottomSheet open onClose={onClose} title="ویرایش دسترسی عضو"><p className="rounded-[14px] bg-fill-2 p-3 text-[12px] font-bold">{member.displayName || member.username}<span dir="ltr" className="mt-1 block text-left text-[9px] font-normal text-muted">{member.username}</span></p>{owner ? <Banner tone="info" className="mt-3">نقش مالک از این کنترل قابل کاهش یا تعلیق نیست؛ ابتدا باید انتقال مالکیت با فرایند سرور انجام شود.</Banner> : <div className="mt-4 grid gap-4 sm:grid-cols-2"><div><FieldLabel htmlFor="member-role">نقش</FieldLabel><select id="member-role" value={role} onChange={(event) => setRole(event.target.value as AdminMemberRole)} className="h-12 w-full rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px]">{(["ADMIN", "EDITOR", "VIEWER"] as const).map((value) => <option key={value} value={value}>{memberRoleLabel(value)}</option>)}</select></div><div><FieldLabel htmlFor="member-status">وضعیت</FieldLabel><select id="member-status" value={status} onChange={(event) => setStatus(event.target.value as AdminMemberDTO["status"])} className="h-12 w-full rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px]"><option value="ACTIVE">فعال</option><option value="SUSPENDED">تعلیق‌شده</option></select></div></div>}{mutation.isError ? <Banner className="mt-3">{mutation.error instanceof Error ? mutation.error.message : "تغییر دسترسی انجام نشد."}</Banner> : null}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row"><button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-full bg-fill-2 px-4 text-[12px] font-bold">انصراف</button><button type="button" onClick={() => void submit()} disabled={owner || mutation.isPending} className="min-h-12 flex-1 rounded-full bg-[#22201f] px-4 text-[12px] font-extrabold text-white disabled:opacity-40">{mutation.isPending ? "در حال ذخیره…" : "ذخیرهٔ دسترسی"}</button></div><span className="sr-only">{tenantId}</span></BottomSheet>;
}

function InviteMemberSheet({ tenantId, open, onClose, onCreated }: { tenantId: string; open: boolean; onClose: () => void; onCreated: (value: { label: string; value: string; expiresAt?: string }) => void }) {
  const create = useCreateInvitation(tenantId);
  const [form, setForm] = useState<InviteCreateInput>({ username: "", displayName: "", role: "VIEWER" });
  const close = () => { if (!create.isPending) { create.reset(); onClose(); } };
  const submit = async (event: React.FormEvent) => { event.preventDefault(); try { const result = await create.mutateAsync({ username: form.username.trim(), displayName: form.displayName?.trim() || undefined, role: form.role }); close(); onCreated({ label: `پیوند دعوت ${form.displayName?.trim() || form.username.trim()}`, value: result.inviteUrl, expiresAt: result.invitation.expiresAt }); setForm({ username: "", displayName: "", role: "VIEWER" }); } catch { /* Keep the safe error visible. */ } };
  return <BottomSheet open={open} onClose={close} title="دعوت عضو تازه"><form onSubmit={(event) => void submit(event)} className="space-y-4"><p className="rounded-[14px] bg-sky-50 p-3 text-[11px] leading-6 text-sky-950">پیوند دعوت فقط یک بار نمایش داده می‌شود و عضو گذرواژه را خودش تعیین می‌کند.</p><div className="grid gap-3 sm:grid-cols-2"><TextField label="نام کاربری" required autoFocus dir="ltr" autoComplete="off" value={form.username} onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} /><TextField label="نام نمایشی (اختیاری)" value={form.displayName} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} /></div><div><FieldLabel htmlFor="invite-role">نقش</FieldLabel><select id="invite-role" value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as AdminMemberRole }))} className="h-12 w-full rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px]">{(["ADMIN", "EDITOR", "VIEWER"] as const).map((value) => <option key={value} value={value}>{memberRoleLabel(value)}</option>)}</select></div>{create.isError ? <Banner>{create.error instanceof Error ? create.error.message : "ساخت دعوت انجام نشد."}</Banner> : null}<div className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" onClick={close} className="min-h-12 flex-1 rounded-full bg-fill-2 text-[12px] font-bold">انصراف</button><button type="submit" disabled={create.isPending || !form.username.trim()} className="min-h-12 flex-1 rounded-full bg-[#22201f] text-[12px] font-extrabold text-white disabled:opacity-40">{create.isPending ? "در حال ساخت…" : "ساخت پیوند دعوت"}</button></div></form></BottomSheet>;
}
