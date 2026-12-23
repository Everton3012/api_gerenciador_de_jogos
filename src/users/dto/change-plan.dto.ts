import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { UserPlan } from '../enums';

export class ChangePlanDto {
  @ApiProperty({ enum: UserPlan, example: UserPlan.PRO })
  @IsEnum(UserPlan)
  plan: UserPlan;
}
