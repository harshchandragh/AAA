export const RISK_LEVELS = { LOW: 'LOW', MEDIUM: 'MEDIUM', HIGH: 'HIGH' };

const BLOCKED_THRESHOLD_DAYS = 3;
const RISK_THRESHOLDS = { HIGH: 1.25, MEDIUM: 1.1 };

function daysBetween(a, b) { return Math.abs((b - a) / (1000 * 60 * 60 * 24)); }
function sum(arr) { return arr.reduce((a, b) => a + b, 0); }
function average(arr) { return arr.length ? sum(arr) / arr.length : 0; }

export function calculateSprintVelocity(tasks, sprint) {
  return sum(tasks.filter((t) => {
    if (t.status !== 'done' || !t.completed_date) return false;
    if (sprint.startDate && t.completed_date < sprint.startDate) return false;
    if (sprint.endDate && t.completed_date > sprint.endDate) return false;
    return true;
  }).map((t) => t.story_points));
}

export function calculateAverageVelocity(sprintDataList) {
  if (!sprintDataList.length) return { averageVelocity: 0, perSprintVelocities: [], sprintCount: 0 };
  const perSprintVelocities = sprintDataList.map(({ sprint, tasks }) => calculateSprintVelocity(tasks, sprint));
  return { averageVelocity: Math.round(average(perSprintVelocities)), perSprintVelocities, sprintCount: sprintDataList.length };
}

export function calculateSprintCommitment(tasks) { return sum(tasks.map((t) => t.story_points)); }
export function calculateCompletedPoints(tasks) { return sum(tasks.filter((t) => t.status === 'done').map((t) => t.story_points)); }

export function detectSprintRisk(commitment, velocity) {
  if (velocity === 0) return { level: RISK_LEVELS.MEDIUM, ratio: null, surplus: commitment };
  const ratio = commitment / velocity;
  const surplus = Math.max(0, Math.round(commitment - velocity));
  const level = ratio >= RISK_THRESHOLDS.HIGH ? RISK_LEVELS.HIGH : ratio >= RISK_THRESHOLDS.MEDIUM ? RISK_LEVELS.MEDIUM : RISK_LEVELS.LOW;
  return { level, ratio: Math.round(ratio * 100) / 100, surplus };
}

export function detectBlockedIssues(tasks, now = new Date()) {
  return tasks
    .filter((t) => t.status !== 'done')
    .map((task) => {
      const last = task.transitions[task.transitions.length - 1];
      const lastMovedAt = last?.timestamp ?? task.created_date;
      if (!lastMovedAt) return null;
      const daysBlocked = daysBetween(lastMovedAt, now);
      if (daysBlocked < BLOCKED_THRESHOLD_DAYS) return null;
      return { task, daysBlocked: Math.floor(daysBlocked), currentStatus: task.status };
    })
    .filter(Boolean)
    .sort((a, b) => b.daysBlocked - a.daysBlocked);
}

export function analyseVelocityTrend(velocities) {
  if (velocities.length < 2) return { trend: 'stable', changePercent: 0 };
  const half = Math.ceil(velocities.length / 2);
  const first = average(velocities.slice(0, half));
  const second = average(velocities.slice(half));
  const changePercent = first > 0 ? Math.round(((second - first) / first) * 100) : 0;
  return { trend: changePercent >= 10 ? 'up' : changePercent <= -10 ? 'down' : 'stable', changePercent };
}

export function analyseCompletionRate(tasks) {
  const done = tasks.filter((t) => t.status === 'done').length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
  const todo = tasks.filter((t) => t.status === 'todo').length;
  const total = tasks.length;
  return { completionRate: total > 0 ? Math.round((done / total) * 100) : 0, done, inProgress, todo, total };
}

export function detectUnestimatedIssues(tasks) { return tasks.filter((t) => t.story_points === 0); }

export function analyseSprintFull({ activeTasks, activeSprint, completedSprintData, now = new Date() }) {
  const { averageVelocity, perSprintVelocities, sprintCount } = calculateAverageVelocity(completedSprintData);
  const commitment = calculateSprintCommitment(activeTasks);
  const completedPoints = calculateCompletedPoints(activeTasks);
  const risk = detectSprintRisk(commitment, averageVelocity);
  const blockedIssues = detectBlockedIssues(activeTasks, now);
  const velocityTrend = analyseVelocityTrend(perSprintVelocities);
  const completionStats = analyseCompletionRate(activeTasks);
  const unestimated = detectUnestimatedIssues(activeTasks);
  return {
    sprint: activeSprint, velocity: { average: averageVelocity, perSprint: perSprintVelocities, sprintCount, trend: velocityTrend },
    commitment: { total: commitment, completedPoints, remainingPoints: commitment - completedPoints },
    risk, blockedIssues, completionStats, unestimated, generatedAt: now,
  };
}
