import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pedir } from './pedir';
import { EstadoTareaErp, TareaErp } from './erp.types';

/** Cliente del ERP agronómico (García). Se llama siempre con el token del estudiante. */
@Injectable()
export class ErpClient {
  private readonly url: string;
  private readonly timeoutMs: number;
  private readonly nombre = 'El ERP agronómico';

  constructor(config: ConfigService) {
    this.url = config.getOrThrow<string>('ERP_URL');
    this.timeoutMs = Number(config.get('HTTP_TIMEOUT_MS') ?? 5000);
  }

  /** GET /agronomia/tareas/:id (403 si es de otro estudiante). */
  obtenerTarea(token: string, tareaId: number): Promise<TareaErp> {
    return pedir<TareaErp>(this.nombre, `${this.url}/tareas/${tareaId}`, {
      token,
      timeoutMs: this.timeoutMs,
    });
  }

  /** PATCH /agronomia/tareas/:id/estado (solo avanza). */
  cambiarEstado(token: string, tareaId: number, estado: EstadoTareaErp, fechaFinalizacion?: string) {
    return pedir<unknown>(this.nombre, `${this.url}/tareas/${tareaId}/estado`, {
      method: 'PATCH',
      token,
      body: { estado, ...(fechaFinalizacion ? { fecha_finalizacion: fechaFinalizacion } : {}) },
      timeoutMs: this.timeoutMs,
    });
  }

  /** POST /agronomia/tareas/:id/insumos con el ACUMULADO de la tarea. */
  registrarInsumo(token: string, tareaId: number, insumoId: number, cantidadUsada: number) {
    return pedir<unknown>(this.nombre, `${this.url}/tareas/${tareaId}/insumos`, {
      method: 'POST',
      token,
      body: { insumo_id: insumoId, cantidad_usada: cantidadUsada },
      timeoutMs: this.timeoutMs,
    });
  }
}
