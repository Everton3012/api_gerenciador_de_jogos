import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TournamentStatus } from '../enums';
import { StructuredRuleDto } from '../../common/dto/structured-rule.dto';
import { TournamentSponsorDto } from './tournament-sponsor.dto';

export class UpdateTournamentDto {
  @ApiPropertyOptional({ example: 'Copa Society Verão 2027 - Edição Especial' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: TournamentStatus })
  @IsOptional()
  @IsEnum(TournamentStatus)
  status?: TournamentStatus;

  @ApiPropertyOptional({ minimum: 2, maximum: 128 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(128)
  maxParticipants?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({
    type: [TournamentSponsorDto],
    description:
      'Patrocinadores exibidos na página do campeonato (requer plano Pro/Enterprise)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => TournamentSponsorDto)
  sponsors?: TournamentSponsorDto[];

  @ApiPropertyOptional({
    example: 2000,
    description: 'Taxa de inscrição em centavos (0 = gratuito)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000000)
  entryFeeCents?: number;

  @ApiPropertyOptional({
    type: [StructuredRuleDto],
    description: 'Regras específicas do campeonato (tipo, nome e regra)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StructuredRuleDto)
  customRules?: StructuredRuleDto[];
}
