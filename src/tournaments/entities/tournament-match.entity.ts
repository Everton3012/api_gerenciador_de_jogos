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
import { TournamentMatchStatus } from '../enums';
import { Tournament } from './tournament.entity';
import { TournamentParticipant } from './tournament-participant.entity';

@Entity('tournament_matches')
@Index(['tournamentId', 'round'])
export class TournamentMatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Tournament, (tournament) => tournament.matches, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'tournamentId' })
  tournament: Tournament;

  @Column({ type: 'uuid' })
  @Index()
  tournamentId: string;

  @Column({ type: 'int' })
  round: number;

  @Column({ type: 'int' })
  matchOrder: number;

  @ManyToOne(() => TournamentParticipant, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'participantAId' })
  participantA: TournamentParticipant | null;

  @Column({ type: 'uuid', nullable: true })
  participantAId: string | null;

  @ManyToOne(() => TournamentParticipant, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'participantBId' })
  participantB: TournamentParticipant | null;

  @Column({ type: 'uuid', nullable: true })
  participantBId: string | null;

  @Column({ type: 'int', nullable: true })
  scoreA: number | null;

  @Column({ type: 'int', nullable: true })
  scoreB: number | null;

  @ManyToOne(() => TournamentParticipant, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'winnerId' })
  winner: TournamentParticipant | null;

  @Column({ type: 'uuid', nullable: true })
  winnerId: string | null;

  @Column({ type: 'boolean', default: false })
  isDraw: boolean;

  @Column({
    type: 'enum',
    enum: TournamentMatchStatus,
    default: TournamentMatchStatus.PENDING,
  })
  status: TournamentMatchStatus;

  @Column({ type: 'timestamp', nullable: true })
  playedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
