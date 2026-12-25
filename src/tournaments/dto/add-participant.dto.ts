import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class AddParticipantDto {
  @ApiProperty({
    example: 'Time Relâmpago',
    description: 'Nome do participante ou equipe',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'UUID opcional do usuário associado',
  })
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @ApiPropertyOptional({
    example: 1,
    description: 'Seed opcional para ordenação em mata-mata',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  seed?: number;
}
