"use client";

import { PlusIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { usePathname, useRouter } from "@/i18n/navigation";
import { WatchEntryForm } from "./watch-entry-form";

/**
 * Mounts the WatchEntryForm inside a bottom-sheet drawer behind a single
 * "+ Registrar visualización" button. On mobile the form was bolted to the
 * bottom of the detail page and forced a long scroll — this gives it a
 * dedicated surface only when the user actually wants to log something.
 */
export function WatchEntryTrigger({
  mediaItemId,
  mediaTitle,
  defaultOpen = false,
}: {
  mediaItemId: string;
  mediaTitle?: string;
  defaultOpen?: boolean;
}) {
  const t = useTranslations("library.watchEntry");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hasLogParam = defaultOpen || searchParams.get("log") === "true";
  const consumedLogRef = useRef(hasLogParam);
  const [open, setOpen] = useState(hasLogParam);
  const [, startUrlTransition] = useTransition();

  useEffect(() => {
    if (hasLogParam && !consumedLogRef.current) {
      consumedLogRef.current = true;
      setOpen(true);
    } else if (!hasLogParam) {
      consumedLogRef.current = false;
    }
  }, [hasLogParam]);

  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) {
      consumedLogRef.current = true;
      const params = new URLSearchParams(searchParams.toString());
      if (params.has("log")) {
        params.delete("log");
        const nextQuery = params.toString();
        startUrlTransition(() => {
          router.replace(`${pathname}${nextQuery ? `?${nextQuery}` : ""}`, { scroll: false });
        });
      }
    }
  };

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger render={<Button type="button" size="lg" className="w-full gap-2 sm:w-auto" />}>
        <PlusIcon className="size-4" aria-hidden />
        {t("addCta")}
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{t("title")}</DrawerTitle>
        </DrawerHeader>
        <div className="overflow-y-auto pb-2">
          <WatchEntryForm
            mediaItemId={mediaItemId}
            mediaTitle={mediaTitle}
            onSuccess={() => handleOpenChange(false)}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
