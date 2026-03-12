function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
function recencyWeights(n, d = 0.75) { return Array.from({ length: n }, (_, i) => Math.pow(d, n - 1 - i)); }
function wMean(vals, w) { const ws = w.reduce((a, b) => a + b, 0); return vals.reduce((s, v, i) => s + v * w[i], 0) / ws; }

export class VelocityForecaster {
  constructor({ decayFactor = 0.75 } = {}) { this.decayFactor = decayFactor; this.historicalVelocities = []; this.isTrained = false; this.trainedOn = null; }

  train(velocities) {
    if (velocities.length < 2) throw new Error('Need at least 2 sprints');
    this.historicalVelocities = [...velocities]; this.isTrained = true; this.trainedOn = new Date().toISOString();
    return { sampleCount: velocities.length };
  }

  predict() {
    if (!this.isTrained) throw new Error('Not trained');
    const v = this.historicalVelocities; const n = v.length;
    const w = recencyWeights(n, this.decayFactor);
    const xs = Array.from({ length: n }, (_, i) => i);
    const xm = wMean(xs, w); const ym = wMean(v, w);
    const ws = w.reduce((a, b) => a + b, 0);
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) { sxy += w[i] * (i - xm) * (v[i] - ym); sxx += w[i] * Math.pow(i - xm, 2); }
    const slope = sxx > 0 ? sxy / sxx : 0;
    const intercept = ym - slope * xm;
    const trendPred = intercept + slope * n;
    const wavg = wMean(v, w);
    const rw = Math.min(0.7, n / 15);
    const point = Math.max(1, Math.round(trendPred * rw + wavg * (1 - rw)));
    const residuals = v.map((vi, i) => vi - (intercept + slope * i));
    const rv = residuals.reduce((s, r, i) => s + w[i] * r * r, 0) / ws;
    const margin = Math.ceil((n < 5 ? 2.5 : n < 10 ? 2.0 : 1.645) * Math.sqrt(rv));
    const trendPct = ym > 0 ? Math.round((slope / ym) * 100) : 0;
    return { pointEstimate: point, lowerBound: Math.max(1, point - margin), upperBound: point + margin, confidenceLevel: '90%', trend: trendPct >= 8 ? 'improving' : trendPct <= -8 ? 'declining' : 'stable', trendPercent: trendPct, sampleCount: n };
  }

  serialise() { return { historicalVelocities: this.historicalVelocities, isTrained: this.isTrained, trainedOn: this.trainedOn, config: { decayFactor: this.decayFactor } }; }
  static deserialise(d) { const f = new VelocityForecaster(d.config ?? {}); f.historicalVelocities = d.historicalVelocities ?? []; f.isTrained = d.isTrained ?? false; f.trainedOn = d.trainedOn ?? null; return f; }
}
