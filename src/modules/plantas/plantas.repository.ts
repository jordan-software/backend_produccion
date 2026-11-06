import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Planta } from './entities/planta.entity';

/** Capa de acceso a datos: consultas a la tabla "plantas". */
@Injectable()
export class PlantasRepository {
  constructor(
    @InjectRepository(Planta)
    private readonly repo: Repository<Planta>,
  ) {}

  buscarPorId(id: number): Promise<Planta | null> {
    return this.repo.findOne({ where: { id } });
  }

  /** Plantas del lote que siguen en el cultivo (todas menos INACTIVA). */
  buscarActivasPorLote(loteId: number): Promise<Planta[]> {
    return this.repo.find({
      where: { loteId, estadoPlanta: In(['ACTIVA', 'EN_PRODUCCION', 'ENFERMA']) },
      order: { codigoPlanta: 'ASC' },
    });
  }

  /** Cuántas plantas activas (no INACTIVA) tiene el lote. */
  contarActivasPorLote(loteId: number): Promise<number> {
    return this.repo.count({
      where: { loteId, estadoPlanta: In(['ACTIVA', 'EN_PRODUCCION', 'ENFERMA']) },
    });
  }
}
