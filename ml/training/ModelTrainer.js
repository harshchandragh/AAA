import { storage } from '@forge/api';
import { buildTrainingData } from '../features/FeatureExtractor.js';
import { LogisticRegressionClassifier } from '../models/LogisticRegression.js';
import { VelocityForecaster } from '../models/LinearRegression.js';

const KEYS = {
  RISK_MODEL: 'ml_risk_classifier',
  VELOCITY_MODEL: 'ml_velocity_forecaster',
  TRAINING_META: 'ml_training_meta',
  SPRINT_HISTORY: 'ml_sprint_history',
};

async function sget(key) { try { return await storage.get(key); } catch { return null; } }
async function sset(key, val) { try { await storage.set(key, val); } catch (e) { console.error('Storage set failed:', e); } }

function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

export function buildSprintRecord(analytics) {
  const { sprint, commitment, blockedIssues, completionStats, unestimated } = analytics;
  const sd = sprint.startDate ? new Date(sprint.startDate) : null;
  const ed = sprint.endDate ? new Date(sprint.endDate) : null;
  return {
    sprintId: sprint.id, sprintName: sprint.name,
    committed: commitment.total, completedPoints: commitment.completedPoints,
    blockedCount: blockedIssues.length, totalIssues: completionStats.total,
    unestimatedCount: unestimated?.length ?? 0,
    sprintLengthDays: sd && ed ? Math.round((ed - sd) / (1000 * 60 * 60 * 24)) : 14,
    recordedAt: new Date().toISOString(),
  };
}

export async function appendSprintHistory(record) {
  const existing = (await sget(KEYS.SPRINT_HISTORY)) ?? [];
  const updated = [...existing, record].slice(-30);
  await sset(KEYS.SPRINT_HISTORY, updated);
  return updated;
}

export async function loadSprintHistory() { return (await sget(KEYS.SPRINT_HISTORY)) ?? []; }

export async function trainModels(sprintHistory) {
  const warnings = [];
  const riskModel = new LogisticRegressionClassifier({ lambda: sprintHistory.length < 8 ? 0.05 : 0.01 });
  const { X, y, weights } = buildTrainingData(sprintHistory);

  if (X.length >= 2) { riskModel.train(X, y, weights); }
  else { warnings.push(`Need 5+ sprints for risk classifier (have ${sprintHistory.length})`); }

  const velocityForecaster = new VelocityForecaster();
  const velocities = sprintHistory.map((s) => s.completedPoints).filter((v) => v > 0);
  if (velocities.length >= 2) { velocityForecaster.train(velocities); }
  else { warnings.push('Need 2+ sprints for velocity forecast'); }

  const meta = { trainedAt: new Date().toISOString(), sprintCount: sprintHistory.length, trainingDataPoints: X.length, warnings };
  await sset(KEYS.RISK_MODEL, riskModel.serialise());
  await sset(KEYS.VELOCITY_MODEL, velocityForecaster.serialise());
  await sset(KEYS.TRAINING_META, meta);
  return { success: true, meta, warnings };
}

export async function loadModels() {
  const [rd, vd, meta] = await Promise.all([sget(KEYS.RISK_MODEL), sget(KEYS.VELOCITY_MODEL), sget(KEYS.TRAINING_META)]);
  return {
    riskModel: rd ? LogisticRegressionClassifier.deserialise(rd) : null,
    velocityForecaster: vd ? VelocityForecaster.deserialise(vd) : null,
    meta: meta ?? null,
  };
}

export async function getModelHealth() {
  const meta = await sget(KEYS.TRAINING_META);
  if (!meta) return { status: 'untrained', sprintCount: 0, reliability: 'none', message: 'Complete 5 sprints to enable ML predictions.' };
  const reliability = meta.sprintCount >= 10 ? 'high' : meta.sprintCount >= 5 ? 'medium' : 'low';
  return { status: 'trained', trainedAt: meta.trainedAt, sprintCount: meta.sprintCount, reliability, warnings: meta.warnings ?? [] };
}

export async function onSprintCompleted(analytics, allHistoricalTasks) {
  const record = buildSprintRecord(analytics);
  const updated = await appendSprintHistory(record);
  return trainModels(updated);
}
