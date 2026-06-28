"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock3,
  Database,
  Gauge,
  Home,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  deleteAdminPrediction,
  deleteAdminUser,
  getAdminModelMonitoring,
  getAdminPredictions,
  getAdminUsers,
  updateAdminUser,
  type AdminModelMonitoring,
  type AdminPredictionRecord,
  type AdminUser,
  type AdminUsersResponse,
  type PaginatedResponse,
} from "@/lib/admin-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import type { PredictionStatus } from "@/lib/dashboard-api";
import { cn } from "@/lib/utils";

type AdminState =
  | { status: "loading"; session: AuthSession | null }
  | {
      status: "ready";
      session: AuthSession;
      monitoring: AdminModelMonitoring;
      users: AdminUsersResponse;
      predictions: PaginatedResponse<AdminPredictionRecord>;
    }
  | { status: "error"; session: AuthSession | null; message: string };

type UsagePoint = {
  label: string;
  count: number;
  successful: number;
  failed: number;
};

const chartColors = {
  teal: "#0f766e",
  blue: "#0369a1",
  red: "#b42318",
  amber: "#b7791f",
  grid: "#d6e8e3",
  muted: "#5b7772",
};

const pageSize = 8;

function formatNumber(value: number | undefined) {
  return new Intl.NumberFormat("en-US").format(Math.round(value ?? 0));
}

function formatPercent(value: number | undefined) {
  return `${Number(value ?? 0).toFixed(value && value % 1 ? 1 : 0)}%`;
}

function formatCurrency(value?: number) {
  if (!Number.isFinite(value)) {
    return "Not available";
  }

  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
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

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDailyLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function statusLabel(status?: string) {
  if (!status) {
    return "Unavailable";
  }
  return status.replaceAll("_", " ");
}

function getUserSummary(users: AdminUsersResponse) {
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

export function AdminDashboardClient() {
  const router = useRouter();
  const [state, setState] = useState<AdminState>({ status: "loading", session: null });
  const [userSearchDraft, setUserSearchDraft] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [usersPage, setUsersPage] = useState(1);
  const [predictionStatus, setPredictionStatus] = useState<PredictionStatus | "all">("all");
  const [predictionPage, setPredictionPage] = useState(1);
  const [actionError, setActionError] = useState("");
  const [busyAction, setBusyAction] = useState("");

  const loadAdmin = useCallback(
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
        const [monitoring, users, predictions] = await Promise.all([
          getAdminModelMonitoring(session.token),
          getAdminUsers(session.token, { page: usersPage, limit: pageSize, search: userSearch }),
          getAdminPredictions(session.token, {
            page: predictionPage,
            limit: pageSize,
            status: predictionStatus,
          }),
        ]);

        setState({ status: "ready", session, monitoring, users, predictions });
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
          message: error instanceof Error ? error.message : "Admin data could not be loaded.",
        });
      }
    },
    [predictionPage, predictionStatus, router, userSearch, usersPage],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAdmin(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAdmin]);

  async function runAdminAction(actionId: string, action: (session: AuthSession) => Promise<void>) {
    if (state.status !== "ready") {
      return;
    }

    setBusyAction(actionId);
    setActionError("");
    try {
      await action(state.session);
      await loadAdmin(state.session, { showLoading: false });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The admin action failed.");
    } finally {
      setBusyAction("");
    }
  }

  function handleUserSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUsersPage(1);
    setUserSearch(userSearchDraft.trim());
  }

  if (state.status === "loading") {
    return <AdminLoading />;
  }

  if (state.status === "error") {
    return (
      <AdminFrame session={state.session} onRefresh={() => void loadAdmin(state.session ?? undefined)}>
        <AdminErrorState message={state.message} />
      </AdminFrame>
    );
  }

  return (
    <AdminFrame session={state.session} onRefresh={() => void loadAdmin(state.session)}>
      <AdminContent
        actionError={actionError}
        busyAction={busyAction}
        monitoring={state.monitoring}
        predictionPage={predictionPage}
        predictions={state.predictions}
        predictionStatus={predictionStatus}
        searchDraft={userSearchDraft}
        users={state.users}
        usersPage={usersPage}
        onDeletePrediction={(predictionId) =>
          void runAdminAction(`prediction-delete-${predictionId}`, (session) =>
            deleteAdminPrediction(session.token, predictionId),
          )
        }
        onDeleteUser={(userId) =>
          void runAdminAction(`user-delete-${userId}`, (session) => deleteAdminUser(session.token, userId))
        }
        onPredictionPageChange={setPredictionPage}
        onPredictionStatusChange={(status) => {
          setPredictionPage(1);
          setPredictionStatus(status);
        }}
        onSearchDraftChange={setUserSearchDraft}
        onSearchSubmit={handleUserSearch}
        onUpdateUser={(userId, payload) =>
          void runAdminAction(`user-update-${userId}`, (session) =>
            updateAdminUser(session.token, userId, payload).then(() => undefined),
          )
        }
        onUsersPageChange={setUsersPage}
      />
    </AdminFrame>
  );
}

