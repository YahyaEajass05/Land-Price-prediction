import Image from "next/image";
import Link from "next/link";
import { BarChart3, MapPinned, ShieldCheck } from "lucide-react";

type AuthShellProps = {
  children: React.ReactNode;
  mode: "login" | "register";
};

const trustItems = [
  {
    title: "Model-backed estimates",
    body: "Run property inputs through the trained land-price model.",
    icon: BarChart3,
  },
  {
    title: "Location-aware records",
    body: "Keep village, access, infrastructure, and land profile data together.",
    icon: MapPinned,
  },
  {
    title: "Protected workspace",
    body: "JWT sessions and role-based admin access guard the platform.",
    icon: ShieldCheck,
  },
];

export function AuthShell({ children, mode }: AuthShellProps) {
  const switchHref = mode === "login" ? "/register" : "/login";
  const switchText = mode === "login" ? "Create account" : "Sign in";

  return (
    <main className="min-h-[100dvh] bg-[#eef8f5] text-[#102a27]">
      <div className="grid min-h-[100dvh] lg:grid-cols-[1.03fr_0.97fr]">
        <section className="relative hidden overflow-hidden bg-[#0f3b36] text-white lg:block">
          <Image
            src="https://picsum.photos/seed/kurunegala-land-valuation/1400/1600"
            alt="Aerial view of cultivated land and access roads"
            fill
            priority
            sizes="50vw"
            className="object-cover opacity-65"
          />
          <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(7,47,43,0.94),rgba(7,47,43,0.42)_52%,rgba(3,105,161,0.5))]" />

          <div className="relative flex min-h-[100dvh] flex-col justify-between p-10 xl:p-14">
            <Link href="/login" className="inline-flex w-fit items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-[#0f766e] shadow-[0_18px_50px_rgba(0,0,0,0.22)]">
                <MapPinned aria-hidden="true" size={22} strokeWidth={1.8} />
              </span>
              <span className="text-lg font-semibold tracking-[-0.01em]">Land Price Prediction</span>
            </Link>

            <div className="max-w-xl">
              <p className="mb-5 w-fit rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white/88 backdrop-blur-md">
                Secure valuation workspace
              </p>
              <h1 className="max-w-[11ch] text-5xl font-semibold leading-[0.98] tracking-[-0.04em] xl:text-6xl">
                Price land decisions with more context.
              </h1>
              <p className="mt-6 max-w-md text-base leading-7 text-white/78">
                Sign in to manage predictions, review history, and keep property signals organized.
              </p>
            </div>

            <div className="grid gap-3">
              {trustItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="grid grid-cols-[44px_1fr] gap-4 rounded-2xl border border-white/12 bg-white/10 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md"
                  >
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/14">
                      <Icon aria-hidden="true" size={20} strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="font-semibold">{item.title}</p>
                      <p className="mt-1 text-sm leading-6 text-white/72">{item.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="flex min-h-[100dvh] flex-col px-5 py-5 sm:px-8 lg:px-10">
          <header className="flex h-16 items-center justify-between">
            <Link href="/login" className="inline-flex items-center gap-3 lg:hidden">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#0f766e] text-white">
                <MapPinned aria-hidden="true" size={20} strokeWidth={1.8} />
              </span>
              <span className="font-semibold tracking-[-0.01em]">Land Price Prediction</span>
            </Link>
            <div className="ml-auto flex items-center gap-3 text-sm text-[#486662]">
              <span className="hidden sm:inline">
                {mode === "login" ? "New here?" : "Already registered?"}
              </span>
              <Link
                href={switchHref}
                className="rounded-full border border-[#b8d4cf] bg-white px-4 py-2 font-semibold text-[#0f5f58] transition-colors duration-200 hover:border-[#0f766e] hover:text-[#0a4f49] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/20"
              >
                {switchText}
              </Link>
            </div>
          </header>

          <div className="flex flex-1 items-center justify-center py-10">
            <div className="w-full max-w-[460px]">{children}</div>
          </div>
        </section>
      </div>
    </main>
  );
}
