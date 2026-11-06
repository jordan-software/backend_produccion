import { BadRequestException } from '@nestjs/common';
import { CampoErp } from '../../externos/erp.types';

/** Valores listos para guardar, por nombre de columna. */
export interface ValoresRegistro {
  entero_1?: number;
  entero_2?: number;
  entero_3?: number;
  decimal_1?: number;
  decimal_2?: number;
  texto_1?: string;
  texto_2?: string;
  descripcion?: string;
  fecha_1?: string;
  fecha_2?: string;
}

/**
 * Valida los valores que mandó la app contra los "campos" de la tarea (ERP):
 * solo columnas con etiqueta, obligatorios, tipo de dato y opciones válidas.
 * fecha_1 = fecha de realización (la pone el backend).
 */
export function validarCampos(
  campos: CampoErp[],
  valores: Record<string, unknown>,
  fechaRealizacion: string,
): ValoresRegistro {
  const errores: string[] = [];
  const resultado: Record<string, string | number> = { fecha_1: fechaRealizacion.slice(0, 10) };
  const permitidos = new Set(campos.map((c) => c.campo));

  for (const clave of Object.keys(valores)) {
    if (clave === 'descripcion' || clave === 'fecha_1') continue;
    if (!permitidos.has(clave)) errores.push(`El campo "${clave}" no corresponde a este tipo de tarea`);
  }

  for (const c of campos) {
    if (c.campo === 'fecha_1') continue;
    const crudo = valores[c.campo];
    if (crudo === undefined || crudo === null || crudo === '') {
      if (c.obligatorio) errores.push(`"${c.etiqueta}" es obligatorio`);
      continue;
    }

    const tipo = c.campo.split('_')[0]; // entero | decimal | texto | fecha
    if (tipo === 'entero') {
      const n = Number(crudo);
      if (!Number.isInteger(n) || n < 0) errores.push(`"${c.etiqueta}" debe ser un número entero`);
      else resultado[c.campo] = n;
    } else if (tipo === 'decimal') {
      const n = Number(crudo);
      if (!Number.isFinite(n) || n < 0) errores.push(`"${c.etiqueta}" debe ser un número`);
      else resultado[c.campo] = Math.round(n * 100) / 100;
    } else if (tipo === 'fecha') {
      if (typeof crudo !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(crudo)) {
        errores.push(`"${c.etiqueta}" debe tener el formato AAAA-MM-DD`);
      } else resultado[c.campo] = crudo;
    } else {
      const texto = String(crudo).trim();
      if (texto.length > 255) {
        errores.push(`"${c.etiqueta}" no puede pasar de 255 caracteres`);
      } else if (c.opciones?.length && !c.opciones.some((o) => o.valor === texto)) {
        errores.push(`"${c.etiqueta}" debe ser: ${c.opciones.map((o) => o.etiqueta).join(', ')}`);
      } else resultado[c.campo] = texto;
    }
  }

  const descripcion = valores['descripcion'];
  if (descripcion !== undefined && descripcion !== null && String(descripcion).trim() !== '') {
    const texto = String(descripcion).trim();
    if (texto.length > 2000) errores.push('Las observaciones no pueden pasar de 2000 caracteres');
    else resultado.descripcion = texto;
  }

  if (errores.length) throw new BadRequestException(errores);
  return resultado as ValoresRegistro;
}
