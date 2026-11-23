import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { SesionGuard } from '../auth/guards/sesion.guard';
import { PermisosGuard, RequierePermisos } from '../auth/guards/permisos.guard';
import { RendimientoQueryDto } from './dto/rendimiento-query.dto';
import { RendimientoService } from './rendimiento.service';

/** HU02 – Consulta del rendimiento por planta (web del docente). */
@Controller('rendimiento')
@UseGuards(SesionGuard, PermisosGuard)
@RequierePermisos('PROD_RENDIMIENTO')
export class RendimientoController {
  constructor(private readonly service: RendimientoService) {}

  /** Terrenos y lotes para los filtros. */
  @Get('lotes')
  lotes() {
    return this.service.lotes();
  }

  /** Rendimiento de un lote y de cada una de sus plantas. */
  @Get('lotes/:id')
  lote(@Param('id', ParseIntPipe) id: number, @Query() q: RendimientoQueryDto) {
    return this.service.lote(id, q);
  }

  /** Rendimiento de una planta, con sus cosechas. */
  @Get('plantas/:id')
  planta(@Param('id', ParseIntPipe) id: number, @Query() q: RendimientoQueryDto) {
    return this.service.planta(id, q);
  }
}
