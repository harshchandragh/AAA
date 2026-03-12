function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
function stdDev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + Math.pow(v - m, 2), 0) / arr.length);
}
function clamp(v, min = 0, max = 1) { return Math.max(min, Math.min(max, v)); }

function velocitySlope(velocities) {
  const n = velocities.length;
  if (n < 2) return 0;
  const xMean = (n - 1) / 2;
  const yMean = mean(velocities);
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (i - xMean) * (velocities[i] - yMean); den += Math.pow(i - xMean, 2); }
  const slope = den === 0 ? 0 : num / den;
  return clamp(yMean > 0 ? slope / yMean + 0.5 : 0.5);
}

export function extractFeatures({ commitment, averageVelocity, recentVelocities = [], blockedCount = 0, totalIssues = 1, unestimatedCount = 0, sprintLengthDays = 14, historicalCompletionRates = [] }) {
  const commitmentRatio = averageVelocity > 0 ? clamp(commitment / (averageVelocity * 2)) : 0.5;
  const velocityTrend = velocitySlope(recentVelocities);
  const blockedRatio = clamp(blockedCount / Math.max(totalIssues, 1));
  const unestimatedRatio = clamp(unestimatedCount / Math.max(totalIssues, 1));
  const completionVariance = historicalCompletionRates.length > 1 ? clamp(stdDev(historicalCompletionRates) / 100) : 0.5;
  const sprintLengthNorm = clamp((sprintLengthDays - 7) / 14);
  const rollingAvg = mean(recentVelocities);
  const lastVelocity = recentVelocities[recentVelocities.length - 1] ?? rollingAvg;
  const velocityDrop = rollingAvg > 0 ? clamp(1 - (lastVelocity / rollingAvg)) : 0;
  return [commitmentRatio, velocityTrend, blockedRatio, unestimatedRatio, completionVariance, sprintLengthNorm, velocityDrop];
}

export const FEATURE_COUNT = 7;
export const RISK_LABEL = { LOW: 0, MEDIUM: 1, HIGH: 2 };
export const LABEL_TO_RISK = ['LOW', 'MEDIUM', 'HIGH'];

export function deriveRiskLabel({ committed, completed, velocity }) {
  const completionRate = committed > 0 ? completed / committed : 1;
  const overcommitRatio = velocity > 0 ? committed / velocity : 1;
  if (completionRate < 0.70 || overcommitRatio > 1.30) return RISK_LABEL.HIGH;
  if (completionRate < 0.85 || overcommitRatio > 1.10) return RISK_LABEL.MEDIUM;
  return RISK_LABEL.LOW;
}

export function buildTrainingData(sprintHistory) {
  if (sprintHistory.length < 3) return { X: [], y: [], weights: [] };
  const X = [], y = [], weights = [];
  const n = sprintHistory.length;
  for (let i = 3; i < n; i++) {
    const current = sprintHistory[i];
    const prior = sprintHistory.slice(Math.max(0, i - 5), i);
    const recentVelocities = prior.map((s) => s.completedPoints);
    const avgVel = mean(recentVelocities);
    const completionRates = prior.map((s) => s.committed > 0 ? (s.completedPoints / s.committed) * 100 : 100);
    X.push(extractFeatures({ commitment: current.committed, averageVelocity: avgVel, recentVelocities, blockedCount: current.blockedCount ?? 0, totalIssues: current.totalIssues ?? 1, unestimatedCount: current.unestimatedCount ?? 0, sprintLengthDays: current.sprintLengthDays ?? 14, historicalCompletionRates: completionRates }));
    y.push(deriveRiskLabel({ committed: current.committed, completed: current.completedPoints, velocity: avgVel }));
    weights.push(Math.pow(1.5, i / n));
  }
  return { X, y, weights };
}
