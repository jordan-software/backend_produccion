import { Registro } from '../entities/registro.entity';
import { TipoTareaCampo } from '../entities/tipo-tarea-campo.entity';

export interface DatoRegistro {
  clave: string;
  etiqueta: string;
  valor: string;
  unidad?: string;
  /** Valor tal cual se guardó (para que la app pueda editar el registro). */
  crudo?: string;
}

const PROPIEDAD: Record<string, keyof Registro> = {
  entero_1: 'entero1',
  entero_2: 'entero2',
  entero_3: 'entero3',
  decimal_1: 'decimal1',
  decimal_2: 'decimal2',
  texto_1: 'texto1',
  texto_2: 'texto2',
  fecha_2: 'fecha2',
};

/** Traduce las columnas del registro a "Etiqueta: valor" con las etiquetas del ERP. */
export function leerValores(campos: TipoTareaCampo[], r: Registro): DatoRegistro[] {
  const datos: DatoRegistro[] = [];

  for (const c of campos) {
    const propiedad = PROPIEDAD[c.campo];
    if (!propiedad) continue; // fecha_1 se muestra aparte
    const crudo = r[propiedad] as unknown;
    if (crudo === null || crudo === undefined || crudo === '') continue;

    let valor: string;
    const opcion = c.opciones?.find((o) => o.valor === crudo);
    if (opcion) valor = opcion.etiqueta;
    else if (c.campo.startsWith('decimal')) {
      valor = Number(crudo).toLocaleString('es-EC', { maximumFractionDigits: 2 });
    } else valor = String(crudo);

    datos.push({
      clave: c.campo,
      etiqueta: c.etiqueta,
      valor,
      crudo: crudo instanceof Date ? crudo.toISOString().slice(0, 10) : String(crudo),
      ...(c.unidad ? { unidad: c.unidad } : {}),
    });
  }

  if (r.descripcion) {
    datos.push({
      clave: 'observaciones',
      etiqueta: 'Observaciones',
      valor: r.descripcion,
      crudo: r.descripcion,
    });
  }
  return datos;
}
