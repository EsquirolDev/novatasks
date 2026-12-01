const rtf = new Intl.RelativeTimeFormat('es-ES', { numeric: 'auto' });
const dayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

/** «ahora», «hace 5 minutos», «hace 3 horas», «ayer», «el 28 nov». Va detrás de «Anotada», «Actualizado»… */
export function ago(iso: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return 'ahora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 2) return rtf.format(-1, 'day');
  return `el ${dayMonth.format(new Date(iso))}`;
}

/** Clave de día local 'YYYY-MM-DD'. */
export function dayKey(iso: string): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date(iso));
}

/** Cabecera de grupo: «Hoy», «Ayer» o «28 nov». */
export function dayLabel(key: string): string {
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400_000).toISOString());
  if (key === today) return 'Hoy';
  if (key === yesterday) return 'Ayer';
  return dayMonth.format(new Date(`${key}T12:00:00`));
}

/** «martes 1 de diciembre» a partir de 'YYYY-MM-DD'. */
export function longDay(key: string): string {
  return longDate.format(new Date(`${key}T12:00:00`));
}
