"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  Home,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  getAdminModelMonitoring,
  type AdminModelMonitoring,
} from "@/lib/admin-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import { cn } from "@/lib/utils";

type MonitoringState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession; monitoring: AdminModelMonitoring }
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
  grid: "#d6e8e3",
  muted: "#5b7772",
};

function formatNumber(value: number | undefined) {
  return new Intl.NumberFormat("en-US").format(Math.round(value ?? 0));
}

function formatPercent(value: number | undefined) {
  return `${Number(value ?? 0).toFixed(value && value % 1 ? 1 : 0)}%`;
}

function formatDailyLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function normalizeStatus(status?: string) {
  if (!status) {
    return "Unavailable";
  }
  return status.replaceAll("_", " ");
}

function isHealthyStatus(status?: string) {
  const normalized = status?.toLowerCase();
  return (
    normalized === "healthy" ||
    normalized === "ok" ||
    normalized === "ready" ||
    normalized === "active" ||
    normalized === "available"
  );
}

function hasModelMetadata(model: AdminModelMonitoring["model"]) {
  return Boolean(model.model_name || model.model_file || model.prediction_unit || model.feature_columns);
}

function modelStatus(model: AdminModelMonitoring["model"]) {
  return model.status ?? (hasModelMetadata(model) ? "available" : undefined);
}

function readableValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "Not reported";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function modelRows(model: AdminModelMonitoring["model"]) {
  const normalizedModel = { ...model, status: modelStatus(model) };
  const priority = ["status", "model_name", "model_file", "message"];
  const entries: Array<[string, unknown]> = Object.entries(normalizedModel).filter(
    ([, value]) => value !== undefined && value !== "",
  );
  const sorted = entries.sort(([a], [b]) => {
    const aIndex = priority.indexOf(a);
    const bIndex = priority.indexOf(b);
    if (aIndex === -1 && bIndex === -1) {
      return a.localeCompare(b);
    }
    if (aIndex === -1) {
      return 1;
    }
    if (bIndex === -1) {
      return -1;
    }
    return aIndex - bIndex;
  });

  return sorted.length ? sorted : ([["status", "Not reported"]] satisfies Array<[string, unknown]>);
}

export function AdminModelMonitoringClient() {
  const router = useRouter();
  const [state, setState] = useState<MonitoringState>({ status: "loading", session: null });

  const loadMonitoring = useCallback(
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
        const monitoring = await getAdminModelMonitoring(session.token);
        setState({ status: "ready", session, monitoring });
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
          message: error instanceof Error ? error.message : "Model monitoring could not be loaded.",
        });
      }
    },
    [router],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMonitoring(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadMonitoring]);

  if (state.status === "loading") {
    return <AdminModelMonitoringLoading />;
  }

  if (state.status === "error") {
    return (
      <AdminModelMonitoringShell
        session={state.session}
        onRefresh={() => void loadMonitoring(state.session ?? undefined)}
      >
        <MonitoringErrorState message={state.message} />
      </AdminModelMonitoringShell>
    );
  }

  return (
    <AdminModelMonitoringShell session={state.session} onRefresh={() => void loadMonitoring(state.session)}>
      <MonitoringContent monitoring={state.monitoring} />
    </AdminModelMonitoringShell>
  );
}

