"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  FileClock,
  Gauge,
  Home,
  LoaderCircle,
  LogOut,
  MapPinned,
  RefreshCw,
  Ruler,
  Satellite,
  ShieldCheck,
  Sparkles,
  Trees,
  User,
  Wifi,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useForm,
  useWatch,
  type FieldError,
  type Path,
  type UseFormRegister,
} from "react-hook-form";

import {
  buildLandPredictionPayload,
  deedTypes,
  getPredictionOptions,
  getPredictionHealth,
  getPredictionModelInfo,
  landTypes,
  predictionFormSchema,
  submitPrediction,
  treeFallbackOptions,
  villages,
  type LandPredictionPayload,
  type PredictionOptions,
  type LandPredictionResponse,
  type ModelInfo,
  type PredictionFormInput,
  type PredictionHealth,
} from "@/lib/prediction-api";
import {
  ApiRequestError,
  clearAuthSession,
  readAuthSession,
  type AuthSession,
} from "@/lib/auth-api";
import { cn } from "@/lib/utils";

type PredictionState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession }
  | { status: "error"; session: AuthSession | null; message: string };

const defaultValues: PredictionFormInput = {
  village: "Polgahawela",
  Perches: 25,
  Land_Type: "Residential",
  deed: "Clear Deed",
  Road_Access: "Yes",
  Electricity: "Available",
  Water: "Available",
  Distance_To_Town_km: 4.5,
  school_distance_km: 2.5,
  supermart_distance_km: 4,
  trees: "Coconut, Mango",
};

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

function healthLabel(health: PredictionHealth | null) {
  if (!health) {
    return "Checking";
  }
  if (health.status === "ok" && health.ai_service?.status === "ok") {
    return "Online";
  }
  return "Unavailable";
}

