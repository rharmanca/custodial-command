/**
 * Shared error classification utility for consistent error messages across all pages.
 *
 * Handles: 429 rate limit, 5xx server errors, network failures, timeouts, client errors.
 * Extracts HTTP status from both ApiError.status and queryClient "429: ..." message patterns.
 */

export interface ErrorClassification {
  title: string;
  description: string;
  isRetryable: boolean;
}

/**
 * Extract HTTP status code from various error formats.
 * - ApiError objects with .status property
 * - Error messages starting with "NNN:" (from queryClient throwIfResNotOk)
 */
function getStatusCode(error: unknown): number | null {
  // Check .status property (ApiError from utils/api.ts)
  if (
    error &&
    typeof error === "object" &&
    "status" in error &&
    typeof (error as any).status === "number"
  ) {
    return (error as any).status;
  }
  // Check message prefix (queryClient.ts pattern: "429: Too Many Requests")
  if (error instanceof Error) {
    const match = error.message.match(/^(\d{3})[:\s]/);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

/**
 * Classify an error into a structured result with title, description, and retry hint.
 *
 * @param error   - The caught error (Error, ApiError, TypeError, or unknown)
 * @param context - Optional context string for fallback title (e.g. "loading scores")
 */
export function classifyError(
  error: unknown,
  context?: string,
): ErrorClassification {
  // 1. Timeout (AbortError)
  if (error instanceof Error && error.name === "AbortError") {
    return {
      title: "Request Timeout",
      description: "The request took too long. Please try again.",
      isRetryable: true,
    };
  }

  const status = getStatusCode(error);

  // 2. 429 Rate Limit
  if (
    status === 429 ||
    (error instanceof Error &&
      (error.message.startsWith("429") ||
        error.message.toLowerCase().includes("too many requests")))
  ) {
    return {
      title: "Server Busy",
      description:
        "The server is handling too many requests right now. Please wait a moment and try again.",
      isRetryable: true,
    };
  }

  // 3. 5xx Server Error
  if (
    (status !== null && status >= 500 && status <= 599) ||
    (error instanceof Error && /^5\d{2}[:\s]/.test(error.message))
  ) {
    return {
      title: "Server Error",
      description: "Something went wrong on the server. Please try again later.",
      isRetryable: true,
    };
  }

  // 4. Network failure (no connectivity)
  if (
    error instanceof TypeError &&
    (error.message.includes("Failed to fetch") ||
      error.message.includes("NetworkError") ||
      error.message.includes("fetch"))
  ) {
    return {
      title: "Connection Error",
      description:
        "Unable to reach the server. Please check your internet connection.",
      isRetryable: true,
    };
  }

  // 5. Other client errors (400-499)
  if (status !== null && status >= 400 && status <= 499) {
    const msg =
      error instanceof Error ? error.message.replace(/^\d{3}[:\s]+/, "") : "";
    return {
      title: "Request Error",
      description: msg || "The request could not be completed.",
      isRetryable: false,
    };
  }

  // 6. Default fallback
  return {
    title: context ? `Error — ${context}` : "Error",
    description:
      error instanceof Error
        ? error.message
        : "An unexpected error occurred. Please try again.",
    isRetryable: true,
  };
}
