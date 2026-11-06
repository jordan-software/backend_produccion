import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { RegistrosRepository } from './registros.repository';
import { CrearRegistroDto } from './dto/crear-registro.dto';
import { Registro } from './entities/registro.entity';
import { TipoTareaCampo } from './entities/tipo-tarea-campo.entity';
import { validarCampos } from './campos/validar-campos';
import { leerValores } from './campos/leer-valores';
import { etapaDe } from './campos/etapa';
import { ErpClient } from '../externos/erp.client';
import { UsuarioSesion } from '../externos/auth.client';
import { EstadoTareaErp } from '../externos/erp.types';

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
    if (!reenvio) {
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

    // 3. Estado de la tarea en el ERP
    const registradas = porPlanta ? await this.registrosRepo.plantasRegistradas(tarea.id) : null;
    const completa = !porPlanta || tarea.plantas.every((p) => registradas!.has(p.id));
    const objetivo: EstadoTareaErp = completa ? 'FINALIZADA' : 'EN_PROCESO';

    let estadoTarea = tarea.estado;
    if (ORDEN_ESTADO[objetivo] > ORDEN_ESTADO[tarea.estado]) {
      await this.erp.cambiarEstado(
        token,
        tarea.id,
        objetivo,
        completa ? dto.fechaRealizacion : undefined,
      );
      estadoTarea = objetivo;
    }

    return {
      id,
      uuid: dto.uuid,
      tareaId: tarea.id,
      plantaId,
      estadoTarea,
      fueraDePlazo,
      plantasRegistradas: registradas ? registradas.size : null,
      totalPlantas: porPlanta ? tarea.plantas.length : null,
    };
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

    return {
      desde: inicio,
      hasta: fin,
      registros: registros.map((r) => this.aHistorial(r, porTipo.get(r.tarea.tipoTarea.id) ?? [])),
    };
  }

  // ------------------------------------------------------------ ayudantes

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

  private aHistorial(r: Registro, campos: TipoTareaCampo[]) {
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
      },
      lote: { id: tarea.lote.id, codigo: tarea.lote.codigoLote, nombre: tarea.lote.nombreLote },
      planta: r.planta ? { id: r.planta.id, codigo: r.planta.codigoPlanta } : null,
      datos: leerValores(campos, r),
    };
  }
}
