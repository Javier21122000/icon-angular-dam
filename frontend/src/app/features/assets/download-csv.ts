export function csvFilename(disposition: string | null): string {
  const name = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  return name && /^icon-export-[\d-]+\.csv$/.test(name) ? name : 'icon-export.csv';
}
export function downloadCsv(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
