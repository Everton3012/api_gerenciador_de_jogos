import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RankingsQueryDto } from './dto/rankings-query.dto';
import { RankingsService } from './rankings.service';

@ApiTags('rankings')
@Controller('rankings')
export class RankingsController {
  constructor(private readonly rankingsService: RankingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Ranking público de jogadores (por jogo ou categoria)',
  })
  @ApiResponse({ status: 200, description: 'Leaderboard ordenado' })
  getRankings(@Query() query: RankingsQueryDto) {
    return this.rankingsService.getRankings(query);
  }
}
