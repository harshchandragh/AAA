import Resolver from '@forge/resolver';
import { fetchBoards, fetchActiveSprint, fetchCompletedSprints, fetchSprintIssues } from '../connectors/JiraConnector.js';
import { normaliseSprint, normaliseTaskList, normaliseSprintList } from '../connectors/DataNormalizer.js';
import { analyseSprintFull } from '../analytics/AnalyticsEngine.js';
import { predict } from '../ml/MLPredictor.js';
import { loadSprintHistory, getModelHealth, onSprintCompleted } from '../ml/training/ModelTrainer.js';

const resolver = new Resolver();

async function getBoard(boardId) {
  if (boardId) return { id: boardId };
  const boards = await fetchBoards();
  if (!boards.length) throw new Error('No Scrum boards found.');
  return boards[0];
}

resolver.define('getSprintInsights', async ({ payload }) => {
  const { boardId: bid, context = 'sprint_board' } = payload ?? {};
  try {
    const board = await getBoard(bid);
    const rawActive = await fetchActiveSprint(board.id);

    if (!rawActive) {
      return { insights: null, analytics: null, predictions: null, noSprint: true };
    }

    const activeSprint = normaliseSprint(rawActive, board.id);
    const activeTasks = normaliseTaskList(await fetchSprintIssues(rawActive.id), activeSprint.id);

    const rawCompleted = await fetchCompletedSprints(board.id, 5);
    const completedSprintData = await Promise.all(
      normaliseSprintList(rawCompleted, board.id).map(async (sprint, i) => ({
        sprint,
        tasks: normaliseTaskList(await fetchSprintIssues(rawCompleted[i].id), sprint.id),
      }))
    );

    const analytics = analyseSprintFull({ activeTasks, activeSprint, completedSprintData });
    const sprintHistory = await loadSprintHistory();
    const predictions = await predict({ analytics, activeTasks, sprintHistory });

    return {
      noSprint: false,
      analytics: {
        sprint: { id: analytics.sprint.id, name: analytics.sprint.name },
        velocity: analytics.velocity,
        commitment: analytics.commitment,
        risk: analytics.risk,
        blockedIssues: analytics.blockedIssues.map((b) => ({ taskId: b.task.task_id, title: b.task.title, daysBlocked: b.daysBlocked, currentStatus: b.currentStatus })),
        completionStats: analytics.completionStats,
        unestimatedCount: analytics.unestimated.length,
        generatedAt: analytics.generatedAt.toISOString(),
      },
      predictions: {
        riskPrediction: predictions.riskPrediction,
        velocityForecast: predictions.velocityForecast,
        monteCarlo: predictions.monteCarlo,
        modelHealth: predictions.modelHealth,
        fallbackUsed: predictions.fallbackUsed,
        generatedAt: predictions.generatedAt,
      },
    };
  } catch (err) {
    console.error('[AI Sprint Advisor]', err);
    return { error: err.message, noSprint: false, analytics: null, predictions: null };
  }
});

resolver.define('getModelHealth', async () => getModelHealth());

resolver.define('onSprintCompleted', async ({ payload }) => {
  try {
    const board = await getBoard(payload?.boardId);
    const rawCompleted = await fetchCompletedSprints(board.id, 6);
    if (!rawCompleted.length) return { success: false, error: 'No completed sprints' };
    const sprint = normaliseSprint(rawCompleted[0], board.id);
    const tasks = normaliseTaskList(await fetchSprintIssues(rawCompleted[0].id), sprint.id);
    const prior = await Promise.all(rawCompleted.slice(1).map(async (s) => ({ sprint: normaliseSprint(s, board.id), tasks: normaliseTaskList(await fetchSprintIssues(s.id), String(s.id)) })));
    const analytics = analyseSprintFull({ activeTasks: tasks, activeSprint: sprint, completedSprintData: prior });
    const result = await onSprintCompleted(analytics);
    return { success: true, ...result };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

resolver.define('getBoards', async () => {
  try { return { boards: await fetchBoards() }; }
  catch (err) { return { boards: [], error: err.message }; }
});

export const handler = resolver.getDefinitions();
