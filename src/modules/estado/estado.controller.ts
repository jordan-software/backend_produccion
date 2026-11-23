import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { SesionGuard } from '../auth/guards/sesion.guard';
import { PermisosGuard, RequierePermisos } from '../auth/guards/permisos.guard';
import { RendimientoQueryDto } from '../rendimiento/dto/rendimiento-query.dto';
import { EstadoService } from './estado.service';

/** HU04 – Consulta del estado del cultivo (web del docente). */
@Controller('estado')
@UseGuards(SesionGuard, PermisosGuard)
@RequierePermisos('PROD_RENDIMIENTO')
export class EstadoController {
  constructor(private readonly service: EstadoService) {}

  /** Estado del cultivo de un lote: plantas, alertas, actividades, sanidad, clima e insumos. */
  @Get('lotes/:id')
  lote(@Param('id', ParseIntPipe) id: number, @Query() q: RendimientoQueryDto) {
    return this.service.lote(id, q);
  }
}
