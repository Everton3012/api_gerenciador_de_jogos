import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TournamentFormat } from '../enums';
import {
  RuleType,
  StructuredRuleDto,
} from '../../common/dto/structured-rule.dto';
import { TournamentSponsorDto } from './tournament-sponsor.dto';

export class CreateTournamentDto {
  @ApiProperty({ example: 'Copa Society Verão 2027' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    example: 'Campeonato de pontos corridos entre amigos',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'UUID do jogo cadastrado em /games',
  })
  @IsUUID('4')
  gameId: string;

  @ApiPropertyOptional({
    enum: TournamentFormat,
    default: TournamentFormat.LEAGUE,
  })
  @IsOptional()
  @IsEnum(TournamentFormat)
  format?: TournamentFormat = TournamentFormat.LEAGUE;

  @ApiPropertyOptional({ example: 16, default: 16, minimum: 2, maximum: 128 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(128)
  maxParticipants?: number = 16;

  @ApiPropertyOptional({ example: 3, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  pointsForWin?: number = 3;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  pointsForDraw?: number = 1;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  pointsForLoss?: number = 0;

  @ApiPropertyOptional({ example: '2027-01-10T18:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2027-01-20T22:00:00.000Z' })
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
    default: 0,
    description: 'Taxa de inscrição em centavos (0 = gratuito)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000000)
  entryFeeCents?: number = 0;

  @ApiPropertyOptional({
    type: [StructuredRuleDto],
    example: [
      {
        type: RuleType.NUMBER,
        name: 'Tolerância de W.O.',
        rule: 15,
        unit: 'min',
      },
      {
        type: RuleType.TEXT,
        name: 'Premiação',
        rule: 'Troféu + medalhas para os 3 primeiros colocados',
      },
    ],
    description:
      'Regras específicas do campeonato (tipo, nome e regra) exibidas na página do evento',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StructuredRuleDto)
  customRules?: StructuredRuleDto[];
}
