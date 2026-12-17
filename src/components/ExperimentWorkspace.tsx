import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileText,
  FlaskConical,
  HelpCircle,
  LineChart,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  ControlDefinition,
  ExperimentRecordState,
  ExperimentSpec,
  ExperimentWorkflowTab,
  StudentProfile,
} from '../types/lab';
import { solveExperiment } from '../engines/transmissionMath';
import { Transmission3DViewport } from './Transmission3DViewport';
import { KinematicSchematic } from './KinematicSchematic';
import { ObservationTable } from './ObservationTable';
import { GraphPanel } from './GraphPanel';
import { ReportGenerator } from './ReportGenerator';

interface Props {
  spec: ExperimentSpec;
  record: ExperimentRecordState;
  student: StudentProfile;
  onUpdateParams: (patch: Record<string, number | string | boolean>) => void;
  onResetParams: () => void;
  onRecordTrial: (derivedRow: Record<string, number | string>) => void;
  onUpdateRow: (rowId: string, newValues: Record<string, number | string>) => void;
  onDeleteRow: (rowId: string) => void;
  onResetRows: () => void;
  onToggleProcedureStep: (stepIndex: number) => void;
  onUpdateConclusion: (text: string) => void;
  onMarkCompleted: (done: boolean) => void;
  onToggleVivaReveal: (qId: string) => void;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
}

const WORKFLOW_TABS: { id: ExperimentWorkflowTab; label: string }[] = [
  { id: 'intro', label: '01. Intro & Objectives' },
  { id: 'theory', label: '02. Theory & Apparatus' },
  { id: 'simulation', label: '03. Procedure & Simulation' },
  { id: 'observations', label: '04. Observations & Graphs' },
  { id: 'report', label: '05. Results & Report' },
  { id: 'viva', label: '06. Viva Voce' },
];

