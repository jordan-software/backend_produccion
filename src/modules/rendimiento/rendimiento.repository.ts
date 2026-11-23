import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, SelectQueryBuilder } from 'typeorm';

/** Filtros comunes de las consultas de cosechas. */
export interface FiltroCosechas {
  desde: string; // AAAA-MM-DD
  hasta: string; // AAAA-MM-DD
  estados: string[]; // REGISTRADO, VALIDADO
}

/** Totales de un grupo de cosechas (tal como los devuelve PostgreSQL). */
export interface FilaTotales {
  cosechas: string;
  frutos: string | null;
  peso: string | null;
  descartados: string | null;
  buenas: string;
  con_calidad: string;
  ultima: string | null;
}

/**
 * Fecha de la cosecha: la fecha de realización (fecha_1). Los registros
 * antiguos sin fecha_1 usan el día en que se finalizó la tarea.
 */
const FECHA_COSECHA =
  "COALESCE(r.fecha_1, (t.fecha_finalizacion AT TIME ZONE 'America/Guayaquil')::date, t.fecha_fin)";

/** Totales que se calculan en todas las consultas de rendimiento. */
const TOTALES: [string, string][] = [
  ['COUNT(*)', 'cosechas'],
  ['SUM(r.entero_1)', 'frutos'],
  ['SUM(r.decimal_1)', 'peso'],
  ['SUM(r.entero_2)', 'descartados'],
  ["COUNT(*) FILTER (WHERE r.texto_2 = 'BUENA')", 'buenas'],
  ['COUNT(r.texto_2)', 'con_calidad'],
  [`TO_CHAR(MAX(${FECHA_COSECHA}), 'YYYY-MM-DD')`, 'ultima'],
];

/**
 * HU02 – Consultas de producción por planta y por lote.
 * Solo lectura sobre las tablas del ERP (registros, tareas, plantas, lotes, terrenos).
 * Una cosecha = un registro de una tarea de tipo «Cosecha»:
 *   entero_1 frutos cosechados · decimal_1 peso (kg) · entero_2 frutos descartados
 *   texto_1 madurez · texto_2 calidad · fecha_1 fecha de realización
 */
@Injectable()
export class RendimientoRepository {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Registros de cosecha dentro del período y con los estados pedidos. */
  private cosechas(f: FiltroCosechas): SelectQueryBuilder<any> {
    return this.ds
      .createQueryBuilder()
      .from('registros', 'r')
      .innerJoin('tareas', 't', 't.id = r.tarea_id')
      .innerJoin('tipos_tarea', 'tt', 'tt.id = t.tipo_tarea_id')
      .where("LOWER(tt.nombre_tarea) = 'cosecha'")
      .andWhere('r.estado IN (:...estados)', { estados: f.estados })
      .andWhere(`${FECHA_COSECHA} BETWEEN :desde AND :hasta`, { desde: f.desde, hasta: f.hasta });
  }

  private conTotales(qb: SelectQueryBuilder<any>): SelectQueryBuilder<any> {
    TOTALES.forEach(([expr, alias], i) => (i === 0 ? qb.select(expr, alias) : qb.addSelect(expr, alias)));
    return qb;
  }

  // ------------------------------------------------------------ lotes

  /** Lotes con su terreno, número de plantas y cosechas registradas (no anuladas). */
  lotes() {
    return this.ds
      .createQueryBuilder()
      .from('lotes', 'l')
      .innerJoin('terrenos', 'te', 'te.id = l.terreno_id')
      .select('l.id', 'id')
      .addSelect('l.codigo_lote', 'codigo')
      .addSelect('l.nombre_lote', 'nombre')
      .addSelect('l.estado', 'estado')
      .addSelect('l.etapa', 'etapa')
      .addSelect('te.id', 'terreno_id')
      .addSelect('te.codigo', 'terreno_codigo')
      .addSelect('te.nombre', 'terreno_nombre')
      .addSelect('te.estado', 'terreno_estado')
      .addSelect((sq) => sq.select('COUNT(*)').from('plantas', 'p').where('p.lote_id = l.id'), 'plantas')
      .addSelect(
        (sq) =>
          sq
            .select('COUNT(*)')
            .from('registros', 'r')
            .innerJoin('tareas', 't', 't.id = r.tarea_id')
            .innerJoin('tipos_tarea', 'tt', 'tt.id = t.tipo_tarea_id')
            .where('t.lote_id = l.id')
            .andWhere("LOWER(tt.nombre_tarea) = 'cosecha'")
            .andWhere("r.estado <> 'ANULADO'"),
        'cosechas',
      )
      .orderBy('te.codigo')
      .addOrderBy('l.codigo_lote')
      .getRawMany();
  }

  /** Un lote con su terreno. */
  lote(id: number) {
    return this.ds
      .createQueryBuilder()
      .from('lotes', 'l')
      .innerJoin('terrenos', 'te', 'te.id = l.terreno_id')
      .select('l.id', 'id')
      .addSelect('l.codigo_lote', 'codigo')
      .addSelect('l.nombre_lote', 'nombre')
      .addSelect('l.estado', 'estado')
      .addSelect('l.etapa', 'etapa')
      .addSelect('te.id', 'terreno_id')
      .addSelect('te.codigo', 'terreno_codigo')
      .addSelect('te.nombre', 'terreno_nombre')
      .where('l.id = :id', { id })
      .getRawOne();
  }

