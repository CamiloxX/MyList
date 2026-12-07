"use client";

import { ArrowLeftIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Navigates back to wherever the user came from (Discover, Search, Library),
 * falling back to `fallbackHref` when opened directly in a fresh tab.
 */
export function PreviewBackButton({
  label,
  fallbackHref = "/discover",
}: {
  label: string;
  fallbackHref?: string;
}) {
  const router = useRouter();

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  };

  return (
    <button
      type="button"
      aria-label={label}
      onClick={handleBack}
      className={cn(
        buttonVariants({ variant: "secondary", size: "icon-sm" }),
        "bg-background/50 backdrop-blur",
      )}
    >
      <ArrowLeftIcon className="size-4" aria-hidden />
    </button>
  );
}
