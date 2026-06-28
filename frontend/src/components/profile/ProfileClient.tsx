"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileClock,
  Home,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  MapPin,
  MapPinned,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  type LucideIcon,
} from "lucide-react";
import {
  useForm,
  type FieldError,
  type Path,
  type UseFormRegister,
} from "react-hook-form";

import {
  ApiRequestError,
  clearAuthSession,
  getCurrentUser,
  readAuthSession,
  saveAuthSession,
  updatePassword,
  updateProfile,
  type AuthSession,
  type AuthUser,
} from "@/lib/auth-api";
import {
  passwordUpdateSchema,
  profileSchema,
  type PasswordUpdateInput,
  type ProfileInput,
} from "@/lib/auth-schemas";
import { cn } from "@/lib/utils";

type ProfileState =
  | { status: "loading"; session: AuthSession | null }
  | { status: "ready"; session: AuthSession }
  | { status: "error"; session: AuthSession | null; message: string };

const defaultProfileValues: ProfileInput = {
  name: "",
  phone: "",
  location: "",
};

const defaultPasswordValues: PasswordUpdateInput = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

function formatAccountDate(value?: string | null) {
  if (!value) {
    return "Not recorded";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function initialsFromName(name: string) {
  const initials = name
    .split(" ")
    .map((part) => part.trim()[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("");

  return initials || "U";
}

function normalizeProfile(user: AuthUser): ProfileInput {
  return {
    name: user.name ?? "",
    phone: user.phone ?? "",
    location: user.location ?? "",
  };
}

export function ProfileClient() {
  const router = useRouter();
  const [state, setState] = useState<ProfileState>({ status: "loading", session: null });
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const profileForm = useForm<ProfileInput, unknown, ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: defaultProfileValues,
    mode: "onBlur",
  });

  const passwordForm = useForm<PasswordUpdateInput, unknown, PasswordUpdateInput>({
    resolver: zodResolver(passwordUpdateSchema),
    defaultValues: defaultPasswordValues,
    mode: "onBlur",
  });

  async function loadProfile(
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
      const response = await getCurrentUser(session.token);
      const nextSession = { token: session.token, user: response.user };
      saveAuthSession(nextSession);
      profileForm.reset(normalizeProfile(response.user));
      setState({ status: "ready", session: nextSession });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setState({
        status: "error",
        session,
        message: error instanceof Error ? error.message : "Profile details could not be loaded.",
      });
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProfile(undefined, { showLoading: false });
    }, 0);

    return () => window.clearTimeout(timer);
    // loadProfile is intentionally scoped to this component and called once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleProfileSubmit(values: ProfileInput) {
    if (state.status !== "ready") {
      return;
    }

    setProfileError("");
    setProfileMessage("");

    try {
      const response = await updateProfile(state.session.token, values);
      const nextSession = { token: state.session.token, user: response.user };
      saveAuthSession(nextSession);
      profileForm.reset(normalizeProfile(response.user));
      setState({ status: "ready", session: nextSession });
      setProfileMessage("Profile changes saved.");
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setProfileError(error instanceof Error ? error.message : "We could not save your profile changes.");
    }
  }

  async function handlePasswordSubmit(values: PasswordUpdateInput) {
    if (state.status !== "ready") {
      return;
    }

    setPasswordError("");
    setPasswordMessage("");

    try {
      await updatePassword(state.session.token, {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset(defaultPasswordValues);
      setPasswordMessage("Password updated.");
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        clearAuthSession();
        router.replace("/login");
        return;
      }

      setPasswordError(error instanceof Error ? error.message : "We could not update your password.");
    }
  }

  if (state.status === "loading") {
    return <ProfileLoading />;
  }

  if (state.status === "error") {
    return (
      <ProfileFrame session={state.session} onRefresh={() => void loadProfile(state.session ?? undefined)}>
        <ErrorState message={state.message} />
      </ProfileFrame>
    );
  }

  return (
    <ProfileFrame session={state.session} onRefresh={() => void loadProfile(state.session, { showLoading: false })}>
      <ProfileContent
        session={state.session}
        profileForm={profileForm}
        passwordForm={passwordForm}
        profileError={profileError}
        profileMessage={profileMessage}
        passwordError={passwordError}
        passwordMessage={passwordMessage}
        showCurrentPassword={showCurrentPassword}
        showNewPassword={showNewPassword}
        showConfirmPassword={showConfirmPassword}
        onProfileSubmit={handleProfileSubmit}
        onPasswordSubmit={handlePasswordSubmit}
        onToggleCurrentPassword={() => setShowCurrentPassword((value) => !value)}
        onToggleNewPassword={() => setShowNewPassword((value) => !value)}
        onToggleConfirmPassword={() => setShowConfirmPassword((value) => !value)}
      />
    </ProfileFrame>
  );
}

function ProfileFrame({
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

            <nav className="mt-8 grid gap-2" aria-label="Profile navigation">
              <SideNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <SideNavLink href="/predict" icon={MapPinned} label="New prediction" />
              <SideNavLink href="/history" icon={FileClock} label="History" />
              <SideNavLink active href="/profile" icon={User} label="Profile" />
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
                <span className="truncate font-semibold tracking-[-0.01em]">Profile</span>
              </Link>

              <div className="hidden min-w-0 lg:block">
                <p className="text-sm font-semibold text-[#0f766e]">Profile settings</p>
                <p className="mt-1 truncate text-sm text-[#5b7772]">
                  Manage your account details, contact information, and password.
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
                  href="/dashboard"
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/24"
                >
                  <Home aria-hidden="true" size={16} strokeWidth={1.8} />
                  <span className="hidden sm:inline">Dashboard</span>
                </Link>
              </div>
            </div>

            <nav className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Mobile profile navigation">
              <MobileNavLink href="/dashboard" icon={Home} label="Dashboard" />
              <MobileNavLink href="/predict" icon={MapPinned} label="Predict" />
              <MobileNavLink href="/history" icon={FileClock} label="History" />
              <MobileNavLink active href="/profile" icon={User} label="Profile" />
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

function ProfileContent({
  session,
  profileForm,
  passwordForm,
  profileError,
  profileMessage,
  passwordError,
  passwordMessage,
  showCurrentPassword,
  showNewPassword,
  showConfirmPassword,
  onProfileSubmit,
  onPasswordSubmit,
  onToggleCurrentPassword,
  onToggleNewPassword,
  onToggleConfirmPassword,
}: {
  session: AuthSession;
  profileForm: ReturnType<typeof useForm<ProfileInput, unknown, ProfileInput>>;
  passwordForm: ReturnType<typeof useForm<PasswordUpdateInput, unknown, PasswordUpdateInput>>;
  profileError: string;
  profileMessage: string;
  passwordError: string;
  passwordMessage: string;
  showCurrentPassword: boolean;
  showNewPassword: boolean;
  showConfirmPassword: boolean;
  onProfileSubmit: (values: ProfileInput) => Promise<void>;
  onPasswordSubmit: (values: PasswordUpdateInput) => Promise<void>;
  onToggleCurrentPassword: () => void;
  onToggleNewPassword: () => void;
  onToggleConfirmPassword: () => void;
}) {
  const user = session.user;
  const accountDetails = useMemo(
    () => [
      { label: "Role", value: user.role === "admin" ? "Admin" : "User", icon: ShieldCheck },
      { label: "Status", value: user.status === "active" ? "Active" : "Disabled", icon: CheckCircle2 },
      { label: "Last sign in", value: formatAccountDate(user.lastLoginAt), icon: LockKeyhole },
    ],
    [user.lastLoginAt, user.role, user.status],
  );

  return (
    <div className="grid gap-6">
      <section className="grid gap-5 rounded-[28px] border border-white bg-white/84 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] backdrop-blur-xl md:p-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:p-8">
        <div className="min-w-0">
          <p className="mb-3 text-sm font-semibold text-[#0f766e]">Account profile</p>
          <h1 className="max-w-4xl text-3xl font-semibold leading-[1.05] tracking-[-0.035em] text-[#102a27] md:text-4xl 2xl:text-5xl">
            Keep your account details accurate and secure.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-[#55736f]">
            Update your name, contact details, location, and password from one protected settings page.
          </p>
        </div>

        <div className="rounded-3xl bg-[#103b36] p-5 text-white shadow-[0_22px_50px_rgba(16,59,54,0.18)]">
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-3xl bg-[#14b8a6] text-xl font-semibold text-[#062f2c]">
              {initialsFromName(user.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold tracking-[-0.02em]">{user.name}</p>
              <p className="mt-1 break-all text-sm text-white/72">{user.email}</p>
            </div>
          </div>
          <div className="mt-5 grid gap-3">
            {accountDetails.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3 rounded-2xl bg-white/8 px-4 py-3">
                <span className="flex min-w-0 items-center gap-3 text-sm font-medium text-white/76">
                  <item.icon aria-hidden="true" className="shrink-0" size={17} strokeWidth={1.8} />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="truncate text-sm font-semibold">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.82fr)]">
        <form
          onSubmit={profileForm.handleSubmit(onProfileSubmit)}
          className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6"
          noValidate
        >
          <PanelHeader
            icon={User}
            title="Personal details"
            description="These details appear across your dashboard and saved prediction activity."
          />

          {profileError ? <InlineAlert tone="danger" message={profileError} /> : null}
          {profileMessage ? <InlineAlert tone="success" message={profileMessage} /> : null}

          <div className="grid gap-5 md:grid-cols-2">
            <TextField
              label="Full name"
              name="name"
              register={profileForm.register}
              error={profileForm.formState.errors.name}
              icon={User}
              autoComplete="name"
            />
            <ReadOnlyField label="Email address" value={user.email} icon={Mail} />
            <TextField
              label="Phone"
              name="phone"
              register={profileForm.register}
              error={profileForm.formState.errors.phone}
              icon={Phone}
              autoComplete="tel"
              placeholder="+94 77 123 4567"
            />
            <TextField
              label="Location"
              name="location"
              register={profileForm.register}
              error={profileForm.formState.errors.location}
              icon={MapPin}
              autoComplete="address-level2"
              placeholder="Kurunegala"
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#d7e8e4] pt-5">
            <p className="max-w-md text-sm leading-6 text-[#5b7772]">
              Email changes are managed separately to protect account access.
            </p>
            <button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
              className="inline-flex h-11 min-w-36 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white shadow-[0_18px_42px_rgba(15,118,110,0.2)] transition duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-4 focus:ring-[#0f766e]/24 active:translate-y-px disabled:cursor-not-allowed disabled:bg-[#8bbdb6] disabled:shadow-none"
            >
              {profileForm.formState.isSubmitting ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
              ) : null}
              {profileForm.formState.isSubmitting ? "Saving" : "Save changes"}
            </button>
          </div>
        </form>

        <form
          onSubmit={passwordForm.handleSubmit(onPasswordSubmit)}
          className="rounded-[28px] border border-white bg-white/88 p-5 shadow-[0_24px_70px_rgba(15,59,54,0.1)] lg:p-6"
          noValidate
        >
          <PanelHeader
            icon={LockKeyhole}
            title="Password"
            description="Choose a strong password that you do not use anywhere else."
          />

          {passwordError ? <InlineAlert tone="danger" message={passwordError} /> : null}
          {passwordMessage ? <InlineAlert tone="success" message={passwordMessage} /> : null}

          <div className="grid gap-5">
            <PasswordField
              label="Current password"
              name="currentPassword"
              register={passwordForm.register}
              error={passwordForm.formState.errors.currentPassword}
              visible={showCurrentPassword}
              onToggleVisible={onToggleCurrentPassword}
              autoComplete="current-password"
            />
            <PasswordField
              label="New password"
              name="newPassword"
              register={passwordForm.register}
              error={passwordForm.formState.errors.newPassword}
              visible={showNewPassword}
              onToggleVisible={onToggleNewPassword}
              autoComplete="new-password"
            />
            <PasswordField
              label="Confirm new password"
              name="confirmPassword"
              register={passwordForm.register}
              error={passwordForm.formState.errors.confirmPassword}
              visible={showConfirmPassword}
              onToggleVisible={onToggleConfirmPassword}
              autoComplete="new-password"
            />
          </div>

          <button
            type="submit"
            disabled={passwordForm.formState.isSubmitting}
            className="mt-6 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white shadow-[0_18px_42px_rgba(15,118,110,0.2)] transition duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-4 focus:ring-[#0f766e]/24 active:translate-y-px disabled:cursor-not-allowed disabled:bg-[#8bbdb6] disabled:shadow-none"
          >
            {passwordForm.formState.isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" size={17} strokeWidth={2} />
            ) : null}
            {passwordForm.formState.isSubmitting ? "Updating" : "Update password"}
          </button>
        </form>
      </section>
    </div>
  );
}

function PanelHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-6 flex items-start gap-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf7f4] text-[#0f766e]">
        <Icon aria-hidden="true" size={20} strokeWidth={1.9} />
      </span>
      <div>
        <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[#102a27]">{title}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5b7772]">{description}</p>
      </div>
    </div>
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

function TextField<TName extends Path<ProfileInput>>({
  label,
  name,
  register,
  error,
  icon,
  placeholder,
  autoComplete,
}: {
  label: string;
  name: TName;
  register: UseFormRegister<ProfileInput>;
  error?: FieldError;
  icon: LucideIcon;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <FieldShell label={label} error={error} icon={icon}>
      <input
        type="text"
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={cn(
          "h-13 w-full rounded-2xl border bg-white pl-14 pr-4 text-[15px] font-medium text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200 placeholder:text-[#7b9692]",
          "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
          error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
        )}
        aria-invalid={error ? "true" : "false"}
        {...register(name)}
      />
    </FieldShell>
  );
}

function PasswordField<TName extends Path<PasswordUpdateInput>>({
  label,
  name,
  register,
  error,
  visible,
  onToggleVisible,
  autoComplete,
}: {
  label: string;
  name: TName;
  register: UseFormRegister<PasswordUpdateInput>;
  error?: FieldError;
  visible: boolean;
  onToggleVisible: () => void;
  autoComplete: string;
}) {
  return (
    <FieldShell label={label} error={error} icon={LockKeyhole}>
      <input
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        className={cn(
          "h-13 w-full rounded-2xl border bg-white pl-14 pr-13 text-[15px] font-medium text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200",
          "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
          error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
        )}
        aria-invalid={error ? "true" : "false"}
        {...register(name)}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-xl text-[#5b7772] transition-colors duration-200 hover:bg-[#edf7f4] hover:text-[#0f766e] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? (
          <EyeOff aria-hidden="true" size={18} strokeWidth={1.8} />
        ) : (
          <Eye aria-hidden="true" size={18} strokeWidth={1.8} />
        )}
      </button>
    </FieldShell>
  );
}

function ReadOnlyField({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
}) {
  return (
    <div className="grid gap-2">
      <label className="text-sm font-semibold text-[#173d39]">{label}</label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg bg-[#edf7f4] text-[#0f766e]">
          <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        </span>
        <input
          type="email"
          value={value}
          readOnly
          className="h-13 w-full rounded-2xl border border-[#d7e8e4] bg-[#f7fbfa] pl-14 pr-4 text-[15px] font-medium text-[#55736f] outline-none"
        />
      </div>
    </div>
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

function InlineAlert({ tone, message }: { tone: "danger" | "success"; message: string }) {
  const success = tone === "success";
  return (
    <div
      role={success ? "status" : "alert"}
      className={cn(
        "mb-5 flex items-start gap-3 rounded-2xl border p-4 text-sm font-medium leading-6",
        success
          ? "border-[#9fd6c8] bg-[#ecfdf6] text-[#0f5f58]"
          : "border-[#f0b8b3] bg-[#fff2f1] text-[#9f2318]",
      )}
    >
      {success ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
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
          Profile is unavailable.
        </h1>
        <p className="mt-3 text-base leading-7 text-[#5b7772]">{message}</p>
      </div>
    </div>
  );
}

function ProfileLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] px-5 py-6 text-[#102a27] sm:px-8 lg:px-10">
      <div className="mx-auto grid max-w-[1300px] gap-6">
        <div className="h-44 animate-pulse rounded-[28px] bg-white/80" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.82fr)]">
          <div className="h-[520px] animate-pulse rounded-[28px] bg-white/80" />
          <div className="h-[520px] animate-pulse rounded-[28px] bg-white/80" />
        </div>
      </div>
    </main>
  );
}
