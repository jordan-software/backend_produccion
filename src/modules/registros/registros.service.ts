import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
} from '@nestjs/common';
import { DuenoPlanta, EvidenciaHistorial, RegistrosRepository } from './registros.repository';
import { CrearRegistroDto } from './dto/crear-registro.dto';
import { Registro } from './entities/registro.entity';
import { TipoTareaCampo } from './entities/tipo-tarea-campo.entity';
import { validarCampos } from './campos/validar-campos';
import { leerValores } from './campos/leer-valores';
import { etapaDe } from './campos/etapa';
import { ErpClient } from '../externos/erp.client';
import { UsuarioSesion } from '../externos/auth.client';
import { EstadoTareaErp, TareaErp } from '../externos/erp.types';

/** Resultado de intentar avanzar el estado de la tarea en el ERP. */
interface EstadoAvance {
  estadoTarea: EstadoTareaErp;
  /** v13: fotos de evidencia que faltan para poder finalizar (0 = ninguna). */
  fotosFaltantes: number;
}

const ORDEN_ESTADO: Record<EstadoTareaErp, number> = {
  PENDIENTE: 0,
  EN_PROCESO: 1,
  FINALIZADA: 2,
  CANCELADA: 3,
};

/** Capa de lógica de negocio: guardar el resultado de una tarea y consultar el historial. */
@Injectable()
export class RegistrosService {
  constructor(
    private readonly registrosRepo: RegistrosRepository,
    private readonly erp: ErpClient,
  ) {}

  /**
   * Orden de la guía v11, por cada planta:
   *  1) insumos con el acumulado  2) el registro  3) EN_PROCESO o FINALIZADA
   * Repetible sin duplicar (uuid único; los insumos se fijan, no se suman).
   */
  async crear(usuario: UsuarioSesion, token: string, dto: CrearRegistroDto) {
    // 0. La tarea según el ERP (403 si es de otro estudiante · 503 si no responde)
    const tarea = await this.erp.obtenerTarea(token, dto.tareaId);
    if (tarea.usuario_id !== usuario.id) throw new ForbiddenException('Esta tarea no es tuya');
    if (tarea.app_registro !== 'PRODUCCION') {
      throw new BadRequestException('Esta tarea se registra en la app de Sanidad');
    }
    if (tarea.estado === 'CANCELADA') throw new BadRequestException('El docente canceló esta tarea');

    // Planta: con lista → una de esas; sin lista (todo el lote) → sin planta
    const porPlanta = tarea.plantas.length > 0;
    let plantaId: number | null = null;
    if (porPlanta) {
      if (!dto.plantaId) throw new BadRequestException('Selecciona la planta que trabajaste');
      if (!tarea.plantas.some((p) => p.id === dto.plantaId)) {
        throw new BadRequestException('La planta no está entre las plantas de esta tarea');
      }
      plantaId = dto.plantaId;
    }

    // Fecha: no futura. Vencida SÍ se acepta (el ERP la marca "con atraso")
    if (new Date(dto.fechaRealizacion).getTime() > Date.now() + 5 * 60 * 1000) {
      throw new BadRequestException('La fecha de realización no puede ser futura');
    }
    const fecha = dto.fechaRealizacion.slice(0, 10);
    const fueraDePlazo = !!tarea.fecha_fin && fecha > tarea.fecha_fin;

    // Reglas de corrección (solo si no es un reenvío del mismo registro)
    // Reglas de corrección (solo si no es un reenvío del mismo registro)
    //  - último VALIDADO → cerrado
    //  - último REGISTRADO → se corrige (UPDATE)
    //  - último ANULADO → fila nueva (el ERP ya devolvió la tarea a EN_PROCESO)
    const reenvio = await this.registrosRepo.buscarPorUuid(dto.uuid);
    // Tarea en grupo: cada planta es de quien la registró primero (los demás no la tocan)
    const duenos = porPlanta && tarea.planificacion_id
      ? await this.registrosRepo.duenosDePlantas([tarea.planificacion_id])
      : [];
    if (!reenvio) {
      const dueno = duenos.find((d) => d.plantaId === plantaId);
      if (dueno && dueno.tareaId !== tarea.id) {
        const codigo = tarea.plantas.find((p) => p.id === plantaId)?.codigo_planta ?? '';
        throw new ConflictException({
          statusCode: 409,
          codigo: 'PLANTA_DE_COMPANERO',
          message: `La planta ${codigo} ya la registró ${dueno.estudiante}. Elige otra planta de la tarea.`,
          estudiante: dueno.estudiante,
          plantaId,
        });
      }
      const ultimo = await this.registrosRepo.ultimoEstado(tarea.id, plantaId);
      if (ultimo === 'VALIDADO') {
        throw new ConflictException('El docente ya validó este registro; no se puede modificar');
      }
      if (tarea.estado === 'FINALIZADA' && ultimo !== 'REGISTRADO' && ultimo !== 'ANULADO') {
        throw new BadRequestException('La tarea ya está finalizada');
      }
    }

    const valores = validarCampos(tarea.campos, dto.valores ?? {}, dto.fechaRealizacion);

    // 1. Insumos usados (acumulado de la tarea)
    for (const insumo of dto.insumos ?? []) {
      await this.erp.registrarInsumo(token, tarea.id, insumo.insumo_id, insumo.cantidad_usada);
    }

    // 2. Registro en la tabla registros
    const id = await this.registrosRepo.guardar({
      tareaId: tarea.id,
      plantaId,
      usuarioId: usuario.id,
      uuid: dto.uuid,
      valores,
    });

    // 3. Estado de la tarea en el ERP (si faltan fotos de evidencia, queda EN_PROCESO).
    //    En grupo cuentan las plantas que registró cualquiera del grupo.
    const registradas = porPlanta ? await this.plantasDelGrupo(tarea) : null;
    const completa = !porPlanta || tarea.plantas.every((p) => registradas!.has(p.id));
    const { estadoTarea, fotosFaltantes } = await this.avanzarEstado(
      token,
      tarea,
      completa,
      dto.fechaRealizacion,
    );

    return {
      id,
      uuid: dto.uuid,
      tareaId: tarea.id,
      plantaId,
      estadoTarea,
      fotosFaltantes,
      fueraDePlazo,
      plantasRegistradas: registradas ? registradas.size : null,
      totalPlantas: porPlanta ? tarea.plantas.length : null,
    };
  }

