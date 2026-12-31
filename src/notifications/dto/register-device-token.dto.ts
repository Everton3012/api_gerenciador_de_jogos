import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trimString } from '../../common/utils/transform.util';
import {
  DevicePlatform,
  PushProviderType,
} from '../entities/device-token.entity';

export class RegisterDeviceTokenDto {
  @ApiProperty({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    description: 'Token push do dispositivo (FCM, APNs ou Expo Push Token)',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(512)
  token: string;

  @ApiProperty({ enum: DevicePlatform, example: DevicePlatform.ANDROID })
  @IsEnum(DevicePlatform)
  platform: DevicePlatform;

  @ApiPropertyOptional({
    enum: PushProviderType,
    description:
      'Provedor push: fcm (Firebase), expo (Expo Push) ou apns (detectado automaticamente como expo para ExponentPushToken[...], padrão fcm)',
  })
  @IsOptional()
  @IsEnum(PushProviderType)
  provider?: PushProviderType;

  @ApiPropertyOptional({ example: 'Pixel 9 Pro' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;

  @ApiPropertyOptional({ example: '1.2.0' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  appVersion?: string;
}

export class UnregisterDeviceTokenDto {
  @ApiProperty({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    description: 'Token push do dispositivo a desativar no logout do app',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(512)
  token: string;
}
