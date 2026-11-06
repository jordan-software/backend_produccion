const PALABRAS: [string, string][] = [
  ['FLORACION', 'FLORACION'],
  ['FRUCTIFICACION', 'FRUCTIFICACION'],
  ['MADUREZ', 'MADUREZ'],
  ['COSECHA', 'COSECHA'],
  ['RIEGO', 'RIEGO'],
  ['FERTILIZ', 'FERTILIZACION'],
  ['SIEMBRA', 'SIEMBRA'],
  ['PREPARACION', 'PREPARACION_SUELO'],
];

/** Etapa que usa la app para el chip de color (OTRA si no coincide). */
export function etapaDe(nombreTipo: string): string {
  const n = nombreTipo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return PALABRAS.find(([palabra]) => n.includes(palabra))?.[1] ?? 'OTRA';
}
