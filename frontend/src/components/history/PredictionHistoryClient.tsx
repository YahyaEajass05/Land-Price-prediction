"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock3,
  Database,
  Eye,
  FileClock,
  Home,
  LineChart,
  LoaderCircle,
  LogOut,
  MapPinned,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import {
  getPredictionDetails,
  getPredictionHistory,
  type PredictionHistoryResponse,
  type PredictionRecord,
  type PredictionStatus,
  type PredictionValue,
  type PredictionValueMap,
} from "@/lib/dashboard-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import { cn } from "@/lib/utils";

type HistoryState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession; history: PredictionHistoryResponse }
  | { status: "error"; session: AuthSession | null; message: string };

type PredictionDetailsState =
  | { status: "closed" }
  | { status: "loading"; prediction: PredictionRecord }
  | { status: "ready"; prediction: PredictionRecord }
  | { status: "error"; prediction: PredictionRecord; message: string };

const pageSize = 10;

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

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatPredictionValue(value: PredictionValue) {
  if (value === null || value === undefined || value === "") {
    return "Not provided";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? formatNumber(value) : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  return value;
}

function formatFieldLabel(key: string) {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function predictionTitle(prediction: PredictionRecord) {
  const village = prediction.input.village ?? "Unknown village";
  const landType = prediction.input.Land_Type ?? "Land";
  return `${village} ${landType} prediction`;
}

function averageLatency(items: PredictionRecord[]) {
  if (!items.length) {
    return 0;
  }
  return Math.round(items.reduce((sum, item) => sum + item.latencyMs, 0) / items.length);
}

function averageSuccessfulTotal(items: PredictionRecord[]) {
  const successful = items.filter(
    (item) => item.status === "success" && Number.isFinite(item.output?.estimated_total_price),
  );
  if (!successful.length) {
    return 0;
  }
  return Math.round(
    successful.reduce((sum, item) => sum + (item.output?.estimated_total_price ?? 0), 0) /
      successful.length,
  );
}

export function PredictionHistoryClient() {
  const router = useRouter();
  const [state, setState] = useState<HistoryState>({ status: "loading", session: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PredictionStatus | "all">("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");

  const loadHistory = useCallback(
    async (
      sessionOverride?: AuthSession,
      options: { showLoading: boolean } = { showLoading: true },
    ) => {
      const session = sessionOverride ?? readAuthSession();

      if (!session) {
        router.replace("/login");
        return;
      }

      if (options.showLoading) {
        setState({ status: "loading", session });
      }

      try {
        const history = await getPredictionHistory(session.token, {
          page,
          limit: pageSize,
          status,
          search,
        });
        setState({ status: "ready", session, history });
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) {
          clearAuthSession();
          router.replace("/login");
          return;
        }

        setState({
          status: "error",
          session,
          message: error instanceof Error ? error.message : "Prediction history could not be loaded.",
        });
      }
    },
    [page, router, search, status],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadHistory(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  }

  function handleStatusChange(nextStatus: PredictionStatus | "all") {
    setPage(1);
    setStatus(nextStatus);
  }

  if (state.status === "loading") {
    return <HistoryLoading />;
  }

  if (state.status === "error") {
    return (
      <HistoryFrame session={state.session} onRefresh={() => void loadHistory(state.session ?? undefined)}>
        <ErrorState message={state.message} />
      </HistoryFrame>
    );
  }

  return (
    <HistoryFrame session={state.session} onRefresh={() => void loadHistory(state.session, { showLoading: false })}>
      <HistoryContent
        history={state.history}
        page={page}
        searchDraft={searchDraft}
        session={state.session}
        status={status}
        onPageChange={setPage}
        onSearchDraftChange={setSearchDraft}
        onSearchSubmit={handleSearchSubmit}
        onStatusChange={handleStatusChange}
      />
    </HistoryFrame>
  );
}

function HistoryFrame({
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
      <div className="mx-auto grid min-h-[100dvh] max-w-[1520px] grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden border-r border-[#cfe3de] bg-[#103b36] px-4 py-5 text-white lg:block">
          <div className="sticky top-5 flex max-h-[calc(100dvh-40px)] min-h-[calc(100dvh-40px)] flex-col overflow-y-auto pr-1">
            <Link
              href="/dashboard"
              className="inline-flex min-w-0 items-center gap-3 rounded-2xl p-1 transition-colors duration-200 hover:bg-white/8 focus:outline-none focus:ring-3 focus:ring-white/20"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#0f766e] text-white ring-1 ring-white/18">
                <MapPinned aria-hidden="true" size={22} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 text-base font-semibold leading-tight tracking-[-0.01em]">
                Land Price Prediction
              </span>
            </Link>

            <nav className="mt-8 grid gap-2" aria-label="History navigation">
              <SideNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <SideNavLink href="/predict" icon={MapPinned} label="New prediction" />
              <SideNavLink active href="/history" icon={FileClock} label="History" />
              <SideNavLink href="/profile" icon={User} label="Profile" />
              {session?.user.role === "admin" ? (
                <SideNavLink href="/admin" icon={ShieldCheck} label="Admin console" />
              ) : null}
            </nav>

            <div className="mt-6 rounded-3xl border border-white/12 bg-[#174b45] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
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
                className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/18 bg-[#103b36] text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b2e2a] focus:outline-none focus:ring-3 focus:ring-white/25 active:translate-y-px"
              >
                <LogOut aria-hidden="true" size={16} strokeWidth={1.8} />
                Sign out
              </button>
            </div>

            <div className="mt-auto pt-4">
              <Link
                href="/predict"
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#14b8a6] px-4 text-sm font-semibold text-[#062f2c] shadow-[0_14px_30px_rgba(0,0,0,0.18)] transition-colors duration-200 hover:bg-[#5eead4] focus:outline-none focus:ring-3 focus:ring-[#14b8a6]/35 active:translate-y-px"
              >
                <MapPinned aria-hidden="true" size={16} strokeWidth={1.8} />
                Create prediction
              </Link>
            </div>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-[#cfe3de] bg-[#eef8f5]/94 px-5 py-4 backdrop-blur-xl sm:px-8 lg:px-10">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-3">
              <Link href="/dashboard" className="inline-flex min-w-0 items-center gap-3 lg:hidden">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#0f766e] text-white">
                  <MapPinned aria-hidden="true" size={20} strokeWidth={1.8} />
                </span>
                <span className="truncate font-semibold tracking-[-0.01em]">Prediction history</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Prediction history</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Review saved valuations, failed requests, and model response details.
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
                <Link
                  href="/predict"
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
                >
                  <MapPinned aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">New prediction</span>
                </Link>
              </div>
            </div>

            <nav className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Mobile history navigation">
              <MobileNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <MobileNavLink href="/predict" icon={MapPinned} label="Predict" />
              <MobileNavLink active href="/history" icon={FileClock} label="History" />
              <MobileNavLink href="/profile" icon={User} label="Profile" />
              {session?.user.role === "admin" ? (
                <MobileNavLink href="/admin" icon={ShieldCheck} label="Admin" />
              ) : null}
            </nav>
          </header>

          <div className="px-5 py-6 sm:px-8 lg:px-10 lg:py-8">{children}</div>
        </section>
      </div>
    </main>
  );
}

function SideNavLink({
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
        "flex min-h-11 min-w-0 items-center gap-3 rounded-2xl px-3 text-sm font-semibold transition-colors duration-200 focus:outline-none focus:ring-3 focus:ring-white/20",
        active
          ? "border border-[#14b8a6]/55 bg-[#0f766e] text-white shadow-[0_14px_30px_rgba(0,0,0,0.16)]"
          : "border border-white/8 bg-[#174b45] text-white/88 hover:border-white/16 hover:bg-[#1d5952] hover:text-white",
      )}
    >
      <Icon aria-hidden="true" className="shrink-0" size={18} strokeWidth={1.8} />
      <span className="truncate">{label}</span>
    </Link>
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
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-2xl px-4 text-sm font-semibold transition-colors duration-200",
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

function HistoryContent({
  history,
  page,
  searchDraft,
  session,
  status,
  onPageChange,
  onSearchDraftChange,
  onSearchSubmit,
  onStatusChange,
}: {
  history: PredictionHistoryResponse;
  page: number;
  searchDraft: string;
  session: AuthSession;
  status: PredictionStatus | "all";
  onPageChange: (page: number) => void;
  onSearchDraftChange: (value: string) => void;
  onSearchSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onStatusChange: (status: PredictionStatus | "all") => void;
}) {
  const router = useRouter();
  const [detailsState, setDetailsState] = useState<PredictionDetailsState>({ status: "closed" });
  const successful = history.items.filter((item) => item.status === "success").length;
  const failed = history.items.filter((item) => item.status === "failed").length;
  const totalPages = Math.max(1, Math.ceil(history.total / history.limit));
  const avgTotal = averageSuccessfulTotal(history.items);
  const avgLatency = averageLatency(history.items);

  useEffect(() => {
    if (detailsState.status === "closed") {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailsState({ status: "closed" });
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detailsState.status]);

  async function handleViewDetails(prediction: PredictionRecord) {
    setDetailsState({ status: "loading", prediction });

    try {
      const detail = await getPredictionDetails(session.token, prediction._id);
      setDetailsState({ status: "ready", prediction: detail });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setDetailsState({
        status: "error",
        prediction,
        message: error instanceof Error ? error.message : "Prediction details could not be loaded.",
      });
    }
  }

  return (
    <div className="grid gap-6">
      <section className="grid gap-5 rounded-[28px] border border-white bg-white/84 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] backdrop-blur-xl md:p-6 2xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <p className="mb-3 text-sm font-semibold text-[#0f766e]">Saved valuations</p>
          <h1 className="max-w-4xl text-3xl font-semibold leading-[1.05] tracking-[-0.035em] text-[#102a27] md:text-4xl 2xl:text-5xl">
            Audit every prediction your account has created.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
            Search by village, land type, model, or error message. Filters are handled by the backend
            so pagination always matches the visible result set.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-1">
          <HistoryStat icon={Database} label="Matching records" value={formatNumber(history.total)} />
          <HistoryStat icon={CheckCircle2} label="Success on page" value={formatNumber(successful)} tone="success" />
          <HistoryStat icon={XCircle} label="Failed on page" value={formatNumber(failed)} tone="danger" />
        </div>
      </section>

      <section className="grid gap-4 rounded-[28px] border border-white bg-white/86 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:grid-cols-[1fr_auto] lg:items-end lg:p-6">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">History controls</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5b7772]">
            Filter the saved history without losing pagination or backend consistency.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <form onSubmit={onSearchSubmit} className="flex min-w-0 gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6f8a85]"
                size={17}
                strokeWidth={1.8}
              />
              <input
                value={searchDraft}
                onChange={(event) => onSearchDraftChange(event.target.value)}
                placeholder="Search village, type, model"
                className="h-11 w-full rounded-2xl border border-[#bdd8d3] bg-white pl-10 pr-3 text-sm text-[#102a27] outline-none transition-colors duration-200 placeholder:text-[#7b9692] focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 active:translate-y-px"
            >
              Search
            </button>
          </form>

          <select
            value={status}
            onChange={(event) => onStatusChange(event.target.value as PredictionStatus | "all")}
            className="h-11 cursor-pointer rounded-2xl border border-[#bdd8d3] bg-white px-4 text-sm font-semibold text-[#173d39] outline-none transition-colors duration-200 focus:border-[#0f766e] focus:ring-3 focus:ring-[#0f766e]/14"
          >
            <option value="all">All outcomes</option>
            <option value="success">Success only</option>
            <option value="failed">Failed only</option>
          </select>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard title="Average total" value={avgTotal ? formatCurrency(avgTotal) : "No data"} icon={BarChart3} />
        <MetricCard title="Average latency" value={avgLatency ? `${formatNumber(avgLatency)} ms` : "No data"} icon={Clock3} />
        <MetricCard title="Current page" value={`${page} / ${totalPages}`} icon={FileClock} />
        <MetricCard title="Page size" value={`${history.limit} rows`} icon={LineChart} />
      </section>

      <HistoryRecords
        history={history}
        onViewDetails={handleViewDetails}
        page={page}
        totalPages={totalPages}
        onPageChange={onPageChange}
      />

      {detailsState.status !== "closed" ? (
        <PredictionDetailsDialog
          state={detailsState}
          onClose={() => setDetailsState({ status: "closed" })}
          onRetry={() => void handleViewDetails(detailsState.prediction)}
        />
      ) : null}
    </div>
  );
}

function HistoryStat({
  icon: Icon,
  label,
  value,
  tone = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  tone?: "neutral" | "success" | "danger";
}) {
  const toneClass = {
    neutral: "bg-[#edf7f4] text-[#0f766e]",
    success: "bg-[#e8fbf3] text-[#0f766e]",
    danger: "bg-[#fff2f1] text-[#b42318]",
  }[tone];

  return (
    <div className="rounded-2xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", toneClass)}>
          <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#5b7772]">{label}</p>
          <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-[#102a27] tabular-nums">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  icon: Icon,
}: {
  title: string;
  value: string;
  icon: LucideIcon;
}) {
  return (
    <article className="min-w-0 rounded-[24px] border border-white bg-white/86 p-5 shadow-[0_20px_60px_rgba(15,59,54,0.09)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#55736f]">{title}</p>
          <p className="mt-3 break-words text-2xl font-semibold tracking-[-0.03em] text-[#102a27] tabular-nums">
            {value}
          </p>
        </div>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf7f4] text-[#0f766e]">
          <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
        </span>
      </div>
    </article>
  );
}

function HistoryRecords({
  history,
  onViewDetails,
  page,
  totalPages,
  onPageChange,
}: {
  history: PredictionHistoryResponse;
  onViewDetails: (prediction: PredictionRecord) => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  return (
    <article className="min-w-0 rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Prediction records</h2>
          <p className="mt-2 text-sm leading-6 text-[#5b7772]">
            Full saved outputs from the authenticated backend history endpoint.
          </p>
        </div>
        <p className="rounded-2xl bg-[#f7fbfa] px-4 py-3 text-sm font-semibold text-[#55736f]">
          {formatNumber(history.total)} matching records
        </p>
      </div>

      {history.items.length ? (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-left">
              <thead>
                <tr className="text-xs font-semibold text-[#5b7772]">
                  <th className="border-b border-[#d7e8e4] py-3 pr-4">Property</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Outcome</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Estimate</th>
                  <th className="border-b border-[#d7e8e4] px-4 py-3">Model</th>
                  <th className="border-b border-[#d7e8e4] py-3 pl-4 text-right">Created</th>
                  <th className="border-b border-[#d7e8e4] py-3 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((prediction) => (
                  <HistoryTableRow key={prediction._id} prediction={prediction} onViewDetails={onViewDetails} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 lg:hidden">
            {history.items.map((prediction) => (
              <HistoryCard key={prediction._id} prediction={prediction} onViewDetails={onViewDetails} />
            ))}
          </div>
        </>
      ) : (
        <EmptyHistoryState />
      )}

      <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} />
    </article>
  );
}

function HistoryTableRow({
  prediction,
  onViewDetails,
}: {
  prediction: PredictionRecord;
  onViewDetails: (prediction: PredictionRecord) => void;
}) {
  const success = prediction.status === "success";

  return (
    <tr className="text-sm">
      <td className="border-b border-[#edf4f2] py-4 pr-4">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#102a27]">{prediction.input.village ?? "Unknown village"}</p>
          <p className="mt-1 text-xs font-medium text-[#5b7772]">
            {prediction.input.Land_Type ?? "Land"} | {prediction.input.Perches ?? 0} perches |{" "}
            {prediction.input.Distance_To_Town_km ?? 0} km to town
          </p>
        </div>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <StatusBadge status={prediction.status} />
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <p className="font-semibold text-[#102a27] tabular-nums">
          {success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
        </p>
        <p className="mt-1 text-xs font-medium text-[#5b7772]">
          {success
            ? `${formatCurrency(prediction.output?.predicted_price_per_perch)} per perch`
            : prediction.errorMessage || "Prediction failed"}
        </p>
      </td>
      <td className="border-b border-[#edf4f2] px-4 py-4">
        <p className="font-semibold text-[#102a27]">{prediction.modelName || prediction.output?.model_name || "Unknown"}</p>
        <p className="mt-1 text-xs font-medium text-[#5b7772]">{formatNumber(prediction.latencyMs)} ms</p>
      </td>
      <td className="border-b border-[#edf4f2] py-4 pl-4 text-right text-sm font-medium text-[#5b7772]">
        {formatDateTime(prediction.createdAt)}
      </td>
      <td className="border-b border-[#edf4f2] py-4 pl-4 text-right">
        <button
          type="button"
          onClick={() => onViewDetails(prediction)}
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:bg-[#edf7f4] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 active:translate-y-px"
        >
          <Eye aria-hidden="true" size={16} strokeWidth={1.9} />
          View details
        </button>
      </td>
    </tr>
  );
}

function HistoryCard({
  prediction,
  onViewDetails,
}: {
  prediction: PredictionRecord;
  onViewDetails: (prediction: PredictionRecord) => void;
}) {
  const success = prediction.status === "success";

  return (
    <div className="rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusBadge status={prediction.status} />
        <span className="text-xs font-semibold text-[#5b7772]">{formatDateTime(prediction.createdAt)}</span>
      </div>
      <p className="mt-4 text-lg font-semibold tracking-[-0.02em] text-[#102a27]">
        {prediction.input.village ?? "Unknown village"}
      </p>
      <p className="mt-1 text-sm text-[#5b7772]">
        {prediction.input.Land_Type ?? "Land"} | {prediction.input.Perches ?? 0} perches |{" "}
        {prediction.input.Distance_To_Town_km ?? 0} km to town
      </p>
      <div className="mt-4 rounded-2xl bg-white p-4">
        <p className="text-xs font-semibold text-[#5b7772]">Estimated total</p>
        <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-[#102a27] tabular-nums">
          {success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"}
        </p>
        <p className="mt-2 text-sm text-[#5b7772]">
          {success
            ? `${formatCurrency(prediction.output?.predicted_price_per_perch)} per perch`
            : prediction.errorMessage || "Prediction failed"}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-[#5b7772]">
        <span>{prediction.modelName || prediction.output?.model_name || "Unknown model"}</span>
        <span>{formatNumber(prediction.latencyMs)} ms</span>
      </div>
      <button
        type="button"
        onClick={() => onViewDetails(prediction)}
        className="mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#bdd8d3] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:bg-[#edf7f4] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18 active:translate-y-px"
      >
        <Eye aria-hidden="true" size={16} strokeWidth={1.9} />
        View details
      </button>
    </div>
  );
}

function PredictionDetailsDialog({
  state,
  onClose,
  onRetry,
}: {
  state: PredictionDetailsState;
  onClose: () => void;
  onRetry: () => void;
}) {
  if (state.status === "closed") {
    return null;
  }

  const prediction = state.prediction;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#052521]/58 px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prediction-details-title"
    >
      <div className="max-h-[92dvh] w-full max-w-5xl overflow-y-auto rounded-[28px] border border-white bg-white p-5 shadow-[0_30px_90px_rgba(4,32,29,0.28)] sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={prediction.status} />
              <span className="text-xs font-semibold text-[#5b7772]">
                {formatDateTime(prediction.createdAt)}
              </span>
            </div>
            <h2
              id="prediction-details-title"
              className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-[#102a27]"
            >
              {predictionTitle(prediction)}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5b7772]">
              Full saved prediction record with request inputs, model output, enriched model features, status,
              and timing metadata.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
            aria-label="Close prediction details"
          >
            <X aria-hidden="true" size={18} strokeWidth={1.9} />
          </button>
        </div>

        {state.status === "loading" ? (
          <PredictionDetailsLoading />
        ) : null}

        {state.status === "error" ? (
          <PredictionDetailsError message={state.message} onRetry={onRetry} />
        ) : null}

        {state.status === "ready" ? (
          <PredictionDetailsBody prediction={state.prediction} />
        ) : null}

        <div className="mt-6 flex justify-end border-t border-[#d7e8e4] pt-5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-2xl border border-[#bdd8d3] bg-white px-5 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function PredictionDetailsBody({ prediction }: { prediction: PredictionRecord }) {
  const success = prediction.status === "success";
  const outputRows: Array<[string, string]> = [
    ["Total estimate", success ? formatCurrency(prediction.output?.estimated_total_price) : "No estimate"],
    ["Price per perch", success ? formatCurrency(prediction.output?.predicted_price_per_perch) : "No estimate"],
    ["Prediction unit", prediction.output?.prediction_unit ?? "Not reported"],
    ["Currency", prediction.output?.currency ?? "Not reported"],
    ["Model", prediction.modelName || prediction.output?.model_name || "Not reported"],
    ["Model file", prediction.output?.model_file ?? "Not reported"],
  ];

  return (
    <div className="mt-6 grid gap-4">
      <section className="grid gap-4 lg:grid-cols-4">
        <DetailTile label="Status" value={prediction.status} />
        <DetailTile label="Latency" value={`${formatNumber(prediction.latencyMs)} ms`} />
        <DetailTile label="Created" value={formatDateTime(prediction.createdAt)} />
        <DetailTile label="Prediction ID" value={prediction._id} compact />
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <DetailSection title="Submitted property details">
          <DetailValueGrid
            values={prediction.input}
            priority={[
              "District",
              "village",
              "Land_Type",
              "Perches",
              "Road_Access",
              "Electricity",
              "Water",
              "Distance_To_Town_km",
              "school_distance_km",
              "supermart_distance_km",
              "deed",
              "trees",
              "record_origin",
              "land_size_category",
              "town_access_category",
              "school_access_category",
              "supermart_access_category",
              "infrastructure_score",
              "listing_quality_score",
            ]}
          />
        </DetailSection>

        <DetailSection title="Prediction output">
          <div className="grid gap-3 sm:grid-cols-2">
            {outputRows.map(([label, value]) => (
              <DetailRow key={label} label={label} value={value} />
            ))}
          </div>

          {prediction.errorMessage ? (
            <div className="mt-4 rounded-2xl border border-[#f0b8b3] bg-[#fff8f7] px-4 py-3">
              <span className="text-xs font-semibold text-[#9f2318]">Error message</span>
              <p className="mt-1 break-words text-sm font-semibold text-[#7f1d16]">
                {prediction.errorMessage}
              </p>
            </div>
          ) : null}
        </DetailSection>
      </div>

      <DetailSection title="Enriched model features">
        {prediction.enrichedInput ? (
          <DetailValueGrid values={prediction.enrichedInput} />
        ) : (
          <div className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-[#5b7772]">
            No enriched model features were saved for this prediction.
          </div>
        )}
      </DetailSection>
    </div>
  );
}

function PredictionDetailsLoading() {
  return (
    <div className="mt-6 grid gap-4">
      <div className="flex items-center gap-3 rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-5">
        <LoaderCircle aria-hidden="true" className="animate-spin text-[#0f766e]" size={24} strokeWidth={2} />
        <div>
          <p className="text-sm font-semibold text-[#102a27]">Loading full prediction details</p>
          <p className="mt-1 text-sm text-[#5b7772]">Fetching the selected record from the backend.</p>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-64 animate-pulse rounded-3xl bg-[#f1f8f6]" />
        <div className="h-64 animate-pulse rounded-3xl bg-[#f1f8f6]" />
      </div>
    </div>
  );
}

function PredictionDetailsError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-6 rounded-3xl border border-[#f0b8b3] bg-[#fff8f7] p-5">
      <div className="flex items-start gap-3">
        <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[#b42318]" size={20} strokeWidth={2} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#7f1d16]">Prediction details could not be loaded.</p>
          <p className="mt-1 break-words text-sm leading-6 text-[#9f2318]">{message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24 active:translate-y-px"
          >
            <RefreshCw aria-hidden="true" size={16} strokeWidth={1.8} />
            Retry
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
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DetailValueGrid({
  priority = [],
  values,
}: {
  priority?: string[];
  values: PredictionValueMap;
}) {
  const entries = Object.entries(values);
  const orderedEntries = [
    ...priority
      .filter((key) => Object.prototype.hasOwnProperty.call(values, key))
      .map((key) => [key, values[key]] as [string, PredictionValue]),
    ...entries
      .filter(([key]) => !priority.includes(key))
      .sort(([a], [b]) => a.localeCompare(b)),
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {orderedEntries.map(([key, value]) => (
        <DetailRow key={key} label={formatFieldLabel(key)} value={formatPredictionValue(value)} />
      ))}
    </div>
  );
}

function DetailTile({
  compact = false,
  label,
  value,
}: {
  compact?: boolean;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-3xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <p className="text-xs font-semibold text-[#5b7772]">{label}</p>
      <p
        className={cn(
          "mt-2 break-words font-semibold text-[#102a27]",
          compact ? "text-xs leading-5" : "text-base",
        )}
      >
        {value}
      </p>
    </div>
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

function EmptyHistoryState() {
  return (
    <div className="grid min-h-72 place-items-center rounded-3xl border border-dashed border-[#bdd8d3] bg-[#f7fbfa] p-6 text-center">
      <div>
        <FileClock aria-hidden="true" className="mx-auto text-[#0f766e]" size={34} strokeWidth={1.8} />
        <p className="mt-4 text-lg font-semibold text-[#173d39]">No prediction records match this view</p>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#5b7772]">
          Change the search or outcome filter, or create a new prediction to add a saved record.
        </p>
        <Link
          href="/predict"
          className="mt-5 inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
        >
          <MapPinned aria-hidden="true" size={16} strokeWidth={1.8} />
          Create prediction
        </Link>
      </div>
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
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

function ErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Prediction history is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function HistoryLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-40 animate-pulse rounded-[28px] bg-white/80" />
        <div className="h-28 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-32 animate-pulse rounded-[24px] bg-white/80" />
          ))}
        </div>
        <div className="h-[520px] animate-pulse rounded-[28px] bg-white/80" />
      </div>
    </main>
  );
}
