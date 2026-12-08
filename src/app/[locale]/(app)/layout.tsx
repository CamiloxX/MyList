import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/brand/brand-mark";
import { InstallPwaButton } from "@/components/install-pwa-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { BadgeCelebrationProvider } from "@/features/badges/components/badge-celebration-provider";
import { ChatLauncher } from "@/features/chat";
import { ReviewCelebrationProvider } from "@/features/library/components/review-celebration-provider";
import { AccountMenu } from "@/features/library-v2/components/account-menu";
import { Sidebar } from "@/features/library-v2/components/sidebar";
import { BottomNav } from "@/features/shell/components/bottom-nav";
import { DailyVisitTracker } from "@/features/shell/components/daily-visit-tracker";
import { HeaderSearch } from "@/features/shell/components/header-search";
import { NavMore } from "@/features/shell/components/nav-more";
import { Link, redirect } from "@/i18n/navigation";
import { isMobileUserAgent } from "@/lib/device";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

// Private app pages must never be indexed: they sit behind auth and show a
// user's own data. This robots metadata is inherited by every page under the
// (app) layout (library, search, stats, settings, admin, watch-order, …).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect({ href: "/login", locale });
  }

  const [{ data: profile }, t, requestHeaders] = await Promise.all([
    user
      ? supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    getTranslations(),
    headers(),
  ]);
  const isAdmin = profile?.is_admin ?? false;

  // Device-based shell: desktops get the new sidebar "v2" experience; phones
  // keep the existing top-header + bottom-nav design exactly as it was. We
  // branch on the User-Agent (the device), not the viewport, because the
  // requirement is "v2 only on desktop, leave mobile untouched".
  const isMobile = isMobileUserAgent(requestHeaders.get("user-agent"));

  if (!isMobile) {
    const displayName = (user?.user_metadata?.display_name as string | undefined) ?? "";
    return (
      <BadgeCelebrationProvider>
        <ReviewCelebrationProvider>
          <div className="flex min-h-dvh bg-background">
            <Sidebar responsive={false} className="hidden md:flex" />
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Mobile-viewport top bar (< md) when visiting with a desktop User-Agent (e.g. integrated browser or resized window). */}
              <header className="sticky top-0 z-20 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
                <div className="mx-auto grid w-full max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-1.5">
                  <div aria-hidden />
                  <Link
                    href="/library"
                    className="flex shrink-0 items-center justify-self-center"
                    aria-label={t("app.title")}
                  >
                    <BrandLogo height={58} className="drop-shadow-[0_2px_6px_rgba(36,6,48,0.16)]" />
                  </Link>
                  <div className="flex items-center justify-end gap-1">
                    <ThemeToggle />
                    <InstallPwaButton />
                  </div>
                </div>
              </header>
              {/* Global account header — present on every desktop page. Account
                  settings, admin (admins only) and sign-out live in this menu, so
                  they are no longer duplicated in the sidebar. */}
              <header className="hidden items-center justify-end gap-2 border-b bg-background/80 px-6 py-2.5 backdrop-blur md:flex">
                <ThemeToggle />
                <AccountMenu userName={displayName} isAdmin={isAdmin} />
              </header>
              {/* Content gutter so pages don't stick to the sidebar. The library
                  page breaks out of this padding (it ships its own full-width
                  Topbar) via a `-mx-4 -my-6 md:-m-6` wrapper — keep in sync if this changes. */}
              <main className="min-w-0 flex-1 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-6 md:pb-6">
                {children}
              </main>
            </div>
            <BottomNav isAdmin={isAdmin} />
            {user ? <ChatLauncher viewerId={user.id} viewerIsAdmin={isAdmin} /> : null}
            <DailyVisitTracker />
          </div>
        </ReviewCelebrationProvider>
      </BadgeCelebrationProvider>
    );
  }

  // Header nav links (desktop only). "Buscar" is replaced by the HeaderSearch
  // bar in the middle of the header, so it's no longer in this list.
  // Primary destinations stay inline; secondary ones + sign-out live in the
  // NavMore popover to keep the header from getting crowded.
  const navLinks = [
    { href: "/library" as const, label: t("nav.library") },
    { href: "/discover" as const, label: t("nav.discover") },
    { href: "/month" as const, label: t("nav.month") },
    { href: "/stats" as const, label: t("nav.stats") },
    ...(isAdmin ? [{ href: "/admin" as const, label: t("nav.admin") }] : []),
  ];

  return (
    <BadgeCelebrationProvider>
      <ReviewCelebrationProvider>
        <div className="flex min-h-dvh flex-col">
          <header className="sticky top-0 z-20 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
            <div className="mx-auto grid w-full max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-1.5 md:flex">
              <div className="md:hidden" aria-hidden />
              <Link
                href="/library"
                className="flex shrink-0 items-center justify-self-center"
                aria-label={t("app.title")}
              >
                <BrandLogo height={58} className="drop-shadow-[0_2px_6px_rgba(36,6,48,0.16)]" />
              </Link>
              <div className="hidden flex-1 justify-center md:flex">
                <HeaderSearch />
              </div>
              <div className="flex items-center justify-end gap-1">
                <ThemeToggle />
                <InstallPwaButton />
                <nav aria-label={t("nav.primary")} className="hidden items-center gap-1 md:flex">
                  {navLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
                    >
                      {link.label}
                    </Link>
                  ))}
                  <NavMore />
                </nav>
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6">
            {children}
          </main>
          <BottomNav isAdmin={isAdmin} />
          {user ? <ChatLauncher viewerId={user.id} viewerIsAdmin={isAdmin} /> : null}
          <DailyVisitTracker />
        </div>
      </ReviewCelebrationProvider>
    </BadgeCelebrationProvider>
  );
}
