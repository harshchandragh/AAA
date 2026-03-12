function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
function stdDev(arr) { if (arr.length < 2) return 0; const m = mean(arr); return Math.sqrt(arr.reduce((s, v) => s + Math.pow(v - m, 2), 0) / arr.length); }
function randNormal(mu, sigma) { let u; do { u = Math.random(); } while (u === 0); return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
function pct(sorted, p) { const i = (p / 100) * (sorted.length - 1); const lo = Math.floor(i); return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo); }

export class MonteCarloSimulator {
  constructor({ simulations = 10000 } = {}) { this.simulations = simulations; }

  simulate({ commitment, historicalVelocities, blockedPoints = 0, daysRemaining = 14, sprintLengthDays = 14, completedSoFar = 0 }) {
    if (!historicalVelocities.length) return { deliveryProbability: null, spilloverRisk: null, spilloverRiskLevel: 'UNKNOWN', expectedRange: { pessimistic: null, median: null, optimistic: null }, avgShortfall: null, commitment, completedSoFar, simulationCount: 0, blockedImpact: 0, dataQuality: 'insufficient' };
    const mu = mean(historicalVelocities);
    let sigma = stdDev(historicalVelocities);
    if (historicalVelocities.length < 5) sigma = Math.max(sigma, mu * 0.20);
    const timeFactor = sprintLengthDays > 0 ? daysRemaining / sprintLengthDays : 1;
    const blockedImpact = Math.min(blockedPoints / Math.max(commitment, 1), 0.5);
    const outcomes = [];
    for (let i = 0; i < this.simulations; i++) {
      const sv = Math.max(0, randNormal(mu, sigma));
      outcomes.push(completedSoFar + sv * timeFactor * (1 - blockedImpact * 0.6));
    }
    outcomes.sort((a, b) => a - b);
    const success = outcomes.filter((o) => o >= commitment).length;
    const dp = Math.round((success / this.simulations) * 100);
    const sr = 100 - dp;
    const failed = outcomes.filter((o) => o < commitment);
    return {
      deliveryProbability: dp, spilloverRisk: sr,
      spilloverRiskLevel: sr >= 60 ? 'HIGH' : sr >= 30 ? 'MEDIUM' : 'LOW',
      expectedRange: { pessimistic: Math.round(pct(outcomes, 10)), median: Math.round(pct(outcomes, 50)), optimistic: Math.round(pct(outcomes, 90)) },
      avgShortfall: failed.length ? Math.round(mean(failed.map((o) => commitment - o))) : 0,
      commitment, completedSoFar, simulationCount: this.simulations,
      blockedImpact: Math.round(blockedImpact * 100),
      dataQuality: historicalVelocities.length >= 8 ? 'good' : 'limited',
    };
  }
}
