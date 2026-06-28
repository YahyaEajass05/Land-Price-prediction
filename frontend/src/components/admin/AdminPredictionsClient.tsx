"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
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
  Eye,
  Filter,
  Home,
  LoaderCircle,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import {
  deleteAdminPrediction,
  getAdminPredictions,
  type AdminPredictionRecord,
  type AdminPredictionStatusFilter,
  type AdminPredictionsResponse,
  type AdminPredictionSummary,
} from "@/lib/admin-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import { cn } from "@/lib/utils";

type PredictionsState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession; predictions: AdminPredictionsResponse }
  | { status: "error"; session: AuthSession | null; message: string };

const predictionsPageSize = 10;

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

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function predictionSummary(predictions: AdminPredictionsResponse): AdminPredictionSummary {
  return (
    predictions.summary ?? {
      total_predictions: predictions.total,
      successful_predictions: predictions.items.filter((prediction) => prediction.status === "success").length,
      failed_predictions: predictions.items.filter((prediction) => prediction.status === "failed").length,
      success_rate_percent: predictions.total
        ? (predictions.items.filter((prediction) => prediction.status === "success").length / predictions.total) * 100
        : 0,
      average_latency_ms: 0,
      max_latency_ms: 0,
      min_latency_ms: 0,
    }
  );
}

function predictionTitle(prediction: AdminPredictionRecord) {
  return prediction.input.village ?? prediction.input.District ?? "Unknown location";
}

export function AdminPredictionsClient() {
  const router = useRouter();
  const [state, setState] = useState<PredictionsState>({ status: "loading", session: null });
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AdminPredictionStatusFilter>("all");
  const [page, setPage] = useState(1);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [selectedPrediction, setSelectedPrediction] = useState<AdminPredictionRecord | null>(null);

  const loadPredictions = useCallback(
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
        const predictions = await getAdminPredictions(session.token, {
          page,
          limit: predictionsPageSize,
          search,
          status: statusFilter,
        });
        setState({ status: "ready", session, predictions });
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
          message: error instanceof Error ? error.message : "Predictions could not be loaded.",
        });
      }
    },
    [page, router, search, statusFilter],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPredictions(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadPredictions]);

  async function runPredictionAction(
    actionId: string,
    action: (session: AuthSession) => Promise<void>,
  ) {
    if (state.status !== "ready") {
      return;
    }

    setBusyAction(actionId);
    setActionError("");
    setSuccessMessage("");
    try {
      await action(state.session);
      await loadPredictions(state.session, { showLoading: false });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The prediction action failed.");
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
    setStatusFilter("all");
    setPage(1);
  }

  if (state.status === "loading") {
    return <AdminPredictionsLoading />;
  }

  if (state.status === "error") {
    return (
      <AdminPredictionsShell
        session={state.session}
        onRefresh={() => void loadPredictions(state.session ?? undefined)}
      >
        <AdminPredictionsErrorState message={state.message} />
      </AdminPredictionsShell>
    );
  }

  const summary = predictionSummary(state.predictions);

  return (
    <AdminPredictionsShell session={state.session} onRefresh={() => void loadPredictions(state.session)}>
      <div className="grid gap-6">
        <section className="rounded-[28px] border border-white bg-white/88 p-6 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-8">
          <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <p className="mb-3 text-sm font-semibold text-[#0f766e]">Manage predictions</p>
              <h1 className="max-w-4xl text-4xl font-semibold leading-[1.03] tracking-[-0.035em] text-[#102a27] lg:text-5xl">
                Audit prediction records and remove bad runs.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
                Review saved valuation requests, inspect model outputs, filter failures, and clean stale prediction records from the admin surface.
              </p>
            </div>
            <Link
              href="/admin"
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
            >
              Dashboard
              <ArrowUpRight aria-hidden="true" size={16} strokeWidth={1.9} />
            </Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <PredictionMetricCard
            title="Total records"
            value={formatNumber(summary.total_predictions)}
            detail="Stored admin-visible predictions"
            icon={Database}
          />
          <PredictionMetricCard
            title="Successful"
            value={formatNumber(summary.successful_predictions)}
            detail={`${formatPercent(summary.success_rate_percent)} success rate`}
            icon={CheckCircle2}
            tone="success"
          />
          <PredictionMetricCard
            title="Failed"
            value={formatNumber(summary.failed_predictions)}
            detail="Runs requiring review"
            icon={AlertCircle}
            tone="danger"
          />
          <PredictionMetricCard
            title="Average latency"
            value={`${formatNumber(summary.average_latency_ms)} ms`}
            detail={`Peak ${formatNumber(summary.max_latency_ms)} ms`}
            icon={Clock3}
            tone="blue"
          />
        </section>

        {actionError ? <InlineMessage tone="danger" message={actionError} /> : null}
        {successMessage ? <InlineMessage tone="success" message={successMessage} /> : null}

        <section className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
          <form onSubmit={handleFiltersSubmit} className="grid gap-4 xl:grid-cols-[1fr_auto] xl:items-end">
            <div className="grid gap-4 lg:grid-cols-[1.3fr_220px]">
              <label className="grid gap-2">
                <span className="text-sm font-semibold text-[#173d39]">Search records</span>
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
                    placeholder="Village, district, land type, model, or owner"
                    className="h-11 w-full rounded-2xl border border-[#bdd8d3] bg-white pl-10 pr-3 text-sm text-[#102a27] outline-none transition-colors duration-200 placeholder:text-[#7b9692] focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
                  />
                </span>
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-semibold text-[#173d39]">Outcome</span>
                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as AdminPredictionStatusFilter);
                    setPage(1);
                  }}
                  className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
                >
                  <option value="all">All outcomes</option>
                  <option value="success">Success only</option>
                  <option value="failed">Failed only</option>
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

        <PredictionsDirectory
          busyAction={busyAction}
          page={page}
          predictions={state.predictions}
          onDeletePrediction={(prediction) =>
            void runPredictionAction(`prediction-delete-${prediction._id}`, async (session) => {
              await deleteAdminPrediction(session.token, prediction._id);
              setSelectedPrediction(null);
              setSuccessMessage(`Prediction for ${predictionTitle(prediction)} was deleted.`);
            })
          }
          onPageChange={setPage}
          onViewPrediction={setSelectedPrediction}
        />
      </div>

      {selectedPrediction ? (
        <PredictionDetailsDialog
          busy={busyAction === `prediction-delete-${selectedPrediction._id}`}
          prediction={selectedPrediction}
          onClose={() => setSelectedPrediction(null)}
          onDeletePrediction={(prediction) =>
            void runPredictionAction(`prediction-delete-${prediction._id}`, async (session) => {
              await deleteAdminPrediction(session.token, prediction._id);
              setSelectedPrediction(null);
              setSuccessMessage(`Prediction for ${predictionTitle(prediction)} was deleted.`);
            })
          }
        />
      ) : null}
    </AdminPredictionsShell>
  );
}

