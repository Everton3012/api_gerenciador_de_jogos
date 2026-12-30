import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Game } from '../../games/entities/game.entity';
import { Team } from './team.entity';
import { MatchStatus, TeamFormationMode } from '../enums';

@Entity('matches')
export class Match {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Game, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'gameId' })
  game: Game;

  @Column({ type: 'uuid' })
  @Index()
  gameId: string;

  @Column({
    type: 'enum',
    enum: MatchStatus,
    default: MatchStatus.WAITING_TEAMS,
  })
  status: MatchStatus;

  @Column({
    type: 'enum',
    enum: TeamFormationMode,
    default: TeamFormationMode.MANUAL,
  })
  teamFormationMode: TeamFormationMode;

  @Column({ type: 'int', default: 2 })
  teamCount: number;

  @ManyToOne(() => Team, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'winnerTeamId' })
  winnerTeam: Team | null;

  @Column({ type: 'uuid', nullable: true })
  winnerTeamId: string | null;

  @Column({ type: 'boolean', default: false })
  isDraw: boolean;

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'varchar', length: 20, unique: true, nullable: true })
  inviteCode: string | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @Column({ type: 'uuid' })
  createdById: string;

  @ManyToMany(() => User)
  @JoinTable({
    name: 'match_players',
    joinColumn: { name: 'matchId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'userId', referencedColumnName: 'id' },
  })
  players: User[];

  @OneToMany(() => Team, (team) => team.match, { cascade: true })
  teams: Team[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
