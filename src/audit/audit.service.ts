import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { FilterAuditLogsQueryDto } from './dto/filter-audit-logs-query.dto';
import { AuditLog } from './entities/audit-log.entity';

export interface CreateAuditLogInput {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
  ) {}

  async log(input: CreateAuditLogInput): Promise<void> {
    try {
      const entry = this.auditRepository.create({
        actorId: input.actorId ?? null,
        action: input.action.slice(0, 80),
        resourceType: input.resourceType.slice(0, 60),
        resourceId: input.resourceId ? input.resourceId.slice(0, 120) : null,
        metadata: input.metadata ?? null,
      });
      await this.auditRepository.save(entry);
    } catch (error) {
      this.logger.warn(
        `Audit log write skipped (${input.action}): ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  async findAll(
    filter: FilterAuditLogsQueryDto = {},
  ): Promise<PaginatedResult<AuditLog>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.auditRepository.createQueryBuilder('audit');

    if (filter.action?.trim()) {
      qb.andWhere('audit.action = :action', { action: filter.action.trim() });
    }
    if (filter.resourceType?.trim()) {
      qb.andWhere('audit.resourceType = :resourceType', {
        resourceType: filter.resourceType.trim(),
      });
    }
    if (filter.actorId) {
      qb.andWhere('audit.actorId = :actorId', { actorId: filter.actorId });
    }

    const [items, total] = await qb
      .orderBy('audit.createdAt', 'DESC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(items, total, page, limit);
  }
}
