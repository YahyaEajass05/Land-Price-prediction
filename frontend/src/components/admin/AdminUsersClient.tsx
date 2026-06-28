"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Database,
  Filter,
  Home,
  LoaderCircle,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import {
  createAdminUser,
  deleteAdminUser,
  getAdminUsers,
  updateAdminUser,
  type AdminUser,
  type AdminUserCreate,
  type AdminUserRoleFilter,
  type AdminUsersResponse,
  type AdminUserStatusFilter,
  type AdminUserSummary,
  type AdminUserUpdate,
} from "@/lib/admin-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import { cn } from "@/lib/utils";

type UsersState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession; users: AdminUsersResponse }
  | { status: "error"; session: AuthSession | null; message: string };

type UserFormValues = {
  name: string;
  email: string;
  password: string;
  role: AdminUser["role"];
  status: AdminUser["status"];
  phone: string;
  location: string;
};

type UserFormErrors = Partial<Record<keyof UserFormValues, string>>;

const usersPageSize = 10;

const emptyUserForm: UserFormValues = {
  name: "",
  email: "",
  password: "",
  role: "user",
  status: "active",
  phone: "",
  location: "",
};

function formatNumber(value: number | undefined) {
  return new Intl.NumberFormat("en-US").format(Math.round(value ?? 0));
}

function formatDate(value?: string | null) {
  if (!value) {
    return "Never";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function makeSummary(users: AdminUsersResponse): AdminUserSummary {
  return (
    users.summary ?? {
      total_users: users.total,
      active_users: users.items.filter((user) => user.status === "active").length,
      disabled_users: users.items.filter((user) => user.status === "disabled").length,
      admin_users: users.items.filter((user) => user.role === "admin").length,
      new_users_last_30_days: 0,
    }
  );
}

function validateUserForm(mode: "create" | "edit", values: UserFormValues) {
  const errors: UserFormErrors = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const password = values.password.trim();
  const phone = values.phone.trim();
  const location = values.location.trim();

  if (name.length < 2) {
    errors.name = "Name must be at least 2 characters.";
  } else if (name.length > 80) {
    errors.name = "Name must be 80 characters or fewer.";
  }

  if (mode === "create") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    } else if (password.length > 128) {
      errors.password = "Password must be 128 characters or fewer.";
    }
  }

  if (phone.length > 30) {
    errors.phone = "Phone must be 30 characters or fewer.";
  }
  if (location.length > 120) {
    errors.location = "Location must be 120 characters or fewer.";
  }

  return errors;
}

