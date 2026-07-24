const CLOCK_SAFETY_MARGIN_MS = 1_000;
const PRECISION_ROUND_TRIP_MS = 1;

export async function createEvidenceTimestamp(conductedAt: Date) {
  const earliestAllowed =
    conductedAt.getTime() + PRECISION_ROUND_TRIP_MS;
  const readyAt = earliestAllowed + CLOCK_SAFETY_MARGIN_MS;
  const delayMs = readyAt - Date.now();

  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return new Date(
    Math.max(Date.now() - CLOCK_SAFETY_MARGIN_MS, earliestAllowed),
  );
}
