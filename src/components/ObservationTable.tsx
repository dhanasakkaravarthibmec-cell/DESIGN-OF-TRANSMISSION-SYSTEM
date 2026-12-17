import React, { useState } from 'react';
import {
  Check,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { ExperimentSpec, ObservationRow } from '../types/lab';
import { recomputeRowFromMeasured } from '../engines/transmissionMath';
import { downloadObservationsCsv } from '../utils/csv';

interface Props {
  spec: ExperimentSpec;
  rows: ObservationRow[];
  currentDerivedRow: Record<string, number | string>;
  params: Record<string, number | string | boolean>;
  onRecordTrial: () => void;
  onUpdateRow: (rowId: string, newValues: Record<string, number | string>) => void;
  onDeleteRow: (rowId: string) => void;
  onResetRows: () => void;
}

export const ObservationTable: React.FC<Props> = ({
  spec,
  rows,
  currentDerivedRow,
  params,
  onRecordTrial,
  onUpdateRow,
  onDeleteRow,
  onResetRows,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, number | string>>({});
  const [confirmReset, setConfirmReset] = useState(false);

  const startEdit = (row: ObservationRow) => {
    setEditingId(row.id);
    setDraftValues({ ...row.values });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftValues({});
  };

  const saveEdit = (rowId: string) => {
    const recomputed = recomputeRowFromMeasured(spec.id, draftValues, params);
    onUpdateRow(rowId, recomputed);
    setEditingId(null);
    setDraftValues({});
  };

  const formatCell = (val: number | string | undefined, decimals?: number) => {
    if (val === undefined || val === null) return '—';
    if (typeof val === 'number' && decimals !== undefined) {
      return val.toFixed(decimals);
    }
    return String(val);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Observation & Calculation Table
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Measured inputs (editable) automatically compute derived design outputs using governing equations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRecordTrial}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Current Reading
          </button>

          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() =>
              downloadObservationsCsv(
                `${spec.id}-observations.csv`,
                spec.tableColumns,
                rows,
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {rows.length > 0 && !confirmReset && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}

          {confirmReset && (
            <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1">
              <span className="text-xs text-rose-800 font-medium">Clear all trials?</span>
              <button
                type="button"
                onClick={() => {
                  onResetRows();
                  setConfirmReset(false);
                }}
                className="px-2 py-1 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Preview Strip of Current Operating Point */}
      <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Active Bench Reading Ready: <strong className="text-slate-900 font-mono tabular-nums">{rows.length}</strong> trial{rows.length === 1 ? '' : 's'} recorded
        </span>
        <span className="font-mono tabular-nums text-slate-500">
          {spec.tableColumns
            .slice(0, 4)
            .map((c) => `${c.label}: ${formatCell(currentDerivedRow[c.key], c.decimals)} ${c.unit !== '—' ? c.unit : ''}`)
            .join(' · ')}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No experimental readings recorded yet.
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Adjust the simulation controls and click "Record Current Reading" to build your multi-trial observation log and generate plots.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3 whitespace-nowrap sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                  Trial
                </th>
                {spec.tableColumns.map((col) => (
                  <th key={col.key} className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="text-slate-800">{col.label}</span>
                      <span className="text-[10px] font-normal text-slate-500">
                        {col.unit !== '—' ? col.unit : ''} · {col.kind === 'measured' ? 'Measured' : 'Calculated'}
                      </span>
                    </div>
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right whitespace-nowrap no-print">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.map((row) => {
                const isEditing = editingId === row.id;
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-900 sticky left-0 bg-white border-r border-slate-100">
                      #{row.trialNo}
                    </td>
                    {spec.tableColumns.map((col) => {
                      const val = isEditing ? draftValues[col.key] : row.values[col.key];
                      const isEditableCell = isEditing && col.kind === 'measured' && col.editable;
                      return (
                        <td
                          key={col.key}
                          className={`py-2 px-3 font-mono tabular-nums whitespace-nowrap ${
                            col.kind === 'calculated'
                              ? 'text-slate-900 bg-teal-50/25 font-medium'
                              : 'text-slate-700'
                          }`}
                        >
                          {isEditableCell ? (
                            <input
                              type="number"
                              step="any"
                              value={val ?? ''}
                              onChange={(e) =>
                                setDraftValues((prev) => ({
                                  ...prev,
                                  [col.key]: Number(e.target.value),
                                }))
                              }
                              className="w-20 px-1.5 py-1 text-xs border border-teal-500 rounded bg-white text-slate-900 focus:outline-none"
                            />
                          ) : (
                            formatCell(val, col.decimals)
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right whitespace-nowrap no-print">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => saveEdit(row.id)}
                            title="Save & Recalculate"
                            className="p-1.5 rounded bg-teal-600 text-white hover:bg-teal-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            title="Cancel"
                            className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            title="Edit Measured Inputs"
                            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRow(row.id)}
                            title="Delete Trial"
                            className="p-1.5 rounded text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
