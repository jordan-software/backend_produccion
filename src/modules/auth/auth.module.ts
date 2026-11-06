import { Module } from '@nestjs/common';
import { ExternosModule } from '../externos/externos.module';
import { SesionGuard } from './guards/sesion.guard';
import { PermisosGuard } from './guards/permisos.guard';

@Module({
  imports: [ExternosModule],
  providers: [SesionGuard, PermisosGuard],
  exports: [SesionGuard, PermisosGuard, ExternosModule],
})
export class AuthModule {}
