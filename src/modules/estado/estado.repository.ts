import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FiltroCosechas } from '../rendimiento/rendimiento.repository';

/** Fecha de realización de un registro (igual que en rendimiento). */
const FECHA_REGISTRO =
  "COALESCE(r.fecha_1, (t.fecha_finalizacion AT TIME ZONE 'America/Guayaquil')::date, t.fecha_fin)";

/** Día local (Ecuador) de una columna timestamptz. */
const dia = (col: string) => `(${col} AT TIME ZONE 'America/Guayaquil')::date`;

/**
 * HU04 – Consultas del estado del cultivo.
 * Solo lectura sobre tablas de otros módulos del sistema:
 *   plantas, registros, tareas (Gestión agronómica y Producción)
 *   fito_afectaciones, fito_catalogo (Fitosanitario)
 *   dispositivos, sensores, lecturas (Monitoreo ambiental)
 *   tarea_insumos, insumos (Gestión agronómica)
 */
@Injectable()
export class EstadoRepository {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Cantidad de plantas del lote por estado (EN_PRODUCCION, ACTIVA, ENFERMA, INACTIVA…). */
  plantasPorEstado(loteId: number): Promise<{ estado: string; total: string }[]> {
    return this.ds
      .createQueryBuilder()
      .from('plantas', 'p')
      .select('p.estado_planta', 'estado')
      .addSelect('COUNT(*)', 'total')
      .where('p.lote_id = :loteId', { loteId })
      .groupBy('p.estado_planta')
      .getRawMany();
  }

  /** Actividades registradas en el período, por tipo de tarea (etapas del ciclo). */
  actividades(loteId: number, f: FiltroCosechas) {
    return this.ds
      .createQueryBuilder()
      .from('registros', 'r')
      .innerJoin('tareas', 't', 't.id = r.tarea_id')
      .innerJoin('tipos_tarea', 'tt', 'tt.id = t.tipo_tarea_id')
      .select('tt.id', 'tipo_id')
      .addSelect('tt.nombre_tarea', 'tipo')
      .addSelect('COUNT(*)', 'registros')
      .addSelect('COUNT(DISTINCT r.planta_id)', 'plantas')
      .addSelect('COUNT(*) FILTER (WHERE r.planta_id IS NULL)', 'de_lote')
      .addSelect(`TO_CHAR(MAX(${FECHA_REGISTRO}), 'YYYY-MM-DD')`, 'ultima')
      .where('t.lote_id = :loteId', { loteId })
      .andWhere('r.estado IN (:...estados)', { estados: f.estados })
      .andWhere(`${FECHA_REGISTRO} BETWEEN :desde AND :hasta`, { desde: f.desde, hasta: f.hasta })
      .groupBy('tt.id')
      .addGroupBy('tt.nombre_tarea')
      .orderBy('ultima', 'DESC')
      .getRawMany();
  }

  /** Eventos fitosanitarios del lote hasta la fecha «hasta» (detecciones, tratamientos y seguimientos). */
  eventosSanidad(loteId: number, hasta: string) {
    return this.ds
      .createQueryBuilder()
      .from('fito_afectaciones', 'a')
      .innerJoin('plantas', 'p', 'p.id = a.planta_id')
      .leftJoin('fito_catalogo', 'c', 'c.id = a.catalogo_id')
      .leftJoin('insumos', 'i', 'i.id = a.insumo_id')
      .select('a.id', 'id')
      .addSelect('a.tipo_evento', 'tipo_evento')
      .addSelect('a.afectacion_id', 'afectacion_id')
      .addSelect('a.planta_id', 'planta_id')
      .addSelect('p.codigo_planta', 'planta_codigo')
      .addSelect('p.fila', 'fila')
      .addSelect('p.columna', 'columna')
      .addSelect('c.tipo', 'catalogo_tipo')
      .addSelect('c.nombre_comun', 'catalogo_nombre')
      .addSelect('a.severidad', 'severidad')
      .addSelect(`TO_CHAR(${dia('a.fecha')}, 'YYYY-MM-DD')`, 'fecha')
      .addSelect('i.nombre', 'insumo')
      .addSelect('a.dosis', 'dosis')
      .addSelect('a.dosis_unidad', 'dosis_unidad')
      .addSelect('a.resultado', 'resultado')
      .addSelect('a.observacion', 'observacion')
      .where('a.lote_id = :loteId', { loteId })
      .andWhere("a.estado <> 'ANULADO'")
      .andWhere(`${dia('a.fecha')} <= :hasta`, { hasta })
      .orderBy('a.fecha')
      .addOrderBy('a.id')
      .getRawMany();
  }

  /** Estaciones de monitoreo activas del lote. */
  estaciones(loteId: number): Promise<{ id: number; nombre: string | null }[]> {
    return this.ds
      .createQueryBuilder()
      .from('dispositivos', 'd')
      .select('d.id', 'id')
      .addSelect('d.nombre', 'nombre')
      .where('d.lote_id = :loteId', { loteId })
      .andWhere('d.activo = true')
      .orderBy('d.id')
      .getRawMany();
  }

