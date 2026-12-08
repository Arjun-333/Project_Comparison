export async function downloadExcelReport(): Promise<void> {
  const res = await fetch('/api/export/excel');
  if (!res.ok) {
    throw new Error(`Excel export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `LegalEval_31_Metrics_Comparison_${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const PCT_ENCODED_METRICS = new Set([
  'recall_at_10', 'recall_at_5', 'precision_at_5', 'meteor',
  'rouge_l_f1', 'rouge_1_f1', 'rouge_2_f1', 'bleu_4', 'bleu_score',
  'bertscore_f1', 'faithfulness_judge', 'reg_alignment',
  'terminology_precision', 'bias_score', 'factual_deviation',
  'gt_coverage', 'precedent_match',
]);

export function normalizeMetricValue(
  systemName: string,
  metricCode: string,
  unit: string,
  raw: number
): number {
  if ((systemName === 'AILQA' || systemName === 'LexRAG') && PCT_ENCODED_METRICS.has(metricCode) && unit === '0-1') {
    return raw / 100.0;
  }
  if ((unit === '0-1' || unit === 'score') && raw > 1.0) {
    return raw / 100.0;
  }
  return raw;
}

export function formatMetricDisplay(raw: number | null, norm: number | null, unit: string): string {
  if (raw === null || norm === null) return '—';
  if (unit === 'percent') return `${raw.toFixed(2)}%`;
  if (unit === 'seconds') return `${raw.toFixed(4)}s`;
  if (unit === 'qps') return `${raw.toFixed(4)} qps`;
  if (unit === 'tokens/s') return `${raw.toFixed(2)} tok/s`;
  if (unit === 'GB') return `${raw.toFixed(3)} GB`;
  if (unit === '0-1' || unit === 'score') {
    if (raw > 1.0) return `${norm.toFixed(4)} (${raw.toFixed(2)}%)`;
    return norm.toFixed(4);
  }
  if (unit === 'count') return raw.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return raw.toFixed(4);
}

export interface SystemBest {
  system: string;
  runId: string;
  modelName: string;
  raw: number;
  norm: number;
}

export interface MetricComparisonRow {
  metric: any;
  lexved: SystemBest | null;
  lexrag: SystemBest | null;
  ailqa: SystemBest | null;
  leader: string | null;
  runnerUp: SystemBest | null;
  isLexVedOnly: boolean;
  isUnmeasuredZeroWin: boolean;
  marginText: string;
}

export function computeSystemComparisons(
  runs: any[],
  metricDefs: any[],
  excludeUnmeasuredZero = true
): MetricComparisonRow[] {
  return metricDefs
    .map((m) => {
      const bestBySystem: Record<string, SystemBest> = {};
      const isDirectional = m.direction === 'higher' || m.direction === 'lower';

      for (const r of runs) {
        const val = r.metrics?.[m.metric_id];
        if (val === undefined || val === null) continue;

        if (
          excludeUnmeasuredZero &&
          val === 0 &&
          (m.metric_id === 'cpu_usage' || m.metric_id === 'tokens_per_sec')
        ) {
          continue;
        }

        const norm = normalizeMetricValue(r.system_name, m.metric_id, m.unit, val);
        const current = bestBySystem[r.system_name];
        const isBetter =
          !current ||
          (m.direction === 'lower' ? norm < current.norm : norm > current.norm);

        if (isBetter) {
          bestBySystem[r.system_name] = {
            system: r.system_name,
            runId: r.run_id,
            modelName: r.model_name || r.run_id,
            raw: val,
            norm,
          };
        }
      }

      const candidates = Object.values(bestBySystem);
      if (candidates.length === 0) return null;

      let winner: SystemBest | null = null;
      let runnerUp: SystemBest | null = null;

      if (isDirectional) {
        candidates.sort((a, b) =>
          m.direction === 'higher' ? b.norm - a.norm : a.norm - b.norm
        );
        winner = candidates[0] || null;
        runnerUp = candidates[1] || null;
      }

      const isLexVedOnly = isDirectional && candidates.length === 1 && winner?.system === 'LexVed';
      const isUnmeasuredZeroWin =
        !excludeUnmeasuredZero &&
        winner?.system === 'LexVed' &&
        winner.raw === 0 &&
        m.metric_id === 'cpu_usage';

      let marginText = '—';
      if (winner && runnerUp) {
        const diff = Math.abs(winner.norm - runnerUp.norm);
        if (m.unit === 'percent') {
          marginText = `${m.direction === 'higher' ? '+' : '-'}${diff.toFixed(2)}%`;
        } else if (m.unit === 'seconds') {
          marginText = `-${diff.toFixed(4)}s`;
        } else if (m.unit === 'tokens/s') {
          marginText = `+${diff.toFixed(2)} tok/s`;
        } else if (m.unit === '0-1' || m.unit === 'score') {
          marginText = `${m.direction === 'higher' ? '+' : '-'}${diff.toFixed(4)}`;
        } else {
          marginText = `${diff.toFixed(4)}`;
        }
      } else if (isLexVedOnly) {
        marginText = 'LexVed-only metric';
      }

      return {
        metric: m,
        lexved: bestBySystem['LexVed'] || null,
        lexrag: bestBySystem['LexRAG'] || null,
        ailqa: bestBySystem['AILQA'] || null,
        leader: winner?.system || null,
        runnerUp,
        isLexVedOnly,
        isUnmeasuredZeroWin,
        marginText,
      };
    })
    .filter((row): row is MetricComparisonRow => row !== null);
}
