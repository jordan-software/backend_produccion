import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity('tipos_tarea')
export class TipoTarea {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'nombre_tarea', length: 100 })
  nombreTarea: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ type: 'enum', enum: ['ACTIVO', 'INACTIVO'], default: 'ACTIVO' })
  estado: 'ACTIVO' | 'INACTIVO';
}
