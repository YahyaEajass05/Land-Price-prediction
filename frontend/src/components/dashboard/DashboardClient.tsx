"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock3,
  FileClock,
  Home,
  LineChart,
  LogOut,
  MapPinned,
  RefreshCw,
  ShieldCheck,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { ApiRequestError, clearAuthSession, readAuthSession, type AuthSession } from "@/lib/auth-api";
import {
  getDashboardSummary,
  getPredictionHistory,
  type DashboardSummary,
  type PredictionHistoryResponse,
  type PredictionRecord,
} from "@/lib/dashboard-api";
import { cn } from "@/lib/utils";

type DashboardState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession; summary: DashboardSummary; history: PredictionHistoryResponse }
  | { status: "error"; session: AuthSession | null; message: string };

type TrendPoint = {
  label: string;
  predictions: number;
  averagePrice: number;
  success: number;
  failed: number;
};

const chartColors = {
  teal: "#0f766e",
  blue: "#0369a1",
  amber: "#b7791f",
  red: "#b42318",
  grid: "#d6e8e3",
  muted: "#5b7772",
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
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

function formatCompactCurrency(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "LKR 0";
  }

  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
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

function buildTrendData(predictions: PredictionRecord[]): TrendPoint[] {
  const buckets = new Map<string, { date: Date; total: number; count: number; success: number; failed: number }>();

  for (const prediction of predictions) {
    const date = new Date(prediction.createdAt);
    const key = date.toISOString().slice(0, 10);
    const existing =
      buckets.get(key) ?? {
        date,
        total: 0,
        count: 0,
        success: 0,
        failed: 0,
      };

    existing.count += 1;
    if (prediction.status === "success") {
      existing.success += 1;
      existing.total += prediction.output?.estimated_total_price ?? 0;
    } else {
      existing.failed += 1;
    }
    buckets.set(key, existing);
  }

  return Array.from(buckets.values())
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-14)
    .map((bucket) => ({
      label: formatDate(bucket.date.toISOString()),
      predictions: bucket.count,
      averagePrice: bucket.success ? Math.round(bucket.total / bucket.success) : 0,
      success: bucket.success,
      failed: bucket.failed,
    }));
}

function calculateAveragePrice(predictions: PredictionRecord[]) {
  const successful = predictions.filter(
    (prediction) =>
      prediction.status === "success" && Number.isFinite(prediction.output?.estimated_total_price),
  );

  if (!successful.length) {
    return 0;
  }

  const total = successful.reduce(
    (sum, prediction) => sum + (prediction.output?.estimated_total_price ?? 0),
    0,
  );
  return Math.round(total / successful.length);
}

function calculateAverageLatency(predictions: PredictionRecord[]) {
  if (!predictions.length) {
    return 0;
  }

  const total = predictions.reduce((sum, prediction) => sum + prediction.latencyMs, 0);
  return Math.round(total / predictions.length);
}

