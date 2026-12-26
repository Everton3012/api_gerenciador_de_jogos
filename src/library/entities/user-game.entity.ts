import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Game } from '../../games/entities/game.entity';
import { LibraryStatus } from '../enums/library-status.enum';

@Entity('user_games')
@Unique(['userId', 'gameId'])
@Index(['userId', 'status'])
@Index(['userId', 'isFavorite'])
export class UserGame {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => Game, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'gameId' })
  game: Game;

  @Column({ type: 'uuid' })
  @Index()
  gameId: string;

  @Column({
    type: 'enum',
    enum: LibraryStatus,
    default: LibraryStatus.BACKLOG,
  })
  status: LibraryStatus;

  @Column({ type: 'varchar', length: 60, nullable: true })
  platform: string | null;

  @Column({ type: 'int', nullable: true })
  personalRating: number | null;

  @Column({ type: 'int', default: 0 })
  playtimeMinutes: number;

  @Column({ type: 'int', default: 0 })
  progressPercent: number;

  @Column({ type: 'boolean', default: false })
  isFavorite: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  completedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
