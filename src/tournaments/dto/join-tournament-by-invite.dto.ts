import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class JoinTournamentByInviteDto {
  @ApiPropertyOptional({
    example: 'Time Alpha',
    description:
      'Nome do participante ou equipe (usa o nome do usuário caso omitido)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;
}
