import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Registro } from './entities/registro.entity';
import { TipoTareaCampo } from './entities/tipo-tarea-campo.entity';
import { RegistrosController, TareasMovilController } from './registros.controller';
import { RegistrosService } from './registros.service';
import { RegistrosRepository } from './registros.repository';
import { AuthModule } from '../auth/auth.module';
import { ExternosModule } from '../externos/externos.module';

@Module({
  imports: [TypeOrmModule.forFeature([Registro, TipoTareaCampo]), AuthModule, ExternosModule],
  controllers: [RegistrosController, TareasMovilController],
  providers: [RegistrosService, RegistrosRepository],
})
export class RegistrosModule {}