export function PredictionClient() {
  const router = useRouter();
  const [state, setState] = useState<PredictionState>({ status: "loading", session: null });
  const [health, setHealth] = useState<PredictionHealth | null>(null);
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const [predictionOptions, setPredictionOptions] = useState<PredictionOptions | null>(null);
  const [treeOptions, setTreeOptions] = useState<readonly string[]>(treeFallbackOptions);
  const [serviceError, setServiceError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [result, setResult] = useState<LandPredictionResponse | null>(null);
  const [submitError, setSubmitError] = useState("");

  const form = useForm<PredictionFormInput, unknown, PredictionFormInput>({
    resolver: zodResolver(predictionFormSchema),
    defaultValues,
    mode: "onBlur",
  });

  const watchedValues = useWatch({ control: form.control });
  const watchedTrees = useWatch({ control: form.control, name: "trees" });
  const derivedSignals = useMemo<LandPredictionPayload>(() => {
    const parsed = predictionFormSchema.safeParse(watchedValues);
    return buildLandPredictionPayload(parsed.success ? parsed.data : defaultValues);
  }, [watchedValues]);

  async function loadService(session: AuthSession) {
    setServiceError("");
    setOptionsError("");
    const [healthResponse, modelResponse, optionsResponse] = await Promise.allSettled([
      getPredictionHealth(),
      getPredictionModelInfo(session.token),
      getPredictionOptions(session.token),
    ]);

    const statusErrors: string[] = [];
    if (healthResponse.status === "fulfilled") {
      setHealth(healthResponse.value);
    } else {
      statusErrors.push(
        healthResponse.reason instanceof Error
          ? healthResponse.reason.message
          : "Prediction service health check is unavailable.",
      );
    }

    if (modelResponse.status === "fulfilled") {
      setModelInfo(modelResponse.value);
    } else {
      statusErrors.push(
        modelResponse.reason instanceof Error
          ? modelResponse.reason.message
          : "Prediction model metadata is unavailable.",
      );
    }

    if (statusErrors.length) {
      setServiceError(statusErrors[0]);
    }

    if (optionsResponse.status === "fulfilled") {
      setPredictionOptions(optionsResponse.value);
      setTreeOptions(
        optionsResponse.value.tree_options?.length ? optionsResponse.value.tree_options : treeFallbackOptions,
      );
    } else {
      setTreeOptions(treeFallbackOptions);
      setOptionsError("Using built-in tree choices because dataset options could not be loaded.");
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const session = readAuthSession();
      if (!session) {
        router.replace("/login");
        return;
      }

      setState({ status: "ready", session });
      void loadService(session);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [router]);

  async function handleSubmit(values: PredictionFormInput) {
    if (state.status !== "ready") {
      return;
    }

    setSubmitError("");
    setResult(null);

    try {
      const prediction = await submitPrediction(state.session.token, values);
      setResult(prediction);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setSubmitError(error instanceof Error ? error.message : "Prediction could not be completed.");
    }
  }

  if (state.status === "loading") {
    return <PredictionLoading />;
  }

  if (state.status === "error") {
    return (
      <PredictionFrame session={state.session} onRefresh={() => state.session && void loadService(state.session)}>
        <ErrorState message={state.message} />
      </PredictionFrame>
    );
  }

  return (
    <PredictionFrame session={state.session} onRefresh={() => void loadService(state.session)}>
      <div className="grid gap-6">
        <section className="grid gap-5 rounded-[28px] border border-white bg-white/84 p-6 shadow-[0_24px_70px_rgba(15,59,54,0.1)] backdrop-blur-xl xl:grid-cols-[1fr_360px] xl:p-8">
          <div>
            <p className="mb-3 text-sm font-semibold text-[#0f766e]">New valuation</p>
            <h1 className="max-w-4xl text-4xl font-semibold leading-[1.03] tracking-[-0.035em] text-[#102a27] lg:text-5xl">
              Predict a Kurunegala land price from verified property signals.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
              Enter land access, services, distance, deed, and location details. Your valuation is
              calculated securely and saved to your prediction history.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <SignalTile
              icon={Satellite}
              label="Prediction service"
              value={healthLabel(health)}
              detail={health?.ai_service?.model_loaded ? "Model file loaded" : health?.ai_service?.message ?? "Status check"}
              tone={health?.ai_service?.status === "ok" ? "success" : "neutral"}
            />
            <SignalTile
              icon={Database}
              label="Model"
              value={modelInfo?.model_name ?? "Model info"}
              detail={modelInfo?.prediction_unit ?? modelInfo?.model_file ?? "Loading metadata"}
              tone="blue"
            />
          </div>
        </section>

        {serviceError ? (
          <InlineAlert tone="danger" message={serviceError} />
        ) : null}

        <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6"
            noValidate
          >
            <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[#102a27]">
                  Property details
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5b7772]">
                  Validation runs on blur. Required model-only fields are derived from your inputs.
                </p>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full bg-[#edf7f4] px-3 py-1.5 text-xs font-semibold text-[#0f766e]">
                <CheckCircle2 aria-hidden="true" size={15} strokeWidth={2} />
                Step 1 of 1
              </span>
            </div>

            {submitError ? <InlineAlert tone="danger" message={submitError} /> : null}

            <div className="grid gap-5">
              <div className="grid gap-5 md:grid-cols-2">
                <SelectField
                  label="Village"
                  name="village"
                  register={form.register}
                  error={form.formState.errors.village}
                  options={villages}
                  icon={MapPinned}
                />
                <NumberField
                  label="Land size"
                  name="Perches"
                  register={form.register}
                  error={form.formState.errors.Perches}
                  icon={Ruler}
                  min={0.1}
                  step="0.1"
                  suffix="perches"
                />
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <SelectField
                  label="Land type"
                  name="Land_Type"
                  register={form.register}
                  error={form.formState.errors.Land_Type}
                  options={landTypes}
                  icon={Home}
                />
                <SelectField
                  label="Deed type"
                  name="deed"
                  register={form.register}
                  error={form.formState.errors.deed}
                  options={deedTypes}
                  icon={ShieldCheck}
                />
              </div>

              <div className="grid gap-5 md:grid-cols-3">
                <SelectField
                  label="Road access"
                  name="Road_Access"
                  register={form.register}
                  error={form.formState.errors.Road_Access}
                  options={["Yes", "No"]}
                  icon={Gauge}
                />
                <SelectField
                  label="Electricity"
                  name="Electricity"
                  register={form.register}
                  error={form.formState.errors.Electricity}
                  options={["Available", "Not Available"]}
                  icon={Wifi}
                />
                <SelectField
                  label="Water"
                  name="Water"
                  register={form.register}
                  error={form.formState.errors.Water}
                  options={["Available", "Not Available"]}
                  icon={Sparkles}
                />
              </div>

              <div className="grid gap-5 md:grid-cols-3">
                <NumberField
                  label="Town distance"
                  name="Distance_To_Town_km"
                  register={form.register}
                  error={form.formState.errors.Distance_To_Town_km}
                  icon={MapPinned}
                  min={0}
                  step="0.1"
                  suffix="km"
                />
                <NumberField
                  label="School distance"
                  name="school_distance_km"
                  register={form.register}
                  error={form.formState.errors.school_distance_km}
                  icon={Home}
                  min={0}
                  step="0.1"
                  suffix="km"
                />
                <NumberField
                  label="Supermarket distance"
                  name="supermart_distance_km"
                  register={form.register}
                  error={form.formState.errors.supermart_distance_km}
                  icon={Database}
                  min={0}
                  step="0.1"
                  suffix="km"
                />
              </div>

              <input type="hidden" {...form.register("trees")} />
              <TreeMultiSelect
                label="Trees available on land"
                value={watchedTrees ?? ""}
                options={treeOptions}
                error={form.formState.errors.trees}
                datasetLabel={
                  predictionOptions?.row_count
                    ? `${predictionOptions.row_count.toLocaleString()} dataset rows`
                    : "Dataset-backed choices"
                }
                onChange={(nextValue) => {
                  form.setValue("trees", nextValue, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate: true,
                  });
                }}
              />
              {optionsError ? <InlineAlert tone="warning" message={optionsError} /> : null}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#d7e8e4] pt-5">
              <p className="max-w-md text-sm leading-6 text-[#5b7772]">
                Your estimate will be saved automatically so you can review it later in History.
              </p>
              <button
                type="submit"
                disabled={form.formState.isSubmitting}
                className="inline-flex h-12 min-w-44 cursor-pointer items-center justify-center gap-3 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white shadow-[0_18px_42px_rgba(15,118,110,0.22)] transition duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-4 focus:ring-[#0f766e]/24 active:translate-y-px disabled:cursor-not-allowed disabled:bg-[#8bbdb6] disabled:shadow-none"
              >
                {form.formState.isSubmitting ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" size={18} strokeWidth={2} />
                ) : null}
                {form.formState.isSubmitting ? "Predicting" : "Run prediction"}
                {!form.formState.isSubmitting ? <ArrowRight aria-hidden="true" size={18} strokeWidth={2} /> : null}
              </button>
            </div>
          </form>

          <aside className="grid content-start gap-6">
            <DerivedSignals payload={derivedSignals} />
            <ResultPanel result={result} submitting={form.formState.isSubmitting} />
          </aside>
        </section>
      </div>
    </PredictionFrame>
  );
}

function PredictionFrame({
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

            <nav className="mt-8 grid gap-2" aria-label="Prediction navigation">
              <SideNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <SideNavLink active href="/predict" icon={Gauge} label="New prediction" />
              <SideNavLink href="/history" icon={FileClock} label="History" />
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
                href="/dashboard"
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#14b8a6] px-4 text-sm font-semibold text-[#062f2c] shadow-[0_14px_30px_rgba(0,0,0,0.18)] transition-colors duration-200 hover:bg-[#5eead4] focus:outline-none focus:ring-3 focus:ring-[#14b8a6]/35 active:translate-y-px"
              >
                <Home aria-hidden="true" size={16} strokeWidth={1.8} />
                View dashboard
              </Link>
            </div>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-[#cfe3de] bg-[#eef8f5]/92 px-5 py-4 backdrop-blur-xl sm:px-8 lg:px-10">
            <div className="flex min-h-14 items-center justify-between gap-4">
              <Link href="/dashboard" className="inline-flex min-w-0 items-center gap-3 lg:hidden">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#0f766e] text-white">
                  <MapPinned aria-hidden="true" size={20} strokeWidth={1.8} />
                </span>
                <span className="truncate font-semibold tracking-[-0.01em]">Prediction</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Prediction workspace</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Create a valuation, review model status, and save the result to history.
                </p>
              </div>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#b8d4cf] bg-white px-4 text-sm font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/20"
                >
                  <RefreshCw aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Check service</span>
                </button>
                <Link
                  href="/dashboard"
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
                >
                  <Home aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Dashboard</span>
                </Link>
              </div>
            </div>
            <nav className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Mobile prediction navigation">
              <MobileNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <MobileNavLink active href="/predict" icon={MapPinned} label="Predict" />
              <MobileNavLink href="/history" icon={FileClock} label="History" />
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

function FieldShell({
  label,
  error,
  icon: Icon,
  children,
}: {
  label: string;
  error?: FieldError;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <label className="text-sm font-semibold text-[#173d39]">{label}</label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg bg-[#edf7f4] text-[#0f766e]">
          <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        {children}
      </div>
      {error ? (
        <p className="flex items-start gap-2 text-sm font-medium text-[#b42318]">
          <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={15} strokeWidth={2} />
          <span>{error.message}</span>
        </p>
      ) : null}
    </div>
  );
}

function SelectField<TName extends Path<PredictionFormInput>>({
  label,
  name,
  register,
  error,
  options,
  icon,
}: {
  label: string;
  name: TName;
  register: UseFormRegister<PredictionFormInput>;
  error?: FieldError;
  options: readonly string[];
  icon: LucideIcon;
}) {
  return (
    <FieldShell label={label} error={error} icon={icon}>
      <select
        className={cn(
          "h-13 w-full cursor-pointer rounded-2xl border bg-white pl-14 pr-4 text-[15px] font-medium text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200",
          "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
          error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
        )}
        aria-invalid={error ? "true" : "false"}
        {...register(name)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

function NumberField<TName extends Path<PredictionFormInput>>({
  label,
  name,
  register,
  error,
  icon,
  min,
  step,
  suffix,
}: {
  label: string;
  name: TName;
  register: UseFormRegister<PredictionFormInput>;
  error?: FieldError;
  icon: LucideIcon;
  min: number;
  step: string;
  suffix: string;
}) {
  return (
    <FieldShell label={label} error={error} icon={icon}>
      <input
        type="number"
        min={min}
        step={step}
        className={cn(
          "h-13 w-full rounded-2xl border bg-white pl-14 pr-14 text-[15px] font-medium text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200 placeholder:text-[#7b9692]",
          "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
          error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
        )}
        aria-invalid={error ? "true" : "false"}
        {...register(name, { valueAsNumber: true })}
      />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#6f8a85]">
        {suffix}
      </span>
    </FieldShell>
  );
}

function parseTreeSelection(value: string) {
  return value
    .split(",")
    .map((tree) => tree.trim())
    .filter(Boolean);
}

function formatTreeSelection(selectedTrees: string[]) {
  if (selectedTrees.includes("No major trees")) {
    return "No major trees";
  }

  return selectedTrees.join(", ");
}

function TreeMultiSelect({
  label,
  value,
  options,
  error,
  datasetLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  error?: FieldError;
  datasetLabel: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedTrees = useMemo(() => parseTreeSelection(value), [value]);
  const selectedSet = useMemo(() => new Set(selectedTrees), [selectedTrees]);
  const selectedLabel = selectedTrees.length ? selectedTrees.join(", ") : "Select one or more trees";

  function toggleTree(option: string) {
    if (option === "No major trees") {
      onChange(selectedSet.has(option) ? "" : option);
      return;
    }

    const withoutNoTrees = selectedTrees.filter((tree) => tree !== "No major trees");
    const nextSelected = selectedSet.has(option)
      ? withoutNoTrees.filter((tree) => tree !== option)
      : [...withoutNoTrees, option];

    onChange(formatTreeSelection(nextSelected));
  }

  return (
    <FieldShell label={label} error={error} icon={Trees}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className={cn(
          "flex min-h-13 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-white py-2 pl-14 pr-4 text-left text-[15px] font-medium text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200",
          "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
          error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
        )}
      >
        <span className="min-w-0">
          <span className={cn("block truncate", selectedTrees.length ? "text-[#102a27]" : "text-[#7b9692]")}>
            {selectedLabel}
          </span>
          <span className="mt-0.5 block text-xs font-semibold text-[#6f8a85]">
            {selectedTrees.length ? `${selectedTrees.length} selected` : datasetLabel}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("shrink-0 text-[#0f766e] transition-transform duration-200", open ? "rotate-180" : "")}
          size={18}
          strokeWidth={2}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-2xl border border-[#bdd8d3] bg-white shadow-[0_24px_60px_rgba(15,59,54,0.18)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#d7e8e4] px-3 py-2">
            <span className="text-xs font-semibold text-[#5b7772]">{datasetLabel}</span>
            {selectedTrees.length ? (
              <button
                type="button"
                onClick={() => onChange("")}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-[#0f766e] transition-colors duration-200 hover:bg-[#edf7f4] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
              >
                <X aria-hidden="true" size={14} strokeWidth={2} />
                Clear
              </button>
            ) : null}
          </div>
          <div className="max-h-72 overflow-y-auto p-2">
            {options.map((option) => {
              const selected = selectedSet.has(option);
              return (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => toggleTree(option)}
                  className={cn(
                    "flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors duration-200 focus:outline-none focus:ring-3 focus:ring-[#0f766e]/16",
                    selected
                      ? "bg-[#e1f7f1] text-[#0e332f]"
                      : "text-[#31524e] hover:bg-[#f1f8f6] hover:text-[#102a27]",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors duration-200",
                      selected ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#a9c9c4] bg-white text-transparent",
                    )}
                  >
                    <Check aria-hidden="true" size={13} strokeWidth={2.4} />
                  </span>
                  <span className="min-w-0 truncate">{option}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </FieldShell>
  );
}

function SignalTile({
  icon: Icon,
  label,
  value,
  detail,
  tone = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  tone?: "neutral" | "success" | "blue";
}) {
  const toneClass = {
    neutral: "bg-[#edf7f4] text-[#0f766e]",
    success: "bg-[#e8fbf3] text-[#0f766e]",
    blue: "bg-[#edf6ff] text-[#0369a1]",
  }[tone];

  return (
    <div className="rounded-2xl border border-[#d7e8e4] bg-[#f7fbfa] p-4">
      <div className="flex items-start gap-3">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", toneClass)}>
          <Icon aria-hidden="true" size={18} strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#5b7772]">{label}</p>
          <p className="mt-1 truncate text-base font-semibold text-[#102a27]">{value}</p>
          <p className="mt-1 truncate text-xs font-medium text-[#6f8a85]">{detail}</p>
        </div>
      </div>
    </div>
  );
}

function DerivedSignals({ payload }: { payload: LandPredictionPayload }) {
  return (
    <article className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#102a27]">Derived model signals</h2>
      <p className="mt-2 text-sm leading-6 text-[#5b7772]">
        These values are prepared from your property details before the estimate is created.
      </p>

      <div className="mt-5 grid gap-3">
        <SignalRow label="Land size category" value={payload.land_size_category} />
        <SignalRow label="Town access" value={payload.town_access_category} />
        <SignalRow label="School access" value={payload.school_access_category} />
        <SignalRow label="Supermarket access" value={payload.supermart_access_category} />
        <SignalRow label="Infrastructure score" value={`${payload.infrastructure_score} / 3`} />
        <SignalRow label="Listing quality score" value={`${payload.listing_quality_score} / 120`} />
      </div>
    </article>
  );
}

function SignalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#f7fbfa] px-4 py-3">
      <span className="text-sm font-medium text-[#5b7772]">{label}</span>
      <span className="text-sm font-semibold text-[#102a27]">{value}</span>
    </div>
  );
}

function ResultPanel({
  result,
  submitting,
}: {
  result: LandPredictionResponse | null;
  submitting: boolean;
}) {
  if (submitting) {
    return (
      <article className="grid min-h-[320px] place-items-center rounded-[28px] border border-white bg-white/88 p-6 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <div>
          <LoaderCircle aria-hidden="true" className="mx-auto animate-spin text-[#0f766e]" size={34} strokeWidth={2} />
          <p className="mt-4 text-lg font-semibold text-[#102a27]">Running model prediction</p>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">
            Reviewing the property details and calculating the estimate.
          </p>
        </div>
      </article>
    );
  }

  if (!result) {
    return (
      <article className="grid min-h-[320px] place-items-center rounded-[28px] border border-dashed border-[#bdd8d3] bg-white/76 p-6 text-center shadow-[0_24px_70px_rgba(15,59,54,0.07)]">
        <div>
          <Gauge aria-hidden="true" className="mx-auto text-[#0f766e]" size={34} strokeWidth={1.8} />
          <p className="mt-4 text-lg font-semibold text-[#102a27]">Prediction result will appear here</p>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#5b7772]">
            Submit the form to see estimated total price, price per perch, and model metadata.
          </p>
        </div>
      </article>
    );
  }

  return (
    <article className="rounded-[28px] border border-white bg-white/90 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.12)] lg:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#0f766e]">Prediction saved</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-[#102a27]">
            {formatCurrency(result.estimated_total_price)}
          </h2>
        </div>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#e8fbf3] text-[#0f766e]">
          <CheckCircle2 aria-hidden="true" size={21} strokeWidth={1.9} />
        </span>
      </div>

      <div className="mt-5 grid gap-3">
        <SignalRow label="Price per perch" value={formatCurrency(result.predicted_price_per_perch)} />
        <SignalRow label="Currency" value={result.currency} />
        <SignalRow label="Prediction unit" value={result.prediction_unit} />
        <SignalRow label="Model" value={result.model_name} />
      </div>

      <div className="mt-5 rounded-2xl bg-[#f7fbfa] p-4">
        <p className="text-xs font-semibold text-[#5b7772]">Saved prediction ID</p>
        <p className="mt-1 break-all text-sm font-semibold text-[#102a27]">{result.prediction_id}</p>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Link
          href="/dashboard"
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
        >
          View dashboard
          <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
        </Link>
      </div>
    </article>
  );
}

function InlineAlert({ tone, message }: { tone: "danger" | "success" | "warning"; message: string }) {
  const success = tone === "success";
  const warning = tone === "warning";
  return (
    <div
      role={success ? "status" : "alert"}
      className={cn(
        "mb-5 flex items-start gap-3 rounded-2xl border p-4 text-sm font-medium leading-6",
        success
          ? "border-[#9fd6c8] bg-[#ecfdf6] text-[#0f5f58]"
          : warning
            ? "border-[#efd18d] bg-[#fff8e8] text-[#7a4b00]"
          : "border-[#f0b8b3] bg-[#fff2f1] text-[#9f2318]",
      )}
    >
      {success ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
      ) : warning ? (
        <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
      ) : (
        <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
      )}
      <span>{message}</span>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="grid min-h-[calc(100dvh-160px)] place-items-center">
      <div className="w-full max-w-xl rounded-[28px] border border-[#f0b8b3] bg-white p-8 text-center shadow-[0_24px_70px_rgba(15,59,54,0.1)]">
        <AlertCircle aria-hidden="true" className="mx-auto text-[#b42318]" size={36} strokeWidth={1.8} />
        <h1 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-[#102a27]">
          Prediction page is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function PredictionLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-40 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="h-[720px] animate-pulse rounded-[28px] bg-white/80" />
          <div className="grid gap-6">
            <div className="h-[340px] animate-pulse rounded-[28px] bg-white/80" />
            <div className="h-[340px] animate-pulse rounded-[28px] bg-white/80" />
          </div>
        </div>
      </div>
    </main>
  );
}
