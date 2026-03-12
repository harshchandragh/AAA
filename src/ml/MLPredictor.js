import { extractFeatures } from './features/FeatureExtractor.js';
import { MonteCarloSimulator } from './simulation/MonteCarlo.js';
import { loadModels, getModelHealth } from './training/ModelTrainer.js';

const monte = new MonteCarloSimulator({ simulations: 10000 });

function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

function ruleBasedRisk(analytics) {
  const { level } = analytics.risk;
  const pm = { LOW: { LOW: 0.75, MEDIUM: 0.20, HIGH: 0.05 }, MEDIUM: { LOW: 0.15, MEDIUM: 0.65, HIGH: 0.20 }, HIGH: { LOW: 0.05, MEDIUM: 0.20, HIGH: 0.75 } };
  return { predictedClass: level, probabilities: pm[level] ?? pm.MEDIUM, confidence: 0.5, modelReliability: 'rule_based' };
}

export async function predict({ analytics, activeTasks, sprintHistory = [] }) {
  const modelHealth = await getModelHealth();
  const { riskModel, velocityForecaster } = await loadModels();
  const recentVelocities = sprintHistory.map((s) => s.completedPoints).filter((v) => v > 0);

  const now = new Date();
  const sprint = analytics.sprint;
  const startDate = sprint.startDate ? new Date(sprint.startDate) : null;
  const endDate = sprint.endDate ? new Date(sprint.endDate) : null;
  const sprintLengthDays = startDate && endDate ? Math.round((endDate - startDate) / (1000 * 60 * 60 * 24)) : 14;
  const daysRemaining = endDate ? Math.max(0, Math.round((endDate - now) / (1000 * 60 * 60 * 24))) : 7;

  let riskPrediction, fallbackUsed = false;
  if (riskModel?.isTrained && recentVelocities.length >= 3) {
    try {
      const completionRates = sprintHistory.map((s) => s.committed > 0 ? (s.completedPoints / s.committed) * 100 : 100);
      const features = extractFeatures({ commitment: analytics.commitment.total, averageVelocity: analytics.velocity.average, recentVelocities, blockedCount: analytics.blockedIssues.length, totalIssues: analytics.completionStats.total, unestimatedCount: analytics.unestimated?.length ?? 0, sprintLengthDays, historicalCompletionRates: completionRates });
      riskPrediction = riskModel.predict(features);
    } catch { riskPrediction = ruleBasedRisk(analytics); fallbackUsed = true; }
  } else { riskPrediction = ruleBasedRisk(analytics); fallbackUsed = true; }

  let velocityForecast = null;
  if (velocityForecaster?.isTrained) {
    try { velocityForecast = velocityForecaster.predict(); } catch { /* skip */ }
  } else if (recentVelocities.length >= 2) {
    const avg = analytics.velocity.average;
    velocityForecast = { pointEstimate: avg, lowerBound: Math.max(1, Math.round(avg * 0.8)), upperBound: Math.round(avg * 1.2), trend: analytics.velocity.trend?.trend ?? 'stable', trendPercent: analytics.velocity.trend?.changePercent ?? 0, sampleCount: recentVelocities.length };
    fallbackUsed = true;
  }

  const blockedPoints = analytics.blockedIssues.reduce((s, b) => s + (b.task?.story_points ?? 0), 0);
  const monteCarlo = monte.simulate({ commitment: analytics.commitment.total, historicalVelocities: recentVelocities, blockedPoints, daysRemaining, sprintLengthDays, completedSoFar: analytics.commitment.completedPoints });

  return { riskPrediction, velocityForecast, monteCarlo, modelHealth, fallbackUsed, generatedAt: new Date().toISOString() };
}
