import { Controller, Get, UseGuards } from '@nestjs/common';
import { SesionGuard } from './guards/sesion.guard';
import { Usuario } from '../../common/decorators/usuario.decorator';
import type { UsuarioSesion } from '../externos/auth.client';

/** Datos del usuario de la sesión, para la web de Producción. */
@Controller('sesion')
@UseGuards(SesionGuard)
export class SesionController {
  @Get()
  perfil(@Usuario() usuario: UsuarioSesion) {
    return {
      id: usuario.id,
      nombres: usuario.nombres,
      apellidos: usuario.apellidos,
      correo: usuario.correo,
      rol: usuario.rol,
      permisos: usuario.permisos ?? [],
    };
  }
}