function AdminPredictionsShell({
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
              <AdminNavLink active href="/admin/predictions" icon={Database} label="Predictions" />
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
                <span className="truncate font-semibold tracking-[-0.01em]">Predictions</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Prediction administration</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Search, inspect, and clean prediction records.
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

function PredictionMetricCard({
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

function PredictionsDirectory({
  busyAction,
  page,
  predictions,
  onDeletePrediction,
  onPageChange,
  onViewPrediction,
}: {
  busyAction: string;
  page: number;
  predictions: AdminPredictionsResponse;
  onDeletePrediction: (prediction: AdminPredictionRecord) => void;
  onPageChange: (page: number) => void;
  onViewPrediction: (prediction: AdminPredictionRecord) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(predictions.total / predictions.limit));
  const successCount = predictions.items.filter((prediction) => prediction.status === "success").length;
  const failedCount = predictions.items.filter((prediction) => prediction.status === "failed").length;

  return (
    <section className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Prediction directory</h2>
            <span className="rounded-xl bg-[#edf7f4] px-3 py-1 text-xs font-semibold text-[#0f766e]">
              {formatNumber(successCount)} success
            </span>
            {failedCount ? (
              <span className="rounded-xl bg-[#fff2f1] px-3 py-1 text-xs font-semibold text-[#b42318]">
                {formatNumber(failedCount)} failed
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm leading-6 text-[#5b7772]">
            Showing {formatNumber(predictions.total)} matching records.
          </p>
        </div>
        <p className="rounded-2xl bg-[#edf7f4] px-4 py-2 text-sm font-semibold text-[#0f766e]">
          Page {page} of {totalPages}
        </p>
      </div>

      {predictions.items.length ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {predictions.items.map((prediction) => (
              <PredictionMobileCard
                busy={busyAction === `prediction-delete-${prediction._id}`}
                key={prediction._id}
                prediction={prediction}
                onDeletePrediction={onDeletePrediction}
                onViewPrediction={onViewPrediction}
              />
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-[18px] border border-[#edf4f2] lg:block">
            <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left">
              <thead className="bg-[#f7fbfa]">
                <tr className="text-xs font-semibold text-[#55736f]">
                  <th className="border-b border-[#d7e8e4] py-3 pl-4 pr-4">Record</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Owner</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Outcome</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Estimate</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Latency</th>
                  <th className="border-b border-[#d7e8e4] py-3 pl-4 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {predictions.items.map((prediction) => (
                  <PredictionTableRow
                    busy={busyAction === `prediction-delete-${prediction._id}`}
                    key={prediction._id}
                    prediction={prediction}
                    onDeletePrediction={onDeletePrediction}
                    onViewPrediction={onViewPrediction}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <EmptyPredictionsState />
      )}

      <Pagination
        page={page}
        pageSize={predictions.limit}
        total={predictions.total}
        onPageChange={onPageChange}
      />
    </section>
  );
}

function PredictionTableRow({
  busy,
  prediction,
  onDeletePrediction,
  onViewPrediction,
}: {
  busy: boolean;
  prediction: AdminPredictionRecord;
  onDeletePrediction: (prediction: AdminPredictionRecord) => void;
  onViewPrediction: (prediction: AdminPredictionRecord) => void;
}) {
  const success = prediction.status === "success";

  return (
    <tr className="text-sm transition-colors duration-200 hover:bg-[#fbfefd]">
      <td className="border-b border-[#edf4f2] py-4 pl-4 pr-4">
        <RecordIdentity prediction={prediction} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <OwnerBlock prediction={prediction} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <StatusBadge status={prediction.status} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <p className="font-semibold tabular-nums text-[#102a27]">
          {success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
        </p>
        <p className="mt-1 text-xs font-semibold text-[#5b7772]">
          {success ? `${formatCurrency(prediction.output?.predicted_price_per_perch)} per perch` : prediction.errorMessage || "Prediction failed"}
        </p>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4 text-sm font-semibold tabular-nums text-[#5b7772]">
        {formatNumber(prediction.latencyMs)} ms
      </td>
      <td className="border-b border-[#edf4f2] py-4 pl-4 pr-4">
        <PredictionActions
          busy={busy}
          prediction={prediction}
          onDeletePrediction={onDeletePrediction}
          onViewPrediction={onViewPrediction}
        />
      </td>
    </tr>
  );
}

function PredictionMobileCard({
  busy,
  prediction,
  onDeletePrediction,
  onViewPrediction,
}: {
  busy: boolean;
  prediction: AdminPredictionRecord;
  onDeletePrediction: (prediction: AdminPredictionRecord) => void;
  onViewPrediction: (prediction: AdminPredictionRecord) => void;
}) {
  return (
    <article className="rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <div className="flex items-start justify-between gap-3">
        <RecordIdentity prediction={prediction} />
        <StatusBadge status={prediction.status} />
      </div>
      <div className="mt-4 grid gap-3">
        <OwnerBlock prediction={prediction} />
        <div className="grid gap-2 rounded-2xl bg-white px-4 py-3">
          <p className="text-xs font-semibold text-[#5b7772]">Estimate</p>
          <p className="text-base font-semibold tabular-nums text-[#102a27]">
            {prediction.status === "success"
              ? formatCurrency(prediction.output?.estimated_total_price)
              : "No estimate"}
          </p>
        </div>
        <PredictionActions
          busy={busy}
          prediction={prediction}
          onDeletePrediction={onDeletePrediction}
          onViewPrediction={onViewPrediction}
        />
      </div>
    </article>
  );
}

function RecordIdentity({ prediction }: { prediction: AdminPredictionRecord }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <MapPin aria-hidden="true" className="shrink-0 text-[#0f766e]" size={16} strokeWidth={1.8} />
        <p className="truncate font-semibold text-[#102a27]">{predictionTitle(prediction)}</p>
      </div>
      <p className="mt-1 truncate text-xs font-semibold text-[#5b7772]">
        {prediction.input.Land_Type ?? "Land"} | {prediction.input.Perches ?? 0} perches |{" "}
        {formatDateTime(prediction.createdAt)}
      </p>
    </div>
  );
}

function OwnerBlock({ prediction }: { prediction: AdminPredictionRecord }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-semibold text-[#102a27]">
        {prediction.user?.name ?? "Deleted user"}
      </p>
      <p className="mt-1 truncate text-xs font-semibold text-[#5b7772]">
        {prediction.user?.email ?? "No owner email"}
      </p>
    </div>
  );
}

function PredictionActions({
  busy,
  prediction,
  onDeletePrediction,
  onViewPrediction,
}: {
  busy: boolean;
  prediction: AdminPredictionRecord;
  onDeletePrediction: (prediction: AdminPredictionRecord) => void;
  onViewPrediction: (prediction: AdminPredictionRecord) => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onViewPrediction(prediction)}
        className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-3 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Eye aria-hidden="true" size={16} strokeWidth={1.8} />
        <span className="hidden sm:inline">View</span>
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (window.confirm("Delete this prediction record?")) {
            onDeletePrediction(prediction);
          }
        }}
        className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] text-[#b42318] transition-colors duration-200 hover:bg-[#fff2f1] focus:outline-none focus:ring-3 focus:ring-[#b42318]/18 disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Delete prediction"
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
        ) : (
          <Trash2 aria-hidden="true" size={17} strokeWidth={1.9} />
        )}
      </button>
    </div>
  );
}

function StatusBadge({ status }: { status: AdminPredictionRecord["status"] }) {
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

function PredictionDetailsDialog({
  busy,
  prediction,
  onClose,
  onDeletePrediction,
}: {
  busy: boolean;
  prediction: AdminPredictionRecord;
  onClose: () => void;
  onDeletePrediction: (prediction: AdminPredictionRecord) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#052521]/58 px-4 py-6 backdrop-blur-sm">
      <div className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-[28px] border border-white bg-white p-5 shadow-[0_30px_90px_rgba(4,32,29,0.28)] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={prediction.status} />
              <span className="text-xs font-semibold text-[#5b7772]">{formatDateTime(prediction.createdAt)}</span>
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-[#102a27]">
              {predictionTitle(prediction)}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#5b7772]">
              Owner: {prediction.user?.email ?? "Deleted user"} | Latency: {formatNumber(prediction.latencyMs)} ms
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

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <DetailSection title="Input">
            <DetailRow label="District" value={prediction.input.District ?? "Not provided"} />
            <DetailRow label="Village" value={prediction.input.village ?? "Not provided"} />
            <DetailRow label="Land type" value={prediction.input.Land_Type ?? "Not provided"} />
            <DetailRow label="Perches" value={formatNumber(prediction.input.Perches)} />
            <DetailRow
              label="Distance to town"
              value={`${formatNumber(prediction.input.Distance_To_Town_km)} km`}
            />
          </DetailSection>

          <DetailSection title="Output">
            <DetailRow
              label="Total estimate"
              value={prediction.status === "success" ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
            />
            <DetailRow
              label="Price per perch"
              value={prediction.status === "success" ? formatCurrency(prediction.output?.predicted_price_per_perch) : "No estimate"}
            />
            <DetailRow
              label="Model"
              value={prediction.modelName || prediction.output?.model_name || prediction.output?.model_file || "Not reported"}
            />
            <DetailRow label="Status" value={prediction.status} />
            <DetailRow label="Error" value={prediction.errorMessage || "None"} />
          </DetailSection>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[#d7e8e4] pt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Delete this prediction record?")) {
                onDeletePrediction(prediction);
              }
            }}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] px-5 text-sm font-semibold text-[#b42318] transition-colors duration-200 hover:bg-[#fff2f1] focus:outline-none focus:ring-3 focus:ring-[#b42318]/18 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} /> : null}
            Delete record
          </button>
        </div>
      </div>
    </div>
  );
}

function DetailSection({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <section className="rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-5">
      <h3 className="text-base font-semibold text-[#102a27]">{title}</h3>
      <div className="mt-4 grid gap-3">{children}</div>
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 rounded-2xl bg-white px-4 py-3">
      <span className="text-xs font-semibold text-[#5b7772]">{label}</span>
      <span className="break-words text-sm font-semibold text-[#102a27]">{value}</span>
    </div>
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

function EmptyPredictionsState() {
  return (
    <div className="grid min-h-72 place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <Database aria-hidden="true" className="mx-auto text-[#0f766e]" size={34} strokeWidth={1.8} />
        <p className="mt-4 text-base font-semibold text-[#173d39]">No predictions match these filters</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#5b7772]">
          Adjust the search text or outcome filter to review other prediction records.
        </p>
      </div>
    </div>
  );
}

function AdminPredictionsErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Predictions are unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function AdminPredictionsLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-48 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-36 animate-pulse rounded-[24px] bg-white/80" />
          ))}
        </div>
        <div className="h-[560px] animate-pulse rounded-[28px] bg-white/80" />
      </div>
    </main>
  );
}