export const ExperimentWorkspace: React.FC<Props> = ({
  spec,
  record,
  student,
  onUpdateParams,
  onResetParams,
  onRecordTrial,
  onUpdateRow,
  onDeleteRow,
  onResetRows,
  onToggleProcedureStep,
  onUpdateConclusion,
  onMarkCompleted,
  onToggleVivaReveal,
  onUpdateStudent,
}) => {
  const [activeTab, setActiveTab] = useState<ExperimentWorkflowTab>('simulation');
  const [showLimitations, setShowLimitations] = useState(false);

  const output = useMemo(
    () => solveExperiment(spec.id, record.params),
    [spec.id, record.params],
  );

  // Ensure activeStep max stays clamped to speedsCount for Gearbox
  const getDynamicMax = (ctrl: ControlDefinition): number | undefined => {
    if (spec.id === 'gear-box' && ctrl.key === 'activeStep') {
      return Number(record.params.speedsCount ?? 6);
    }
    if (spec.id === 'friction-clutch' && ctrl.key === 'innerRadius') {
      return Math.max(40, Number(record.params.outerRadius ?? 130) - 15);
    }
    return ctrl.max;
  };

  const handleNumericInput = (ctrl: ControlDefinition, rawVal: string) => {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    const min = ctrl.min ?? -Infinity;
    const max = getDynamicMax(ctrl) ?? Infinity;
    const clamped = Math.min(max, Math.max(min, parsed));
    onUpdateParams({ [ctrl.key]: clamped });
  };

  const statusTone =
    output.status === 'nominal'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : output.status === 'marginal'
        ? 'text-amber-800 bg-amber-50 border-amber-200'
        : 'text-rose-800 bg-rose-50 border-rose-200';

  return (
    <div className="space-y-6">
      {/* Experiment Title Strip */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-teal-700">{spec.code}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">{spec.psgReference}</span>
            <span aria-hidden="true">·</span>
            <span>{spec.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{record.observations.length} trials logged</span>
            <span aria-hidden="true">·</span>
            <span className={record.completed ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
              {record.completed ? '● Completed' : '○ In Progress'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            {spec.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">{spec.aim}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onRecordTrial(output.derivedRow)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-teal-600 text-white hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Trial ({record.observations.length})
          </button>
          <button
            type="button"
            onClick={() => onMarkCompleted(!record.completed)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              record.completed
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {record.completed ? 'Completed' : 'Mark Complete'}
          </button>
        </div>
      </div>

      {/* 12-Step Academic Workflow Tabs */}
      <nav
        aria-label="Experiment Workflow Steps"
        className="no-print flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200"
      >
        {WORKFLOW_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-teal-600 text-slate-900 bg-white font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: INTRODUCTION & OBJECTIVES */}
      {activeTab === 'intro' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <BookOpen className="w-4 h-4 text-teal-600" />
                <h2 className="text-lg font-semibold">Step 1: Background & Practical Relevance</h2>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{spec.introduction}</p>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-800">Industrial & Engineering Significance</p>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">{spec.practicalRelevance}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Step 2: Measurable Learning Objectives</h2>
              <ul className="space-y-2.5">
                {spec.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-slate-700">
                    <span className="font-mono text-xs font-semibold text-teal-700 mt-0.5">
                      0{idx + 1}.
                    </span>
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <img
                src={spec.imagePath}
                alt={spec.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover bg-slate-100"
              />
              <div className="p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-900">Governing Scientific Principle</p>
                <p className="text-xs text-slate-600 leading-relaxed">{spec.scientificPrinciple}</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-800">
                <ShieldAlert className="w-4 h-4" />
                <h3 className="text-sm font-semibold">Laboratory Safety Guidance</h3>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-600">
                {spec.safetyNotes.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: THEORY & APPARATUS */}
      {activeTab === 'theory' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Step 3: Engineering Theory & Governing Equations
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">{spec.theoryOverview}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {spec.formulas.map((f, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-900">{f.name}</p>
                  <p className="text-sm font-mono text-navy-900 text-slate-900 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                    {f.expression}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{f.interpretation}</p>
                </div>
              ))}
            </div>
          </div>

          {/* PSG Design Data Book Standard Lookup Tables */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">
                PSG Design Data Book Standard Reference Tables
              </h3>
              <span className="text-xs font-mono text-teal-700 font-medium">{spec.psgReference}</span>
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                Variables & Consistent SI Units
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Symbol</th>
                      <th className="py-2 pr-3">Physical Quantity</th>
                      <th className="py-2">SI Unit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {spec.variables.map((v, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900">{v.symbol}</td>
                        <td className="py-2 pr-3 text-slate-700">{v.meaning}</td>
                        <td className="py-2 font-mono text-teal-700">{v.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Scientific Assumptions & Model Scope
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {spec.assumptions.map((a, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-teal-700">[{i + 1}]</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-amber-900">
                  Simulation Mathematical Limitations
                </p>
                {spec.limitations.map((lim, i) => (
                  <p key={i} className="text-xs text-amber-800 leading-relaxed">
                    • {lim}
                  </p>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Step 4: Virtual Apparatus & Instrumentation
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {spec.apparatus.map((item) => (
                <div key={item.id} className="rounded-lg border border-slate-200 p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{item.name}</h4>
                    <span className="text-[11px] font-mono text-slate-500">{item.material}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.role}</p>
                  <p className="text-[11px] font-mono text-teal-700 pt-1">
                    Operating Range: {item.measurementRange}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROCEDURE & INTERACTIVE SIMULATION */}
      {activeTab === 'simulation' && (
        <div className="space-y-6">
          {/* Operating Envelope Status Banner (Text + Glyph, never color alone) */}
          <div className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${statusTone}`}>
            <p className="text-xs sm:text-sm font-medium">{output.statusMessage}</p>
            <button
              type="button"
              onClick={() => setShowLimitations((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2 shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {showLimitations ? 'Hide Model Scope' : 'Model Assumptions'}
            </button>
          </div>

          {showLimitations && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">Analytical Simulation Boundaries:</p>
              {spec.limitations.map((l, idx) => (
                <p key={idx}>• {l}</p>
              ))}
            </div>
          )}

          {/* Split Console: Left Control Deck + Right 3D Stage & Live Instruments */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Control Deck (4 cols) */}
            <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-teal-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Experiment Controls
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onResetParams}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Defaults
                </button>
              </div>

              <div className="space-y-4">
                {spec.controls.map((ctrl) => {
                  const isDisabled = ctrl.disabledWhen?.(record.params) ?? false;
                  if (isDisabled) return null;
                  const val = record.params[ctrl.key];
                  const dynMax = getDynamicMax(ctrl);

                  if (ctrl.type === 'select') {
                    return (
                      <div key={ctrl.key} className="space-y-1">
                        <label className="block text-xs font-medium text-slate-700">
                          {ctrl.label} <span className="font-mono text-slate-400">({ctrl.symbol})</span>
                        </label>
                        <select
                          value={String(val)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw);
                            const nextVal = !Number.isNaN(num) && raw.trim() !== '' && typeof ctrl.options?.[0]?.value === 'number' ? num : raw;
                            const patch: Record<string, number | string> = { [ctrl.key]: nextVal };
                            if (spec.id === 'gear-box' && ctrl.key === 'speedsCount') {
                              patch.activeStep = Math.min(Number(record.params.activeStep ?? 1), Number(nextVal));
                            }
                            if (spec.id === 'friction-clutch' && ctrl.key === 'liningMaterial') {
                              patch.mu = nextVal === 'sintered' ? 0.10 : nextVal === 'woven' ? 0.38 : 0.30;
                            }
                            onUpdateParams(patch);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:border-teal-600"
                        >
                          {ctrl.options?.map((opt) => (
                            <option key={String(opt.value)} value={String(opt.value)}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-500">{ctrl.description}</p>
                      </div>
                    );
                  }

                  const numVal = Math.min(dynMax ?? Infinity, Number(val ?? ctrl.min ?? 0));

                  return (
                    <div key={ctrl.key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-slate-700">
                          {ctrl.label}{' '}
                          <span className="font-mono text-slate-400">({ctrl.symbol})</span>
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={ctrl.min}
                            max={dynMax}
                            step={ctrl.step}
                            value={numVal}
                            onChange={(e) => handleNumericInput(ctrl, e.target.value)}
                            aria-label={ctrl.label}
                            className="w-20 px-2 py-1 text-right font-mono tabular-nums text-xs border border-slate-200 rounded bg-slate-50 text-slate-900 focus:outline-none focus:border-teal-600"
                          />
                          {ctrl.unit && ctrl.unit !== '—' && (
                            <span className="text-[11px] font-mono text-slate-500 w-9">
                              {ctrl.unit}
                            </span>
                          )}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={dynMax}
                        step={ctrl.step}
                        value={numVal}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          const patch: Record<string, number> = { [ctrl.key]: next };
                          if (spec.id === 'friction-clutch' && ctrl.key === 'outerRadius') {
                            const curRi = Number(record.params.innerRadius ?? 75);
                            if (curRi > next - 15) patch.innerRadius = Math.max(35, next - 15);
                          }
                          onUpdateParams(patch);
                        }}
                        className="w-full accent-teal-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-slate-400">
                        <span>{ctrl.min} {ctrl.unit !== '—' ? ctrl.unit : ''}</span>
                        <span>{dynMax} {ctrl.unit !== '—' ? ctrl.unit : ''}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRecordTrial(output.derivedRow)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Record Current Reading to Table
                </button>
              </div>
            </div>

            {/* Right Viewport & Instrument Panel (8 cols) */}
            <div className="xl:col-span-8 space-y-5">
              <Transmission3DViewport
                experimentId={spec.id}
                params={record.params}
                output={output}
              />

              {/* Digital Instrument Readout Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {output.metrics.map((m) => {
                  const tone =
                    m.status === 'critical'
                      ? 'border-rose-300 bg-rose-50/60'
                      : m.status === 'marginal'
                        ? 'border-amber-300 bg-amber-50/60'
                        : 'border-slate-200 bg-white';
                  return (
                    <div key={m.key} className={`rounded-xl border p-3.5 ${tone}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-medium text-slate-500 truncate">
                          {m.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {m.symbol}
                        </span>
                      </div>
                      <p className="text-lg sm:text-xl font-mono tabular-nums font-bold text-slate-900 mt-1">
                        {m.value}
                        <span className="text-xs font-normal text-slate-500 ml-1">
                          {m.unit}
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Live 2D Kinematic / Vector Schematic */}
              <KinematicSchematic
                experimentId={spec.id}
                params={record.params}
                output={output}
              />

              {/* Live Substituted Engineering Calculations */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Live Step-by-Step Equations & Substitutions
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {output.equations.map((eq, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-900">{eq.title}</p>
                      <p className="text-[11px] font-mono text-slate-500">{eq.formula}</p>
                      <p className="text-xs font-mono text-slate-700">{eq.substitution}</p>
                      <p className="text-xs font-mono font-semibold text-teal-800">
                        = {eq.result} {eq.unit}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Step 5: Interactive Procedure Checklist */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-teal-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Step 5: Guided Experimental Procedure
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {record.completedProcedureSteps.length} / {spec.procedure.length} steps checked
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {spec.procedure.map((stepText, idx) => {
                const checked = record.completedProcedureSteps.includes(idx);
                return (
                  <label
                    key={idx}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'border-teal-200 bg-teal-50/50 text-slate-900'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleProcedureStep(idx)}
                      className="mt-0.5 accent-teal-600 rounded"
                    />
                    <span className="text-xs leading-relaxed">
                      <strong className="font-mono text-slate-500 mr-1">{idx + 1}.</strong>
                      {stepText}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: OBSERVATIONS & GRAPHS */}
      {activeTab === 'observations' && (
        <div className="space-y-6">
          <ObservationTable
            spec={spec}
            rows={record.observations}
            currentDerivedRow={output.derivedRow}
            params={record.params}
            onRecordTrial={() => onRecordTrial(output.derivedRow)}
            onUpdateRow={onUpdateRow}
            onDeleteRow={onDeleteRow}
            onResetRows={onResetRows}
          />

          <div className="flex items-center gap-2 pt-2">
            <LineChart className="w-4 h-4 text-teal-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Step 9: Scientific Performance & Design Graphs
            </h2>
          </div>

          <GraphPanel spec={spec} rows={record.observations} output={output} />
        </div>
      )}

      {/* TAB 5: RESULTS, CONCLUSION & PRINTABLE LAB REPORT */}
      {activeTab === 'report' && (
        <ReportGenerator
          spec={spec}
          record={record}
          output={output}
          student={student}
          onUpdateStudent={onUpdateStudent}
          onUpdateConclusion={onUpdateConclusion}
          onMarkCompleted={onMarkCompleted}
        />
      )}

      {/* TAB 6: VIVA VOCE */}
      {activeTab === 'viva' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-teal-600" />
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Step 12: Viva Voce Assessment ({spec.vivaQuestions.length} Questions)
                </h2>
                <p className="text-xs text-slate-500">
                  Test your conceptual understanding before revealing model engineering answers.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {record.revealedVivaIds.length} / {spec.vivaQuestions.length} reviewed
            </span>
          </div>

          <div className="space-y-3">
            {spec.vivaQuestions.map((q, idx) => {
              const isOpen = record.revealedVivaIds.includes(q.id);
              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onToggleVivaReveal(q.id)}
                    className="w-full p-4 text-left flex items-start justify-between gap-4 hover:bg-slate-100/70 transition-colors"
                  >
                    <div className="space-y-1">
                      <span className="text-[11px] font-mono text-teal-700 font-medium">
                        Q{String(idx + 1).padStart(2, '0')} · {q.category}
                      </span>
                      <p className="text-sm font-medium text-slate-900">{q.question}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 shrink-0 mt-1">
                      {isOpen ? (
                        <>
                          Hide <ChevronUp className="w-4 h-4" />
                        </>
                      ) : (
                        <>
                          Reveal Answer <ChevronDown className="w-4 h-4" />
                        </>
                      )}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-200 bg-white text-sm text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900 mr-1.5">Answer:</span>
                      {q.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
