import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Game } from '../../games/entities/game.entity';
import { User } from '../../users/entities/user.entity';
import type { StructuredRule } from '../../common/dto/structured-rule.dto';
import { TournamentFormat, TournamentStatus } from '../enums';
import { TournamentParticipant } from './tournament-participant.entity';
import { TournamentMatch } from './tournament-match.entity';

@Entity('tournaments')
export class Tournament {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @ManyToOne(() => Game, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'gameId' })
  game: Game;

  @Column({ type: 'uuid' })
  @Index()
  gameId: string;

  @Column({
    type: 'enum',
    enum: TournamentFormat,
    default: TournamentFormat.LEAGUE,
  })
  format: TournamentFormat;

  @Column({
    type: 'enum',
    enum: TournamentStatus,
    default: TournamentStatus.REGISTRATION_OPEN,
  })
  @Index()
  status: TournamentStatus;

  @Column({ type: 'int', default: 16 })
  maxParticipants: number;

  @Column({ type: 'int', default: 3 })
  pointsForWin: number;

  @Column({ type: 'int', default: 1 })
  pointsForDraw: number;

  @Column({ type: 'int', default: 0 })
  pointsForLoss: number;

  @Column({ type: 'timestamp', nullable: true })
  startDate: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  endDate: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  sponsors: Array<{
    name: string;
    logoUrl?: string;
    websiteUrl?: string;
  }> | null;

  @Column({ type: 'jsonb', nullable: true })
  customRules: StructuredRule[] | null;

  @Column({ type: 'int', default: 0 })
  entryFeeCents: number;

  @Column({ type: 'int', default: 10 })
  platformFeePercent: number;

  @Column({ type: 'varchar', length: 20, unique: true, nullable: true })
  inviteCode: string | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @Column({ type: 'uuid' })
  @Index()
  createdById: string;

  @OneToMany(
    () => TournamentParticipant,
    (participant) => participant.tournament,
    { cascade: true },
  )
  participants: TournamentParticipant[];

  @OneToMany(() => TournamentMatch, (match) => match.tournament, {
    cascade: true,
  })
  matches: TournamentMatch[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
