import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  normalizeLowercase,
  trimString,
} from '../../common/utils/transform.util';

export class CreateEnterpriseInquiryDto {
  @ApiProperty({ example: 'Maria Oliveira' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'maria@arenaesports.com.br' })
  @Transform(normalizeLowercase)
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '+55 11 99999-9999' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({ example: 'Arena Paulista E-Sports' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(150)
  organization?: string;

  @ApiPropertyOptional({
    example: 12,
    description: 'Volume estimado de campeonatos sob demanda por mês',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  expectedTournamentsPerMonth?: number;

  @ApiPropertyOptional({
    example: 256,
    description: 'Quantidade estimada de participantes por evento',
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(1000000)
  expectedParticipants?: number;

  @ApiPropertyOptional({ example: 'Valorant, CS2, Futebol Society' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(250)
  preferredGames?: string;

  @ApiPropertyOptional({
    example: 'Evento presencial trimestral com venda de ingressos e patrocínio',
  })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(250)
  budgetNotes?: string;

  @ApiProperty({
    example:
      'Queremos negociar uma operação sob demanda para nossa liga regional com 4 etapas no semestre e taxa personalizada.',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(2000)
  message: string;
}
