import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/brand/brand-mark";

/**
 * Desktop branding panel shown on the left of the auth split-screen.
 * Uses the smiling-fox sticker logo and royal-plum -> royal-purple gradient
 * with coral-rose and warm butter-gold highlights.
 */
export async function AuthBrandPanel() {
  const t = await getTranslations("auth.brand");

  return (
    <aside
      className="relative hidden overflow-hidden text-[#FEF7E4] md:flex md:flex-col md:gap-12 md:px-12 md:py-10"
      style={{
        background: "linear-gradient(155deg, #350343 0%, #6A0DB6 60%, #7E17CA 100%)",
      }}
    >
      {/* Decorative play triangles tinted with the fox's coral and butter-gold */}
      <svg
        aria-hidden
        role="presentation"
        focusable="false"
        className="pointer-events-none absolute -right-12 top-12 opacity-20"
        width="320"
        height="320"
        viewBox="0 0 100 100"
      >
        <path d="M30 20 L30 80 L75 50 Z" fill="#FD5765" />
      </svg>
      <svg
        aria-hidden
        role="presentation"
        focusable="false"
        className="pointer-events-none absolute -bottom-10 left-6 opacity-15"
        width="200"
        height="200"
        viewBox="0 0 100 100"
      >
        <path d="M30 20 L30 80 L75 50 Z" fill="#FDE395" />
      </svg>

      <div className="relative flex items-center">
        <BrandLogo height={96} />
      </div>

      <div className="relative mt-auto">
        <h1
          className="font-display font-extrabold leading-[1.05] text-[#FEF7E4]"
          style={{ fontSize: 44, letterSpacing: "-0.035em" }}
        >
          {t("headlinePart1")}
          <br />
          {t("headlinePart2")}
          <br />
          <span style={{ color: "#FDE395" }}>{t("headlinePart3")}</span>
        </h1>
        <p className="mt-5 max-w-xs text-sm leading-relaxed text-[#FEF7E4]/80">
          {t("description")}
        </p>

        <dl className="mt-7 flex gap-6 border-t border-[#FEF7E4]/20 pt-6">
          {(
            [
              ["12.4k", t("statsSeries")],
              ["860k", t("statsEpisodes")],
              ["3.2k", t("statsUsers")],
            ] as const
          ).map(([value, label]) => (
            <div key={label}>
              <dt
                className="font-display font-extrabold text-[#FEF7E4]"
                style={{ fontSize: 22, letterSpacing: "-0.02em" }}
              >
                {value}
              </dt>
              <dd className="mt-0.5 text-[11px] text-[#FEF7E4]/70">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </aside>
  );
}
