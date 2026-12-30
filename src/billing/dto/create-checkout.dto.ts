import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';
import { UserPlan } from '../../users/enums';

export class CreateCheckoutDto {
  @ApiProperty({
    enum: [UserPlan.BASIC, UserPlan.PRO],
    example: UserPlan.PRO,
    description: 'Plano pago para assinatura mensal via Mercado Pago',
  })
  @IsString()
  @IsIn([UserPlan.BASIC, UserPlan.PRO])
  planId: string;
}
