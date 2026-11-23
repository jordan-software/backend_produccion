import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RendimientoModule } from '../rendimiento/rendimiento.module';
import { EstadoController } from './estado.controller';
import { EstadoRepository } from './estado.repository';
import { EstadoService } from './estado.service';

@Module({
  imports: [AuthModule, RendimientoModule],
  controllers: [EstadoController],
  providers: [EstadoService, EstadoRepository],
})
export class EstadoModule {}
