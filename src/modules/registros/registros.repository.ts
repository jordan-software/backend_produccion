import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, QueryFailedError, Repository } from 'typeorm';
import { EstadoRegistro, Registro } from './entities/registro.entity';
import { TipoTareaCampo } from './entities/tipo-tarea-campo.entity';
import { ValoresRegistro } from './campos/validar-campos';

export interface DatosRegistro {
  tareaId: number;
  plantaId: number | null; // null = todo el lote
  usuarioId: number;
  uuid: string;
  valores: ValoresRegistro;
}

/** Capa de acceso a datos: tabla registros (de Producción) y etiquetas (solo lectura). */
export interface FotoHistorial {
  id: number;
  uuid: string;
  tarea_id: number;
  registro_id: number | null;
  oculta: boolean;
  motivo_ocultar: string | null;
  tomada_en: string | null;
  url: string;
  url_miniatura: string;
}

export interface EvidenciaHistorial {
  fotosMinimas: number;
  fotos: FotoHistorial[];
}

/** Quién tiene cada planta de una actividad en grupo (su primer registro, aunque esté anulado). */
export interface DuenoPlanta {
  planificacionId: number;
  plantaId: number;
  tareaId: number;
  usuarioId: number;
  estudiante: string;
  /** Estado del último registro de esa planta en la tarea del dueño. */
  estado: EstadoRegistro;
}

export interface MiembroGrupo {
  planificacionId: number;
  tareaId: number;
  usuarioId: number;
  nombre: string;
}

@Injectable()
export class RegistrosRepository {
  constructor(
    @InjectRepository(Registro)
    private readonly repo: Repository<Registro>,
    @InjectRepository(TipoTareaCampo)
    private readonly campos: Repository<TipoTareaCampo>,
    private readonly dataSource: DataSource,
  ) {}

  buscarPorUuid(uuid: string): Promise<Registro | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /** Estado del ÚLTIMO registro (mayor id) de esa tarea y planta; null si no hay ninguno. */
  async ultimoEstado(tareaId: number, plantaId: number | null): Promise<EstadoRegistro | null> {
    const fila = await this.repo.findOne({
      select: { id: true, estado: true },
      where: { tareaId, plantaId: plantaId ?? IsNull() },
      order: { id: 'DESC' },
    });
    return fila?.estado ?? null;
  }

  /**
   * Guarda el resultado de una planta (o de todo el lote):
   *  - si hay uno REGISTRADO → UPDATE (corrección antes de que el docente lo revise)
   *  - si no (no hay, o el último está ANULADO) → INSERT de una fila nueva
   *  - si el uuid ya existe (reenvío sin conexión) → no duplica
   */
  async guardar(d: DatosRegistro): Promise<number> {
    const columnas = aColumnas(d.valores);
    try {
      return await this.dataSource.transaction(async (m) => {
        const actualizar = m
          .createQueryBuilder()
          .update(Registro)
          .set(columnas)
          .where('tarea_id = :tareaId', { tareaId: d.tareaId })
          .andWhere("estado = 'REGISTRADO'");
        if (d.plantaId === null) actualizar.andWhere('planta_id IS NULL');
        else actualizar.andWhere('planta_id = :plantaId', { plantaId: d.plantaId });

        const actualizados = (await actualizar.returning(['id']).execute()).raw as { id: number }[];
        if (actualizados.length > 0) return actualizados[0].id;

        const insertados = (
          await m
            .createQueryBuilder()
            .insert()
            .into(Registro)
            .values({
              tareaId: d.tareaId,
              plantaId: d.plantaId,
              usuarioId: d.usuarioId,
              uuid: d.uuid,
              estado: 'REGISTRADO',
              ...columnas,
            })
            .orIgnore() // ON CONFLICT DO NOTHING (mismo uuid = ya estaba guardado)
            .returning(['id'])
            .execute()
        ).raw as { id: number }[];
        if (insertados.length > 0) return insertados[0].id;

        const existente = await m.findOne(Registro, { where: { uuid: d.uuid } });
        if (existente) return existente.id;
        throw new ConflictException('Ya hay un registro por revisar de esta planta en esta tarea');
      });
    } catch (e) {
      throw traducirError(e);
    }
  }

