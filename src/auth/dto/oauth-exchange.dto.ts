import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class OAuthExchangeDto {
  @ApiProperty({
    description: 'Código temporário recebido no callback OAuth',
    example: 'b1f2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @IsString()
  @IsNotEmpty()
  code: string;
}
