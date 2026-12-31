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
import { User } from '../../users/entities/user.entity';

export enum EnterpriseInquiryStatus {
  NEW = 'new',
  CONTACTED = 'contacted',
  NEGOTIATING = 'negotiating',
  CLOSED_WON = 'closed_won',
  CLOSED_LOST = 'closed_lost',
}

@Entity('enterprise_inquiries')
export class EnterpriseInquiry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User | null;

  @Column({ type: 'uuid', nullable: true })
  @Index()
  userId: string | null;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 255 })
  @Index()
  email: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  organization: string | null;

  @Column({ type: 'int', nullable: true })
  expectedTournamentsPerMonth: number | null;

  @Column({ type: 'int', nullable: true })
  expectedParticipants: number | null;

  @Column({ type: 'varchar', length: 250, nullable: true })
  preferredGames: string | null;

  @Column({ type: 'varchar', length: 250, nullable: true })
  budgetNotes: string | null;

  @Column({ type: 'text' })
  message: string;

  @Column({
    type: 'enum',
    enum: EnterpriseInquiryStatus,
    default: EnterpriseInquiryStatus.NEW,
  })
  @Index()
  status: EnterpriseInquiryStatus;

  @Column({ type: 'text', nullable: true })
  adminNotes: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  @Index()
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
