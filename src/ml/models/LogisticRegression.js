import { FEATURE_COUNT, RISK_LABEL, LABEL_TO_RISK } from '../features/FeatureExtractor.js';

const NUM_CLASSES = 3;

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const s = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / s);
}

function dot(a, b) { return a.reduce((s, v, i) => s + v * b[i], 0); }

export class LogisticRegressionClassifier {
  constructor({ learningRate = 0.05, lambda = 0.01, maxIterations = 2000 } = {}) {
    this.learningRate = learningRate; this.lambda = lambda; this.maxIterations = maxIterations;
    this.weights = null; this.biases = null; this.isTrained = false;
    this.trainedOn = null; this.sampleCount = 0;
  }

  _init() {
    const scale = Math.sqrt(2.0 / FEATURE_COUNT);
    this.weights = Array.from({ length: NUM_CLASSES }, () => Array.from({ length: FEATURE_COUNT }, () => (Math.random() - 0.5) * scale));
    this.biases = new Array(NUM_CLASSES).fill(0);
  }

  _forward(f) { return softmax(this.weights.map((w, k) => dot(w, f) + this.biases[k])); }

  train(X, y, weights) {
    if (!X.length) throw new Error('Empty dataset');
    this._init();
    this.sampleCount = X.length;
    const wSum = weights.reduce((a, b) => a + b, 0);
    const nw = weights.map((w) => w / wSum);
    for (let iter = 0; iter < this.maxIterations; iter++) {
      const dW = Array.from({ length: NUM_CLASSES }, () => new Array(FEATURE_COUNT).fill(0));
      const dB = new Array(NUM_CLASSES).fill(0);
      for (let i = 0; i < X.length; i++) {
        const probs = this._forward(X[i]);
        for (let k = 0; k < NUM_CLASSES; k++) {
          const err = (probs[k] - (y[i] === k ? 1 : 0)) * nw[i];
          for (let j = 0; j < FEATURE_COUNT; j++) dW[k][j] += err * X[i][j];
          dB[k] += err;
        }
      }
      for (let k = 0; k < NUM_CLASSES; k++) {
        for (let j = 0; j < FEATURE_COUNT; j++) this.weights[k][j] -= this.learningRate * (dW[k][j] + this.lambda * this.weights[k][j]);
        this.biases[k] -= this.learningRate * dB[k];
      }
    }
    this.isTrained = true; this.trainedOn = new Date().toISOString();
    return { sampleCount: X.length };
  }

  predict(features) {
    if (!this.isTrained) throw new Error('Not trained');
    const probs = this._forward(features);
    const max = Math.max(...probs);
    const idx = probs.indexOf(max);
    const sorted = [...probs].sort((a, b) => b - a);
    const confidence = Math.round((sorted[0] - sorted[1]) * 100) / 100;
    const reliability = this.sampleCount >= 10 ? 'high' : this.sampleCount >= 5 ? 'medium' : 'low';
    return {
      predictedClass: LABEL_TO_RISK[idx],
      probabilities: { LOW: Math.round(probs[0] * 100) / 100, MEDIUM: Math.round(probs[1] * 100) / 100, HIGH: Math.round(probs[2] * 100) / 100 },
      confidence, modelReliability: reliability,
    };
  }

  serialise() { return { weights: this.weights, biases: this.biases, isTrained: this.isTrained, trainedOn: this.trainedOn, sampleCount: this.sampleCount, config: { learningRate: this.learningRate, lambda: this.lambda } }; }
  static deserialise(d) { const m = new LogisticRegressionClassifier(d.config ?? {}); Object.assign(m, { weights: d.weights, biases: d.biases, isTrained: d.isTrained, trainedOn: d.trainedOn, sampleCount: d.sampleCount }); return m; }
}
