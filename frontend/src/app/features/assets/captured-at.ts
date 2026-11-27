/** Ora civile EXIF: mai passare da Date o applicare un fuso. */
export function formatCapturedAt(value: string | null): string {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/);
  return match
    ? `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}:${match[6]}`
    : 'Non disponibile';
}
