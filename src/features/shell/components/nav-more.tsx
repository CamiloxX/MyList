"use client";

import {
  CalendarClockIcon,
  ChevronDownIcon,
  ListIcon,
  ListOrderedIcon,
  LogOutIcon,
  NewspaperIcon,
  SettingsIcon,
  TrophyIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { signOut } from "@/features/auth/actions";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/schedule", labelKey: "schedule", Icon: CalendarClockIcon },
  { href: "/watch-order", labelKey: "watchOrder", Icon: ListOrderedIcon },
  { href: "/lists", labelKey: "lists", Icon: ListIcon },
  { href: "/badges", labelKey: "badges", Icon: TrophyIcon },
  { href: "/changelog", labelKey: "changelog", Icon: NewspaperIcon },
  { href: "/settings", labelKey: "settings", Icon: SettingsIcon },
] as const;

const ROW =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted";

/**
 * Desktop overflow menu. Keeps the header light by tucking the secondary
 * destinations and sign-out behind a single "Más" popover.
 */
export function NavMore() {
  const t = useTranslations();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: close overflow popover when route changes
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1")}>
        {t("nav.more")}
        <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-1.5">
        <div className="flex flex-col">
          {ITEMS.map(({ href, labelKey, Icon }) => {
            const isActive = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={isActive ? "page" : undefined}
                className={cn(ROW, isActive && "bg-primary/10 text-primary")}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )}
                  aria-hidden
                />
                {t(`nav.${labelKey}`)}
              </Link>
            );
          })}
          <div className="my-1 h-px bg-border" />
          <form action={signOut}>
            <button type="submit" onClick={() => setOpen(false)} className={cn(ROW, "text-left")}>
              <LogOutIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {t("app.signOut")}
            </button>
          </form>
        </div>
      </PopoverContent>
    </Popover>
  );
}
