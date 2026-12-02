import { useEffect, useState } from "react";

/**
 * Same-origin channel between the admin and the storefront rendered in an
 * iframe. The admin owns the data; the iframe only renders it. Nothing here
 * talks to the API, so previewing can never publish anything.
 */
export const PREVIEW_SOURCE_ADMIN = "tdm-admin-preview";
export const PREVIEW_SOURCE_FRAME = "tdm-preview-frame";

export type PreviewMessage<T> = { source: typeof PREVIEW_SOURCE_ADMIN; type: "data"; payload: T };
export type FrameMessage = { source: typeof PREVIEW_SOURCE_FRAME; type: "ready" };

const sameOrigin = (event: MessageEvent) => event.origin === window.location.origin;

/** Inside the iframe: announces readiness and keeps the latest payload sent by the admin. */
export function usePreviewPayload<T>(enabled = true): T | null {
  const [payload, setPayload] = useState<T | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const onMessage = (event: MessageEvent) => {
      if (!sameOrigin(event) || event.source !== window.parent) return;
      const data = event.data as PreviewMessage<T> | undefined;
      if (data?.source === PREVIEW_SOURCE_ADMIN && data.type === "data") setPayload(data.payload);
    };
    window.addEventListener("message", onMessage);
    if (window.parent !== window) {
      window.parent.postMessage({ source: PREVIEW_SOURCE_FRAME, type: "ready" } satisfies FrameMessage, window.location.origin);
    }
    return () => window.removeEventListener("message", onMessage);
  }, [enabled]);
  return payload;
}

/** In the admin: posts the payload whenever the frame is ready or the payload changes. */
export function usePreviewSender<T>(frame: HTMLIFrameElement | null, payload: T, enabled: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) { setReady(false); return; }
    const onMessage = (event: MessageEvent) => {
      if (!sameOrigin(event) || !frame || event.source !== frame.contentWindow) return;
      const data = event.data as FrameMessage | undefined;
      if (data?.source === PREVIEW_SOURCE_FRAME && data.type === "ready") setReady(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [frame, enabled]);
  useEffect(() => {
    if (!ready || !frame?.contentWindow) return;
    frame.contentWindow.postMessage({ source: PREVIEW_SOURCE_ADMIN, type: "data", payload } satisfies PreviewMessage<T>, window.location.origin);
  }, [ready, frame, payload]);
  return ready;
}
