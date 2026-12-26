declare global {
  interface Window {
    clarity?: (...args: unknown[]) => void
    posthog?: {
      init: (key: string, options: Record<string, unknown>) => void
      capture: (event: string, properties?: Record<string, unknown>) => void
    }
  }
}

export interface AnalyticsConfig {
  clarityId?: string | null
  posthogKey?: string | null
  posthogHost?: string | null
}

let clarityLoaded = false
let posthogLoaded = false

function loadClarity(projectId: string) {
  if (clarityLoaded || !projectId || typeof document === 'undefined') return
  clarityLoaded = true
  const w = window as unknown as Record<string, unknown>
  w.clarity =
    w.clarity ||
    function clarityQueue(...args: unknown[]) {
      const fn = w.clarity as { q?: unknown[][] }
      ;(fn.q = fn.q || []).push(args)
    }
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`
  document.head.appendChild(script)
}

function loadPostHog(apiKey: string, apiHost: string) {
  if (posthogLoaded || !apiKey || typeof document === 'undefined') return
  posthogLoaded = true
  const host = (apiHost || 'https://us.i.posthog.com').replace(/\/$/, '')
  const script = document.createElement('script')
  script.async = true
  script.src = `${host}/static/array.js`
  script.onload = () => {
    window.posthog?.init(apiKey, {
      api_host: host,
      person_profiles: 'identified_only',
      capture_pageview: true,
      capture_pageleave: true,
    })
  }
  document.head.appendChild(script)
}

export function initAnalytics(config: AnalyticsConfig) {
  const clarityId = config.clarityId || import.meta.env.VITE_CLARITY_ID || ''
  const posthogKey = config.posthogKey || import.meta.env.VITE_POSTHOG_KEY || ''
  const posthogHost =
    config.posthogHost || import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com'

  if (clarityId) loadClarity(clarityId)
  if (posthogKey) loadPostHog(posthogKey, posthogHost)
}

export function trackEvent(event: string, properties: Record<string, unknown> = {}) {
  try {
    window.posthog?.capture(event, properties)
    if (typeof window.clarity === 'function') {
      window.clarity('event', event)
    }
  } catch {
    // Analytics must never interrupt user flows.
  }
}