export function AdminUsersClient() {
  const router = useRouter();
  const [state, setState] = useState<UsersState>({ status: "loading", session: null });
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<AdminUserRoleFilter>("all");
  const [statusFilter, setStatusFilter] = useState<AdminUserStatusFilter>("all");
  const [page, setPage] = useState(1);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);

  const loadUsers = useCallback(
    async (
      sessionOverride?: AuthSession,
      options: { showLoading: boolean } = { showLoading: true },
    ) => {
      const session = sessionOverride ?? readAuthSession();

      if (!session) {
        router.replace("/login");
        return;
      }

      if (session.user.role !== "admin") {
        router.replace("/dashboard");
        return;
      }

      if (options.showLoading) {
        setState({ status: "loading", session });
      }

      try {
        const users = await getAdminUsers(session.token, {
          page,
          limit: usersPageSize,
          search,
          role: roleFilter,
          status: statusFilter,
        });
        setState({ status: "ready", session, users });
        setActionError("");
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) {
          clearAuthSession();
          router.replace("/login");
          return;
        }

        if (error instanceof ApiRequestError && error.status === 403) {
          router.replace("/dashboard");
          return;
        }

        setState({
          status: "error",
          session,
          message: error instanceof Error ? error.message : "Users could not be loaded.",
        });
      }
    },
    [page, roleFilter, router, search, statusFilter],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadUsers]);

  async function runUserAction(actionId: string, action: (session: AuthSession) => Promise<void>) {
    if (state.status !== "ready") {
      return;
    }

    setBusyAction(actionId);
    setActionError("");
    setSuccessMessage("");
    try {
      await action(state.session);
      await loadUsers(state.session, { showLoading: false });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The user action failed.");
    } finally {
      setBusyAction("");
    }
  }

  function handleFiltersSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  }

  function handleFilterReset() {
    setSearchDraft("");
    setSearch("");
    setRoleFilter("all");
    setStatusFilter("all");
    setPage(1);
  }

  if (state.status === "loading") {
    return <AdminUsersLoading />;
  }

  if (state.status === "error") {
    return (
      <AdminUsersShell session={state.session} onRefresh={() => void loadUsers(state.session ?? undefined)}>
        <AdminUsersErrorState message={state.message} />
      </AdminUsersShell>
    );
  }

  const summary = makeSummary(state.users);

  return (
    <AdminUsersShell session={state.session} onRefresh={() => void loadUsers(state.session)}>
      <div className="grid gap-6">
        <section className="grid gap-5 rounded-[28px] border border-white bg-white/88 p-6 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:grid-cols-[1fr_auto] lg:items-end lg:p-8">
          <div>
            <p className="mb-3 text-sm font-semibold text-[#0f766e]">Manage users</p>
            <h1 className="max-w-4xl text-4xl font-semibold leading-[1.03] tracking-[-0.035em] text-[#102a27] lg:text-5xl">
              Control access, roles, and account status.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
              Create team accounts, update profile details, promote admins, disable access, and remove accounts from the protected admin surface.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
          >
            <Plus aria-hidden="true" size={17} strokeWidth={1.9} />
            Add user
          </button>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <UserMetricCard
            title="Total users"
            value={formatNumber(summary.total_users)}
            detail={`${formatNumber(summary.new_users_last_30_days)} new in 30 days`}
            icon={Users}
          />
          <UserMetricCard
            title="Active"
            value={formatNumber(summary.active_users)}
            detail="Accounts allowed to sign in"
            icon={CheckCircle2}
            tone="success"
          />
          <UserMetricCard
            title="Admins"
            value={formatNumber(summary.admin_users)}
            detail="Users with admin permissions"
            icon={ShieldCheck}
            tone="blue"
          />
          <UserMetricCard
            title="Disabled"
            value={formatNumber(summary.disabled_users)}
            detail="Accounts blocked from access"
            icon={AlertCircle}
            tone="danger"
          />
        </section>

        {actionError ? (
          <InlineMessage tone="danger" message={actionError} />
        ) : null}
        {successMessage ? (
          <InlineMessage tone="success" message={successMessage} />
        ) : null}

        <section className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
          <form onSubmit={handleFiltersSubmit} className="grid gap-4 xl:grid-cols-[1fr_auto] xl:items-end">
            <div className="grid gap-4 lg:grid-cols-[1.2fr_180px_180px]">
              <label className="grid gap-2">
                <span className="text-sm font-semibold text-[#173d39]">Search</span>
                <span className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6f8a85]"
                    size={17}
                    strokeWidth={1.8}
                  />
                  <input
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Name or email"
                    className="h-11 w-full rounded-2xl border border-[#bdd8d3] bg-white pl-10 pr-3 text-sm text-[#102a27] outline-none transition-colors duration-200 placeholder:text-[#7b9692] focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
                  />
                </span>
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-semibold text-[#173d39]">Role</span>
                <select
                  value={roleFilter}
                  onChange={(event) => {
                    setRoleFilter(event.target.value as AdminUserRoleFilter);
                    setPage(1);
                  }}
                  className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
                >
                  <option value="all">All roles</option>
                  <option value="admin">Admins</option>
                  <option value="user">Users</option>
                </select>
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-semibold text-[#173d39]">Status</span>
                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as AdminUserStatusFilter);
                    setPage(1);
                  }}
                  className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
              >
                <Filter aria-hidden="true" size={17} strokeWidth={1.9} />
                Apply
              </button>
              <button
                type="button"
                onClick={handleFilterReset}
                className="inline-flex h-11 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
              >
                Reset
              </button>
            </div>
          </form>
        </section>

        <UsersDirectory
          busyAction={busyAction}
          currentUserId={state.session.user._id}
          page={page}
          users={state.users}
          onDeleteUser={(user) =>
            void runUserAction(`user-delete-${user._id}`, async (session) => {
              await deleteAdminUser(session.token, user._id);
              setSuccessMessage(`${user.name} was deleted.`);
            })
          }
          onEditUser={setEditingUser}
          onPageChange={setPage}
          onQuickUpdate={(user, payload) =>
            void runUserAction(`user-update-${user._id}`, async (session) => {
              await updateAdminUser(session.token, user._id, payload);
              setSuccessMessage(`${user.name} was updated.`);
            })
          }
        />
      </div>

      {createOpen ? (
        <UserFormDialog
          busy={busyAction === "user-create"}
          mode="create"
          title="Add user"
          onClose={() => setCreateOpen(false)}
          onSubmit={(values) =>
            void runUserAction("user-create", async (session) => {
              const payload: AdminUserCreate = {
                name: values.name.trim(),
                email: values.email.trim(),
                password: values.password.trim(),
                role: values.role,
                status: values.status,
                phone: values.phone.trim(),
                location: values.location.trim(),
              };
              await createAdminUser(session.token, payload);
              setCreateOpen(false);
              setSuccessMessage(`${payload.name} was created.`);
            })
          }
        />
      ) : null}

      {editingUser ? (
        <UserFormDialog
          busy={busyAction === `user-update-${editingUser._id}`}
          initialUser={editingUser}
          mode="edit"
          title="Edit user"
          onClose={() => setEditingUser(null)}
          onSubmit={(values) =>
            void runUserAction(`user-update-${editingUser._id}`, async (session) => {
              const payload: AdminUserUpdate = {
                name: values.name.trim(),
                role: values.role,
                status: values.status,
                phone: values.phone.trim(),
                location: values.location.trim(),
              };
              await updateAdminUser(session.token, editingUser._id, payload);
              setEditingUser(null);
              setSuccessMessage(`${payload.name} was updated.`);
            })
          }
        />
      ) : null}
    </AdminUsersShell>
  );
}

