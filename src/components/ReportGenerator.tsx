import React from 'react';
import { Printer } from 'lucide-react';
import {
  ExperimentRecordState,
  ExperimentSpec,
  SimulationOutput,
  StudentProfile,
} from '../types/lab';
import { GraphPanel } from './GraphPanel';

interface Props {
  spec: ExperimentSpec;
  record: ExperimentRecordState;
  output: SimulationOutput;
  student: StudentProfile;
  onUpdateStudent: (patch: Partial<StudentProfile>) => void;
  onUpdateConclusion: (text: string) => void;
  onMarkCompleted: (done: boolean) => void;
}

export const ReportGenerator: React.FC<Props> = ({
  spec,
  record,
  output,
  student,
  onUpdateStudent,
  onUpdateConclusion,
  onMarkCompleted,
}) => {
  const today = new Date().toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Editable Student Details & Print Action Bar */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Student Lab Report Configuration
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize student credentials and conclusion below, then export a print-ready PDF using your browser print dialog.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={record.completed}
                onChange={(e) => onMarkCompleted(e.target.checked)}
                className="accent-teal-600 rounded"
              />
              Mark Experiment Completed
            </label>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              Print / Save as PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Student Name</span>
            <input
              type="text"
              value={student.name}
              onChange={(e) => onUpdateStudent({ name: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Roll / Register Number</span>
            <input
              type="text"
              value={student.rollNumber}
              onChange={(e) => onUpdateStudent({ rollNumber: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Course / Subject</span>
            <input
              type="text"
              value={student.course}
              onChange={(e) => onUpdateStudent({ course: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Department</span>
            <input
              type="text"
              value={student.department}
              onChange={(e) => onUpdateStudent({ department: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </label>
          <label className="block text-xs sm:col-span-2">
            <span className="font-medium text-slate-600">Institution Name</span>
            <input
              type="text"
              value={student.institution}
              onChange={(e) => onUpdateStudent({ institution: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </label>
        </div>

        <label className="block text-xs">
          <span className="font-medium text-slate-600">Editable Student Conclusion</span>
          <textarea
            rows={3}
            value={record.conclusion}
            onChange={(e) => onUpdateConclusion(e.target.value)}
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-teal-600"
          />
        </label>
      </div>

      {/* Print-Ready Academic Lab Report Preview */}
      <article className="print-container rounded-xl border border-slate-200 bg-white p-6 sm:p-10 space-y-6">
        <header className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-slate-600">
              {student.institution} · {student.department}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
              {spec.code}: {spec.title}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {student.course} · <span className="font-mono">{spec.psgReference}</span>
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-700 space-y-0.5 sm:text-right">
            <p>Student: <strong className="text-slate-900">{student.name}</strong></p>
            <p>Roll No.: <strong className="text-slate-900">{student.rollNumber}</strong></p>
            <p>Date: {today}</p>
          </div>
        </header>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">1. Aim & Learning Objectives</h3>
          <p className="text-sm text-slate-700 leading-relaxed">{spec.aim}</p>
          <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
            {spec.objectives.map((obj, idx) => (
              <li key={idx}>{obj}</li>
            ))}
          </ul>
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">2. Apparatus & Instrumentation</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {spec.apparatus.map((item) => (
              <div key={item.id} className="border border-slate-200 rounded-lg p-3 text-xs">
                <p className="font-semibold text-slate-900">{item.name}</p>
                <p className="text-slate-600 mt-0.5">{item.role}</p>
                <p className="font-mono text-[11px] text-slate-500 mt-1">
                  Range: {item.measurementRange}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">3. Governing Theory & Equations</h3>
          <p className="text-xs text-slate-700 leading-relaxed">{spec.theoryOverview}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2">
            {spec.formulas.map((f, i) => (
              <div key={i} className="border border-slate-200 rounded-lg p-2.5 bg-slate-50">
                <p className="text-xs font-semibold text-slate-800">{f.name}</p>
                <p className="text-xs font-mono text-slate-900 mt-1">{f.expression}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">4. Experimental Procedure</h3>
          <ol className="list-decimal pl-5 text-xs text-slate-700 space-y-1">
            {spec.procedure.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-slate-900">5. Observation Table</h3>
          {record.observations.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              No trials recorded yet. Record trials in the Simulation or Observations tab to populate this table.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200">
                    <th className="p-2">Trial</th>
                    {spec.tableColumns.map((c) => (
                      <th key={c.key} className="p-2 whitespace-nowrap">
                        {c.label} {c.unit !== '—' ? `(${c.unit})` : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {record.observations.map((row) => (
                    <tr key={row.id}>
                      <td className="p-2 font-semibold">#{row.trialNo}</td>
                      {spec.tableColumns.map((c) => {
                        const v = row.values[c.key];
                        return (
                          <td key={c.key} className="p-2">
                            {typeof v === 'number' && c.decimals !== undefined
                              ? v.toFixed(c.decimals)
                              : String(v ?? '—')}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">
            6. Sample Calculations & Operating Evaluation (Current Trial)
          </h3>
          <p className="text-xs font-medium text-slate-700">{output.statusMessage}</p>
          <div className="space-y-2">
            {output.equations.map((eq, idx) => (
              <div key={idx} className="border border-slate-200 rounded-lg p-3 text-xs">
                <p className="font-semibold text-slate-900">{eq.title}</p>
                <p className="font-mono text-slate-600 mt-0.5">{eq.formula}</p>
                <p className="font-mono text-slate-700 mt-0.5">{eq.substitution}</p>
                <p className="font-mono font-semibold text-slate-900 mt-1">
                  Result = {eq.result} {eq.unit}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="print-break-before space-y-3">
          <h3 className="text-sm font-bold text-slate-900">7. Experimental & Analytical Graphs</h3>
          <GraphPanel spec={spec} rows={record.observations} output={output} />
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">8. Results & Conclusion</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {output.metrics.slice(0, 4).map((m) => (
              <div key={m.key} className="border border-slate-200 rounded-lg p-2.5">
                <p className="text-[11px] text-slate-500">{m.label}</p>
                <p className="text-sm font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                  {m.value} <span className="text-xs font-normal text-slate-500">{m.unit}</span>
                </p>
              </div>
            ))}
          </div>
          <p className="text-sm text-slate-800 leading-relaxed pt-2">
            {record.conclusion}
          </p>
        </section>

        <section className="print-avoid-break space-y-2">
          <h3 className="text-sm font-bold text-slate-900">9. Viva Voce Review Questions</h3>
          <ol className="list-decimal pl-5 text-xs text-slate-700 space-y-1.5">
            {spec.vivaQuestions.slice(0, 5).map((q) => (
              <li key={q.id}>
                <span className="font-medium text-slate-900">{q.question}</span>
              </li>
            ))}
          </ol>
        </section>
      </article>
    </div>
  );
};
