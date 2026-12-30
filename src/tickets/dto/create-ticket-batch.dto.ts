import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTicketBatchDto {
  @ApiProperty({ example: '1º Lote — Arquibancada' })
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Acesso completo ao dia das finais' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty({
    example: 1500,
    description: 'Preço unitário em centavos (0 = gratuito)',
  })
  @IsInt()
  @Min(0)
  @Max(10000000)
  priceCents: number;

  @ApiProperty({ example: 100, minimum: 1, maximum: 100000 })
  @IsInt()
  @Min(1)
  @Max(100000)
  quantityTotal: number;

  @ApiPropertyOptional({ example: '2027-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  salesStartsAt?: string;

  @ApiPropertyOptional({ example: '2027-02-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  salesEndsAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
