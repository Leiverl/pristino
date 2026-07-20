const PRODUCTION_REPORT_BASE_URL =
  'https://pristino-dashboard.vercel.app/public/report';
const DEVELOPMENT_REPORT_BASE_URL = 'http://localhost:3000/public/report';

export function resolvePublicReportBaseUrl(
  configuredValue: string | undefined,
  environment = process.env.NODE_ENV,
) {
  const source =
    configuredValue?.trim() ||
    (environment === 'production'
      ? PRODUCTION_REPORT_BASE_URL
      : DEVELOPMENT_REPORT_BASE_URL);
  const candidates = source
    .split(',')
    .map(parsePublicReportBaseUrl)
    .filter((value): value is URL => value !== null);

  const selected =
    environment === 'production'
      ? candidates.find(
          (url) => url.protocol === 'https:' && !isLoopback(url.hostname),
        )
      : candidates[0];

  if (!selected) {
    throw new Error(
      'PUBLIC_REPORT_BASE_URL must be one valid HTTPS non-local URL in production.',
    );
  }

  return `${selected.origin}${selected.pathname.replace(/\/+$/, '')}`;
}

function parsePublicReportBaseUrl(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function isLoopback(hostname: string) {
  return (
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  );
}
