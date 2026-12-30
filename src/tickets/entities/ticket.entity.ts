import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Tournament } from '../../tournaments/entities/tournament.entity';
import { User } from '../../users/entities/user.entity';
import { TicketStatus } from '../enums/ticket-status.enum';
import { TicketBatch } from './ticket-batch.entity';

@Entity('tickets')
export class Ticket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => TicketBatch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batchId' })
  batch: TicketBatch;

  @Column({ type: 'uuid' })
  @Index()
  batchId: string;

  @ManyToOne(() => Tournament, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tournamentId' })
  tournament: Tournament;

  @Column({ type: 'uuid' })
  @Index()
  tournamentId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buyerId' })
  buyer: User;

  @Column({ type: 'uuid' })
  @Index()
  buyerId: string;

  @Column({ type: 'varchar', length: 32, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 120 })
  @Index()
  orderReference: string;

  @Column({
    type: 'enum',
    enum: TicketStatus,
    default: TicketStatus.PENDING,
  })
  @Index()
  status: TicketStatus;

  @Column({ type: 'int' })
  unitPriceCents: number;

  @Column({ type: 'int', default: 0 })
  platformFeeCents: number;

  @Column({ type: 'boolean', default: true })
  isSandbox: boolean;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  checkoutUrl: string | null;

  @Column({ type: 'timestamp', nullable: true })
  checkedInAt: Date | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'checkedInById' })
  checkedInBy: User | null;

  @Column({ type: 'uuid', nullable: true })
  checkedInById: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
