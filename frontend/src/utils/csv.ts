/** CSV 单元格值类型 */
type CsvCell = string | number | null | undefined;

/**
 * 前端生成 CSV 并触发下载（带 BOM，保证 Excel 打开中文不乱码）。
 */
export function downloadCsv(filename: string, headers: string[], rows: CsvCell[][]): void {
  const escapeCell = (value: CsvCell): string => {
    const text = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(text)) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };

  const lines = [headers.map(escapeCell).join(','), ...rows.map((row) => row.map(escapeCell).join(','))];
  const content = `\uFEFF${lines.join('\r\n')}`;

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
