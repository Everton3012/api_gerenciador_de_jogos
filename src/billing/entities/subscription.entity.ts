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
import { Plan } from '../../plans/entities/plan.entity';
import { User } from '../../users/entities/user.entity';
import { BillingProvider, SubscriptionStatus } from '../enums';

@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  @Index()
  userId: string;

  @ManyToOne(() => Plan, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'planId' })
  plan: Plan;

  @Column({ type: 'varchar', length: 20 })
  planId: string;

  @Column({
    type: 'enum',
    enum: BillingProvider,
    default: BillingProvider.MERCADO_PAGO,
  })
  provider: BillingProvider;

  @Column({ type: 'varchar', length: 120, unique: true })
  externalReference: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  @Index()
  externalSubscriptionId: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  externalPaymentId: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  checkoutUrl: string | null;

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.PENDING,
  })
  @Index()
  status: SubscriptionStatus;

  @Column({ type: 'int' })
  amountCents: number;

  @Column({ type: 'varchar', length: 40, nullable: true })
  couponCode: string | null;

  @Column({ type: 'int', default: 0 })
  discountCents: number;

  @Column({ type: 'varchar', length: 3, default: 'BRL' })
  currency: string;

  @Column({ type: 'boolean', default: true })
  isSandbox: boolean;

  @Column({ type: 'timestamp', nullable: true })
  currentPeriodStart: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  currentPeriodEnd: Date | null;

  @Column({ type: 'boolean', default: false })
  cancelAtPeriodEnd: boolean;

  @Column({ type: 'timestamp', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  cancellationReason: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  cancellationFeedback: string | null;

  @Column({ type: 'boolean', default: false })
  refundRequested: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
