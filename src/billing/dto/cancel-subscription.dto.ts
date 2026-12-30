import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class CancelSubscriptionDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Se true, cancela imediatamente e rebaixa o usuário para o plano Free; caso contrário, mantém até o fim do período atual',
  })
  @IsOptional()
  @IsBoolean()
  immediate?: boolean = false;
}