function MonitoringContent({ monitoring }: { monitoring: AdminModelMonitoring }) {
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
  const aiHealthy = isHealthyStatus(monitoring.ai_service.status);
  const currentModelStatus = modelStatus(monitoring.model);
  const modelHealthy = isHealthyStatus(currentModelStatus);
  const latestUsage = usageData.at(-1);

  return (
    <div className="grid gap-6">
      <section className="rounded-[28px] border border-white bg-white/88 p-6 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-8">
        <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="mb-3 text-sm font-semibold text-[#0f766e]">Model monitoring</p>
            <h1 className="max-w-4xl text-4xl font-semibold leading-[1.03] tracking-[-0.035em] text-[#102a27] lg:text-5xl">
              Track service health, model status, and prediction reliability.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
              Monitor the AI service connection, active model metadata, latency behavior, and recent prediction throughput from the protected admin console.
            </p>
          </div>
          <Link
            href="/admin/predictions"
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
          >
            Prediction records
            <ArrowUpRight aria-hidden="true" size={16} strokeWidth={1.9} />
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MonitoringMetricCard
          title="AI service"
          value={normalizeStatus(monitoring.ai_service.status)}
          detail={monitoring.ai_service.message ? String(monitoring.ai_service.message) : "Health endpoint response"}
          icon={Server}
          tone={aiHealthy ? "success" : "danger"}
        />
        <MonitoringMetricCard
          title="Model status"
          value={normalizeStatus(currentModelStatus)}
          detail={monitoring.model.model_name ?? monitoring.model.model_file ?? "Model metadata endpoint"}
          icon={Database}
          tone={modelHealthy ? "success" : "neutral"}
        />
        <MonitoringMetricCard
          title="Success rate"
          value={formatPercent(monitoring.totals.success_rate_percent)}
          detail={`${formatNumber(monitoring.totals.successful_predictions)} successful, ${formatNumber(monitoring.totals.failed_predictions)} failed`}
          icon={CheckCircle2}
          tone="success"
        />
        <MonitoringMetricCard
          title="Average latency"
          value={`${formatNumber(monitoring.latency.average_latency_ms)} ms`}
          detail={`Peak ${formatNumber(monitoring.latency.max_latency_ms)} ms`}
          icon={Clock3}
          tone="blue"
        />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.55fr_0.95fr]">
        <MonitoringPanel
          title="Daily usage"
          description="Successful and failed prediction runs for recent reporting days."
          meta={latestUsage ? `${formatNumber(latestUsage.count)} latest runs` : "No usage"}
        >
          {usageData.length ? <UsageChart data={usageData} /> : <EmptyChartState />}
        </MonitoringPanel>

        <MonitoringPanel
          title="Latency profile"
          description="Minimum, average, and peak latency recorded by the backend."
          meta={`${formatNumber(monitoring.latency.average_latency_ms)} ms avg`}
        >
          <LatencyProfile monitoring={monitoring} />
        </MonitoringPanel>
      </section>

      <section className="grid gap-5 xl:grid-cols-[0.95fr_1.25fr]">
        <HealthPanel monitoring={monitoring} />
        <ModelMetadataPanel model={monitoring.model} />
      </section>
    </div>
  );
}

function AdminModelMonitoringShell({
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
              <AdminNavLink href="/admin" icon={BarChart3} label="Overview" />
              <AdminNavLink href="/admin/users" icon={Users} label="Users" />
              <AdminNavLink href="/admin/predictions" icon={Database} label="Predictions" />
              <AdminNavLink active href="/admin/model-monitoring" icon={Activity} label="Model health" />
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
                <span className="truncate font-semibold tracking-[-0.01em]">Model health</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Model monitoring</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Health, latency, usage, and model metadata.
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
  href: string;
  icon: LucideIcon;
  label: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex h-11 cursor-pointer items-center gap-3 rounded-2xl border px-3 text-sm font-semibold transition-colors duration-200",
        active
          ? "border-[#9ee6d8] bg-[#dff7f0] text-[#0e332f] shadow-[inset_3px_0_0_#0f766e]"
          : "border-transparent text-white/72 hover:bg-white/10 hover:text-white",
      )}
    >
      <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
      {label}
    </Link>
  );
}

function MonitoringMetricCard({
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
          <p className="mt-3 truncate text-3xl font-semibold capitalize tabular-nums tracking-[-0.03em] text-[#102a27]">
            {value}
          </p>
        </div>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl border", toneClass)}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
        </span>
      </div>
      <p className="mt-4 line-clamp-2 min-h-10 text-sm leading-5 text-[#5b7772]">{detail}</p>
    </article>
  );
}