  /**
   * v13 – Finalizar la tarea después de subir sus fotos de evidencia.
   * La app lo llama cuando ya llegaron todos los registros y las fotos.
   * Repetible: si ya está FINALIZADA, responde igual sin cambiar nada.
   */
  async finalizar(usuario: UsuarioSesion, token: string, tareaId: number, fecha?: string) {
    const tarea = await this.erp.obtenerTarea(token, tareaId);
    if (tarea.usuario_id !== usuario.id) throw new ForbiddenException('Esta tarea no es tuya');
    if (tarea.app_registro !== 'PRODUCCION') {
      throw new BadRequestException('Esta tarea se registra en la app de Sanidad');
    }
    if (tarea.estado === 'CANCELADA') throw new BadRequestException('El docente canceló esta tarea');
    if (tarea.estado === 'FINALIZADA') {
      return { tareaId: tarea.id, estadoTarea: tarea.estado, fotosFaltantes: 0 };
    }

    const porPlanta = tarea.plantas.length > 0;
    const registradas = porPlanta ? await this.plantasDelGrupo(tarea) : new Set<number>();
    const ultimoLote = porPlanta ? null : await this.registrosRepo.ultimoEstado(tarea.id, null);
    const completa = porPlanta
      ? tarea.plantas.every((p) => registradas.has(p.id))
      : ultimoLote === 'REGISTRADO' || ultimoLote === 'VALIDADO';
    // En grupo solo se finaliza la tarea de quien registró al menos una planta.
    if (porPlanta && tarea.planificacion_id && (await this.registrosRepo.plantasRegistradas(tarea.id)).size === 0) {
      throw new ConflictException('No registraste ninguna planta de esta tarea en grupo');
    }
    if (!completa) {
      throw new ConflictException(
        porPlanta
          ? `Faltan plantas por registrar (${registradas.size} de ${tarea.plantas.length})`
          : 'Todavía no registras esta actividad',
      );
    }

    const avance = await this.avanzarEstado(token, tarea, true, fecha ?? new Date().toISOString());
    return { tareaId: tarea.id, ...avance };
  }

  /**
   * Tareas en grupo: por cada tarea del estudiante que viene de una actividad
   * con más de un estudiante, sus compañeros y las plantas que ya registraron
   * ellos (para marcarlas en el mapa y no dejar registrarlas de nuevo).
   */
  async grupos(usuarioId: number) {
    const propias = await this.registrosRepo.tareasDeActividad(usuarioId);
    const ids = [...new Set(propias.map((t) => t.planificacionId))];
    const [miembros, duenos] = await Promise.all([
      this.registrosRepo.miembrosDeGrupos(ids),
      this.registrosRepo.duenosDePlantas(ids),
    ]);

    return propias
      .map(({ tareaId, planificacionId }) => ({
        tareaId,
        planificacionId,
        companeros: miembros
          .filter((m) => m.planificacionId === planificacionId && m.tareaId !== tareaId)
          .map((m) => ({ usuarioId: m.usuarioId, nombre: m.nombre })),
        plantas: duenos
          .filter((d) => d.planificacionId === planificacionId && d.tareaId !== tareaId)
          .map((d) => ({ plantaId: d.plantaId, estudiante: d.estudiante, estado: d.estado })),
      }))
      .filter((g) => g.companeros.length > 0);
  }

