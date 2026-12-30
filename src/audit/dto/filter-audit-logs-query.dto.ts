import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class FilterAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'billing.subscription_activated' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string;

  @ApiPropertyOptional({ example: 'subscription' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  resourceType?: string;

  @ApiPropertyOptional({ description: 'UUID do usuário autor da ação' })
  @IsOptional()
  @IsUUID('4')
  actorId?: string;
}
