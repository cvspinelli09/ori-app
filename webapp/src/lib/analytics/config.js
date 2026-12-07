export function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname.endsWith('.localhost') ||
    hostname === '127.0.0.1' || hostname === '[::1]';
}

export function analyticsConfig(env = {}, location) {
  const hostname = location.hostname.toLowerCase();
  const hosts = (env.VITE_ANALYTICS_HOSTNAMES || '').toLowerCase().split(',').map((host) => host.trim());
  const enabled = env.PROD && env.VITE_ANALYTICS_ENABLED === 'true' &&
    location.protocol === 'https:' && !isLocalHost(hostname) && hosts.includes(hostname);
  const ga = /^G-[A-Z0-9]+$/.test(env.VITE_GA4_MEASUREMENT_ID || '') ? env.VITE_GA4_MEASUREMENT_ID : null;
  const clarity = /^[a-z0-9]+$/.test(env.VITE_CLARITY_PROJECT_ID || '') ? env.VITE_CLARITY_PROJECT_ID : null;
  return {
    ga: enabled ? ga : null,
    clarity: enabled ? clarity : null,
    showControls: Boolean((enabled && (ga || clarity)) ||
      (env.DEV && isLocalHost(hostname) && env.VITE_ANALYTICS_PREVIEW_UI === 'true')),
  };
}