  /** HU03 – Historial en un rango de fechas (sin rango: la semana actual). */
  async historial(usuarioId: number, desde?: string, hasta?: string) {
    const semana = this.semanaActual();
    const inicio = desde ?? semana.desde;
    const fin = hasta ?? semana.hasta;
    if (inicio > fin) {
      throw new BadRequestException('La fecha inicial no puede ser mayor que la fecha final');
    }

    const registros = await this.registrosRepo.historialDeUsuario(usuarioId, inicio, fin);
    const tipoIds = [...new Set(registros.map((r) => r.tarea.tipoTarea.id))];
    const campos = await this.registrosRepo.camposDeTipos(tipoIds);

    const porTipo = new Map<number, TipoTareaCampo[]>();
    for (const c of campos) {
      porTipo.set(c.tipoTareaId, [...(porTipo.get(c.tipoTareaId) ?? []), c]);
    }

    // v13: fotos de evidencia de cada tarea
    const evidencias = await this.registrosRepo.evidenciasDeTareas([
      ...new Set(registros.map((r) => r.tarea.id)),
    ]);

    return {
      desde: inicio,
      hasta: fin,
      registros: registros.map((r) =>
        this.aHistorial(r, porTipo.get(r.tarea.tipoTarea.id) ?? [], evidencias.get(r.tarea.id)),
      ),
    };
  }

  // ------------------------------------------------------------ ayudantes

  /**
   * Plantas con registro vigente (no anulado). Si la tarea es de una actividad en
   * grupo, cuenta el registro de quien sea dueño de cada planta; si no, solo los suyos.
   */
  private async plantasDelGrupo(tarea: TareaErp): Promise<Set<number>> {
    if (!tarea.planificacion_id) return this.registrosRepo.plantasRegistradas(tarea.id);
    const duenos: DuenoPlanta[] = await this.registrosRepo.duenosDePlantas([tarea.planificacion_id]);
    return new Set(duenos.filter((d) => d.estado !== 'ANULADO').map((d) => d.plantaId));
  }

  /**
   * Lleva la tarea a EN_PROCESO o FINALIZADA (solo avanza).
   * v13: si el ERP no deja finalizar porque faltan fotos (422), la tarea queda
   * EN_PROCESO y se devuelve cuántas faltan; el registro ya quedó guardado.
   */
  private async avanzarEstado(
    token: string,
    tarea: TareaErp,
    completa: boolean,
    fecha: string,
  ): Promise<EstadoAvance> {
    const objetivo: EstadoTareaErp = completa ? 'FINALIZADA' : 'EN_PROCESO';
    if (ORDEN_ESTADO[objetivo] <= ORDEN_ESTADO[tarea.estado]) {
      return { estadoTarea: tarea.estado, fotosFaltantes: 0 };
    }

    try {
      await this.erp.cambiarEstado(token, tarea.id, objetivo, completa ? fecha : undefined);
      return { estadoTarea: objetivo, fotosFaltantes: 0 };
    } catch (e) {
      if (objetivo !== 'FINALIZADA' || !(e instanceof HttpException) || e.getStatus() !== 422) throw e;

      const cuerpo = e.getResponse() as { tiene?: number; minimo?: number };
      const faltan = Math.max((cuerpo.minimo ?? 1) - (cuerpo.tiene ?? 0), 1);
      let estadoTarea = tarea.estado;
      if (tarea.estado === 'PENDIENTE') {
        await this.erp.cambiarEstado(token, tarea.id, 'EN_PROCESO');
        estadoTarea = 'EN_PROCESO';
      }
      return { estadoTarea, fotosFaltantes: faltan };
    }
  }

  private formatoFecha(d: Date): string {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  private semanaActual(): { desde: string; hasta: string } {
    const hoy = new Date();
    const diaSemana = hoy.getDay() === 0 ? 7 : hoy.getDay();
    const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (diaSemana - 1));
    const domingo = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 6);
    return { desde: this.formatoFecha(lunes), hasta: this.formatoFecha(domingo) };
  }

  private fechaHoraLocal(d: Date): string {
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${this.formatoFecha(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  }

  private aHistorial(r: Registro, campos: TipoTareaCampo[], evidencia?: EvidenciaHistorial) {
    const tarea = r.tarea;
    return {
      id: r.id,
      uuid: r.uuid,
      estado: r.estado, // REGISTRADO | VALIDADO
      motivoAnulacion: r.motivoAnulacion,
      fechaRealizacion: r.fecha1,
      fechaRegistro: this.fechaHoraLocal(r.fechaRegistro),
      fueraDePlazo: !!tarea.fechaFin && !!r.fecha1 && r.fecha1 > tarea.fechaFin,
      tarea: {
        id: tarea.id,
        tipo: tarea.tipoTarea.nombreTarea,
        etapa: etapaDe(tarea.tipoTarea.nombreTarea),
        estado: tarea.estado,
        fechaFin: tarea.fechaFin,
        observacion: tarea.observacion,
        fotosMinimas: evidencia?.fotosMinimas ?? 0,
        fotos: evidencia?.fotos ?? [],
      },
      lote: { id: tarea.lote.id, codigo: tarea.lote.codigoLote, nombre: tarea.lote.nombreLote },
      planta: r.planta ? { id: r.planta.id, codigo: r.planta.codigoPlanta } : null,
      datos: leerValores(campos, r),
    };
  }
}
