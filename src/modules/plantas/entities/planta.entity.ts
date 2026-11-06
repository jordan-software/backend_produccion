import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Lote } from '../../lotes/entities/lote.entity';

export type EstadoPlanta = 'ACTIVA' | 'EN_PRODUCCION' | 'ENFERMA' | 'INACTIVA';

@Entity('plantas')
export class Planta {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'lote_id' })
  loteId: number;

  @ManyToOne(() => Lote)
  @JoinColumn({ name: 'lote_id' })
  lote: Lote;

  @Column({ name: 'codigo_planta', length: 50 })
  codigoPlanta: string;

  @Column({ name: 'fecha_siembra', type: 'date', nullable: true })
  fechaSiembra: string | null;

  @Column({
    name: 'estado_planta',
    type: 'enum',
    enum: ['ACTIVA', 'EN_PRODUCCION', 'ENFERMA', 'INACTIVA'],
    default: 'ACTIVA',
  })
  estadoPlanta: EstadoPlanta;
}
