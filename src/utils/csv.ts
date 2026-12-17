import { ObservationRow, TableColumn } from '../types/lab';

export function downloadObservationsCsv(
  filename: string,
  columns: TableColumn[],
  rows: ObservationRow[],
): void {
  const header = [
    'Trial No.',
    'Recorded Timestamp',
    ...columns.map((c) => (c.unit && c.unit !== '—' ? `${c.label} (${c.unit})` : c.label)),
  ];

  const escapeCell = (val: string | number | undefined): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [header.map(escapeCell).join(',')];

  for (const row of rows) {
    const cells = [
      row.trialNo,
      row.timestamp,
      ...columns.map((c) => row.values[c.key] ?? ''),
    ];
    lines.push(cells.map(escapeCell).join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
