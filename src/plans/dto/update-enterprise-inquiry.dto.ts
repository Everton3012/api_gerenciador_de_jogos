import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { EnterpriseInquiryStatus } from '../entities/enterprise-inquiry.entity';

export class UpdateEnterpriseInquiryDto {
  @ApiPropertyOptional({ enum: EnterpriseInquiryStatus })
  @IsOptional()
  @IsEnum(EnterpriseInquiryStatus)
  status?: EnterpriseInquiryStatus;

  @ApiPropertyOptional({
    example: 'Proposta enviada: taxa 0% + pacote de 5 eventos no trimestre.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNotes?: string;
}