function AdminFrame({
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
              <SideNavItem active href="/admin" icon={Gauge} label="Overview" />
              <SideNavItem href="/admin/users" icon={Users} label="Users" />
              <SideNavItem href="/admin/predictions" icon={Database} label="Predictions" />
              <SideNavItem href="/admin/model-monitoring" icon={Activity} label="Model health" />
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
                <span className="truncate font-semibold tracking-[-0.01em]">Admin Console</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Administrative control</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Users, predictions, service health, and model activity.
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

function SideNavItem({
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

function AdminContent({
  actionError,
  busyAction,
  monitoring,
  predictionPage,
  predictions,
  predictionStatus,
  searchDraft,
  users,
  usersPage,
  onDeletePrediction,
  onDeleteUser,
  onPredictionPageChange,
  onPredictionStatusChange,
  onSearchDraftChange,
  onSearchSubmit,
  onUpdateUser,
  onUsersPageChange,
}: {
  actionError: string;
  busyAction: string;
  monitoring: AdminModelMonitoring;
  predictionPage: number;
  predictions: PaginatedResponse<AdminPredictionRecord>;
  predictionStatus: PredictionStatus | "all";
  searchDraft: string;
  users: AdminUsersResponse;
  usersPage: number;
  onDeletePrediction: (predictionId: string) => void;
  onDeleteUser: (userId: string) => void;
  onPredictionPageChange: (page: number) => void;
  onPredictionStatusChange: (status: PredictionStatus | "all") => void;
  onSearchDraftChange: (value: string) => void;
  onSearchSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateUser: (
    userId: string,
    payload: Partial<Pick<AdminUser, "role" | "status">>,
  ) => void;
  onUsersPageChange: (page: number) => void;
}) {
  const usageData = useMemo(
    () =>
      [...monitoring.daily_usage]
        .sort((a, b) => a._id.localeCompare(b._id))
        .map((item) => ({
          label: formatDailyLabel(item._id),
          count: item.count,
          successful: item.successful,
          failed: item.failed,
        })),
    [monitoring.daily_usage],
  );

  const userSummary = getUserSummary(users);
  const averageLatency = monitoring.latency.average_latency_ms ?? 0;
  const peakLatency = monitoring.latency.max_latency_ms ?? 0;
  const latestUsage = usageData.at(-1);
  const outcomeData = [
    {
      name: "Success",
      value: monitoring.totals.successful_predictions,
      color: chartColors.teal,
    },
    {
      name: "Failed",
      value: monitoring.totals.failed_predictions,
      color: chartColors.red,
    },
  ];

  return (
    <div className="grid gap-5">
      <section className="rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
        <div className="grid gap-5 xl:grid-cols-[1fr_auto] xl:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-xl bg-[#edf7f4] px-3 py-1 text-xs font-semibold text-[#0f766e]">
                Admin overview
              </span>
              <span className="text-xs font-semibold text-[#6a817d]">
                Updated from live backend data
              </span>
            </div>
            <h1 className="mt-4 max-w-3xl text-3xl font-semibold leading-[1.05] tracking-[-0.03em] text-[#102a27] lg:text-4xl">
              Operations dashboard
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#55736f]">
              Monitor prediction throughput, model availability, account access, and recent audit records from one controlled workspace.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 xl:min-w-[520px]">
            <StatusTile
              icon={Server}
              label="AI service"
              value={statusLabel(monitoring.ai_service.status)}
              tone={monitoring.ai_service.status === "healthy" ? "success" : "neutral"}
            />
            <StatusTile
              icon={Database}
              label="Model"
              value={monitoring.model.model_name ?? monitoring.model.model_file ?? statusLabel(monitoring.model.status)}
            />
            <StatusTile
              icon={Activity}
              label="Latest day"
              value={latestUsage ? `${formatNumber(latestUsage.count)} runs` : "No usage"}
            />
          </div>
        </div>
      </section>

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[#f0b8b3] bg-[#fff2f1] p-4 text-sm font-medium leading-6 text-[#9f2318]"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
          <span>{actionError}</span>
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Total predictions"
          value={formatNumber(monitoring.totals.total_predictions)}
          detail={`${formatNumber(monitoring.totals.successful_predictions)} successful, ${formatNumber(monitoring.totals.failed_predictions)} failed`}
          icon={BarChart3}
        />
        <MetricCard
          title="Success rate"
          value={formatPercent(monitoring.totals.success_rate_percent)}
          detail="Overall prediction reliability"
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          title="Average latency"
          value={`${formatNumber(averageLatency)} ms`}
          detail={`Peak response ${formatNumber(peakLatency)} ms`}
          icon={Clock3}
          tone="blue"
        />
        <MetricCard
          title="User accounts"
          value={formatNumber(userSummary.total_users)}
          detail={`${formatNumber(userSummary.active_users)} active, ${formatNumber(userSummary.admin_users)} admins`}
          icon={Users}
          tone="neutral"
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.5fr_0.95fr]">
        <ChartPanel
          title="Daily prediction volume"
          description="Successful and failed runs for the latest reported days."
          meta={`${formatNumber(monitoring.totals.total_predictions)} total runs`}
        >
          {usageData.length ? <UsageChart data={usageData} /> : <EmptyChartState />}
        </ChartPanel>
        <ChartPanel
          title="Outcome distribution"
          description="Success and failure mix across all stored predictions."
          meta={`${formatPercent(monitoring.totals.success_rate_percent)} success`}
        >
          {monitoring.totals.total_predictions ? (
            <OutcomeBreakdown
              data={outcomeData}
              successRate={monitoring.totals.success_rate_percent}
              total={monitoring.totals.total_predictions}
            />
          ) : (
            <EmptyChartState />
          )}
        </ChartPanel>
      </section>

      <section className="grid gap-5 2xl:grid-cols-[1.02fr_1fr]">
        <UsersPanel
          busyAction={busyAction}
          page={usersPage}
          searchDraft={searchDraft}
          users={users}
          onDeleteUser={onDeleteUser}
          onPageChange={onUsersPageChange}
          onSearchDraftChange={onSearchDraftChange}
          onSearchSubmit={onSearchSubmit}
          onUpdateUser={onUpdateUser}
        />
        <PredictionsPanel
          busyAction={busyAction}
          page={predictionPage}
          predictions={predictions}
          status={predictionStatus}
          onDeletePrediction={onDeletePrediction}
          onPageChange={onPredictionPageChange}
          onStatusChange={onPredictionStatusChange}
        />
      </section>
    </div>
  );
}

function MetricCard({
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
    neutral: "bg-[#edf7f4] text-[#0f766e] border-[#cae4de]",
    success: "bg-[#e8fbf3] text-[#0f766e] border-[#bfe8d5]",
    danger: "bg-[#fff2f1] text-[#b42318] border-[#f0b8b3]",
    blue: "bg-[#edf6ff] text-[#0369a1] border-[#c7e3ff]",
  }[tone];
  const accentClass = {
    neutral: "bg-[#0f766e]",
    success: "bg-[#0f766e]",
    danger: "bg-[#b42318]",
    blue: "bg-[#0369a1]",
  }[tone];

  return (
    <article className="relative overflow-hidden rounded-[20px] border border-[#d7e8e4] bg-white p-5 shadow-[0_14px_36px_rgba(15,59,54,0.06)]">
      <span className={cn("absolute inset-x-0 top-0 h-1", accentClass)} aria-hidden="true" />
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#55736f]">{title}</p>
          <p className="mt-3 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-[#102a27]">
            {value}
          </p>
        </div>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl border", toneClass)}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
        </span>
      </div>
      <p className="mt-4 min-h-10 text-sm leading-5 text-[#5b7772]">{detail}</p>
    </article>
  );
}

function StatusTile({
  icon: Icon,
  label,
  value,
  tone = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  tone?: "neutral" | "success";
}) {
  return (
    <article
      className={cn(
        "rounded-[18px] border p-4",
        tone === "success" ? "border-[#bfe8d5] bg-[#ecfff6]" : "border-[#d7e8e4] bg-[#f7fbfa]",
      )}
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-[#55736f]">
        <Icon aria-hidden="true" size={15} strokeWidth={1.9} />
        {label}
      </div>
      <p className="mt-2 truncate text-sm font-semibold capitalize text-[#102a27]">{value}</p>
    </article>
  );
}

function ChartPanel({
  title,
  description,
  meta,
  children,
}: {
  title: string;
  description: string;
  meta: string;
  children: React.ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">{title}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#5b7772]">{description}</p>
        </div>
        <span className="rounded-2xl bg-[#edf7f4] px-4 py-2 text-sm font-semibold text-[#0f766e]">
          {meta}
        </span>
      </div>
      {children}
    </article>
  );
}

function UsageChart({ data }: { data: UsagePoint[] }) {
  return (
    <div className="h-[290px] min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 6" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: chartColors.muted, fontSize: 12 }} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: chartColors.muted, fontSize: 12 }} />
          <Tooltip content={<UsageTooltip />} />
          <Bar dataKey="successful" stackId="usage" fill={chartColors.teal} radius={[8, 8, 0, 0]} />
          <Bar dataKey="failed" stackId="usage" fill={chartColors.red} radius={[8, 8, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function UsageTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string; value?: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  const successful = payload.find((item) => item.dataKey === "successful")?.value ?? 0;
  const failed = payload.find((item) => item.dataKey === "failed")?.value ?? 0;

  return (
    <div className="rounded-2xl border border-[#cfe3de] bg-white p-3 shadow-[0_18px_45px_rgba(15,59,54,0.16)]">
      <p className="text-sm font-semibold text-[#102a27]">{label}</p>
      <p className="mt-2 text-sm text-[#55736f]">Success: {formatNumber(successful)}</p>
      <p className="mt-1 text-sm text-[#55736f]">Failed: {formatNumber(failed)}</p>
    </div>
  );
}

function OutcomeBreakdown({
  data,
  successRate,
  total,
}: {
  data: Array<{ name: string; value: number; color: string }>;
  successRate: number;
  total: number;
}) {
  const success = data.find((item) => item.name === "Success")?.value ?? 0;
  const failed = data.find((item) => item.name === "Failed")?.value ?? 0;
  const successWidth = total ? (success / total) * 100 : 0;
  const failedWidth = total ? (failed / total) * 100 : 0;

  return (
    <div className="grid min-h-[290px] content-between gap-5">
      <div className="rounded-[22px] border border-[#d7e8e4] bg-[#f7fbfa] p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#55736f]">Success rate</p>
            <p className="mt-3 text-5xl font-semibold tabular-nums tracking-[-0.045em] text-[#102a27]">
              {formatPercent(successRate)}
            </p>
          </div>
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#e8fbf3] text-[#0f766e]">
            <CheckCircle2 aria-hidden="true" size={22} strokeWidth={1.9} />
          </span>
        </div>
        <p className="mt-4 text-sm leading-6 text-[#5b7772]">
          {formatNumber(success)} successful predictions out of {formatNumber(total)} total runs.
        </p>
      </div>

      <div className="overflow-hidden rounded-full bg-[#edf4f2]" aria-hidden="true">
        <div className="flex h-3 w-full">
          <span className="bg-[#0f766e]" style={{ width: `${successWidth}%` }} />
          <span className="bg-[#b42318]" style={{ width: `${failedWidth}%` }} />
        </div>
      </div>

      <div className="grid gap-2">
        {data.map((item) => (
          <div
            key={item.name}
            className="grid grid-cols-[1fr_auto] items-center gap-4 rounded-[18px] border border-[#edf4f2] bg-white px-4 py-3"
          >
            <div className="min-w-0">
              <span className="flex items-center gap-3 text-sm font-semibold text-[#173d39]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                {item.name}
              </span>
              <p className="mt-1 text-xs font-semibold text-[#6a817d]">
                {formatPercent(total ? (item.value / total) * 100 : 0)} of total
              </p>
            </div>
            <span className="text-lg font-semibold tabular-nums text-[#102a27]">
              {formatNumber(item.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function UsersPanel({
  busyAction,
  page,
  searchDraft,
  users,
  onDeleteUser,
  onPageChange,
  onSearchDraftChange,
  onSearchSubmit,
  onUpdateUser,
}: {
  busyAction: string;
  page: number;
  searchDraft: string;
  users: AdminUsersResponse;
  onDeleteUser: (userId: string) => void;
  onPageChange: (page: number) => void;
  onSearchDraftChange: (value: string) => void;
  onSearchSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateUser: (
    userId: string,
    payload: Partial<Pick<AdminUser, "role" | "status">>,
  ) => void;
}) {
  const summary = getUserSummary(users);

  return (
    <article className="min-w-0 rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
      <div className="mb-5 grid gap-4 xl:grid-cols-[1fr_auto] xl:items-start">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">User management</h2>
            <span className="rounded-xl bg-[#edf7f4] px-3 py-1 text-xs font-semibold text-[#0f766e]">
              {formatNumber(summary.active_users)} active
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#5b7772]">
            Search accounts and make quick role or status changes.
          </p>
        </div>
        <form onSubmit={onSearchSubmit} className="flex min-w-0 flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 xl:w-64">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6f8a85]"
              size={17}
              strokeWidth={1.8}
            />
            <input
              value={searchDraft}
              onChange={(event) => onSearchDraftChange(event.target.value)}
              placeholder="Search users"
              className="h-10 w-full rounded-2xl border border-[#bdd8d3] bg-white pl-10 pr-3 text-sm text-[#102a27] outline-none transition-colors duration-200 placeholder:text-[#7b9692] focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
          >
            Search
          </button>
          <Link
            href="/admin/users"
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
          >
            Manage
            <ArrowUpRight aria-hidden="true" size={15} strokeWidth={1.9} />
          </Link>
        </form>
      </div>

      {users.items.length ? (
        <div className="overflow-x-auto rounded-[18px] border border-[#edf4f2]">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left">
            <thead className="bg-[#f7fbfa]">
              <tr className="text-xs font-semibold text-[#55736f]">
                <th className="border-b border-[#d7e8e4] py-3 pl-4 pr-4">User</th>
                <th className="border-b border-[#d7e8e4] px-4 py-3">Role</th>
                <th className="border-b border-[#d7e8e4] px-4 py-3">Status</th>
                <th className="border-b border-[#d7e8e4] px-4 py-3">Last login</th>
                <th className="border-b border-[#d7e8e4] py-3 pl-4 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.items.map((user) => (
                <UserRow
                  busyAction={busyAction}
                  key={user._id}
                  user={user}
                  onDeleteUser={onDeleteUser}
                  onUpdateUser={onUpdateUser}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyPanel icon={Users} title="No users found" detail="Adjust the search query to review accounts." />
      )}

      <Pagination page={page} pageSize={users.limit} total={users.total} onPageChange={onPageChange} />
    </article>
  );
}

function UserRow({
  busyAction,
  user,
  onDeleteUser,
  onUpdateUser,
}: {
  busyAction: string;
  user: AdminUser;
  onDeleteUser: (userId: string) => void;
  onUpdateUser: (
    userId: string,
    payload: Partial<Pick<AdminUser, "role" | "status">>,
  ) => void;
}) {
  const rowBusy = busyAction === `user-update-${user._id}` || busyAction === `user-delete-${user._id}`;

  return (
    <tr className="text-sm transition-colors duration-200 hover:bg-[#fbfefd]">
      <td className="border-b border-[#edf4f2] py-4 pl-4 pr-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#edf7f4] text-sm font-semibold text-[#0f766e]">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#102a27]">{user.name}</p>
            <p className="mt-1 truncate text-xs text-[#5b7772]">{user.email}</p>
          </div>
        </div>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <select
          value={user.role}
          disabled={rowBusy}
          onChange={(event) => onUpdateUser(user._id, { role: event.target.value as AdminUser["role"] })}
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
          onChange={(event) =>
            onUpdateUser(user._id, { status: event.target.value as AdminUser["status"] })
          }
          className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold capitalize text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4 text-[#5b7772]">{formatDate(user.lastLoginAt)}</td>
      <td className="border-b border-[#edf4f2] py-4 pl-4 pr-4">
        <div className="flex justify-end">
          <button
            type="button"
            disabled={rowBusy}
            onClick={() => {
              if (window.confirm(`Delete ${user.name} and all of this user's predictions?`)) {
                onDeleteUser(user._id);
              }
            }}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] text-[#b42318] transition-colors duration-200 hover:bg-[#fff2f1] focus:outline-none focus:ring-3 focus:ring-[#b42318]/18 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={`Delete ${user.name}`}
          >
            {busyAction === `user-delete-${user._id}` ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
            ) : (
              <Trash2 aria-hidden="true" size={17} strokeWidth={1.9} />
            )}
          </button>
        </div>
      </td>
    </tr>
  );
}

function PredictionsPanel({
  busyAction,
  page,
  predictions,
  status,
  onDeletePrediction,
  onPageChange,
  onStatusChange,
}: {
  busyAction: string;
  page: number;
  predictions: PaginatedResponse<AdminPredictionRecord>;
  status: PredictionStatus | "all";
  onDeletePrediction: (predictionId: string) => void;
  onPageChange: (page: number) => void;
  onStatusChange: (status: PredictionStatus | "all") => void;
}) {
  const successCount = predictions.items.filter((prediction) => prediction.status === "success").length;
  const failedCount = predictions.items.filter((prediction) => prediction.status === "failed").length;

  return (
    <article className="min-w-0 rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
      <div className="mb-5 grid gap-4 xl:grid-cols-[1fr_auto] xl:items-start">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Prediction audit</h2>
            <span className="rounded-xl bg-[#edf7f4] px-3 py-1 text-xs font-semibold text-[#0f766e]">
              {formatNumber(successCount)} ok
            </span>
            {failedCount ? (
              <span className="rounded-xl bg-[#fff2f1] px-3 py-1 text-xs font-semibold text-[#b42318]">
                {formatNumber(failedCount)} failed
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm leading-6 text-[#5b7772]">
            Review recent requests, ownership, estimates, and failed runs.
          </p>
        </div>
        <select
          value={status}
          onChange={(event) => onStatusChange(event.target.value as PredictionStatus | "all")}
          className="h-10 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
        >
          <option value="all">All outcomes</option>
          <option value="success">Success only</option>
          <option value="failed">Failed only</option>
        </select>
      </div>

      {predictions.items.length ? (
        <div className="grid gap-3">
          {predictions.items.map((prediction) => (
            <PredictionAuditItem
              busy={busyAction === `prediction-delete-${prediction._id}`}
              key={prediction._id}
              prediction={prediction}
              onDeletePrediction={onDeletePrediction}
            />
          ))}
        </div>
      ) : (
        <EmptyPanel
          icon={Database}
          title="No predictions found"
          detail="Change the outcome filter to review other prediction records."
        />
      )}

      <Pagination
        page={page}
        pageSize={predictions.limit}
        total={predictions.total}
        onPageChange={onPageChange}
      />
    </article>
  );
}

function PredictionAuditItem({
  busy,
  prediction,
  onDeletePrediction,
}: {
  busy: boolean;
  prediction: AdminPredictionRecord;
  onDeletePrediction: (predictionId: string) => void;
}) {
  const success = prediction.status === "success";

  return (
    <div className="grid gap-4 rounded-[18px] border border-[#d7e8e4] bg-[#f7fbfa] p-4 transition-colors duration-200 hover:border-[#bdd8d3] hover:bg-[#fbfefd] xl:grid-cols-[1fr_auto] xl:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={prediction.status} />
          <span className="text-xs font-semibold text-[#5b7772]">{formatDateTime(prediction.createdAt)}</span>
          <span className="text-xs font-semibold text-[#5b7772]">{formatNumber(prediction.latencyMs)} ms</span>
        </div>
        <p className="mt-3 truncate text-base font-semibold text-[#102a27]">
          {prediction.input.village ?? "Unknown village"}
        </p>
        <p className="mt-1 truncate text-sm text-[#5b7772]">
          {prediction.user?.email ?? "Deleted user"} | {prediction.input.Land_Type ?? "Land"} |{" "}
          {prediction.input.Perches ?? 0} perches
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center xl:min-w-[280px]">
        <div className="text-left sm:text-right">
          <p className="text-base font-semibold tabular-nums text-[#102a27]">
            {success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
          </p>
          <p className="mt-1 text-sm text-[#5b7772]">
            {success
              ? `${formatCurrency(prediction.output?.predicted_price_per_perch)} per perch`
              : prediction.errorMessage || "Prediction failed"}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Delete this prediction record?")) {
              onDeletePrediction(prediction._id);
            }
          }}
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] text-[#b42318] transition-colors duration-200 hover:bg-[#fff2f1] focus:outline-none focus:ring-3 focus:ring-[#b42318]/18 disabled:cursor-not-allowed disabled:opacity-60"
          aria-label="Delete prediction"
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
          ) : (
            <Trash2 aria-hidden="true" size={17} strokeWidth={1.9} />
          )}
        </button>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: PredictionStatus }) {
  const success = status === "success";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold capitalize",
        success ? "bg-[#e8fbf3] text-[#0f766e]" : "bg-[#fff2f1] text-[#b42318]",
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", success ? "bg-[#0f766e]" : "bg-[#b42318]")} aria-hidden="true" />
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

function EmptyChartState() {
  return (
    <div className="grid h-[280px] place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <BarChart3 aria-hidden="true" className="mx-auto text-[#0f766e]" size={30} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">No chart data yet</p>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">
          Charts will appear after prediction records are available.
        </p>
      </div>
    </div>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
}) {
  return (
    <div className="grid min-h-48 place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <Icon aria-hidden="true" className="mx-auto text-[#0f766e]" size={30} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">{title}</p>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">{detail}</p>
      </div>
    </div>
  );
}

function AdminErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Admin data is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function AdminLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-44 animate-pulse rounded-[24px] bg-white/80" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-32 animate-pulse rounded-[20px] bg-white/80" />
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-[1.5fr_0.95fr]">
          <div className="h-[390px] animate-pulse rounded-[24px] bg-white/80" />
          <div className="h-[390px] animate-pulse rounded-[24px] bg-white/80" />
        </div>
        <div className="grid gap-5 2xl:grid-cols-[1.02fr_1fr]">
          <div className="h-[420px] animate-pulse rounded-[24px] bg-white/80" />
          <div className="h-[420px] animate-pulse rounded-[24px] bg-white/80" />
        </div>
      </div>
    </main>
  );
}
