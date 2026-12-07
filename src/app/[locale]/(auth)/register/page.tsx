import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/brand/brand-mark";
import { AuthBrandPanel } from "@/features/auth/components/auth-brand-panel";
import { AuthMobileBlobs } from "@/features/auth/components/auth-mobile-blobs";
import { RegisterForm } from "@/features/auth/components/register-form";
import { Link } from "@/i18n/navigation";
import { loadingDemoDelay } from "@/lib/loading-demo";

export default async function RegisterPage() {
  await loadingDemoDelay();
  const t = await getTranslations();

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#FDFBF7] md:grid md:grid-cols-[1fr_1.1fr]">
      <AuthMobileBlobs />
      <AuthBrandPanel />

      <div className="relative flex min-h-screen flex-col px-7 pb-8 pt-10 md:items-center md:justify-center md:px-14 md:pt-10">
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
          {/* Mobile-only brand block */}
          <div className="mb-8 flex flex-col items-center gap-3.5 text-center md:hidden">
            <BrandLogo height={112} className="drop-shadow-[0_4px_12px_rgba(36,6,48,0.14)]" />
            <h1
              className="font-display font-extrabold leading-[1.05] text-[#240630]"
              style={{ fontSize: 38, letterSpacing: "-0.04em" }}
            >
              {t("auth.register.title")}
              <span style={{ color: "#FD5765" }}>.</span>
            </h1>
            <p className="text-sm text-[#6E547B]">{t("auth.register.subtitle")}</p>
          </div>

          {/* Desktop heading */}
          <div className="hidden flex-col gap-2 md:flex">
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#FD5765]">
              {t("auth.register.title")}
            </p>
            <h1
              className="font-display font-extrabold leading-[1.05] text-[#240630]"
              style={{ fontSize: 34, letterSpacing: "-0.035em" }}
            >
              {t("auth.register.subtitle")}
            </h1>
            <p className="text-[13.5px] text-[#6E547B]">
              {t("auth.register.haveAccountPrompt")}{" "}
              <Link href="/login" className="font-semibold text-[#6A0DB6] hover:underline">
                {t("auth.register.loginLink")}
              </Link>
            </p>
          </div>

          <div className="mt-7">
            <RegisterForm />
          </div>

          {/* Mobile-only footer */}
          <div className="mt-auto pt-7 text-center md:hidden">
            <span className="text-[13px] text-[#6E547B]">
              {t("auth.register.haveAccountPrompt")}{" "}
            </span>
            <Link
              href="/login"
              className="text-[13px] font-semibold text-[#6A0DB6] hover:underline"
            >
              {t("auth.register.loginLink")}
            </Link>
          </div>

          {/* Desktop terms */}
          <p className="mt-7 hidden text-center text-[11px] leading-relaxed text-[#6E547B] md:block">
            {t("auth.login.termsPrefix")}{" "}
            <Link href="/register" className="text-[#6A0DB6] hover:underline">
              {t("auth.login.termsLink")}
            </Link>{" "}
            {t("auth.login.termsAnd")}{" "}
            <Link href="/register" className="text-[#6A0DB6] hover:underline">
              {t("auth.login.privacyLink")}
            </Link>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
