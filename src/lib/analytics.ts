import posthog from "posthog-js";

const key = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const host = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com";

let enabled = false;
let identifiedId: string | null = null;

/**
 * PostHog is a no-op until VITE_POSTHOG_KEY is set, so local dev and tests run
 * without analytics. The admin shows resident data, so: people are identified
 * by their Supabase user id only (no email/name), session replay masks all
 * text and inputs, and exceptions are captured.
 */
export function initAnalytics() {
  if (enabled || !key) return;
  posthog.init(key, {
    api_host: host,
    person_profiles: "identified_only",
    // The app routes by location.hash, so pageviews are sent manually.
    capture_pageview: false,
    capture_pageleave: true,
    // Autocapture records clicks but never the clicked text or attributes:
    // buttons/cells can hold resident names and phones.
    autocapture: true,
    mask_all_text: true,
    mask_all_element_attributes: true,
    capture_exceptions: true,
    // Replay shows clicks and layout; all text and inputs are masked because
    // pages list residents (names, phones, units).
    disable_session_recording: false,
    session_recording: { maskAllInputs: true, maskTextSelector: "*" },
    loaded: (ph) => {
      if (import.meta.env.VITE_APP_ENV === "development") ph.debug(false);
    },
  });
  posthog.register({ app: "gates-admin", app_env: import.meta.env.VITE_APP_ENV ?? "unknown" });
  enabled = true;
  trackPageview();
}

export function trackPageview() {
  if (!enabled) return;
  // Hash can embed ids (#unit/<uuid>); send the route name only, not the ids.
  const route = window.location.hash.replace(/^#\/?/, "").split(/[/?]/)[0] || "home";
  posthog.capture("$pageview", { route, $current_url: `${window.location.origin}${window.location.pathname}#${route}` });
}

/** Link events to the signed-in user, or reset to anonymous on sign-out. */
export function syncAnalyticsUser(userId: string | null, properties?: Record<string, string | null | undefined>) {
  if (!enabled || userId === identifiedId) return;
  const previous = identifiedId;
  identifiedId = userId;
  if (userId) {
    const clean = Object.fromEntries(Object.entries(properties ?? {}).filter(([, v]) => v != null));
    posthog.identify(userId, clean);
  } else if (previous) {
    posthog.reset();
  }
}

export function captureEvent(event: string, properties?: Record<string, unknown>) {
  if (enabled) posthog.capture(event, properties);
}
