import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { EnterpriseInquiryStatus } from '../entities/enterprise-inquiry.entity';

export class FilterEnterpriseInquiriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EnterpriseInquiryStatus })
  @IsOptional()
  @IsEnum(EnterpriseInquiryStatus)
  status?: EnterpriseInquiryStatus;
}