  /** Plantas cuyo ÚLTIMO registro no está anulado (por revisar o validado). */
  async plantasRegistradas(tareaId: number): Promise<Set<number>> {
    const filas: { planta_id: number }[] = await this.dataSource.query(
      `SELECT planta_id
         FROM (SELECT DISTINCT ON (planta_id) planta_id, estado
                 FROM registros
                WHERE tarea_id = $1 AND planta_id IS NOT NULL
                ORDER BY planta_id, id DESC) ultimos
        WHERE estado <> 'ANULADO'`,
      [tareaId],
    );
    return new Set(filas.map((f) => Number(f.planta_id)));
  }

  // ------------------------------------------------------------ tareas en grupo

  /**
   * Dueño de cada planta en las actividades dadas: la tarea (estudiante) que la
   * registró primero. Cuenta aunque su último registro esté anulado: le toca a
   * esa misma persona corregirlo. Las tareas canceladas no cuentan.
   */
  async duenosDePlantas(planificacionIds: number[]): Promise<DuenoPlanta[]> {
    if (!planificacionIds.length) return [];
    const filas: {
      planificacion_id: number;
      planta_id: number;
      tarea_id: number;
      usuario_id: number;
      estudiante: string | null;
      estado: EstadoRegistro;
    }[] = await this.dataSource.query(
      `SELECT DISTINCT ON (u.planificacion_id, u.planta_id)
              u.planificacion_id, u.planta_id, u.tarea_id, u.usuario_id, u.estudiante, u.estado
         FROM (SELECT DISTINCT ON (rg.tarea_id, rg.planta_id)
                      t.planificacion_id, rg.planta_id, rg.tarea_id, t.usuario_id,
                      trim(e.nombres || ' ' || e.apellidos) AS estudiante, rg.estado::text AS estado,
                      min(rg.id) OVER (PARTITION BY rg.tarea_id, rg.planta_id) AS primero
                 FROM registros rg
                 JOIN tareas t ON t.id = rg.tarea_id
                 JOIN usuarios e ON e.id = t.usuario_id
                WHERE t.planificacion_id = ANY($1) AND t.estado::text <> 'CANCELADA'
                  AND rg.planta_id IS NOT NULL
                ORDER BY rg.tarea_id, rg.planta_id, rg.id DESC) u
        ORDER BY u.planificacion_id, u.planta_id, u.primero`,
      [planificacionIds],
    );
    return filas.map((f) => ({
      planificacionId: Number(f.planificacion_id),
      plantaId: Number(f.planta_id),
      tareaId: Number(f.tarea_id),
      usuarioId: Number(f.usuario_id),
      estudiante: f.estudiante ?? '',
      estado: f.estado,
    }));
  }

  /** Tareas (con su estudiante) de las actividades dadas, sin las canceladas. */
  async miembrosDeGrupos(planificacionIds: number[]): Promise<MiembroGrupo[]> {
    if (!planificacionIds.length) return [];
    const filas: { planificacion_id: number; tarea_id: number; usuario_id: number; nombre: string | null }[] =
      await this.dataSource.query(
      `SELECT t.planificacion_id, t.id AS tarea_id, t.usuario_id, trim(e.nombres || ' ' || e.apellidos) AS nombre
         FROM tareas t JOIN usuarios e ON e.id = t.usuario_id
        WHERE t.planificacion_id = ANY($1) AND t.estado::text <> 'CANCELADA'
        ORDER BY e.apellidos, e.nombres`,
      [planificacionIds],
    );
    return filas.map((f) => ({
      planificacionId: Number(f.planificacion_id),
      tareaId: Number(f.tarea_id),
      usuarioId: Number(f.usuario_id),
      nombre: f.nombre ?? '',
    }));
  }

  /** Tareas abiertas (o finalizadas hace poco) del estudiante que vienen de una actividad. */
  async tareasDeActividad(usuarioId: number): Promise<{ tareaId: number; planificacionId: number }[]> {
    const filas: { tarea_id: number; planificacion_id: number }[] = await this.dataSource.query(
      `SELECT t.id AS tarea_id, t.planificacion_id
         FROM tareas t
        WHERE t.usuario_id = $1 AND t.planificacion_id IS NOT NULL AND t.estado::text <> 'CANCELADA'
          AND (t.estado::text <> 'FINALIZADA' OR t.fecha_fin >= current_date - 7)`,
      [usuarioId],
    );
    return filas.map((f) => ({ tareaId: Number(f.tarea_id), planificacionId: Number(f.planificacion_id) }));
  }

