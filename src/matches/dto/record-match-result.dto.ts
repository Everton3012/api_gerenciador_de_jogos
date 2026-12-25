import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class TeamScoreDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'UUID da equipe',
  })
  @IsUUID('4')
  teamId: string;

  @ApiProperty({ example: 3, description: 'Pontuação final da equipe' })
  @IsInt()
  @Min(0)
  score: number;
}

export class RecordMatchResultDto {
  @ApiProperty({
    type: [TeamScoreDto],
    description: 'Placar final de todas as equipes da partida',
  })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => TeamScoreDto)
  scores: TeamScoreDto[];
}
