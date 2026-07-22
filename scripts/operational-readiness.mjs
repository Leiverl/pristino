const checks = [
  ['API', process.env.OPS_API_URL, '/health/ready', 'healthy'],
  ['WORKER', process.env.OPS_WORKER_URL, '/health', 'healthy'],
  ['DASHBOARD', process.env.OPS_DASHBOARD_URL, '/', undefined],
];

const missing = checks.filter(([, url]) => !url).map(([name]) => `OPS_${name}_URL`);
if (missing.length) {
  console.error(`Missing operational URLs: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  const timeout = AbortSignal.timeout(10_000);
  const results = await Promise.all(
    checks.map(async ([name, baseUrl, path, expectedStatus]) => {
      const url = new URL(path, baseUrl).toString();
      const response = await fetch(url, { signal: timeout, redirect: 'error' });
      if (!response.ok) throw new Error(`${name} returned HTTP ${response.status}`);
      if (expectedStatus) {
        const body = await response.json();
        if (body?.status !== expectedStatus) {
          throw new Error(`${name} returned unexpected status ${String(body?.status)}`);
        }
      }
      return { name, url, status: response.status };
    }),
  );
  for (const result of results) console.log(`${result.name} OK ${result.status} ${result.url}`);
}
