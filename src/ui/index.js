import ForgeUI, {
  render,
  ProjectPage,
  Fragment,
  Text,
  SectionMessage,
  Strong,
  Em,
  Tag,
  Table,
  Row,
  Cell,
  Head,
  useState,
  useEffect,
  invoke,
  Button,
} from '@forge/react';

// ── Helpers ──────────────────────────────────────────────────────────────────

function riskEmoji(level) {
  return level === 'HIGH' ? '🔴' : level === 'MEDIUM' ? '🟡' : '🟢';
}

function trendEmoji(trend) {
  return trend === 'improving' || trend === 'up' ? '📈' : trend === 'declining' || trend === 'down' ? '📉' : '➡';
}

function pct(val) { return Math.round((val ?? 0) * 100) + '%'; }

// ── Main App ─────────────────────────────────────────────────────────────────

const App = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(async () => {
    try {
      const result = await invoke('getSprintInsights', { context: 'sprint_board' });
      setData(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = async () => {
    setLoading(true);
    try {
      const result = await invoke('getSprintInsights', { context: 'sprint_board' });
      setData(result);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      ForgeUI.createElement(Fragment, null,
        ForgeUI.createElement(SectionMessage, { title: '🤖 AI Sprint Advisor', appearance: 'information' },
          ForgeUI.createElement(Text, null, 'Analysing your sprint data with ML models…')
        )
      )
    );
  }

  if (error) {
    return (
      ForgeUI.createElement(Fragment, null,
        ForgeUI.createElement(SectionMessage, { title: '⚠ Analysis Error', appearance: 'warning' },
          ForgeUI.createElement(Text, null, error)
        )
      )
    );
  }

  if (!data || data.noSprint) {
    return (
      ForgeUI.createElement(Fragment, null,
        ForgeUI.createElement(SectionMessage, { title: '🤖 AI Sprint Advisor', appearance: 'information' },
          ForgeUI.createElement(Text, null, 'No active sprint found. Start a sprint in Jira to enable AI Sprint Advisor analysis.')
        )
      )
    );
  }

  const { analytics, predictions } = data;
  const { velocity, commitment, risk, blockedIssues, completionStats, unestimatedCount } = analytics;
  const { riskPrediction, velocityForecast, monteCarlo, modelHealth, fallbackUsed } = predictions ?? {};

  const riskEmoji_ = riskEmoji(risk.level);
  const modelTag = fallbackUsed ? '(rule-based)' : `(ML · ${modelHealth?.reliability ?? 'low'} confidence)`;

  return ForgeUI.createElement(Fragment, null,

    // ── Header ──────────────────────────────────────────────────────────────
    ForgeUI.createElement(SectionMessage, { title: `🤖 AI Sprint Advisor · ${analytics.sprint.name}`, appearance: 'information' },
      ForgeUI.createElement(Text, null,
        `Avg Velocity: ${velocity.average} pts  |  Committed: ${commitment.total} pts  |  Risk: ${riskEmoji_} ${risk.level}  |  Done: ${completionStats.completionRate}%`
      )
    ),

    // ── Model health ────────────────────────────────────────────────────────
    modelHealth && ForgeUI.createElement(Text, null,
      `🤖 ML Model: ${modelHealth.sprintCount} sprint(s) of training data · ${modelHealth.reliability === 'none' ? 'Warming up — complete 5 sprints to enable full ML' : modelHealth.reliability + ' confidence'}`
    ),

    // ── Risk Prediction ─────────────────────────────────────────────────────
    ForgeUI.createElement(SectionMessage, {
      title: `${riskEmoji_} Sprint Risk Prediction ${modelTag}`,
      appearance: risk.level === 'HIGH' ? 'error' : risk.level === 'MEDIUM' ? 'warning' : 'confirmation'
    },
      riskPrediction?.probabilities && ForgeUI.createElement(Text, null,
        `Probability: HIGH ${pct(riskPrediction.probabilities.HIGH)} · MEDIUM ${pct(riskPrediction.probabilities.MEDIUM)} · LOW ${pct(riskPrediction.probabilities.LOW)}`
      ),
      ForgeUI.createElement(Text, null,
        `Average velocity: ${velocity.average} pts · Committed: ${commitment.total} pts${risk.surplus > 0 ? ` · Over capacity by: +${risk.surplus} pts` : ''}`
      ),
      ForgeUI.createElement(Text, null,
        risk.level === 'HIGH'
          ? `⚡ Recommendation: Reduce sprint scope by ${risk.surplus}–${risk.surplus + 3} points. Focus on highest-priority items only.`
          : risk.level === 'MEDIUM'
          ? `⚡ Recommendation: Monitor closely. Move items to backlog if blockers arise.`
          : `✅ Sprint scope aligns well with team capacity. Good planning!`
      )
    ),

    // ── Velocity Forecast ───────────────────────────────────────────────────
    velocityForecast && ForgeUI.createElement(SectionMessage, {
      title: `${trendEmoji(velocityForecast.trend)} Next Sprint Velocity Forecast`,
      appearance: velocityForecast.trend === 'declining' ? 'warning' : 'information'
    },
      ForgeUI.createElement(Text, null,
        `Predicted: ${velocityForecast.pointEstimate} pts · 90% range: ${velocityForecast.lowerBound}–${velocityForecast.upperBound} pts`
      ),
      ForgeUI.createElement(Text, null,
        `Trend: ${velocityForecast.trend} (${velocityForecast.trendPercent > 0 ? '+' : ''}${velocityForecast.trendPercent}%) · Based on ${velocityForecast.sampleCount} sprints`
      ),
      ForgeUI.createElement(Text, null,
        velocityForecast.trend === 'declining'
          ? `⚡ Recommendation: Plan conservatively. Target ${velocityForecast.lowerBound}–${velocityForecast.pointEstimate} pts.`
          : `✅ Recommendation: Velocity stable. Target ${velocityForecast.lowerBound}–${velocityForecast.upperBound} pts.`
      )
    ),

    // ── Monte Carlo ─────────────────────────────────────────────────────────
    monteCarlo?.deliveryProbability !== null && monteCarlo?.deliveryProbability !== undefined &&
    ForgeUI.createElement(SectionMessage, {
      title: `🎲 Delivery Probability · Monte Carlo (10,000 runs)`,
      appearance: monteCarlo.spilloverRiskLevel === 'HIGH' ? 'error' : monteCarlo.spilloverRiskLevel === 'MEDIUM' ? 'warning' : 'confirmation'
    },
      ForgeUI.createElement(Text, null,
        `Chance of full delivery: ${monteCarlo.deliveryProbability}%  |  Spillover risk: ${monteCarlo.spilloverRisk}% (${monteCarlo.spilloverRiskLevel})`
      ),
      ForgeUI.createElement(Text, null,
        `Expected output: 😟 ${monteCarlo.expectedRange.pessimistic} pts · 📍 ${monteCarlo.expectedRange.median} pts · 🚀 ${monteCarlo.expectedRange.optimistic} pts`
      ),
      monteCarlo.avgShortfall > 0 && ForgeUI.createElement(Text, null,
        `Average shortfall if sprint fails: ${monteCarlo.avgShortfall} pts`
      ),
      ForgeUI.createElement(Text, null,
        monteCarlo.spilloverRiskLevel === 'HIGH'
          ? `⚡ Only ${monteCarlo.deliveryProbability}% chance of full delivery. Consider cutting ${(monteCarlo.avgShortfall ?? 0) + 2}+ points now.`
          : monteCarlo.spilloverRiskLevel === 'MEDIUM'
          ? `⚡ ${monteCarlo.spilloverRisk}% spillover risk. Unblock stalled issues and defer lower-priority items.`
          : `✅ Strong delivery outlook. Protect scope and avoid adding late work.`
      )
    ),

    // ── Blocked Issues ──────────────────────────────────────────────────────
    blockedIssues?.length > 0 && ForgeUI.createElement(SectionMessage, {
      title: `🚧 ${blockedIssues.length} Blocked Issue(s) Detected`,
      appearance: blockedIssues.length >= 3 ? 'error' : 'warning'
    },
      ForgeUI.createElement(Table, null,
        ForgeUI.createElement(Head, null,
          ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, ForgeUI.createElement(Strong, null, 'Issue'))),
          ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, ForgeUI.createElement(Strong, null, 'Status'))),
          ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, ForgeUI.createElement(Strong, null, 'Days Blocked')))
        ),
        ...blockedIssues.slice(0, 5).map(b =>
          ForgeUI.createElement(Row, null,
            ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, `${b.taskId}: ${(b.title || '').slice(0, 40)}`)),
            ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, b.currentStatus)),
            ForgeUI.createElement(Cell, null, ForgeUI.createElement(Text, null, `${b.daysBlocked}d ${b.daysBlocked >= 5 ? '🔴' : '🟡'}`))
          )
        )
      ),
      ForgeUI.createElement(Text, null, '⚡ Recommendation: Schedule a quick unblocking session today.')
    ),

    // ── Velocity Trend (rule-based) ─────────────────────────────────────────
    velocity.trend && velocity.trend.trend !== 'stable' &&
    ForgeUI.createElement(SectionMessage, {
      title: `${trendEmoji(velocity.trend.trend)} Velocity ${velocity.trend.trend === 'up' ? 'Trending Up' : 'Declining'}`,
      appearance: velocity.trend.trend === 'up' ? 'confirmation' : 'warning'
    },
      ForgeUI.createElement(Text, null,
        `Velocity changed ${velocity.trend.changePercent > 0 ? '+' : ''}${velocity.trend.changePercent}% over last ${velocity.sprintCount} sprints.`
      ),
      ForgeUI.createElement(Text, null,
        velocity.trend.trend === 'up'
          ? '✅ Great momentum! Consider gradually increasing capacity targets.'
          : '⚡ Investigate causes: blockers, unplanned work, or team changes.'
      )
    ),

    // ── Unestimated ─────────────────────────────────────────────────────────
    unestimatedCount > 0 &&
    ForgeUI.createElement(SectionMessage, { title: `📋 ${unestimatedCount} Unestimated Issue(s)`, appearance: 'warning' },
      ForgeUI.createElement(Text, null,
        `${Math.round((unestimatedCount / completionStats.total) * 100)}% of sprint issues have no story point estimate. This makes velocity tracking unreliable.`
      ),
      ForgeUI.createElement(Text, null, '⚡ Recommendation: Estimate all issues before sprint start.')
    ),

    // ── Model warming up ────────────────────────────────────────────────────
    modelHealth?.sprintCount < 5 &&
    ForgeUI.createElement(SectionMessage, { title: `🤖 ML Model Training: ${modelHealth.sprintCount}/5 Sprints`, appearance: 'information' },
      ForgeUI.createElement(Text, null,
        `Complete ${5 - modelHealth.sprintCount} more sprint(s) to unlock full ML predictions including velocity forecasting, delivery probability, and risk classification.`
      )
    ),

    // ── Refresh ─────────────────────────────────────────────────────────────
    ForgeUI.createElement(Button, { text: '↻ Refresh Analysis', onClick: refresh }),
    ForgeUI.createElement(Text, null, `Last updated: ${analytics.generatedAt ? new Date(analytics.generatedAt).toLocaleTimeString() : 'just now'}`)
  );
};

export const handler = render(
  ForgeUI.createElement(ProjectPage, null,
    ForgeUI.createElement(App, null)
  )
);
