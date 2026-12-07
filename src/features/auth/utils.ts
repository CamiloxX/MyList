/**
 * Detects Next.js deployment-skew and chunk-load errors thrown when a cached
 * client tab/PWA invokes a Server Action hash or lazy chunk that no longer
 * exists on the latest deployment.
 */
const STALE_DEPLOYMENT_PATTERN =
  /Server Action|was not found on the server|Failed to find Server Action|x-nextjs-action-not-found|ChunkLoadError|Loading chunk [\w-]+ failed/i;

export function isStaleDeploymentError(error: unknown): boolean {
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  return STALE_DEPLOYMENT_PATTERN.test(text);
}
