import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { TeamFormationMode } from '../enums';

export class CreateMatchDto {
  @ApiProperty({ example: 'game-valorant-01', description: 'ID do jogo' })
  @IsString()
  @IsNotEmpty()
  gameId: string;

  @ApiProperty({
    enum: TeamFormationMode,
    example: TeamFormationMode.MANUAL,
    description: 'Modo de formação de equipes',
  })
  @IsEnum(TeamFormationMode)
  teamFormationMode: TeamFormationMode;

  @ApiProperty({
    example: 2,
    description: 'Número de equipes',
    minimum: 2,
    maximum: 20,
  })
  @IsInt()
  @Min(2)
  @Max(20)
  teamCount: number;

  @ApiProperty({
    example: ['uuid-user1', 'uuid-user2', 'uuid-user3', 'uuid-user4'],
    description: 'Lista de IDs únicos dos jogadores',
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  players: string[];
}
