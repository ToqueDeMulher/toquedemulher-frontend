import { toast } from "sonner";
import { ApiError } from "@/shared/api/api-client";

/** Human message for any thrown value, preferring the API's own wording. */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) return error.message || fallback;
  return fallback;
}

/**
 * Admin notifications. Success is only announced by callers after the backend
 * confirmed the operation; errors keep their specific API message.
 */
export const notify = {
  success(message: string, description?: string) {
    toast.success(message, { description, duration: 4000 });
  },
  warning(message: string, description?: string) {
    toast.warning(message, { description, duration: 7000 });
  },
  info(message: string, description?: string) {
    toast.info(message, { description, duration: 5000 });
  },
  /** Shows the error and returns the message so it can also be rendered near the field. */
  error(error: unknown, fallback: string): string {
    const message = errorMessage(error, fallback);
    toast.error(message, { duration: 8000 });
    return message;
  },
};