function AdminUsersShell({
  children,
  session,
  onRefresh,
}: {
  children: React.ReactNode;
  session: AuthSession | null;
  onRefresh: () => void;
}) {
  const router = useRouter();

  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] text-[#102a27]">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1520px] grid-cols-1 lg:grid-cols-[284px_1fr]">
        <aside className="hidden border-r border-[#cfe3de] bg-[#0e332f] px-5 py-6 text-white lg:block">
          <div className="flex h-full flex-col">
            <Link href="/admin" className="inline-flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-[#0f766e]">
                <ShieldCheck aria-hidden="true" size={22} strokeWidth={1.8} />
              </span>
              <span>
                <span className="block text-lg font-semibold tracking-[-0.01em]">Admin Console</span>
                <span className="block text-xs font-semibold text-white/55">Land Price Prediction</span>
              </span>
            </Link>

            <nav className="mt-10 grid gap-2" aria-label="Admin navigation">
              <AdminNavLink href="/admin" icon={UserCog} label="Overview" />
              <AdminNavLink active href="/admin/users" icon={Users} label="Users" />
              <AdminNavLink href="/admin/predictions" icon={Database} label="Predictions" />
              <AdminNavLink href="/admin/model-monitoring" icon={Activity} label="Model health" />
              <Link
                href="/dashboard"
                className="flex h-11 items-center gap-3 rounded-2xl px-3 text-sm font-semibold text-white/72 transition-colors duration-200 hover:bg-white/10 hover:text-white"
              >
                <Home aria-hidden="true" size={18} strokeWidth={1.8} />
                User dashboard
              </Link>
            </nav>

            <div className="mt-auto rounded-3xl border border-white/12 bg-white/10 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <p className="text-sm font-semibold">{session?.user.name ?? "Admin user"}</p>
              <p className="mt-1 break-all text-xs leading-5 text-white/65">
                {session?.user.email ?? "Session loading"}
              </p>
              <button
                type="button"
                onClick={() => {
                  clearAuthSession();
                  router.replace("/login");
                }}
                className="mt-4 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-white text-sm font-semibold text-[#103b36] transition-colors duration-200 hover:bg-[#dff7f0] focus:outline-none focus:ring-3 focus:ring-white/25"
              >
                <LogOut aria-hidden="true" size={16} strokeWidth={1.8} />
                Sign out
              </button>
            </div>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-[#cfe3de] bg-[#eef8f5]/92 px-5 py-4 backdrop-blur-xl sm:px-8 lg:px-10">
            <div className="flex min-h-14 items-center justify-between gap-4">
              <Link href="/admin" className="inline-flex min-w-0 items-center gap-3 lg:hidden">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#0f766e] text-white">
                  <ShieldCheck aria-hidden="true" size={20} strokeWidth={1.8} />
                </span>
                <span className="truncate font-semibold tracking-[-0.01em]">Users</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">User administration</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Create accounts, review access, and keep roles under control.
                </p>
              </div>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#b8d4cf] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/20"
                >
                  <RefreshCw aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthSession();
                    router.replace("/login");
                  }}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 lg:hidden"
                >
                  <LogOut aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            </div>
          </header>

          <div className="px-5 py-6 sm:px-8 lg:px-10 lg:py-8">{children}</div>
        </section>
      </div>
    </main>
  );
}

