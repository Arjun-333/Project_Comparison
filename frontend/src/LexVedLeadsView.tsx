import React, { useMemo, useState } from 'react';
import {
  Trophy, Award, ArrowUp, ArrowDown, Info, Filter,
  CheckCircle2, AlertTriangle, BarChart2, Download
} from 'lucide-react';
import {
  computeSystemComparisons,
  formatMetricDisplay,
  downloadExcelReport,
  SystemBest,
} from './metricUtils';

interface LexVedLeadsViewProps {
  runs: any[];
  metricDefs: any[];
  searchQuery?: string;
  onExplainMetric: (id: string) => void;
}

export function LexVedLeadsView({
  runs,
  metricDefs,
  searchQuery,
  onExplainMetric,
}: LexVedLeadsViewProps) {
  const [catFilter, setCatFilter] = useState<string>('all');
  const [onlyLexVedLeads, setOnlyLexVedLeads] = useState<boolean>(true);
  const [excludeUnmeasuredZero, setExcludeUnmeasuredZero] = useState<boolean>(true);

  const categories = ['all', 'Retrieval', 'Generation', 'Faithfulness', 'Legal', 'Performance', 'Resource'];

  const comparisons = useMemo(
    () =>
      computeSystemComparisons(runs, metricDefs, excludeUnmeasuredZero).filter(
        (row) => row.leader !== null
      ),
    [runs, metricDefs, excludeUnmeasuredZero]
  );

  const lexvedCrossSystemCount = comparisons.filter(
    (c) => c.leader === 'LexVed' && !c.isLexVedOnly
  ).length;
  const lexvedOnlyCount = comparisons.filter(
    (c) => c.leader === 'LexVed' && c.isLexVedOnly
  ).length;
  const lexragCount = comparisons.filter((c) => c.leader === 'LexRAG').length;
  const ailqaCount = comparisons.filter((c) => c.leader === 'AILQA').length;

  const filteredRows = useMemo(() => {
    const q = searchQuery?.trim().toLowerCase();
    return comparisons.filter((row) => {
      if (onlyLexVedLeads && row.leader !== 'LexVed') return false;
      if (catFilter !== 'all' && row.metric.category !== catFilter) return false;
      if (q) {
        const m = row.metric;
        return (
          m.name?.toLowerCase().includes(q) ||
          m.metric_id?.toLowerCase().includes(q) ||
          m.category?.toLowerCase().includes(q) ||
          m.description?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [comparisons, onlyLexVedLeads, catFilter, searchQuery]);

  // Group winning runs for LexVed
  const winningRunSummary = useMemo(() => {
    const map: Record<string, { runId: string; modelName: string; count: number; metrics: string[] }> = {};
    for (const row of comparisons) {
      if (row.leader === 'LexVed' && row.lexved) {
        const key = row.lexved.runId;
        if (!map[key]) {
          map[key] = {
            runId: row.lexved.runId,
            modelName: row.lexved.modelName,
            count: 0,
            metrics: [],
          };
        }
        map[key].count += 1;
        map[key].metrics.push(row.metric.name);
      }
    }
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [comparisons]);

  return (
    <div className="space-y-6">
      {/* Hero Summary Banner */}
      <div className="bg-[#0D0D0D] text-white rounded-2xl p-6 border border-[#262C36] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFC700]/15 border border-[#FFC700]/30 text-[#FFC700] text-[11px] font-extrabold uppercase tracking-wider">
              <Trophy className="w-3.5 h-3.5" />
              LexVed Leadership Report
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-white">
              LexVed Leads in {lexvedCrossSystemCount} Cross-System Metrics
              {lexvedOnlyCount > 0 ? ` (+${lexvedOnlyCount} LexVed-Only)` : ''}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Computed dynamically across all {runs.length} evaluation runs in the database, comparing each platform&apos;s best run per metric with 0–1 / percentage scale normalization.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">LexVed Wins</div>
              <div className="text-2xl font-black text-[#FFC700] mt-1">{lexvedCrossSystemCount + lexvedOnlyCount}</div>
              <div className="text-[10px] text-slate-300 mt-0.5">{lexvedCrossSystemCount} head-to-head</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">AILQA Wins</div>
              <div className="text-2xl font-black text-white mt-1">{ailqaCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Head-to-head</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">LexRAG Wins</div>
              <div className="text-2xl font-black text-white mt-1">{lexragCount}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Head-to-head</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Evaluated</div>
              <div className="text-2xl font-black text-white mt-1">{comparisons.length}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Directional KPIs</div>
            </div>
          </div>
        </div>

        {/* Winning Runs Breakdown */}
        {winningRunSummary.length > 0 && (
          <div className="mt-5 pt-5 border-t border-white/10">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Top Contributing LexVed Configurations
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {winningRunSummary.map((item) => (
                <div key={item.runId} className="bg-white/5 border border-white/10 rounded-xl p-3 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#FFC700] truncate">{item.runId}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#FFC700] text-[#0D0D0D] text-[10px] font-black shrink-0">
                        {item.count} {item.count === 1 ? 'lead' : 'leads'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 font-medium mt-1 truncate">{item.modelName}</div>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-2 line-clamp-2">
                    {item.metrics.join(' • ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Filter & Controls Bar */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 mr-1">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>Category:</span>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-full border border-slate-200">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1 rounded-full text-xs font-bold capitalize transition cursor-pointer ${
                  catFilter === c
                    ? 'bg-[#17181C] text-[#FFC700] shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            <input
              type="checkbox"
              checked={onlyLexVedLeads}
              onChange={(e) => setOnlyLexVedLeads(e.target.checked)}
              className="accent-[#0D0D0D] rounded"
            />
            Only LexVed Leads
          </label>
          <label
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200"
            title="Excludes 0.0 values on CPU Usage and Tokens/sec where the metric was not recorded"
          >
            <input
              type="checkbox"
              checked={excludeUnmeasuredZero}
              onChange={(e) => setExcludeUnmeasuredZero(e.target.checked)}
              className="accent-[#0D0D0D] rounded"
            />
            Exclude unmeasured 0.0
          </label>
          <button
            onClick={() => downloadExcelReport()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D0D0D] text-[#FFC700] hover:bg-slate-800 text-xs font-extrabold transition shadow-xs cursor-pointer"
            title="Download 4-sheet Excel workbook (.xlsx)"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      {filteredRows.length === 0 ? (
        <div className="bg-white rounded-xl p-10 border border-slate-200 text-center text-xs text-slate-500 font-medium">
          No metrics match the current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRows.map((row) => {
            const { metric, lexved, lexrag, ailqa, leader, runnerUp, isLexVedOnly, isUnmeasuredZeroWin, marginText } = row;
            const isLexVedWinner = leader === 'LexVed';

            const entries = [lexved, lexrag, ailqa].filter(Boolean) as SystemBest[];
            const maxNorm = Math.max(...entries.map((e) => e.norm), 0.0001);

            return (
              <div
                key={metric.metric_id}
                className={`bg-white rounded-xl p-4 border shadow-2xs flex flex-col justify-between transition ${
                  isLexVedWinner ? 'border-slate-300 hover:border-[#0D0D0D]' : 'border-slate-200 opacity-90'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {metric.category}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500 inline-flex items-center gap-0.5">
                          {metric.direction === 'higher' ? (
                            <ArrowUp className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-blue-600" />
                          )}
                          {metric.direction === 'higher' ? 'Higher better' : 'Lower better'}
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-1.5 flex items-center gap-1.5">
                        {metric.name}
                        <button
                          onClick={() => onExplainMetric(metric.metric_id)}
                          className="text-slate-400 hover:text-slate-700 transition cursor-pointer"
                          title="Inspect metric definition"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                      </h3>
                      <div className="text-[10px] font-mono text-slate-400">{metric.metric_id}</div>
                    </div>

                    {isLexVedWinner ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D0D0D] text-[#FFC700] text-[10px] font-black shrink-0">
                        <Award className="w-3 h-3" />
                        {isLexVedOnly ? 'LexVed Only' : 'LexVed #1'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
                        {leader} #1
                      </span>
                    )}
                  </div>

                  {isUnmeasuredZeroWin && (
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>0.00% in bge-m3 indicates unmeasured CPU; measured LexVed runs are 90.4%–95.7%.</span>
                    </div>
                  )}

                  {/* Per-system bars */}
                  <div className="mt-4 space-y-2.5">
                    {[
                      { label: 'LexVed', data: lexved, barColor: 'bg-[#0D0D0D]' },
                      { label: 'AILQA', data: ailqa, barColor: 'bg-[#FFC700]' },
                      { label: 'LexRAG', data: lexrag, barColor: 'bg-slate-400' },
                    ].map(({ label, data, barColor }) => {
                      if (!data) {
                        return (
                          <div key={label} className="text-[11px] flex items-center justify-between text-slate-400">
                            <span className="font-bold">{label}</span>
                            <span className="font-mono">Not evaluated</span>
                          </div>
                        );
                      }
                      const pct = Math.min(100, Math.max(6, (data.norm / maxNorm) * 100));
                      return (
                        <div key={label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`font-extrabold ${label === leader ? 'text-slate-900' : 'text-slate-600'}`}>
                                {label}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400 truncate">
                                ({data.runId})
                              </span>
                            </div>
                            <span className={`font-mono font-bold shrink-0 ${label === leader ? 'text-slate-900' : 'text-slate-600'}`}>
                              {formatMetricDisplay(data.raw, data.norm, metric.unit)}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 font-medium">
                    {runnerUp ? `vs ${runnerUp.system}` : 'Coverage'}
                  </span>
                  <span className={`font-mono font-extrabold ${isLexVedWinner ? 'text-emerald-700' : 'text-slate-700'}`}>
                    {marginText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Summary Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-slate-700" />
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
              Detailed Leaderboard Table ({filteredRows.length} metrics)
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            Normalized to 0–1 scale for cross-system parity
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-800 uppercase font-mono text-[10px] border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Metric</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">LexVed Best</th>
                <th className="px-4 py-2.5">AILQA Best</th>
                <th className="px-4 py-2.5">LexRAG Best</th>
                <th className="px-4 py-2.5">Margin</th>
                <th className="px-4 py-2.5">Leader</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr key={row.metric.metric_id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-2.5 font-bold text-slate-900">
                    <div>{row.metric.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 font-normal">{row.metric.metric_id}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 font-medium">{row.metric.category}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {row.lexved ? (
                      <div>
                        <span className="font-bold text-slate-900">
                          {formatMetricDisplay(row.lexved.raw, row.lexved.norm, row.metric.unit)}
                        </span>
                        <div className="text-[10px] text-slate-400">{row.lexved.runId}</div>
                      </div>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.ailqa ? formatMetricDisplay(row.ailqa.raw, row.ailqa.norm, row.metric.unit) : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {row.lexrag ? formatMetricDisplay(row.lexrag.raw, row.lexrag.norm, row.metric.unit) : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-bold text-emerald-700">{row.marginText}</td>
                  <td className="px-4 py-2.5">
                    {row.leader === 'LexVed' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0D0D0D] text-[#FFC700] text-[10px] font-black">
                        <CheckCircle2 className="w-3 h-3" />
                        LexVed
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {row.leader}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
