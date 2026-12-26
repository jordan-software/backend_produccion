import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { SesionGuard } from '../auth/guards/sesion.guard';
import { PermisosGuard, RequierePermisos } from '../auth/guards/permisos.guard';
import { UsuarioId } from '../../common/decorators/usuario-id.decorator';
import { Usuario } from '../../common/decorators/usuario.decorator';
import { Token } from '../../common/decorators/token.decorator';
import type { UsuarioSesion } from '../externos/auth.client';
import { RegistrosService } from './registros.service';
import { CrearRegistroDto } from './dto/crear-registro.dto';
import { HistorialQueryDto } from './dto/historial-query.dto';
import { FinalizarTareaDto } from './dto/finalizar-tarea.dto';

/** Capa de presentación: registros del ciclo productivo (guardar y consultar historial). */
@Controller('movil/registros')
@UseGuards(SesionGuard, PermisosGuard)
@RequierePermisos('PROD_TAREAS')
export class RegistrosController {
  constructor(private readonly registrosService: RegistrosService) {}

  // POST /movil/registros
  @Post()
  crear(
    @Usuario() usuario: UsuarioSesion,
    @Token() token: string,
    @Body() dto: CrearRegistroDto,
  ) {
    return this.registrosService.crear(usuario, token, dto);
  }

  // GET /movil/registros/historial?desde=2026-10-12&hasta=2026-10-16
  @Get('historial')
  historial(@UsuarioId() usuarioId: number, @Query() query: HistorialQueryDto) {
    return this.registrosService.historial(usuarioId, query.desde, query.hasta);
  }
}

/** v13: finalizar la tarea cuando ya llegaron sus registros y sus fotos de evidencia. */
@Controller('movil/tareas')
@UseGuards(SesionGuard, PermisosGuard)
@RequierePermisos('PROD_TAREAS')
export class TareasMovilController {
  constructor(private readonly registrosService: RegistrosService) {}

  // GET /movil/tareas/grupo → compañeros y plantas ya registradas por ellos en cada tarea en grupo
  @Get('grupo')
  grupos(@UsuarioId() usuarioId: number) {
    return this.registrosService.grupos(usuarioId);
  }

  // POST /movil/tareas/77/finalizar  { "fechaFinalizacion": "2026-11-26T10:30:00-05:00" }
  @Post(':id/finalizar')
  @HttpCode(200)
  finalizar(
    @Usuario() usuario: UsuarioSesion,
    @Token() token: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: FinalizarTareaDto,
  ) {
    return this.registrosService.finalizar(usuario, token, id, dto.fechaFinalizacion);
  }
}
