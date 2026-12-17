import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExperimentSpec, ObservationRow, SimulationOutput } from '../types/lab';

interface Props {
  spec: ExperimentSpec;
  rows: ObservationRow[];
  output: SimulationOutput;
}

export const GraphPanel: React.FC<Props> = ({ spec, rows, output }) => {
  const recordedPoints: Array<Record<string, number | string>> = rows.map((r) => ({
    trialNo: r.trialNo,
    ...r.values,
  }));

  const sweep = output.parametricSeries;
  const sweepKeys =
    sweep.data.length > 0
      ? Object.keys(sweep.data[0]).filter((k) => {
          const firstKey = Object.keys(sweep.data[0])[0];
          return k !== firstKey;
        })
      : [];
  const sweepXKey = sweep.data.length > 0 ? Object.keys(sweep.data[0])[0] : 'x';
  const palette = ['#0f2942', '#0d9488', '#d97706', '#dc2626'];

  return (
    <div className="space-y-6">
      {/* Section 1: Experimental Plots from Recorded Observation Trials */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Experimental Graphs (From Recorded Trials)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated strictly from your recorded observation table entries ({rows.length} trial{rows.length === 1 ? '' : 's'}).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Source: Observation Log
          </span>
        </div>

        {rows.length < 2 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              Record at least 2 trials to plot experimental curves.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Vary an independent parameter (such as speed, module, load, or clamping force) and record multiple readings above.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {spec.graphs.map((graph) => {
              const sortedData = [...recordedPoints].sort(
                (a, b) => Number(a[graph.xKey] ?? 0) - Number(b[graph.xKey] ?? 0),
              );
              return (
                <div
                  key={graph.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                >
                  <h4 className="text-sm font-semibold text-slate-900">{graph.title}</h4>
                  <p className="text-xs text-slate-500 mt-0.5 mb-3">{graph.description}</p>
                  <div className="w-full h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={sortedData}
                        margin={{ top: 10, right: 16, left: 4, bottom: 18 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis
                          dataKey={graph.xKey}
                          tick={{ fontSize: 11, fill: '#475569' }}
                          label={{
                            value: `${graph.xLabel} (${graph.xUnit})`,
                            position: 'insideBottom',
                            offset: -10,
                            fontSize: 11,
                            fill: '#334155',
                          }}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#475569' }}
                          width={54}
                          label={{
                            value: graph.series[0]?.unit !== '—' ? graph.series[0]?.unit : '',
                            angle: -90,
                            position: 'insideLeft',
                            fontSize: 11,
                            fill: '#334155',
                          }}
                        />
                        <Tooltip
                          contentStyle={{
                            fontSize: '12px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                        {graph.series.map((s) => (
                          <Line
                            key={s.key}
                            type="monotone"
                            dataKey={s.key}
                            name={`${s.name} (${s.unit})`}
                            stroke={s.color}
                            strokeWidth={2.2}
                            strokeDasharray={s.dashed ? '5 4' : undefined}
                            dot={{ r: 4 }}
                            activeDot={{ r: 6 }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Analytical Parametric Sweep Curve (Simulated Model Reference) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {sweep.title}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Simulated analytical reference curve computed from governing equations at your current control settings.
            </p>
          </div>
          <span className="text-xs font-mono text-teal-700 font-medium">
            Simulated Model Sweep
          </span>
        </div>

        <div className="w-full h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={sweep.data}
              margin={{ top: 10, right: 20, left: 4, bottom: 18 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey={sweepXKey}
                tick={{ fontSize: 11, fill: '#475569' }}
                label={{
                  value: `${sweep.xLabel} (${sweep.xUnit})`,
                  position: 'insideBottom',
                  offset: -10,
                  fontSize: 11,
                  fill: '#334155',
                }}
              />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={54} />
              <Tooltip
                contentStyle={{
                  fontSize: '12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
              {sweepKeys.map((k, idx) => (
                <Line
                  key={k}
                  type="monotone"
                  dataKey={k}
                  name={k.replace(/([A-Z])/g, ' $1').trim()}
                  stroke={palette[idx % palette.length]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