export function DashboardClient() {
  const router = useRouter();
  const [state, setState] = useState<DashboardState>({ status: "loading", session: null });

  async function loadDashboard(
    sessionOverride?: AuthSession,
    options: { showLoading: boolean } = { showLoading: true },
  ) {
    const session = sessionOverride ?? readAuthSession();

    if (!session) {
      router.replace("/login");
      return;
    }

    if (options.showLoading) {
      setState({ status: "loading", session });
    }

    try {
      const [summary, history] = await Promise.all([
        getDashboardSummary(session.token),
        getPredictionHistory(session.token, 100),
      ]);
      setState({ status: "ready", session, summary, history });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setState({
        status: "error",
        session,
        message: error instanceof Error ? error.message : "Dashboard data could not be loaded.",
      });
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
    // loadDashboard is intentionally scoped to this component and called once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state.status === "loading") {
    return <DashboardLoading />;
  }

  if (state.status === "error") {
    return (
      <DashboardFrame session={state.session} onRefresh={() => void loadDashboard(state.session ?? undefined)}>
        <ErrorState message={state.message} />
      </DashboardFrame>
    );
  }

  return (
    <DashboardFrame session={state.session} onRefresh={() => void loadDashboard(state.session)}>
      <DashboardContent summary={state.summary} history={state.history} />
    </DashboardFrame>
  );
}

function DashboardFrame({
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
    <main className="min-h-[100dvh] bg-[#f4faf8] text-[#102a27]">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1480px] grid-cols-1 lg:grid-cols-[236px_minmax(0,1fr)]">
        <aside className="hidden border-r border-[#d6e5e1] bg-[#103b36] px-3 py-4 text-white lg:block">
          <div className="sticky top-4 flex max-h-[calc(100dvh-32px)] min-h-[calc(100dvh-32px)] flex-col overflow-y-auto pr-1">
            <Link
              href="/dashboard"
              className="inline-flex min-w-0 items-center gap-2.5 rounded-xl p-1 transition-colors duration-200 hover:bg-white/8 focus:outline-none focus:ring-3 focus:ring-white/20"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0f766e] text-white ring-1 ring-white/18">
                <MapPinned aria-hidden="true" size={19} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 text-sm font-semibold leading-tight tracking-[-0.01em]">
                Land Price Prediction
              </span>
            </Link>

            <nav className="mt-6 grid gap-1.5" aria-label="Dashboard navigation">
              <SideNavItem active href="/dashboard" icon={Home} label="Dashboard" />
              <SideNavItem href="/predict" icon={MapPinned} label="New prediction" />
              <SideNavItem href="/history" icon={FileClock} label="History" />
              <SideNavItem href="/profile" icon={User} label="Profile" />
              <SideNavItem href="/dashboard#metrics" icon={BarChart3} label="Metrics" />
              <SideNavItem href="/dashboard#charts" icon={LineChart} label="Charts" />
              {session?.user.role === "admin" ? (
                <SideNavItem href="/admin" icon={ShieldCheck} label="Admin console" />
              ) : null}
            </nav>

            <div className="mt-5 rounded-2xl border border-white/12 bg-[#174b45] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <p className="truncate text-sm font-semibold">{session?.user.name ?? "Signed in user"}</p>
              <p className="mt-1 break-all text-xs leading-5 text-white/72">
                {session?.user.email ?? "Session loading"}
              </p>
              <button
                type="button"
                onClick={() => {
                  clearAuthSession();
                  router.replace("/login");
                }}
                className="mt-3 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/18 bg-[#103b36] text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b2e2a] focus:outline-none focus:ring-3 focus:ring-white/25 active:translate-y-px"
              >
                <LogOut aria-hidden="true" size={16} strokeWidth={1.8} />
                Sign out
              </button>
            </div>

            <div className="mt-auto pt-4">
              <Link
                href="/predict"
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14b8a6] px-3 text-sm font-semibold text-[#062f2c] shadow-[0_10px_22px_rgba(0,0,0,0.16)] transition-colors duration-200 hover:bg-[#5eead4] focus:outline-none focus:ring-3 focus:ring-[#14b8a6]/35 active:translate-y-px"
              >
                <MapPinned aria-hidden="true" size={16} strokeWidth={1.8} />
                Create prediction
              </Link>
            </div>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-[#d6e5e1] bg-[#f4faf8]/94 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-7">
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
              <Link href="/dashboard" className="inline-flex min-w-0 items-center gap-3 lg:hidden">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f766e] text-white">
                  <MapPinned aria-hidden="true" size={20} strokeWidth={1.8} />
                </span>
                <span className="truncate font-semibold tracking-[-0.01em]">Land Price Prediction</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">User dashboard</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Monitor prediction activity, quality, and recent land valuations.
                </p>
              </div>

              <div className="ml-auto flex items-center gap-2">
                <Link
                  href="/predict"
                  className="hidden h-9 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 sm:inline-flex"
                >
                  <MapPinned aria-hidden="true" size={16} strokeWidth={1.8} />
                  New prediction
                </Link>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#b8d4cf] bg-white px-3 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/20"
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
                  className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 lg:hidden"
                >
                  <LogOut aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            </div>
            <nav className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Mobile dashboard navigation">
              <MobileNavLink active href="/dashboard" icon={Home} label="Dashboard" />
              <MobileNavLink href="/predict" icon={MapPinned} label="Predict" />
              <MobileNavLink href="/history" icon={FileClock} label="History" />
              <MobileNavLink href="/profile" icon={User} label="Profile" />
              {session?.user.role === "admin" ? (
                <MobileNavLink href="/admin" icon={ShieldCheck} label="Admin" />
              ) : null}
            </nav>
          </header>

          <div className="px-4 py-4 sm:px-6 lg:px-7 lg:py-5">{children}</div>
        </section>
      </div>
    </main>
  );
}

