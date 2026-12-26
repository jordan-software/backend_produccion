/** Formas que devuelve el ERP agronómico (guía v11). */

export interface OpcionCampo {
  valor: string;
  etiqueta: string;
}

export interface CampoErp {
  campo: string; // entero_1, texto_1, fecha_1...
  etiqueta: string;
  unidad: string | null;
  obligatorio: boolean;
  opciones: OpcionCampo[] | null;
}

export interface PlantaErp {
  id: number;
  codigo_planta: string;
}

export interface RegistroErp {
  id: number;
  planta_id: number | null;
  estado: 'REGISTRADO' | 'VALIDADO' | 'ANULADO';
  uuid: string | null;
}

export type EstadoTareaErp = 'PENDIENTE' | 'EN_PROCESO' | 'FINALIZADA' | 'CANCELADA';

export interface TareaErp {
  id: number;
  estado: EstadoTareaErp;
  usuario_id: number;
  /** Actividad del docente: sus tareas (una por estudiante) forman el grupo. */
  planificacion_id: number | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  tipo_tarea_id: number;
  tipo: string;
  app_registro: 'PRODUCCION' | 'SANIDAD';
  lote_id: number;
  lote: string;
  plantas: PlantaErp[];
  campos: CampoErp[];
  registros: RegistroErp[];
  /** v13: fotos de evidencia que exige la tarea y las que ya cuentan. */
  fotos_minimas?: number;
  fotos_visibles?: number;
}
