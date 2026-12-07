"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { ErrorState } from "@/components/error-state";
import { isStaleDeploymentError } from "@/features/auth/utils";

/** Boundary for the login/register pages. */
export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    console.error(error);
  }, [error]);

  const handleReset = () => {
    if (isStaleDeploymentError(error)) {
      window.location.reload();
      return;
    }
    reset();
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-6">
      <ErrorState reset={handleReset} />
    </div>
  );
}
