"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import { useForm, type FieldError, type Path, type UseFormRegister } from "react-hook-form";

import { login, register, saveAuthSession } from "@/lib/auth-api";
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@/lib/auth-schemas";
import { cn } from "@/lib/utils";

type AuthFormProps = {
  mode: "login" | "register";
};

type LoginFormValues = LoginInput;
type RegisterFormValues = RegisterInput;

type LoginFieldName = Path<LoginFormValues>;
type RegisterFieldName = Path<RegisterFormValues>;

function FieldIcon({ type }: { type: "email" | "password" | "name" | "phone" | "location" }) {
  const icons = {
    email: Mail,
    password: Lock,
    name: User,
    phone: Phone,
    location: MapPin,
  };
  const Icon = icons[type];
  return <Icon aria-hidden="true" size={18} strokeWidth={1.8} />;
}

function PasswordToggle({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  const Icon = visible ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-[#65807c] transition-colors duration-200 hover:bg-[#e8f3f0] hover:text-[#0f5f58] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
      aria-label={visible ? "Hide password" : "Show password"}
    >
      <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
    </button>
  );
}

type FieldProps<T extends Record<string, unknown>> = {
  label: string;
  name: Path<T>;
  register: UseFormRegister<T>;
  error?: FieldError;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  icon: "email" | "password" | "name" | "phone" | "location";
  isPassword?: boolean;
  passwordVisible?: boolean;
  onTogglePassword?: () => void;
};

function TextField<T extends Record<string, unknown>>({
  label,
  name,
  register,
  error,
  type = "text",
  autoComplete,
  placeholder,
  icon,
  isPassword = false,
  passwordVisible = false,
  onTogglePassword,
}: FieldProps<T>) {
  const fieldId = String(name);
  const errorId = `${fieldId}-error`;

  return (
    <div className="grid gap-2">
      <label htmlFor={fieldId} className="text-sm font-semibold text-[#173d39]">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg bg-[#edf7f4] text-[#0f766e]">
          <FieldIcon type={icon} />
        </span>
        <input
          id={fieldId}
          type={isPassword ? (passwordVisible ? "text" : "password") : type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            "h-13 w-full rounded-2xl border bg-white px-14 text-[15px] text-[#102a27] shadow-[0_1px_0_rgba(15,118,110,0.04)] outline-none transition-colors duration-200 placeholder:text-[#7b9692]",
            "focus:border-[#0f766e] focus:ring-4 focus:ring-[#0f766e]/14",
            error ? "border-[#b42318] bg-[#fffafa]" : "border-[#bdd8d3] hover:border-[#84bcb4]",
            isPassword ? "pr-14" : "pr-4",
          )}
          {...register(name)}
        />
        {isPassword && onTogglePassword ? (
          <PasswordToggle visible={passwordVisible} onToggle={onTogglePassword} />
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="flex items-start gap-2 text-sm font-medium text-[#b42318]">
          <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={15} strokeWidth={2} />
          <span>{error.message}</span>
        </p>
      ) : null}
    </div>
  );
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const isLogin = mode === "login";
  const title = isLogin ? "Welcome back" : "Create your account";
  const description = isLogin
    ? "Sign in to continue managing land-price predictions."
    : "Register to save predictions and review land valuation history.";
  const submitLabel = isLogin ? "Sign in" : "Create account";
  const alternateHref = isLogin ? "/register" : "/login";
  const alternateLabel = isLogin ? "Create an account" : "Sign in instead";

  const defaultRegisterValues = useMemo(
    () => ({
      name: "",
      email: "",
      password: "",
      phone: "",
      location: "",
    }),
    [],
  );

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
    mode: "onBlur",
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: defaultRegisterValues,
    mode: "onBlur",
  });

  const isSubmitting = isLogin
    ? loginForm.formState.isSubmitting
    : registerForm.formState.isSubmitting;

  async function handleLogin(values: LoginFormValues) {
    setSubmitError("");
    setSuccessMessage("");
    try {
      const session = await login(values);
      saveAuthSession(session);
      setSuccessMessage("Signed in successfully.");
      router.push(session.user.role === "admin" ? "/admin" : "/dashboard");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Sign in failed.");
    }
  }

  async function handleRegister(values: RegisterFormValues) {
    setSubmitError("");
    setSuccessMessage("");
    try {
      const session = await register({
        ...values,
        phone: values.phone || "",
        location: values.location || "",
      });
      saveAuthSession(session);
      setSuccessMessage("Account created successfully.");
      router.push("/dashboard");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Registration failed.");
    }
  }

  return (
    <div className="rounded-[28px] border border-white bg-white/82 p-6 shadow-[0_30px_80px_rgba(15,59,54,0.14)] backdrop-blur-xl sm:p-8">
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold text-[#0f766e]">
          {isLogin ? "Account access" : "Start securely"}
        </p>
        <h1 className="text-4xl font-semibold leading-[1.02] tracking-[-0.035em] text-[#102a27]">
          {title}
        </h1>
        <p className="mt-3 text-base leading-7 text-[#55736f]">{description}</p>
      </div>

      {submitError ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-2xl border border-[#f0b8b3] bg-[#fff2f1] p-4 text-sm font-medium leading-6 text-[#9f2318]"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} strokeWidth={2} />
          <span>{submitError}</span>
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="mb-5 rounded-2xl border border-[#9fd6c8] bg-[#ecfdf6] p-4 text-sm font-semibold text-[#0f5f58]"
        >
          {successMessage}
        </div>
      ) : null}

      {isLogin ? (
        <form onSubmit={loginForm.handleSubmit(handleLogin)} className="grid gap-5" noValidate>
          <TextField<LoginFormValues>
            label="Email address"
            name={"email" satisfies LoginFieldName}
            register={loginForm.register}
            error={loginForm.formState.errors.email}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            icon="email"
          />
          <TextField<LoginFormValues>
            label="Password"
            name={"password" satisfies LoginFieldName}
            register={loginForm.register}
            error={loginForm.formState.errors.password}
            autoComplete="current-password"
            placeholder="Enter your password"
            icon="password"
            isPassword
            passwordVisible={passwordVisible}
            onTogglePassword={() => setPasswordVisible((value) => !value)}
          />
          <SubmitButton label={submitLabel} loading={isSubmitting} />
        </form>
      ) : (
        <form onSubmit={registerForm.handleSubmit(handleRegister)} className="grid gap-5" noValidate>
          <TextField<RegisterFormValues>
            label="Full name"
            name={"name" satisfies RegisterFieldName}
            register={registerForm.register}
            error={registerForm.formState.errors.name}
            autoComplete="name"
            placeholder="Your name"
            icon="name"
          />
          <TextField<RegisterFormValues>
            label="Email address"
            name={"email" satisfies RegisterFieldName}
            register={registerForm.register}
            error={registerForm.formState.errors.email}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            icon="email"
          />
          <TextField<RegisterFormValues>
            label="Password"
            name={"password" satisfies RegisterFieldName}
            register={registerForm.register}
            error={registerForm.formState.errors.password}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            icon="password"
            isPassword
            passwordVisible={passwordVisible}
            onTogglePassword={() => setPasswordVisible((value) => !value)}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField<RegisterFormValues>
              label="Phone"
              name={"phone" satisfies RegisterFieldName}
              register={registerForm.register}
              error={registerForm.formState.errors.phone}
              autoComplete="tel"
              placeholder="Optional"
              icon="phone"
            />
            <TextField<RegisterFormValues>
              label="Location"
              name={"location" satisfies RegisterFieldName}
              register={registerForm.register}
              error={registerForm.formState.errors.location}
              autoComplete="address-level2"
              placeholder="Optional"
              icon="location"
            />
          </div>
          <SubmitButton label={submitLabel} loading={isSubmitting} />
        </form>
      )}

      <div className="mt-7 border-t border-[#d7e8e4] pt-5 text-center text-sm text-[#55736f]">
        <Link
          href={alternateHref}
          className="font-semibold text-[#0f5f58] transition-colors duration-200 hover:text-[#083f3b] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/18"
        >
          {alternateLabel}
        </Link>
      </div>
    </div>
  );
}

function SubmitButton({ label, loading }: { label: string; loading: boolean }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="mt-1 inline-flex h-13 cursor-pointer items-center justify-center gap-3 rounded-2xl bg-[#0f766e] px-5 text-[15px] font-semibold text-white shadow-[0_18px_42px_rgba(15,118,110,0.25)] transition duration-200 hover:bg-[#0b5f59] focus:outline-none focus:ring-4 focus:ring-[#0f766e]/24 active:translate-y-px disabled:cursor-not-allowed disabled:bg-[#8bbdb6] disabled:shadow-none"
    >
      {loading ? (
        <LoaderCircle aria-hidden="true" className="animate-spin" size={18} strokeWidth={2} />
      ) : null}
      <span>{loading ? "Please wait" : label}</span>
      {!loading ? <ArrowRight aria-hidden="true" size={18} strokeWidth={2} /> : null}
    </button>
  );
}