function AdminNavLink({
  active = false,
  href,
  icon: Icon,
  label,
}: {
  active?: boolean;
  href?: string;
  icon: LucideIcon;
  label: string;
}) {
  const className = cn(
    "flex h-11 items-center gap-3 rounded-2xl border px-3 text-sm font-semibold transition-colors duration-200",
    active
      ? "border-[#9ee6d8] bg-[#dff7f0] text-[#0e332f] shadow-[inset_3px_0_0_#0f766e]"
      : "border-transparent text-white/72 hover:bg-white/10 hover:text-white",
    href ? "cursor-pointer" : "cursor-default opacity-70",
  );
  const content = (
    <>
      <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
      {label}
    </>
  );

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function UserMetricCard({
  title,
  value,
  detail,
  icon: Icon,
  tone = "neutral",
}: {
  title: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone?: "neutral" | "success" | "danger" | "blue";
}) {
  const toneClass = {
    neutral: "bg-[#edf7f4] text-[#0f766e]",
    success: "bg-[#e8fbf3] text-[#0f766e]",
    danger: "bg-[#fff2f1] text-[#b42318]",
    blue: "bg-[#edf6ff] text-[#0369a1]",
  }[tone];

  return (
    <article className="rounded-[24px] border border-white bg-white/88 p-5 shadow-[0_20px_60px_rgba(15,59,54,0.09)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#55736f]">{title}</p>
          <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">{value}</p>
        </div>
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", toneClass)}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
        </span>
      </div>
      <p className="mt-4 text-sm leading-6 text-[#5b7772]">{detail}</p>
    </article>
  );
}

function UsersDirectory({
  busyAction,
  currentUserId,
  page,
  users,
  onDeleteUser,
  onEditUser,
  onPageChange,
  onQuickUpdate,
}: {
  busyAction: string;
  currentUserId: string;
  page: number;
  users: AdminUsersResponse;
  onDeleteUser: (user: AdminUser) => void;
  onEditUser: (user: AdminUser) => void;
  onPageChange: (page: number) => void;
  onQuickUpdate: (user: AdminUser, payload: AdminUserUpdate) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(users.total / users.limit));

  return (
    <section className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">User directory</h2>
          <p className="mt-2 text-sm leading-6 text-[#5b7772]">
            Showing {formatNumber(users.total)} matching accounts.
          </p>
        </div>
        <p className="rounded-2xl bg-[#edf7f4] px-4 py-2 text-sm font-semibold text-[#0f766e]">
          Page {page} of {totalPages}
        </p>
      </div>

      {users.items.length ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {users.items.map((user) => (
              <UserMobileCard
                busyAction={busyAction}
                currentUserId={currentUserId}
                key={user._id}
                user={user}
                onDeleteUser={onDeleteUser}
                onEditUser={onEditUser}
                onQuickUpdate={onQuickUpdate}
              />
            ))}
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="text-xs font-semibold text-[#5b7772]">
                  <th className="border-b border-[#d7e8e4] py-3 pr-4">User</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Contact</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Role</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Status</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Last login</th>
                  <th className="border-b border-[#d7e8e4] py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.items.map((user) => (
                  <UserTableRow
                    busyAction={busyAction}
                    currentUserId={currentUserId}
                    key={user._id}
                    user={user}
                    onDeleteUser={onDeleteUser}
                    onEditUser={onEditUser}
                    onQuickUpdate={onQuickUpdate}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <EmptyUsersState />
      )}

      <Pagination page={page} pageSize={users.limit} total={users.total} onPageChange={onPageChange} />
    </section>
  );
}