  /** Etiquetas de varios tipos de tarea, en su orden. */
  camposDeTipos(tipoIds: number[]): Promise<TipoTareaCampo[]> {
    if (!tipoIds.length) return Promise.resolve([]);
    return this.campos.find({ where: { tipoTareaId: In(tipoIds) }, order: { orden: 'ASC' } });
  }

  /** HU03 – Historial del estudiante entre dos fechas (incluye los anulados, con su motivo). */
  /**
   * v13: fotos de evidencia y mínimo de cada tarea (tabla del ERP). Si la base aún
   * no tiene la v13, devuelve vacío. Las URLs son las del ERP (piden el token).
   */
  async evidenciasDeTareas(tareaIds: number[]): Promise<Map<number, EvidenciaHistorial>> {
    const mapa = new Map<number, EvidenciaHistorial>();
    if (!tareaIds.length) return mapa;
    const [{ hay }] = await this.dataSource.query(
      `SELECT to_regclass('public.evidencias_foto') IS NOT NULL AS hay`,
    );
    if (!hay) return mapa;

    const minimos: { id: number; minimo: number }[] = await this.dataSource.query(
      `SELECT t.id, tt.fotos_minimas AS minimo
         FROM tareas t JOIN tipos_tarea tt ON tt.id = t.tipo_tarea_id
        WHERE t.id = ANY($1)`,
      [tareaIds],
    );
    const fotos: FotoHistorial[] = await this.dataSource.query(
      `SELECT f.id, f.uuid, f.tarea_id, f.registro_id, f.oculta, f.motivo_ocultar,
              to_char(f.tomada_en AT TIME ZONE 'America/Guayaquil', 'YYYY-MM-DD"T"HH24:MI:SS') AS tomada_en,
              '/agronomia/evidencias/' || f.id || '/archivo' AS url,
              '/agronomia/evidencias/' || f.id || '/archivo?tam=miniatura' AS url_miniatura
         FROM evidencias_foto f
         LEFT JOIN registros rg ON rg.id = f.registro_id
        WHERE f.tarea_id = ANY($1)
          AND (rg.id IS NULL OR rg.estado::text <> 'ANULADO')
        ORDER BY f.subida_en, f.id`,
      [tareaIds],
    );
    for (const { id, minimo } of minimos) {
      mapa.set(id, { fotosMinimas: Number(minimo), fotos: fotos.filter((f) => f.tarea_id === id) });
    }
    return mapa;
  }

  historialDeUsuario(usuarioId: number, desde: string, hasta: string, limite = 500): Promise<Registro[]> {
    return this.repo
      .createQueryBuilder('registro')
      .innerJoinAndSelect('registro.tarea', 'tarea')
      .innerJoinAndSelect('tarea.tipoTarea', 'tipoTarea')
      .innerJoinAndSelect('tarea.lote', 'lote')
      .leftJoinAndSelect('registro.planta', 'planta')
      .where('registro.usuarioId = :usuarioId', { usuarioId })
      .andWhere('registro.fecha1 BETWEEN :desde AND :hasta', { desde, hasta })
      .orderBy('registro.fecha1', 'DESC')
      .addOrderBy('registro.fechaRegistro', 'DESC')
      .limit(limite)
      .getMany();
  }
}

/** Todas las columnas de datos: las que no vienen quedan en NULL. */
function aColumnas(v: ValoresRegistro) {
  return {
    entero1: v.entero_1 ?? null,
    entero2: v.entero_2 ?? null,
    entero3: v.entero_3 ?? null,
    decimal1: v.decimal_1 ?? null,
    decimal2: v.decimal_2 ?? null,
    texto1: v.texto_1 ?? null,
    texto2: v.texto_2 ?? null,
    descripcion: v.descripcion ?? null,
    fecha1: v.fecha_1 ?? null,
    fecha2: v.fecha_2 ?? null,
  };
}

/** Errores de las reglas de la base → mensajes para la app. */
function traducirError(e: unknown): unknown {
  if (e instanceof QueryFailedError) {
    const err = e.driverError as { code?: string; message?: string };
    if (err.code === '23505') {
      return new ConflictException('Ya hay un registro por revisar de esta planta en esta tarea');
    }
    if (err.code === '23514') {
      return new BadRequestException(err.message ?? 'El registro no cumple las reglas de la base de datos');
    }
  }
  return e;
}