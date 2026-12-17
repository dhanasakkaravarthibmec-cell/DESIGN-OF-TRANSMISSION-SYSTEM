import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  History,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { EXPERIMENTS, LAB_HERO_IMAGE } from '../data/experiments';
import {
  ExperimentId,
  LabStorageState,
  NavView,
  StudentProfile,
} from '../types/lab';
import { solveExperiment } from '../engines/transmissionMath';
import { downloadObservationsCsv } from '../utils/csv';
import { ReportGenerator } from './ReportGenerator';

// ============================================================================
// 1. DASHBOARD VIEW
// ============================================================================
export const DashboardView: React.FC<{
  state: LabStorageState;
  onSelectExperiment: (id: ExperimentId) => void;
  onNavigate: (view: NavView) => void;
}> = ({ state, onSelectExperiment, onNavigate }) => {
  const completedCount = EXPERIMENTS.filter(
    (e) => state.experiments[e.id].completed,
  ).length;
  const totalTrials = EXPERIMENTS.reduce(
    (acc, e) => acc + state.experiments[e.id].observations.length,
    0,
  );
  const progressPct = Math.round((completedCount / EXPERIMENTS.length) * 100);

  const recentActivity = EXPERIMENTS.map((exp) => ({
    exp,
    rec: state.experiments[exp.id],
  }))
    .filter((item) => item.rec.lastOpenedAt)
    .sort((a, b) =>
      String(b.rec.lastOpenedAt).localeCompare(String(a.rec.lastOpenedAt)),
    );

  return (
    <div className="space-y-8">
      {/* Hero Split Banner */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <p className="text-xs font-mono text-teal-700 font-semibold">
              {state.student.department} · Virtual Engineering Laboratory
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              Design of Transmission Systems Laboratory
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              An interactive undergraduate mechanical engineering laboratory for modeling, simulating, and validating flexible belt drives, parallel and perpendicular gear trains, stepped multi-speed gearboxes, and axial friction clutches in consistent SI units.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectExperiment('belt-drives')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Launch First Experiment
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('resources')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              Design Data & Formulas
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-slate-100 border-t lg:border-t-0 lg:border-l border-slate-200">
          <img
            src={LAB_HERO_IMAGE}
            alt="Mechanical Transmission Systems Test Bench"
            referrerPolicy="no-referrer"
            className="w-full h-64 lg:h-full object-cover"
          />
        </div>
      </section>

      {/* Progress & Lab Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Laboratory Modules</p>
          <p className="text-2xl font-mono tabular-nums font-bold text-slate-900 mt-1">
            {EXPERIMENTS.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Full 12-step workflows</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Completed Experiments</p>
          <p className="text-2xl font-mono tabular-nums font-bold text-teal-700 mt-1">
            {completedCount} / {EXPERIMENTS.length}
          </p>
          <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Recorded Trials</p>
          <p className="text-2xl font-mono tabular-nums font-bold text-slate-900 mt-1">
            {totalTrials}
          </p>
          <p className="text-xs text-slate-500 mt-1">Saved in browser storage</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Active Student</p>
          <p className="text-base font-semibold text-slate-900 mt-1 truncate">
            {state.student.name}
          </p>
          <p className="text-xs font-mono text-slate-500 mt-0.5">
            {state.student.rollNumber}
          </p>
        </div>
      </section>

      {/* Experiment Modules Grid */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Laboratory Experiments
            </h2>
            <p className="text-sm text-slate-600">
              Select any transmission module below to launch its 3D apparatus simulation, calculations, and lab report.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {EXPERIMENTS.map((exp) => {
            const rec = state.experiments[exp.id];
            return (
              <div
                key={exp.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
              >
                <div>
                  <img
                    src={exp.imagePath}
                    alt={exp.title}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover bg-slate-100 border-b border-slate-100"
                  />
                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-teal-700">{exp.code}</span>
                      <span className="truncate">{exp.category}</span>
                      <span className={rec.completed ? 'text-emerald-700 font-medium shrink-0' : 'text-slate-500 shrink-0'}>
                        {rec.completed ? '● Done' : `${rec.observations.length} trials`}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{exp.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                      {exp.aim}
                    </p>
                    <div className="pt-1">
                      <p className="text-[11px] font-semibold text-slate-700">Key Objective:</p>
                      <p className="text-xs text-slate-500 line-clamp-2">{exp.objectives[0]}</p>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-400">
                    ~{exp.estimatedMinutes} min
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectExperiment(exp.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Start Experiment
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Recent Activity + Student Instructions & Safety */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Recent Experiment Activity</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              View Full History
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No experiment sessions logged yet. Open any experiment card above to begin recording trials.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentActivity.slice(0, 4).map(({ exp, rec }) => (
                <div key={exp.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{exp.title}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {rec.observations.length} trials · Last opened {new Date(rec.lastOpenedAt!).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectExperiment(exp.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    Resume
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <ShieldAlert className="w-4 h-4 text-teal-600" />
            <h3 className="text-base font-semibold">Student Instructions & Laboratory Safety</h3>
          </div>
          <ol className="list-decimal pl-5 text-xs text-slate-600 space-y-1.5 leading-relaxed">
            <li>Review Theory & Apparatus before manipulating test-rig controls to understand parameter limits and SI units.</li>
            <li>Record at least 4–6 varied operating trials per experiment to generate meaningful performance and efficiency plots.</li>
            <li>Verify design safety factors (FS ≥ 1.5 for gears, k_s ≥ 1.25 for clutches, θ₁ ≥ 120° for open belts) before marking completion.</li>
            <li>In physical transmission laboratories, keep safety guards closed over rotating sheaves, gear meshes, and clutch couplings, and never shift sliding gears while shafts are rotating under load.</li>
          </ol>
        </div>
      </section>
    </div>
  );
};

// ============================================================================
// 2. EXPERIMENT HISTORY VIEW
// ============================================================================
export const HistoryView: React.FC<{
  state: LabStorageState;
  onSelectExperiment: (id: ExperimentId) => void;
}> = ({ state, onSelectExperiment }) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Experiment History</h1>
        <p className="text-sm text-slate-600 mt-1">
          Session log tracking opened modules, recorded trial counts, completion status, and latest timestamps.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <th className="py-3 px-4">Code</th>
              <th className="py-3 px-4">Experiment Module</th>
              <th className="py-3 px-4">Sessions Opened</th>
              <th className="py-3 px-4">Trials Recorded</th>
              <th className="py-3 px-4">Last Activity</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {EXPERIMENTS.map((exp) => {
              const rec = state.experiments[exp.id];
              return (
                <tr key={exp.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-semibold text-teal-700">{exp.code}</td>
                  <td className="py-3 px-4 font-medium text-slate-900">{exp.title}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{rec.openedCount}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{rec.observations.length}</td>
                  <td className="py-3 px-4 font-mono text-slate-500">
                    {rec.lastUpdatedAt
                      ? new Date(rec.lastUpdatedAt).toLocaleString()
                      : rec.lastOpenedAt
                        ? new Date(rec.lastOpenedAt).toLocaleString()
                        : 'Not opened yet'}
                  </td>
                  <td className="py-3 px-4">
                    <span className={rec.completed ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                      {rec.completed ? '● Completed' : rec.observations.length > 0 ? '◐ In Progress' : '○ Pending'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectExperiment(exp.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium"
                    >
                      Open Module
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 3. OBSERVATION RECORDS HUB
// ============================================================================
export const ObservationsHubView: React.FC<{
  state: LabStorageState;
  onSelectExperiment: (id: ExperimentId) => void;
}> = ({ state, onSelectExperiment }) => {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Observation Records</h1>
        <p className="text-sm text-slate-600 mt-1">
          Centralized view of all recorded experimental trials across the five transmission systems modules.
        </p>
      </div>

      <div className="space-y-4">
        {EXPERIMENTS.map((exp) => {
          const rows = state.experiments[exp.id].observations;
          return (
            <div key={exp.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-mono text-teal-700 font-semibold">{exp.code}</span>
                  <h3 className="text-base font-semibold text-slate-900">{exp.title}</h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {rows.length} recorded trial{rows.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={rows.length === 0}
                    onClick={() =>
                      downloadObservationsCsv(`${exp.id}-observations.csv`, exp.tableColumns, rows)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectExperiment(exp.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                  >
                    Inspect / Add Trials
                  </button>
                </div>
              </div>

              {rows.length > 0 && (
                <div className="overflow-x-auto border border-slate-100 rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="p-2">Trial</th>
                        {exp.tableColumns.slice(0, 6).map((c) => (
                          <th key={c.key} className="p-2 whitespace-nowrap">{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {rows.slice(0, 4).map((r) => (
                        <tr key={r.id}>
                          <td className="p-2 font-semibold">#{r.trialNo}</td>
                          {exp.tableColumns.slice(0, 6).map((c) => (
                            <td key={c.key} className="p-2">
                              {typeof r.values[c.key] === 'number' && c.decimals !== undefined
                                ? Number(r.values[c.key]).toFixed(c.decimals)
                                : String(r.values[c.key] ?? '—')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 4. STUDENT LAB REPORTS HUB
// ============================================================================
export const ReportsHubView: React.FC<{
  state: LabStorageState;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
  onUpdateConclusion: (id: ExperimentId, text: string) => void;
  onMarkCompleted: (id: ExperimentId, done: boolean) => void;
}> = ({ state, onUpdateStudent, onUpdateConclusion, onMarkCompleted }) => {
  const [selectedId, setSelectedId] = useState<ExperimentId>('belt-drives');
  const spec = EXPERIMENTS.find((e) => e.id === selectedId)!;
  const record = state.experiments[selectedId];
  const output = solveExperiment(selectedId, record.params);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student Lab Reports</h1>
          <p className="text-sm text-slate-600 mt-1">
            Generate, edit, and print formatted academic laboratory reports for any experiment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {EXPERIMENTS.map((exp) => (
            <button
              key={exp.id}
              type="button"
              onClick={() => setSelectedId(exp.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedId === exp.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {exp.shortTitle}
            </button>
          ))}
        </div>
      </div>

      <ReportGenerator
        spec={spec}
        record={record}
        output={output}
        student={state.student}
        onUpdateStudent={onUpdateStudent}
        onUpdateConclusion={(t) => onUpdateConclusion(selectedId, t)}
        onMarkCompleted={(d) => onMarkCompleted(selectedId, d)}
      />
    </div>
  );
};

// ============================================================================
// 5. LEARNING RESOURCES VIEW
// ============================================================================
export const LearningResourcesView: React.FC = () => {
  const [selectedId, setSelectedId] = useState<ExperimentId>('belt-drives');
  const spec = EXPERIMENTS.find((e) => e.id === selectedId)!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Learning Resources & Reference Manual</h1>
          <p className="text-sm text-slate-600 mt-1">
            Formula compendium, SI nomenclature, common design pitfalls, troubleshooting, and industrial applications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {EXPERIMENTS.map((exp) => (
            <button
              key={exp.id}
              type="button"
              onClick={() => setSelectedId(exp.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedId === exp.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {exp.shortTitle}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Key Governing Formulas</h2>
            <span className="text-xs font-mono text-teal-700">{spec.psgReference}</span>
          </div>
          {spec.formulas.map((f, idx) => (
            <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1">
              <p className="text-xs font-semibold text-slate-900">{f.name}</p>
              <p className="text-xs font-mono text-slate-800">{f.expression}</p>
              <p className="text-xs text-slate-600">{f.interpretation}</p>
            </div>
          ))}
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Common Design Errors & Troubleshooting</h2>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {spec.commonErrors.map((err, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-amber-700 font-bold">▲</span>
                  <span>{err}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Practical Engineering Applications</h2>
            <ul className="space-y-2 text-xs text-slate-700">
              {spec.applications.map((app, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 mt-0.5 shrink-0" />
                  <span>{app}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* PSG Design Data Book Lookup Tables */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            PSG Design Data Book Reference Tables ({spec.shortTitle})
          </h2>
          <span className="text-xs font-mono text-teal-700">{spec.psgReference}</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {spec.psgTables.map((tbl, idx) => (
            <div key={idx} className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{tbl.title}</span>
                <span className="text-[11px] font-mono text-slate-500">{tbl.psgPage}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-slate-600">
                      {tbl.headers.map((h, hi) => (
                        <th key={hi} className="py-2 px-3 font-medium whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-[11px] text-slate-800">
                    {tbl.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci} className="py-2 px-3">{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. ABOUT VIRTUAL LAB VIEW
// ============================================================================
export const AboutLabView: React.FC = () => {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">About Design of Transmission Systems Virtual Lab</h1>
        <p className="text-sm text-slate-600 mt-1">
          Institutional educational architecture, mathematical transparency, and simulation scope.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
        <div className="flex items-center gap-2 text-slate-900">
          <Info className="w-4 h-4 text-teal-600" />
          <h2 className="text-base font-semibold">Academic Purpose</h2>
        </div>
        <p>
          This Virtual Laboratory supports undergraduate and diploma courses in Mechanical Engineering covering machine element design and mechanical power transmission systems. Students explore parametric sensitivity, safety factors, efficiency losses, kinematic geometry, and standard engineering assumptions across five core laboratory experiments.
        </p>

        <h3 className="text-base font-semibold text-slate-900 pt-2">
          Mathematical Modeling & Transparency Statement
        </h3>
        <p>
          All numerical calculations follow the <strong>PSG College of Technology Design Data Book</strong> nomenclature, standard R20/R40 preferred series, material stress limits ([σ_c], [σ_b], [p]), and closed-form classical machine design equations (Euler capstan belt equation, PSG contact/bending gear criteria, Lewis/Buckingham checks, Tredgold bevel approximation, worm thermal balance, geometric spindle progression, and axial friction disc integrals) in consistent SI units.
        </p>
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
          <strong>Simulation Scope Notice:</strong> This browser laboratory uses analytical lumped-parameter engineering equations and procedural 3D kinematic visualization rather than full 3D finite-element stress solvers (FEA), computational fluid dynamics (CFD) oil-splash modeling, or physical dynamometer hardware. Lab reports are formatted client-side for PDF export via your browser’s Print / Save as PDF dialog.
        </p>
      </div>
    </div>
  );
};
