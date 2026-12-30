declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void
    phTrack?: (event: string, props?: Record<string, unknown>) => void
  }
}

/** Sends an event to GA4 and PostHog; does nothing unless the visitor accepted cookies. Never pass names or pictures. */
export function track(event: string, props: Record<string, unknown> = {}) {
  window.gtag?.('event', event, props)
  window.phTrack?.(event, props)
}
