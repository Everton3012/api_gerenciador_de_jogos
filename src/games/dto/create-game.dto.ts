import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  RuleType,
  StructuredRuleDto,
} from '../../common/dto/structured-rule.dto';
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
    type: [StructuredRuleDto],
    example: [
      {
        type: RuleType.NUMBER,
        name: 'Sets para vencer',
        rule: 2,
        unit: 'sets',
      },
      {
        type: RuleType.TEXT,
        name: 'Critério de desempate',
        rule: 'Super tie-break até 10 pontos',
      },
      {
        type: RuleType.BOOLEAN,
        name: 'Permite substituição durante o set',
        rule: false,
      },
    ],
    description:
      'Lista estruturada de regras (tipo, nome e regra) — substitui JSON livre para melhor experiência no frontend',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StructuredRuleDto)
  rules?: StructuredRuleDto[];
}
