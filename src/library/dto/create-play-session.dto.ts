import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreatePlaySessionDto {
  @ApiProperty({ example: 90, minimum: 1, maximum: 1440 })
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes: number;

  @ApiPropertyOptional({ example: '2026-12-29T22:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  playedAt?: string;

  @ApiPropertyOptional({ example: 'Zerei o capítulo 3 com os amigos' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