  /** Resumen de cada sensor de las estaciones en el período. */
  resumenSensores(dispositivos: number[], f: FiltroCosechas) {
    const fuera = '(l.valor < s.umbral_min OR l.valor > s.umbral_max)';
    return this.ds
      .createQueryBuilder()
      .from('sensores', 's')
      .leftJoin(
        'lecturas',
        'l',
        `l.sensor_id = s.id AND ${dia('l.fecha_registro')} BETWEEN :desde AND :hasta`,
        { desde: f.desde, hasta: f.hasta },
      )
      .select('s.id', 'id')
      .addSelect('s.dispositivo_id', 'dispositivo_id')
      .addSelect('s.tipo', 'tipo')
      .addSelect('s.unidad', 'unidad')
      .addSelect('s.umbral_min', 'umbral_min')
      .addSelect('s.umbral_max', 'umbral_max')
      .addSelect('COUNT(l.id)', 'lecturas')
      .addSelect('ROUND(AVG(l.valor), 2)', 'promedio')
      .addSelect('MIN(l.valor)', 'minimo')
      .addSelect('MAX(l.valor)', 'maximo')
      .addSelect(`COUNT(l.id) FILTER (WHERE ${fuera})`, 'fuera')
      .addSelect(`COUNT(DISTINCT ${dia('l.fecha_registro')}) FILTER (WHERE ${fuera})`, 'dias_fuera')
      .addSelect(`TO_CHAR(MAX(l.fecha_registro) AT TIME ZONE 'America/Guayaquil', 'YYYY-MM-DD HH24:MI')`, 'ultima')
      .where('s.dispositivo_id IN (:...dispositivos)', { dispositivos })
      // En la web solo se muestran temperatura y humedad (el pH ya no se usa).
      .andWhere("s.tipo IN ('TEMPERATURA', 'HUMEDAD')")
      .groupBy('s.id')
      .orderBy('s.id')
      .getRawMany();
  }

  /** Promedio, mínimo y máximo por día de los sensores indicados. */
  seriePorDia(sensores: number[], f: FiltroCosechas) {
    return this.ds
      .createQueryBuilder()
      .from('lecturas', 'l')
      .select('l.sensor_id', 'sensor_id')
      .addSelect(`TO_CHAR(${dia('l.fecha_registro')}, 'YYYY-MM-DD')`, 'dia')
      .addSelect('ROUND(AVG(l.valor), 2)', 'promedio')
      .addSelect('MIN(l.valor)', 'minimo')
      .addSelect('MAX(l.valor)', 'maximo')
      .where('l.sensor_id IN (:...sensores)', { sensores })
      .andWhere(`${dia('l.fecha_registro')} BETWEEN :desde AND :hasta`, { desde: f.desde, hasta: f.hasta })
      .groupBy('l.sensor_id')
      .addGroupBy('dia')
      .orderBy('dia')
      .getRawMany();
  }

  /**
   * Insumos usados en las tareas del lote en el período. De cada tarea se toma
   * el último total reportado por insumo (el ERP guarda el acumulado de la tarea).
   */
  insumosUsados(loteId: number, f: FiltroCosechas) {
    return this.ds
      .createQueryBuilder()
      .from(
        (sq) =>
          sq
            .from('tarea_insumos', 'ti')
            .innerJoin('tareas', 't', 't.id = ti.tarea_id')
            .innerJoin('tipos_tarea', 'tt', 'tt.id = t.tipo_tarea_id')
            .select('DISTINCT ON (ti.tarea_id, ti.insumo_id) ti.tarea_id', 'tarea_id')
            .addSelect('ti.insumo_id', 'insumo_id')
            .addSelect('ti.cantidad_usada', 'cantidad')
            .addSelect(dia('ti.fecha_uso'), 'fecha')
            .addSelect('tt.nombre_tarea', 'tipo')
            .where('t.lote_id = :loteId', { loteId })
            .andWhere(`${dia('ti.fecha_uso')} BETWEEN :desde AND :hasta`, { desde: f.desde, hasta: f.hasta })
            .orderBy('ti.tarea_id')
            .addOrderBy('ti.insumo_id')
            .addOrderBy('ti.fecha_uso', 'DESC')
            .addOrderBy('ti.id', 'DESC'),
        'u',
      )
      .innerJoin('insumos', 'i', 'i.id = u.insumo_id')
      .select('i.id', 'id')
      .addSelect('i.nombre', 'nombre')
      .addSelect('i.categoria', 'categoria')
      .addSelect('i.unidad', 'unidad')
      .addSelect('SUM(u.cantidad)', 'cantidad')
      .addSelect('COUNT(*)', 'tareas')
      .addSelect("STRING_AGG(DISTINCT u.tipo, ', ')", 'actividades')
      .addSelect("TO_CHAR(MIN(u.fecha), 'YYYY-MM-DD')", 'primera')
      .addSelect("TO_CHAR(MAX(u.fecha), 'YYYY-MM-DD')", 'ultima')
      .groupBy('i.id')
      .orderBy('ultima', 'DESC')
      .getRawMany();
  }
}
