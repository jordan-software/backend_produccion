import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RendimientoController } from './rendimiento.controller';
import { RendimientoRepository } from './rendimiento.repository';
import { RendimientoService } from './rendimiento.service';

@Module({
  imports: [AuthModule],
  controllers: [RendimientoController],
  providers: [RendimientoService, RendimientoRepository],
  exports: [RendimientoService, RendimientoRepository],
})
export class RendimientoModule {}
