const dayMs = 86_400_000;

function civilDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('Invalid civil date');
  const instant = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(instant) || new Date(instant).toISOString().slice(0, 10) !== value) {
    throw new TypeError('Invalid civil date');
  }
  return instant;
}

// Civil dates for a chosen source calendar. The caller supplies today in that calendar.
export function securityPeriod(preset, today, custom = {}) {
  const current = civilDate(today);
  const day = new Date(current);
  const month = current - (day.getUTCDate() - 1) * dayMs;
  let from;
  let to = current;
  switch (preset) {
    case 'last_7': from = current - 7 * dayMs; break;
    case 'last_30': from = current - 30 * dayMs; break;
    case 'last_90': from = current - 90 * dayMs; break;
    case 'month_to_date': from = month; break;
    case 'last_complete_month':
      from = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 1, 1);
      to = month;
      break;
    case 'custom':
      from = civilDate(custom.from);
      to = civilDate(custom.toExclusive);
      if (to <= from || to > current || to - from > 1095 * dayMs) throw new TypeError('Invalid security period');
      break;
    default: throw new TypeError('Unknown security period');
  }
  return { from: new Date(from).toISOString().slice(0, 10), toExclusive: new Date(to).toISOString().slice(0, 10),
    status: from === to ? 'no_complete_days' : 'ready' };
}

export const securityIndicators = Object.freeze({
  edge_requests: Object.freeze({ source: 'cloudflare', report: 'requests', metric: 'requests', unit: 'requests',
    evidence: 'edge_volume', trafficClass: 'unclassified', securitySignal: 'unassessed', temporalRule: 'disjoint_complete' }),
  edge_policy_events: Object.freeze({ source: 'cloudflare', report: 'security', metric: 'returnedEvents', unit: 'returned_events',
    evidence: 'provider_policy_action', trafficClass: 'unclassified', securitySignal: 'policy_action',
    temporalRule: 'provider_window' }),
  clarity_detected_bot_sessions: Object.freeze({ source: 'clarity', report: 'overview', metric: 'botSessions', unit: 'sessions',
    evidence: 'provider_bot_detection', trafficClass: 'automated', securitySignal: 'unassessed',
    temporalRule: 'provider_window' }),
  ga4_sessions: Object.freeze({ source: 'ga4', report: 'daily', metric: 'sessions', unit: 'sessions',
    evidence: 'instrumented_sessions', trafficClass: 'unclassified', securitySignal: 'unassessed',
    temporalRule: 'disjoint_complete' }),
});
