import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ViewTransitions } from "next-view-transitions";
import { BackgroundParticles } from "@/components/background-particles";
import { MyListIntroSplash } from "@/components/motion/mylist-intro-splash";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { CommandPalette } from "@/features/shell/components/command-palette";
import { routing } from "@/i18n/routing";
import { siteUrl } from "@/lib/site-url";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display font used for the brand mark and auth-page headlines (Concept A
// of the Logo Exploration design). Loaded weights match the bold/extrabold
// usages in the design.
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["500", "700", "800"],
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app" });
  const title = t("title");
  const description = t("tagline");
  return {
    metadataBase: siteUrl(),
    title: { default: title, template: `%s · ${title}` },
    description,
    applicationName: title,
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title,
    },
    openGraph: {
      type: "website",
      siteName: title,
      title,
      description,
      locale: locale === "en" ? "en_US" : "es_ES",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fdfbf7" },
    { media: "(prefers-color-scheme: dark)", color: "#14061b" },
  ],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "app" });

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${bricolage.variable} h-full antialiased`}
    >
      <head>
        <link rel="preload" as="image" href="/logo-mylist-full.png" fetchPriority="high" />
        {/* Apply stored theme class and pre-paint splash skip flag before first paint
            to avoid FOUC or double splash flashes within the same session. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted inline init script with no user input
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('mylist-theme');if(t==='dark'||t==='light'){document.documentElement.classList.add(t);}if(sessionStorage.getItem('mylist:intro-shown')==='1'){document.documentElement.setAttribute('data-mylist-splash','skip');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <ViewTransitions>
          <NextIntlClientProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              <MyListIntroSplash
                logoSrc="/logo-mylist-full.png"
                logoAlt={t("splash.logoAlt")}
                tagline={t("splash.tagline")}
                ariaLabel={t("splash.ariaLabel")}
                skipLabel={t("splash.skip")}
                oncePerSession
                soundEnabled
              />
              <BackgroundParticles />
              {children}
              <CommandPalette />
              <Toaster />
              <ServiceWorkerRegister />
            </ThemeProvider>
          </NextIntlClientProvider>
        </ViewTransitions>
      </body>
    </html>
  );
}