function MonitoringPanel({
  children,
  description,
  meta,
  title,
}: {
  children: React.ReactNode;
  description: string;
  meta: string;
  title: string;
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
    <div className="h-[320px] min-w-0">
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

function LatencyProfile({ monitoring }: { monitoring: AdminModelMonitoring }) {
  const data = [
    { label: "Min", latency: monitoring.latency.min_latency_ms ?? 0 },
    { label: "Avg", latency: monitoring.latency.average_latency_ms ?? 0 },
    { label: "Max", latency: monitoring.latency.max_latency_ms ?? 0 },
  ];

  return (
    <div className="grid gap-5">
      <div className="h-[210px] min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 6" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: chartColors.muted, fontSize: 12 }} />
            <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: chartColors.muted, fontSize: 12 }} />
            <Tooltip content={<LatencyTooltip />} />
            <Line
              type="monotone"
              dataKey="latency"
              stroke={chartColors.blue}
              strokeWidth={3}
              dot={{ r: 5, fill: chartColors.blue, stroke: "#ffffff", strokeWidth: 2 }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="grid gap-2">
        {data.map((item) => (
          <div key={item.label} className="flex items-center justify-between rounded-[18px] border border-[#edf4f2] bg-[#f7fbfa] px-4 py-3">
            <span className="text-sm font-semibold text-[#173d39]">{item.label}</span>
            <span className="text-sm font-semibold tabular-nums text-[#55736f]">
              {formatNumber(item.latency)} ms
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LatencyTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-[#cfe3de] bg-white p-3 shadow-[0_18px_45px_rgba(15,59,54,0.16)]">
      <p className="text-sm font-semibold text-[#102a27]">{label}</p>
      <p className="mt-1 text-sm text-[#55736f]">{formatNumber(payload[0].value)} ms</p>
    </div>
  );
}

function HealthPanel({ monitoring }: { monitoring: AdminModelMonitoring }) {
  const currentModelStatus = modelStatus(monitoring.model);
  const modelHealthy = isHealthyStatus(currentModelStatus);

  return (
    <article className="rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Health checks</h2>
      <p className="mt-2 text-sm leading-6 text-[#5b7772]">
        Current responses from the AI service and model info endpoints.
      </p>

      <div className="mt-5 grid gap-3">
        <HealthRow
          icon={Server}
          label="AI service"
          message={monitoring.ai_service.message ? String(monitoring.ai_service.message) : "Health endpoint returned a response."}
          status={monitoring.ai_service.status}
        />
        <HealthRow
          icon={Database}
          label="Model metadata"
          message={monitoring.model.message ? String(monitoring.model.message) : "Model info endpoint returned metadata."}
          status={currentModelStatus}
          healthy={modelHealthy}
        />
        <HealthRow
          icon={Zap}
          label="Prediction reliability"
          message={`${formatNumber(monitoring.totals.total_predictions)} total stored predictions.`}
          status={`${formatPercent(monitoring.totals.success_rate_percent)} success`}
          healthy={monitoring.totals.failed_predictions === 0 || monitoring.totals.success_rate_percent >= 80}
        />
      </div>
    </article>
  );
}

function HealthRow({
  healthy,
  icon: Icon,
  label,
  message,
  status,
}: {
  healthy?: boolean;
  icon: LucideIcon;
  label: string;
  message: string;
  status?: string;
}) {
  const isHealthy = healthy ?? isHealthyStatus(status);

  return (
    <div className="grid gap-3 rounded-[18px] border border-[#edf4f2] bg-[#f7fbfa] p-4 sm:grid-cols-[auto_1fr_auto] sm:items-center">
      <span
        className={cn(
          "grid h-10 w-10 place-items-center rounded-2xl",
          isHealthy ? "bg-[#e8fbf3] text-[#0f766e]" : "bg-[#fff2f1] text-[#b42318]",
        )}
      >
        <Icon aria-hidden="true" size={18} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-[#102a27]">{label}</p>
        <p className="mt-1 text-sm leading-5 text-[#5b7772]">{message}</p>
      </div>
      <span
        className={cn(
          "inline-flex w-fit rounded-xl px-3 py-1 text-xs font-semibold capitalize",
          isHealthy ? "bg-[#e8fbf3] text-[#0f766e]" : "bg-[#fff2f1] text-[#b42318]",
        )}
      >
        {normalizeStatus(status)}
      </span>
    </div>
  );
}

function ModelMetadataPanel({ model }: { model: AdminModelMonitoring["model"] }) {
  return (
    <article className="rounded-[24px] border border-[#d7e8e4] bg-white p-5 shadow-[0_18px_50px_rgba(15,59,54,0.07)] lg:p-6">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Model metadata</h2>
      <p className="mt-2 text-sm leading-6 text-[#5b7772]">
        Fields returned by the AI model information endpoint.
      </p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {modelRows(model).map(([key, value]) => (
          <div key={key} className="rounded-[18px] border border-[#edf4f2] bg-[#f7fbfa] px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6a817d]">
              {key.replaceAll("_", " ")}
            </p>
            <p className="mt-2 break-words text-sm font-semibold text-[#102a27]">
              {readableValue(value)}
            </p>
          </div>
        ))}
      </div>
    </article>
  );
}

function EmptyChartState() {
  return (
    <div className="grid h-[280px] place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <BarChart3 aria-hidden="true" className="mx-auto text-[#0f766e]" size={30} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">No usage data yet</p>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">
          Usage charts will appear after prediction records are available.
        </p>
      </div>
    </div>
  );
}

function MonitoringErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Model monitoring is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function AdminModelMonitoringLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-48 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-36 animate-pulse rounded-[24px] bg-white/80" />
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-[1.55fr_0.95fr]">
          <div className="h-[430px] animate-pulse rounded-[24px] bg-white/80" />
          <div className="h-[430px] animate-pulse rounded-[24px] bg-white/80" />
        </div>
      </div>
    </main>
  );
}
