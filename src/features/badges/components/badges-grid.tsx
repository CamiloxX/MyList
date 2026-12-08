"use client";

import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BadgeWithStatus } from "../types";
import { BadgeCard } from "./badge-card";

type Filter = "all" | "earned" | "inProgress";

const FILTERS: ReadonlyArray<Filter> = ["all", "earned", "inProgress"];

export function BadgesGrid({ items }: { items: BadgeWithStatus[] }) {
  const t = useTranslations("badges");
  const uid = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const filtered = useMemo(() => {
    if (filter === "earned") return items.filter((b) => b.earnedAt != null);
    if (filter === "inProgress") return items.filter((b) => b.earnedAt == null);
    return items;
  }, [items, filter]);

  const panelId = `${uid}-tabpanel`;
  const tabId = (value: Filter) => `${uid}-tab-${value}`;

  const onTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % FILTERS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + FILTERS.length) % FILTERS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = FILTERS.length - 1;
    }
    if (nextIndex === null) return;
    const nextFilter = FILTERS[nextIndex];
    if (!nextFilter) return;
    e.preventDefault();
    setFilter(nextFilter);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={t("filters.aria")} className="flex flex-wrap gap-1.5">
        {FILTERS.map((value, index) => {
          const isSelected = filter === value;
          return (
            <Button
              key={value}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={tabId(value)}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              variant={isSelected ? "default" : "outline"}
              size="sm"
              onClick={() => setFilter(value)}
              onKeyDown={(e) => onTabKeyDown(e, index)}
              className={cn("text-xs")}
            >
              {t(`filters.${value}`)}
            </Button>
          );
        })}
      </div>

      <div id={panelId} role="tabpanel" aria-labelledby={tabId(filter)}>
        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card/50 p-6 text-center text-sm text-muted-foreground">
            {t("emptyFiltered")}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((badge) => (
              <BadgeCard key={badge.id} badge={badge} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