function UserTableRow({
  busyAction,
  currentUserId,
  user,
  onDeleteUser,
  onEditUser,
  onQuickUpdate,
}: {
  busyAction: string;
  currentUserId: string;
  user: AdminUser;
  onDeleteUser: (user: AdminUser) => void;
  onEditUser: (user: AdminUser) => void;
  onQuickUpdate: (user: AdminUser, payload: AdminUserUpdate) => void;
}) {
  const rowBusy = busyAction === `user-update-${user._id}` || busyAction === `user-delete-${user._id}`;
  const isCurrentUser = user._id === currentUserId;

  return (
    <tr className="text-sm">
      <td className="border-b border-[#edf4f2] py-4 pr-4">
        <UserIdentity user={user} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <ContactBlock user={user} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <select
          value={user.role}
          disabled={rowBusy}
          onChange={(event) => onQuickUpdate(user, { role: event.target.value as AdminUser["role"] })}
          className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="user">User</option>
          <option value="admin">Admin</option>
        </select>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <select
          value={user.status}
          disabled={rowBusy}
          onChange={(event) => onQuickUpdate(user, { status: event.target.value as AdminUser["status"] })}
          className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4 text-[#5b7772]">{formatDate(user.lastLoginAt)}</td>
      <td className="border-b border-[#edf4f2] py-4 pl-4">
        <RowActions
          busy={rowBusy}
          deleteBusy={busyAction === `user-delete-${user._id}`}
          disableDelete={isCurrentUser}
          user={user}
          onDeleteUser={onDeleteUser}
          onEditUser={onEditUser}
        />
      </td>
    </tr>
  );
}

function UserMobileCard({
  busyAction,
  currentUserId,
  user,
  onDeleteUser,
  onEditUser,
  onQuickUpdate,
}: {
  busyAction: string;
  currentUserId: string;
  user: AdminUser;
  onDeleteUser: (user: AdminUser) => void;
  onEditUser: (user: AdminUser) => void;
  onQuickUpdate: (user: AdminUser, payload: AdminUserUpdate) => void;
}) {
  const rowBusy = busyAction === `user-update-${user._id}` || busyAction === `user-delete-${user._id}`;

  return (
    <article className="rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <div className="flex items-start justify-between gap-3">
        <UserIdentity user={user} />
        <StatusBadge status={user.status} />
      </div>
      <div className="mt-4 grid gap-3">
        <ContactBlock user={user} />
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-2">
            <span className="text-xs font-semibold text-[#5b7772]">Role</span>
            <select
              value={user.role}
              disabled={rowBusy}
              onChange={(event) => onQuickUpdate(user, { role: event.target.value as AdminUser["role"] })}
              className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <label className="grid gap-2">
            <span className="text-xs font-semibold text-[#5b7772]">Status</span>
            <select
              value={user.status}
              disabled={rowBusy}
              onChange={(event) => onQuickUpdate(user, { status: event.target.value as AdminUser["status"] })}
              className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-[#5b7772]">
          <CalendarClock aria-hidden="true" size={15} strokeWidth={1.8} />
          Last login: {formatDate(user.lastLoginAt)}
        </div>
        <RowActions
          busy={rowBusy}
          deleteBusy={busyAction === `user-delete-${user._id}`}
          disableDelete={user._id === currentUserId}
          user={user}
          onDeleteUser={onDeleteUser}
          onEditUser={onEditUser}
        />
      </div>
    </article>
  );
}

function UserIdentity({ user }: { user: AdminUser }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf7f4] text-sm font-semibold text-[#0f766e]">
        {user.name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold text-[#102a27]">{user.name}</p>
        <p className="mt-1 truncate text-xs text-[#5b7772]">{user.email}</p>
      </div>
    </div>
  );
}

function ContactBlock({ user }: { user: AdminUser }) {
  return (
    <div className="grid gap-1.5 text-xs font-semibold text-[#5b7772]">
      <span className="flex min-w-0 items-center gap-2">
        <Mail aria-hidden="true" className="shrink-0 text-[#0f766e]" size={14} strokeWidth={1.8} />
        <span className="truncate">{user.email}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <Phone aria-hidden="true" className="shrink-0 text-[#0f766e]" size={14} strokeWidth={1.8} />
        <span className="truncate">{user.phone || "No phone"}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <MapPin aria-hidden="true" className="shrink-0 text-[#0f766e]" size={14} strokeWidth={1.8} />
        <span className="truncate">{user.location || "No location"}</span>
      </span>
    </div>
  );
}

function RowActions({
  busy,
  deleteBusy,
  disableDelete,
  user,
  onDeleteUser,
  onEditUser,
}: {
  busy: boolean;
  deleteBusy: boolean;
  disableDelete: boolean;
  user: AdminUser;
  onDeleteUser: (user: AdminUser) => void;
  onEditUser: (user: AdminUser) => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onEditUser(user)}
        className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Pencil aria-hidden="true" size={16} strokeWidth={1.8} />
        <span className="hidden sm:inline">Edit</span>
      </button>
      <button
        type="button"
        disabled={busy || disableDelete}
        onClick={() => {
          if (window.confirm(`Delete ${user.name} and all of this user's predictions?`)) {
            onDeleteUser(user);
          }
        }}
        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] text-[#b42318] transition-colors duration-200 hover:bg-[#fff2f1] focus:outline-none focus:ring-3 focus:ring-[#b42318]/18 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={disableDelete ? "You cannot delete your own account" : `Delete ${user.name}`}
        title={disableDelete ? "You cannot delete your own account" : "Delete user"}
      >
        {deleteBusy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
        ) : (
          <Trash2 aria-hidden="true" size={17} strokeWidth={1.9} />
        )}
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: AdminUser["status"] }) {
  const active = status === "active";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold capitalize",
        active ? "bg-[#e8fbf3] text-[#0f766e]" : "bg-[#fff2f1] text-[#b42318]",
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", active ? "bg-[#0f766e]" : "bg-[#b42318]")} aria-hidden="true" />
      {status}
    </span>
  );
}

function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#d7e8e4] pt-4">
      <p className="text-sm font-medium text-[#5b7772]">
        Page {page} of {totalPages}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex h-10 cursor-pointer items-center justify-center rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 disabled:cursor-not-allowed disabled:bg-[#8bbdb6]"
        >
          Next
        </button>
      </div>
    </div>
  );
}

