import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Planta } from './entities/planta.entity';
import { PlantasRepository } from './plantas.repository';

@Module({
  imports: [TypeOrmModule.forFeature([Planta])],
  providers: [PlantasRepository],
  exports: [PlantasRepository], // para que tareas y registros lo usen
})
export class PlantasModule {}
