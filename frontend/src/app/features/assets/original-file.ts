/** RFC 5987 UTF-8 takes precedence over the ASCII fallback. Never accept a path. */
export function originalFilename(disposition: string | null, mime: string): string {
  let name = '';
  const encoded = disposition?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      name = decodeURIComponent(encoded.trim());
    } catch {
      /* use ASCII fallback */
    }
  }
  if (!name)
    name =
      disposition?.match(/filename\s*=\s*"([^"]*)"/i)?.[1] ??
      disposition?.match(/filename\s*=\s*([^;]+)/i)?.[1]?.trim() ??
      '';
  return name && !/[\\/\x00-\x1f\x7f]/.test(name) && !/^\.+$/.test(name)
    ? name
    : mime.startsWith('image/png')
      ? 'originale.png'
      : 'originale.jpg';
}