function UserFormDialog({
  busy,
  initialUser,
  mode,
  title,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  initialUser?: AdminUser;
  mode: "create" | "edit";
  title: string;
  onClose: () => void;
  onSubmit: (values: UserFormValues) => void;
}) {
  const initialValues = useMemo<UserFormValues>(
    () =>
      initialUser
        ? {
            name: initialUser.name,
            email: initialUser.email,
            password: "",
            role: initialUser.role,
            status: initialUser.status,
            phone: initialUser.phone ?? "",
            location: initialUser.location ?? "",
          }
        : emptyUserForm,
    [initialUser],
  );
  const [values, setValues] = useState<UserFormValues>(initialValues);
  const [errors, setErrors] = useState<UserFormErrors>({});

  function updateValue<TKey extends keyof UserFormValues>(key: TKey, value: UserFormValues[TKey]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateUserForm(mode, values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      return;
    }
    onSubmit(values);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#052521]/58 px-4 py-6 backdrop-blur-sm">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] border border-white bg-white p-5 shadow-[0_30px_90px_rgba(4,32,29,0.28)] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.03em] text-[#102a27]">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-[#5b7772]">
              {mode === "create"
                ? "Create a secure account and assign its starting access level."
                : "Update profile details, account role, and sign-in status."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Close"
          >
            <X aria-hidden="true" size={18} strokeWidth={1.9} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              error={errors.name}
              label="Full name"
              value={values.name}
              onChange={(value) => updateValue("name", value)}
            />
            <TextField
              disabled={mode === "edit"}
              error={errors.email}
              label="Email"
              type="email"
              value={values.email}
              onChange={(value) => updateValue("email", value)}
            />
          </div>

          {mode === "create" ? (
            <TextField
              error={errors.password}
              label="Temporary password"
              type="password"
              value={values.password}
              onChange={(value) => updateValue("password", value)}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2">
              <span className="text-sm font-semibold text-[#173d39]">Role</span>
              <select
                value={values.role}
                onChange={(event) => updateValue("role", event.target.value as AdminUser["role"])}
                className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label className="grid gap-2">
              <span className="text-sm font-semibold text-[#173d39]">Status</span>
              <select
                value={values.status}
                onChange={(event) => updateValue("status", event.target.value as AdminUser["status"])}
                className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
              >
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              error={errors.phone}
              label="Phone"
              value={values.phone}
              onChange={(value) => updateValue("phone", value)}
            />
            <TextField
              error={errors.location}
              label="Location"
              value={values.location}
              onChange={(value) => updateValue("location", value)}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#d7e8e4] pt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 disabled:cursor-not-allowed disabled:bg-[#8bbdb6]"
            >
              {busy ? <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} /> : null}
              {mode === "create" ? "Create user" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function TextField({
  disabled = false,
  error,
  label,
  type = "text",
  value,
  onChange,
}: {
  disabled?: boolean;
  error?: string;
  label: string;
  type?: "email" | "password" | "text";
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-semibold text-[#173d39]">{label}</span>
      <input
        disabled={disabled}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-11 rounded-2xl border bg-white px-3 text-sm text-[#102a27] outline-none transition-colors duration-200 placeholder:text-[#7b9692] focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:bg-[#f2f7f5] disabled:text-[#5b7772]",
          error ? "border-[#d92d20] focus:border-[#d92d20] focus:ring-[#d92d20]/14" : "border-[#bdd8d3]",
        )}
      />
      {error ? <span className="text-xs font-semibold text-[#b42318]">{error}</span> : null}
    </label>
  );
}

function InlineMessage({ message, tone }: { message: string; tone: "danger" | "success" }) {
  const danger = tone === "danger";

  return (
    <div
      role={danger ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-2xl border p-4 text-sm font-medium leading-6",
        danger ? "border-[#f0b8b3] bg-[#fff2f1] text-[#9f2318]" : "border-[#bfe8d5] bg-[#ecfff6] text-[#0f5f58]",
      )}
    >
      {danger ? (
        <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
      ) : (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
      )}
      <span>{message}</span>
    </div>
  );
}

function EmptyUsersState() {
  return (
    <div className="grid min-h-72 place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <Users aria-hidden="true" className="mx-auto text-[#0f766e]" size={34} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">No users match these filters</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#5b7772]">
          Adjust search, role, or status filters to review other accounts.
        </p>
      </div>
    </div>
  );
}

function AdminUsersErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Users are unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function AdminUsersLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-48 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-36 animate-pulse rounded-[24px] bg-white/80" />
          ))}
        </div>
        <div className="h-[520px] animate-pulse rounded-[28px] bg-white/80" />
      </div>
    </main>
  );
}
