import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('lotes')
export class Lote {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'codigo_lote', length: 50 })
  codigoLote: string;

  @Column({ name: 'nombre_lote', length: 100 })
  nombreLote: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  ubicacion: string | null;

  @Column({ type: 'enum', enum: ['ACTIVO', 'INACTIVO'], default: 'ACTIVO' })
  estado: 'ACTIVO' | 'INACTIVO';
}
