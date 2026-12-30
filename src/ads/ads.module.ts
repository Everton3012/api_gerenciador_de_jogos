import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { PlansModule } from '../plans/plans.module';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';
import { AdCampaign } from './entities/ad-campaign.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AdCampaign]), PlansModule, AuthModule],
  controllers: [AdsController],
  providers: [AdsService],
  exports: [AdsService],
})
export class AdsModule {}
