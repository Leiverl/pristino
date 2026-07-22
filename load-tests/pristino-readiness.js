import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    readiness_reads: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 5 },
        { duration: '60s', target: 15 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  },
};

const apiUrl = __ENV.OPS_API_URL;
const workerUrl = __ENV.OPS_WORKER_URL;
const dashboardUrl = __ENV.OPS_DASHBOARD_URL;

export default function () {
  const targets = [
    ['api', `${apiUrl}/health/ready`],
    ['worker', `${workerUrl}/health`],
    ['dashboard', `${dashboardUrl}/`],
  ];
  for (const [name, url] of targets) {
    const response = http.get(url, { tags: { service: name } });
    check(response, { [`${name} responds successfully`]: (result) => result.status === 200 });
  }
  sleep(1);
}
