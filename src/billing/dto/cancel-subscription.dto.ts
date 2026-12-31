import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { trimString } from '../../common/utils/transform.util';
import { CancellationMode, CancellationReason } from '../enums';

export class CancelSubscriptionDto {
  @ApiPropertyOptional({
    enum: CancellationMode,
    default: CancellationMode.END_OF_PERIOD,
    description:
      'Modo de cancelamento: "end_of_period" mantém os benefícios até o fim do ciclo (recomendado) ou "immediate" encerra na hora e rebaixa para Free',
  })
  @IsOptional()
  @IsEnum(CancellationMode)
  mode?: CancellationMode;

  @ApiPropertyOptional({
    default: false,
    description: 'Atalho retrocompatível: se true, equivale a mode="immediate"',
  })
  @IsOptional()
  @IsBoolean()
  immediate?: boolean = false;

  @ApiPropertyOptional({
    enum: CancellationReason,
    example: CancellationReason.TEMPORARY_PAUSE,
    description: 'Motivo principal do cancelamento (opcional)',
  })
  @IsOptional()
  @IsEnum(CancellationReason)
  reason?: CancellationReason;

  @ApiPropertyOptional({
    example:
      'Vou pausar meus campeonatos este mês e voltar na próxima temporada',
    description:
      'Comentário/feedback opcional do usuário (máx. 500 caracteres)',
  })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  feedback?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Solicitar reembolso integral (disponível apenas no modo imediato dentro da janela legal de 7 dias — CDC Art. 49)',
  })
  @IsOptional()
  @IsBoolean()
  requestRefund?: boolean = false;
}