function MobileNavLink({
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
        "inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors duration-200",
        active
          ? "bg-[#0f766e] text-white"
          : "border border-[#bdd8d3] bg-white text-[#0f5f58] hover:border-[#0f766e]",
      )}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
      {label}
    </Link>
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
    "flex min-h-9 min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-sm font-semibold transition-colors duration-200 focus:outline-none focus:ring-3 focus:ring-white/20",
    active
      ? "border border-[#14b8a6]/55 bg-[#0f766e] text-white shadow-[0_8px_18px_rgba(0,0,0,0.14)]"
      : "border border-white/8 bg-[#174b45] text-white/88 hover:border-white/16 hover:bg-[#1d5952] hover:text-white",
  );

  const content = (
    <>
      <Icon aria-hidden="true" className="shrink-0" size={18} strokeWidth={1.8} />
      <span className="truncate">{label}</span>
    </>
  );

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div
      className={className}
    >
      {content}
    </div>
  );
}

function DashboardContent({
  summary,
  history,
}: {
  summary: DashboardSummary;
  history: PredictionHistoryResponse;
}) {
  const predictions = history.items;
  const total = summary.stats.total_predictions;
  const successful = summary.stats.successful_predictions;
  const failed = summary.stats.failed_predictions;
  const successRate = total ? Math.round((successful / total) * 100) : 0;
  const averagePrice = calculateAveragePrice(predictions);
  const averageLatency = calculateAverageLatency(predictions);

  const trendData = useMemo(() => buildTrendData(predictions), [predictions]);
  const statusData = [
    { name: "Success", value: successful, color: chartColors.teal },
    { name: "Failed", value: failed, color: chartColors.red },
  ].filter((item) => item.value > 0);

  return (
    <div className="grid gap-4">
      <section className="rounded-2xl border border-[#d6e5e1] bg-white p-4 shadow-[0_10px_28px_rgba(15,59,54,0.06)]">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
          <div className="min-w-0">
            <p className="mb-2 text-sm font-semibold text-[#0f766e]">Welcome, {summary.user.name}</p>
            <h1 className="max-w-3xl text-2xl font-semibold leading-tight tracking-[-0.02em] text-[#102a27] md:text-3xl">
              Prediction performance at a glance.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-5 text-[#55736f]">
              Monitor valuation volume, completion quality, response time, and recent land estimate activity.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 xl:w-[460px]">
            <CompactSignal label="Average total" value={formatCompactCurrency(averagePrice)} tone="dark" />
            <CompactSignal label="Success rate" value={`${successRate}%`} tone="success" />
            <CompactSignal label="Role" value={summary.user.role} />
          </div>
        </div>
      </section>

      <section id="metrics" className="grid scroll-mt-24 gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
        <MetricCard
          title="Total predictions"
          value={formatNumber(total)}
          detail={`${formatNumber(history.total)} records in history`}
          icon={BarChart3}
        />
        <MetricCard
          title="Success rate"
          value={`${successRate}%`}
          detail={`${formatNumber(successful)} successful predictions`}
          icon={CheckCircle2}
          tone="success"
        />
        <MetricCard
          title="Average total"
          value={averagePrice ? formatCompactCurrency(averagePrice) : "No data"}
          detail="Mean estimated land value"
          icon={LineChart}
          tone="blue"
        />
        <MetricCard
          title="Failed predictions"
          value={formatNumber(failed)}
          detail="Review failed requests before retrying"
          icon={XCircle}
          tone={failed ? "danger" : "neutral"}
        />
        <MetricCard
          title="Average response"
          value={averageLatency ? `${formatNumber(averageLatency)} ms` : "No data"}
          detail="Measured from saved prediction runs"
          icon={Clock3}
          tone="blue"
        />
      </section>

      <section id="charts" className="grid scroll-mt-24 gap-4 2xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.78fr)]">
        <ChartPanel
          title="Prediction trend"
          description="Daily prediction volume and average estimated total price."
        >
          {trendData.length ? <PredictionTrendChart data={trendData} /> : <EmptyChartState />}
        </ChartPanel>

        <ChartPanel title="Status mix" description="Successful and failed prediction outcomes.">
          {statusData.length ? (
            <StatusChart data={statusData} successRate={successRate} />
          ) : (
            <EmptyChartState />
          )}
        </ChartPanel>
      </section>

      <section className="grid gap-4 2xl:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.18fr)]">
        <ChartPanel title="Prediction outcomes" description="Recent success and failure counts by day.">
          {trendData.length ? <OutcomeChart data={trendData} /> : <EmptyChartState />}
        </ChartPanel>

        <RecentPredictions predictions={summary.recent_predictions} averagePrice={averagePrice} />
      </section>
    </div>
  );
}

function CompactSignal({
  label,
  tone = "neutral",
  value,
}: {
  label: string;
  tone?: "neutral" | "dark" | "success";
  value: string;
}) {
  const toneClass = {
    neutral: "border-[#d7e8e4] bg-[#f7fbfa] text-[#102a27]",
    dark: "border-[#0f766e] bg-[#0f766e] text-white shadow-[0_8px_18px_rgba(15,118,110,0.14)]",
    success: "border-[#bfe8d5] bg-[#e8fbf3] text-[#0f5f58]",
  }[tone];

  return (
    <div className={cn("min-w-0 rounded-xl border px-3 py-2.5", toneClass)}>
      <p className={cn("text-xs font-semibold", tone === "dark" ? "text-white/74" : "text-[#5b7772]")}>{label}</p>
      <p className="mt-1 truncate text-base font-semibold capitalize tracking-[-0.01em] tabular-nums">{value}</p>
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
    neutral: "bg-[#edf7f4] text-[#0f766e]",
    success: "bg-[#e8fbf3] text-[#0f766e]",
    danger: "bg-[#fff2f1] text-[#b42318]",
    blue: "bg-[#edf6ff] text-[#0369a1]",
  }[tone];

  return (
    <article className="min-w-0 rounded-2xl border border-[#d6e5e1] bg-white p-3.5 shadow-[0_8px_24px_rgba(15,59,54,0.055)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#55736f]">{title}</p>
          <p className="mt-1.5 break-words text-xl font-semibold tracking-[-0.02em] text-[#102a27] tabular-nums">{value}</p>
        </div>
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-xl", toneClass)}>
          <Icon aria-hidden="true" size={16} strokeWidth={1.9} />
        </span>
      </div>
      <p className="mt-2 text-xs leading-5 text-[#5b7772]">{detail}</p>
    </article>
  );
}

function ChartPanel({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-[#d6e5e1] bg-white p-4 shadow-[0_8px_24px_rgba(15,59,54,0.055)]">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-[-0.01em] text-[#102a27]">{title}</h2>
          <p className="mt-1 text-xs leading-5 text-[#5b7772]">{description}</p>
        </div>
      </div>
      {children}
    </article>
  );
}

function PredictionTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-[220px] min-w-0 sm:h-[238px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id="averagePriceFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={chartColors.teal} stopOpacity={0.22} />
              <stop offset="95%" stopColor={chartColors.teal} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 6" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: chartColors.muted, fontSize: 11 }} />
          <YAxis
            yAxisId="left"
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            tick={{ fill: chartColors.muted, fontSize: 11 }}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tickFormatter={(value) => formatCompactCurrency(Number(value))}
            tickLine={false}
            axisLine={false}
            tick={{ fill: chartColors.muted, fontSize: 11 }}
            width={76}
          />
          <Tooltip content={<TrendTooltip />} />
          <Area
            yAxisId="right"
            type="monotone"
            dataKey="averagePrice"
            stroke={chartColors.teal}
            strokeWidth={2}
            fill="url(#averagePriceFill)"
            name="Average price"
          />
          <Bar
            yAxisId="left"
            dataKey="predictions"
            fill={chartColors.blue}
            radius={[5, 5, 0, 0]}
            barSize={14}
            name="Predictions"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function TrendTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ dataKey?: string; value?: number }>; label?: string }) {
  if (!active || !payload?.length) {
    return null;
  }

  const predictions = payload.find((item) => item.dataKey === "predictions")?.value ?? 0;
  const averagePrice = payload.find((item) => item.dataKey === "averagePrice")?.value ?? 0;

  return (
    <div className="rounded-xl border border-[#cfe3de] bg-white p-3 shadow-[0_10px_26px_rgba(15,59,54,0.12)]">
      <p className="text-sm font-semibold text-[#102a27]">{label}</p>
      <p className="mt-2 text-sm text-[#55736f]">Predictions: {formatNumber(predictions)}</p>
      <p className="mt-1 text-sm text-[#55736f]">Average price: {formatCurrency(averagePrice)}</p>
    </div>
  );
}

