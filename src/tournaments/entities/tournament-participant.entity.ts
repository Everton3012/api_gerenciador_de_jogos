import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ParticipantPaymentStatus } from '../enums';
import { Tournament } from './tournament.entity';

@Entity('tournament_participants')
@Unique(['tournamentId', 'name'])
export class TournamentParticipant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Tournament, (tournament) => tournament.participants, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'tournamentId' })
  tournament: Tournament;

  @Column({ type: 'uuid' })
  @Index()
  tournamentId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User | null;

  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'int', nullable: true })
  seed: number | null;

  @Column({
    type: 'enum',
    enum: ParticipantPaymentStatus,
    default: ParticipantPaymentStatus.FREE,
  })
  paymentStatus: ParticipantPaymentStatus;

  @Column({ type: 'varchar', length: 120, nullable: true })
  entryPaymentReference: string | null;

  @Column({ type: 'timestamp', nullable: true })
  checkedInAt: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