  /** Plantas del lote (todas, tengan o no cosechas). */
  plantasDelLote(loteId: number) {
    return this.ds
      .createQueryBuilder()
      .from('plantas', 'p')
      .select('p.id', 'id')
      .addSelect('p.codigo_planta', 'codigo')
      .addSelect('p.fila', 'fila')
      .addSelect('p.columna', 'columna')
      .addSelect('p.estado_planta', 'estado')
      .where('p.lote_id = :loteId', { loteId })
      .orderBy('p.fila')
      .addOrderBy('p.columna')
      .getRawMany();
  }

  /** Totales de cosecha de cada planta del lote. */
  totalesPorPlanta(loteId: number, f: FiltroCosechas): Promise<(FilaTotales & { planta_id: number })[]> {
    const qb = this.conTotales(this.cosechas(f))
      .addSelect('r.planta_id', 'planta_id')
      .andWhere('t.lote_id = :loteId', { loteId })
      .andWhere('r.planta_id IS NOT NULL')
      .groupBy('r.planta_id');
    return qb.getRawMany();
  }

  /** Totales del lote: con planta, sin planta (cosechas de todo el lote) o ambos. */
  totalesDelLote(loteId: number, f: FiltroCosechas, alcance: 'todo' | 'sinPlanta'): Promise<FilaTotales> {
    const qb = this.conTotales(this.cosechas(f)).andWhere('t.lote_id = :loteId', { loteId });
    if (alcance === 'sinPlanta') qb.andWhere('r.planta_id IS NULL');
    return qb.getRawOne() as Promise<FilaTotales>;
  }

  /** Producción por mes de un lote o de una planta. */
  porMes(f: FiltroCosechas, donde: { loteId?: number; plantaId?: number }) {
    const qb = this.cosechas(f)
      .select(`TO_CHAR(DATE_TRUNC('month', ${FECHA_COSECHA}), 'YYYY-MM')`, 'mes')
      .addSelect('COUNT(*)', 'cosechas')
      .addSelect('SUM(r.entero_1)', 'frutos')
      .addSelect('SUM(r.decimal_1)', 'peso')
      .addSelect('SUM(r.entero_2)', 'descartados');
    if (donde.loteId) qb.andWhere('t.lote_id = :loteId', { loteId: donde.loteId });
    if (donde.plantaId) qb.andWhere('r.planta_id = :plantaId', { plantaId: donde.plantaId });
    return qb.groupBy('mes').orderBy('mes').getRawMany();
  }

  /** Opciones (valor → etiqueta) de los campos de lista de la Cosecha: madurez y calidad. */
  async opcionesCosecha(): Promise<Record<string, Record<string, string>>> {
    const filas: { campo: string; opciones: { valor: string; etiqueta: string }[] | null }[] = await this.ds
      .createQueryBuilder()
      .from('tipos_tarea_campos', 'c')
      .innerJoin('tipos_tarea', 'tt', 'tt.id = c.tipo_tarea_id')
      .select('c.campo', 'campo')
      .addSelect('c.opciones', 'opciones')
      .where("LOWER(tt.nombre_tarea) = 'cosecha'")
      .andWhere('c.opciones IS NOT NULL')
      .getRawMany();
    const mapa: Record<string, Record<string, string>> = {};
    for (const f of filas) {
      mapa[f.campo] = Object.fromEntries((f.opciones ?? []).map((o) => [o.valor, o.etiqueta]));
    }
    return mapa;
  }

  // ------------------------------------------------------------ plantas

  /** Una planta con su lote y terreno. */
  planta(id: number) {
    return this.ds
      .createQueryBuilder()
      .from('plantas', 'p')
      .innerJoin('lotes', 'l', 'l.id = p.lote_id')
      .innerJoin('terrenos', 'te', 'te.id = l.terreno_id')
      .select('p.id', 'id')
      .addSelect('p.codigo_planta', 'codigo')
      .addSelect('p.fila', 'fila')
      .addSelect('p.columna', 'columna')
      .addSelect('p.estado_planta', 'estado')
      .addSelect("TO_CHAR(p.fecha_siembra, 'YYYY-MM-DD')", 'fecha_siembra')
      .addSelect('l.id', 'lote_id')
      .addSelect('l.codigo_lote', 'lote_codigo')
      .addSelect('l.nombre_lote', 'lote_nombre')
      .addSelect('te.nombre', 'terreno_nombre')
      .where('p.id = :id', { id })
      .getRawOne();
  }

  /** Totales de una planta. */
  totalesDePlanta(plantaId: number, f: FiltroCosechas): Promise<FilaTotales> {
    return this.conTotales(this.cosechas(f))
      .andWhere('r.planta_id = :plantaId', { plantaId })
      .getRawOne() as Promise<FilaTotales>;
  }

  /** Cada cosecha de la planta, de la más reciente a la más antigua. */
  cosechasDePlanta(plantaId: number, f: FiltroCosechas) {
    return this.cosechas(f)
      .leftJoin('usuarios', 'u', 'u.id = r.usuario_id')
      .select('r.id', 'id')
      .addSelect(`TO_CHAR(${FECHA_COSECHA}, 'YYYY-MM-DD')`, 'fecha')
      .addSelect('r.entero_1', 'frutos')
      .addSelect('r.decimal_1', 'peso')
      .addSelect('r.entero_2', 'descartados')
      .addSelect('r.texto_1', 'madurez')
      .addSelect('r.texto_2', 'calidad')
      .addSelect('r.descripcion', 'observaciones')
      .addSelect('r.estado', 'estado')
      .addSelect('r.tarea_id', 'tarea_id')
      .addSelect("CONCAT_WS(' ', u.nombres, u.apellidos)", 'estudiante')
      .andWhere('r.planta_id = :plantaId', { plantaId })
      .orderBy(FECHA_COSECHA, 'DESC')
      .addOrderBy('r.id', 'DESC')
      .getRawMany();
  }
}
