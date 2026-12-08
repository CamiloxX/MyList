"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";

const QUERY_PARAM = "q";

export function SearchInput({
  defaultValue = "",
  placeholder,
}: {
  defaultValue?: string;
  placeholder?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations("search");
  const [, startTransition] = useTransition();

  const [value, setValue] = useState(defaultValue);
  const debounced = useDebouncedValue(value, 300);

  // Track the last query value this component pushed to the URL so external
  // navigations (HeaderSearch, CommandPalette, browser Back/Forward) sync into
  // the input without triggering a stale router.replace back to the old query.
  const lastPushedRef = useRef(defaultValue.trim());
  const searchParamsRef = useRef(searchParams);

  useEffect(() => {
    searchParamsRef.current = searchParams;
  }, [searchParams]);

  useEffect(() => {
    const incoming = defaultValue.trim();
    if (incoming !== lastPushedRef.current) {
      lastPushedRef.current = incoming;
      setValue(defaultValue);
    }
  }, [defaultValue]);

  useEffect(() => {
    const next = debounced.trim();
    if (next === lastPushedRef.current) return;

    lastPushedRef.current = next;
    const params = new URLSearchParams(searchParamsRef.current.toString());
    if (next) {
      params.set(QUERY_PARAM, next);
    } else {
      params.delete(QUERY_PARAM);
    }
    const queryString = params.toString();
    startTransition(() => {
      router.replace(queryString ? `${pathname}?${queryString}` : pathname);
    });
  }, [debounced, pathname, router]);

  const inputPlaceholder = placeholder ?? t("placeholder");

  return (
    <Input
      type="search"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      placeholder={inputPlaceholder}
      aria-label={inputPlaceholder}
      autoFocus
      className="h-11"
    />
  );
}
