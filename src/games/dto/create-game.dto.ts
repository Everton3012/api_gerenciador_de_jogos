import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { GameCategory, ScoringType } from '../enums';

export class CreateGameDto {
  @ApiProperty({ example: 'Beach Tennis', description: 'Nome do jogo' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({
    example: 'beach-tennis',
    description: 'Slug único (gerado automaticamente se omitido)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @ApiPropertyOptional({
    example: 'Partidas em duplas na areia',
    description: 'Descrição da modalidade',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({ enum: GameCategory, example: GameCategory.SPORT })
  @IsEnum(GameCategory)
  category: GameCategory;

  @ApiProperty({ enum: ScoringType, example: ScoringType.SETS })
  @IsEnum(ScoringType)
  scoringType: ScoringType;

  @ApiPropertyOptional({ example: 2, default: 2, minimum: 2 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(200)
  minPlayers?: number = 2;

  @ApiPropertyOptional({ example: 4, default: 20, minimum: 2 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(200)
  maxPlayers?: number = 20;

  @ApiPropertyOptional({ example: 2, default: 2, minimum: 2 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(20)
  minTeams?: number = 2;

  @ApiPropertyOptional({ example: 2, default: 2, minimum: 2 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(20)
  maxTeams?: number = 2;

  @ApiPropertyOptional({ example: false, default: true })
  @IsOptional()
  @IsBoolean()
  allowDraw?: boolean = true;

  @ApiPropertyOptional({
    example: { setsToWin: 2, tieBreakAt: 6 },
    description: 'Regras customizadas em JSON',
  })
  @IsOptional()
  @IsObject()
  rules?: Record<string, unknown>;
}
