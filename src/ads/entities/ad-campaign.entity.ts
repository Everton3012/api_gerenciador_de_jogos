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
import { GameCategory } from '../../games/enums';
import { User } from '../../users/entities/user.entity';
import { AdCampaignStatus, AdSlot } from '../enums';

@Entity('ad_campaigns')
@Index(['slot', 'status'])
export class AdCampaign {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 120 })
  advertiserName: string;

  @Column({
    type: 'enum',
    enum: AdSlot,
  })
  @Index()
  slot: AdSlot;

  @Column({
    type: 'enum',
    enum: GameCategory,
    nullable: true,
  })
  targetCategory: GameCategory | null;

  @Column({ type: 'varchar', length: 500 })
  imageUrl: string;

  @Column({ type: 'varchar', length: 500 })
  targetUrl: string;

  @Column({ type: 'varchar', length: 60, nullable: true })
  ctaText: string | null;

  @Column({
    type: 'enum',
    enum: AdCampaignStatus,
    default: AdCampaignStatus.DRAFT,
  })
  @Index()
  status: AdCampaignStatus;

  @Column({ type: 'int', default: 1 })
  priority: number;

  @Column({ type: 'timestamp', nullable: true })
  startsAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  endsAt: Date | null;

  @Column({ type: 'int', default: 0 })
  impressionsCount: number;

  @Column({ type: 'int', default: 0 })
  clicksCount: number;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'createdById' })
  createdBy: User | null;

  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
