export interface ImportedFiles {
  files: File[];
  paths: Map<File, string>;
  errors: string[];
}
/** Capture entries synchronously: the browser protects DataTransfer after drop returns. */
export function filesFromDrop(
  data: DataTransfer,
  onRead: (count: number) => void = () => {},
): Promise<ImportedFiles> {
  const items = Array.from(data.items ?? []).filter((item) => item.kind === 'file');
  const entries = items.map((item) => {
    const compatible = item as DataTransferItem & { getAsEntry?: () => FileSystemEntry | null };
    return {
      entry: compatible.getAsEntry?.() ?? item.webkitGetAsEntry?.() ?? null,
      file: item.getAsFile(),
    };
  });
  const fallback = Array.from(data.files ?? []);
  return read();
  async function read() {
    const result: ImportedFiles = { files: [], paths: new Map(), errors: [] };
    const add = (file: File, path: string) => {
      result.files.push(file);
      result.paths.set(file, path);
      onRead(result.files.length);
    };
    async function visit(entry: FileSystemEntry, path: string): Promise<void> {
      try {
        if (entry.isFile) {
          const file = await new Promise<File>((resolve, reject) =>
            (entry as FileSystemFileEntry).file(resolve, reject),
          );
          add(file, path);
        } else if (entry.isDirectory) {
          const reader = (entry as FileSystemDirectoryEntry).createReader();
          // Chromium can return batches of 100. Continue until an empty batch.
          while (true) {
            const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
              reader.readEntries(resolve, reject),
            );
            if (!batch.length) break;
            for (const child of batch) await visit(child, path + '/' + child.name);
          }
        }
      } catch {
        result.errors.push(
          `Impossibile leggere “${path}”. Controlla i permessi e riprova la selezione.`,
        );
      }
    }
    if (entries.length) {
      for (const item of entries) {
        if (item.entry) await visit(item.entry, item.entry.name);
        else if (item.file) add(item.file, item.file.webkitRelativePath || item.file.name);
      }
    } else for (const file of fallback) add(file, file.webkitRelativePath || file.name);
    return result;
  }
}