function StatusChart({
  data,
  successRate,
}: {
  data: Array<{ name: string; value: number; color: string }>;
  successRate: number;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 rounded-xl bg-[#f7fbfa] p-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#5b7772]">Outcome health</p>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-[#102a27] tabular-nums">
              {successRate}%
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-[#5b7772]">Total runs</p>
            <p className="mt-1 text-xl font-semibold text-[#102a27] tabular-nums">{formatNumber(total)}</p>
          </div>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-[#e7f2ef]">
          {data.map((item) => {
            const percent = total ? (item.value / total) * 100 : 0;

            return (
              <span
                key={item.name}
                className="h-full"
                style={{ width: `${percent}%`, backgroundColor: item.color }}
                aria-hidden="true"
              />
            );
          })}
        </div>
      </div>

      <div className="grid gap-2">
        {data.map((item) => {
          const percent = total ? Math.round((item.value / total) * 100) : 0;

          return (
            <div
              key={item.name}
              className="grid gap-2 rounded-xl border border-[#d7e8e4] bg-white px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3 text-sm font-semibold text-[#173d39]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="text-sm font-semibold text-[#102a27] tabular-nums">
                  {formatNumber(item.value)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#edf4f2]">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${percent}%`, backgroundColor: item.color }}
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-center justify-between gap-3 text-xs font-semibold text-[#5b7772]">
                <span>{percent}% of runs</span>
                <span>{item.name === "Success" ? "Completed" : "Needs review"}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OutcomeChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-[205px] min-w-0 sm:h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -22 }}>
          <CartesianGrid stroke={chartColors.grid} strokeDasharray="4 6" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: chartColors.muted, fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} tick={{ fill: chartColors.muted, fontSize: 11 }} />
          <Tooltip content={<OutcomeTooltip />} />
          <Bar dataKey="success" stackId="outcomes" fill={chartColors.teal} radius={[5, 5, 0, 0]} />
          <Bar dataKey="failed" stackId="outcomes" fill={chartColors.red} radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function OutcomeTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ dataKey?: string; value?: number }>; label?: string }) {
  if (!active || !payload?.length) {
    return null;
  }

  const success = payload.find((item) => item.dataKey === "success")?.value ?? 0;
  const failed = payload.find((item) => item.dataKey === "failed")?.value ?? 0;

  return (
    <div className="rounded-xl border border-[#cfe3de] bg-white p-3 shadow-[0_10px_26px_rgba(15,59,54,0.12)]">
      <p className="text-sm font-semibold text-[#102a27]">{label}</p>
      <p className="mt-2 text-sm text-[#55736f]">Success: {formatNumber(success)}</p>
      <p className="mt-1 text-sm text-[#55736f]">Failed: {formatNumber(failed)}</p>
    </div>
  );
}

function RecentPredictions({
  predictions,
  averagePrice,
}: {
  predictions: PredictionRecord[];
  averagePrice: number;
}) {
  return (
    <article className="rounded-2xl border border-[#d6e5e1] bg-white p-4 shadow-[0_8px_24px_rgba(15,59,54,0.055)]">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-[-0.01em] text-[#102a27]">Recent predictions</h2>
          <p className="mt-1 text-xs leading-5 text-[#5b7772]">
            Latest saved prediction runs from your account.
          </p>
        </div>
        <div className="hidden rounded-xl bg-[#f7fbfa] px-3 py-2 text-right sm:block">
          <p className="text-xs font-semibold text-[#5b7772]">Average total</p>
          <p className="mt-1 text-sm font-semibold text-[#102a27]">{formatCompactCurrency(averagePrice)}</p>
        </div>
      </div>

      {predictions.length ? (
        <div className="grid gap-3">
          {predictions.map((prediction) => (
            <PredictionListItem key={prediction._id} prediction={prediction} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-5 text-center">
          <p className="text-base font-semibold text-[#173d39]">No predictions yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#5b7772]">
            Run your first land valuation to populate metrics, charts, and recent activity.
          </p>
          <Link
            href="/predict"
            className="mt-4 inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#0f766e] px-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
          >
            Create prediction
          </Link>
        </div>
      )}
    </article>
  );
}

function PredictionListItem({ prediction }: { prediction: PredictionRecord }) {
  const success = prediction.status === "success";

  return (
    <div className="grid gap-3 rounded-xl border border-[#d7e8e4] bg-[#f7fbfa] p-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold",
              success ? "bg-[#e8fbf3] text-[#0f766e]" : "bg-[#fff2f1] text-[#b42318]",
            )}
          >
            <span
              className={cn("h-2 w-2 rounded-full", success ? "bg-[#0f766e]" : "bg-[#b42318]")}
              aria-hidden="true"
            />
            {success ? "Success" : "Failed"}
          </span>
          <span className="text-xs font-semibold text-[#5b7772]">{formatDateTime(prediction.createdAt)}</span>
        </div>
        <p className="mt-2 truncate text-sm font-semibold text-[#102a27]">
          {prediction.input.village ?? "Unknown village"}
        </p>
        <p className="mt-1 text-xs text-[#5b7772]">
          {prediction.input.Land_Type ?? "Land"} property, {prediction.input.Perches ?? 0} perches
        </p>
      </div>
      <div className="text-left sm:text-right">
        <p className="text-sm font-semibold text-[#102a27]">
          {success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
        </p>
        <p className="mt-1 text-xs text-[#5b7772]">
          {success
            ? `${formatCurrency(prediction.output?.predicted_price_per_perch)} per perch`
            : prediction.errorMessage || "Prediction failed"}
        </p>
      </div>
    </div>
  );
}

function EmptyChartState() {
  return (
    <div className="grid h-[205px] place-items-center rounded-2xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-5 text-center">
      <div>
        <BarChart3 aria-hidden="true" className="mx-auto text-[#0f766e]" size={30} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">No chart data yet</p>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">
          Charts will appear after prediction records are saved.
        </p>
      </div>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-2xl border border-[#f0b8b3] bg-white p-6 text-center shadow-[0_10px_28px_rgba(15,59,54,0.08)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.02em] text-[#102a27]">
          Dashboard data is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function DashboardLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#f4faf8] px-4 py-4 text-[#102a27] sm:px-6 lg:px-7">
      <div className="mx-auto grid max-w-[1220px] gap-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white/80" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 animate-pulse rounded-2xl bg-white/80" />
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-[1.5fr_0.9fr]">
          <div className="h-[300px] animate-pulse rounded-2xl bg-white/80" />
          <div className="h-[300px] animate-pulse rounded-2xl bg-white/80" />
        </div>
      </div>
    </main>
  );
}
