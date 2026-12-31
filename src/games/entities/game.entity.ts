import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import type { StructuredRule } from '../../common/dto/structured-rule.dto';
import { GameCategory, ScoringType } from '../enums';

@Entity('games')
export class Game {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: GameCategory,
    default: GameCategory.OTHER,
  })
  @Index()
  category: GameCategory;

  @Column({
    type: 'enum',
    enum: ScoringType,
    default: ScoringType.POINTS,
  })
  scoringType: ScoringType;

  @Column({ type: 'int', default: 2 })
  minPlayers: number;

  @Column({ type: 'int', default: 20 })
  maxPlayers: number;

  @Column({ type: 'int', default: 2 })
  minTeams: number;

  @Column({ type: 'int', default: 2 })
  maxTeams: number;

  @Column({ type: 'boolean', default: true })
  allowDraw: boolean;

  @Column({ type: 'jsonb', nullable: true })
  rules: StructuredRule[] | null;

  @Column({ type: 'boolean', default: true })
  @Index()
  isActive: boolean;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User | null;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  createdById: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp' })
  deletedAt?: Date;
}
