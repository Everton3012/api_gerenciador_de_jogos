import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  normalizeUppercase,
  trimString,
} from '../../common/utils/transform.util';
import { UserPlan } from '../../users/enums';

export class CreateCouponDto {
  @ApiProperty({ example: 'LANCAMENTO20' })
  @Transform(normalizeUppercase)
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9_-]{3,40}$/)
  code: string;

  @ApiPropertyOptional({ example: '20% OFF no lançamento' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  discountPercent?: number;

  @ApiPropertyOptional({ example: 500, minimum: 100, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(100000)
  discountCents?: number;

  @ApiPropertyOptional({ example: 100, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxUses?: number;

  @ApiPropertyOptional({
    example: ['basic', 'pro'],
    description: 'Planos elegíveis (se omitido, vale para basic e pro)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsIn([UserPlan.BASIC, UserPlan.PRO], { each: true })
  applicablePlans?: string[];

  @ApiPropertyOptional({ example: '2027-12-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
