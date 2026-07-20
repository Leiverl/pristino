import { resolvePublicReportBaseUrl } from './public-report-url';

describe('resolvePublicReportBaseUrl', () => {
  it('selects the production HTTPS URL from a legacy comma-separated value', () => {
    expect(
      resolvePublicReportBaseUrl(
        'http://localhost:3000/public/report,https://pristino-dashboard.vercel.app/public/report/',
        'production',
      ),
    ).toBe('https://pristino-dashboard.vercel.app/public/report');
  });

  it('rejects a localhost-only production URL', () => {
    expect(() =>
      resolvePublicReportBaseUrl(
        'http://localhost:3000/public/report',
        'production',
      ),
    ).toThrow('PUBLIC_REPORT_BASE_URL');
  });

  it('keeps the local development URL', () => {
    expect(
      resolvePublicReportBaseUrl(
        'http://localhost:3000/public/report/',
        'development',
      ),
    ).toBe('http://localhost:3000/public/report');
  });
});
