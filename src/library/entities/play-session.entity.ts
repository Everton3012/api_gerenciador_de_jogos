import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { UserGame } from './user-game.entity';

@Entity('play_sessions')
@Index(['userGameId', 'playedAt'])
export class PlaySession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => UserGame, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userGameId' })
  userGame: UserGame;

  @Column({ type: 'uuid' })
  userGameId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @Column({ type: 'int' })
  durationMinutes: number;

  @Column({ type: 'timestamp' })
  playedAt: Date;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
