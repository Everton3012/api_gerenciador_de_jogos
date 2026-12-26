import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserGame } from '../library/entities/user-game.entity';
import { LibraryStatus } from '../library/enums/library-status.enum';
import { Match } from '../matches/entities/match.entity';
import { MatchStatus } from '../matches/enums';
import { Tournament } from '../tournaments/entities/tournament.entity';
import { TournamentParticipant } from '../tournaments/entities/tournament-participant.entity';
import { PlansService } from '../plans/plans.service';
import type { User } from '../users/entities/user.entity';

export interface UserStatisticsOverview {
  library: {
    total: number;
    favorites: number;
    totalPlaytimeMinutes: number;
    averageRating: number | null;
    byStatus: Record<LibraryStatus, number>;
  };
  matches: {
    created: number;
    participated: number;
    finished: number;
    wins: number;
    draws: number;
    losses: number;
    winRate: number;
  };
  tournaments: {
    created: number;
    participated: number;
  };
  planUsage: {
    matchesThisMonth: number;
    tournamentsThisMonth: number;
  };
}

export interface GameStatBreakdown {
  gameId: string;
  gameName: string;
  category: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  libraryStatus: LibraryStatus | null;
  playtimeMinutes: number;
  personalRating: number | null;
}

export interface AdvancedUserStatistics {
  overview: UserStatisticsOverview;
  byCategory: Record<string, number>;
  byGame: GameStatBreakdown[];
}

@Injectable()
export class StatisticsService {
  constructor(
    @InjectRepository(UserGame)
    private readonly userGamesRepository: Repository<UserGame>,
    @InjectRepository(Match)
    private readonly matchesRepository: Repository<Match>,
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    @InjectRepository(TournamentParticipant)
    private readonly participantsRepository: Repository<TournamentParticipant>,
    private readonly plansService: PlansService,
  ) {}

  async getMyOverview(currentUser: User): Promise<UserStatisticsOverview> {
    const [
      libraryEntries,
      matchesCreated,
      participatedMatches,
      tournamentsCreated,
      tournamentsParticipated,
      matchesThisMonth,
      tournamentsThisMonth,
    ] = await Promise.all([
      this.userGamesRepository.find({
        where: { userId: currentUser.id },
        select: [
          'id',
          'status',
          'isFavorite',
          'playtimeMinutes',
          'personalRating',
        ],
      }),
      this.matchesRepository.count({
        where: { createdById: currentUser.id },
      }),
      this.findParticipatedMatches(currentUser.id),
      this.tournamentsRepository.count({
        where: { createdById: currentUser.id },
      }),
      this.participantsRepository.count({
        where: { userId: currentUser.id },
      }),
      this.plansService.countMatchesThisMonth(currentUser.id),
      this.plansService.countTournamentsThisMonth(currentUser.id),
    ]);

    const byStatus: Record<LibraryStatus, number> = {
      [LibraryStatus.WISHLIST]: 0,
      [LibraryStatus.BACKLOG]: 0,
      [LibraryStatus.PLAYING]: 0,
      [LibraryStatus.COMPLETED]: 0,
      [LibraryStatus.DROPPED]: 0,
    };

    let favorites = 0;
    let totalPlaytimeMinutes = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    for (const entry of libraryEntries) {
      byStatus[entry.status] = (byStatus[entry.status] ?? 0) + 1;
      if (entry.isFavorite) favorites += 1;
      totalPlaytimeMinutes += entry.playtimeMinutes ?? 0;
      if (entry.personalRating !== null && entry.personalRating !== undefined) {
        ratingSum += entry.personalRating;
        ratingCount += 1;
      }
    }

    const matchStats = this.computeMatchOutcomeStats(
      participatedMatches,
      currentUser.id,
    );

    return {
      library: {
        total: libraryEntries.length,
        favorites,
        totalPlaytimeMinutes,
        averageRating:
          ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null,
        byStatus,
      },
      matches: {
        created: matchesCreated,
        participated: participatedMatches.length,
        ...matchStats,
      },
      tournaments: {
        created: tournamentsCreated,
        participated: tournamentsParticipated,
      },
      planUsage: {
        matchesThisMonth,
        tournamentsThisMonth,
      },
    };
  }

  async getMyAdvancedStats(
    currentUser: User,
    lang?: string,
  ): Promise<AdvancedUserStatistics> {
    await this.plansService.validateFeatureAccess(
      currentUser.id,
      'advancedStats',
      lang,
    );

    const [overview, libraryWithGames, participatedMatches] = await Promise.all(
      [
        this.getMyOverview(currentUser),
        this.userGamesRepository.find({
          where: { userId: currentUser.id },
          relations: ['game'],
        }),
        this.findParticipatedMatches(currentUser.id),
      ],
    );

    const byCategory: Record<string, number> = {};
    const byGameMap = new Map<string, GameStatBreakdown>();

    for (const entry of libraryWithGames) {
      if (!entry.game) continue;
      const cat = entry.game.category;
      byCategory[cat] = (byCategory[cat] ?? 0) + 1;

      byGameMap.set(entry.game.id, {
        gameId: entry.game.id,
        gameName: entry.game.name,
        category: cat,
        matchesPlayed: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRate: 0,
        libraryStatus: entry.status,
        playtimeMinutes: entry.playtimeMinutes ?? 0,
        personalRating: entry.personalRating ?? null,
      });
    }

    for (const match of participatedMatches) {
      if (!match.game) continue;
      let item = byGameMap.get(match.game.id);
      if (!item) {
        item = {
          gameId: match.game.id,
          gameName: match.game.name,
          category: match.game.category,
          matchesPlayed: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          winRate: 0,
          libraryStatus: null,
          playtimeMinutes: 0,
          personalRating: null,
        };
        byGameMap.set(match.game.id, item);
      }

      if (match.status === MatchStatus.FINISHED) {
        item.matchesPlayed += 1;
        const outcome = this.resolveUserMatchOutcome(match, currentUser.id);
        if (outcome === 'win') item.wins += 1;
        else if (outcome === 'draw') item.draws += 1;
        else if (outcome === 'loss') item.losses += 1;
      }
    }

    const byGame = Array.from(byGameMap.values())
      .map((item) => ({
        ...item,
        winRate:
          item.matchesPlayed > 0
            ? Number(((item.wins / item.matchesPlayed) * 100).toFixed(2))
            : 0,
      }))
      .sort(
        (a, b) =>
          b.matchesPlayed - a.matchesPlayed ||
          b.playtimeMinutes - a.playtimeMinutes ||
          a.gameName.localeCompare(b.gameName),
      );

    return {
      overview,
      byCategory,
      byGame,
    };
  }

  private async findParticipatedMatches(userId: string): Promise<Match[]> {
    return this.matchesRepository
      .createQueryBuilder('match')
      .innerJoin('match.players', 'player', 'player.id = :userId', { userId })
      .leftJoinAndSelect('match.game', 'game')
      .leftJoinAndSelect('match.teams', 'team')
      .leftJoinAndSelect('team.players', 'teamPlayer')
      .getMany();
  }

  private computeMatchOutcomeStats(matches: Match[], userId: string) {
    let finished = 0;
    let wins = 0;
    let draws = 0;
    let losses = 0;

    for (const match of matches) {
      if (match.status !== MatchStatus.FINISHED) continue;
      finished += 1;
      const outcome = this.resolveUserMatchOutcome(match, userId);
      if (outcome === 'win') wins += 1;
      else if (outcome === 'draw') draws += 1;
      else if (outcome === 'loss') losses += 1;
    }

    return {
      finished,
      wins,
      draws,
      losses,
      winRate: finished > 0 ? Number(((wins / finished) * 100).toFixed(2)) : 0,
    };
  }

  private resolveUserMatchOutcome(
    match: Match,
    userId: string,
  ): 'win' | 'draw' | 'loss' | null {
    if (match.isDraw) {
      return 'draw';
    }
    if (!match.winnerTeamId || !match.teams?.length) {
      return null;
    }
    const userTeam = match.teams.find((team) =>
      (team.players ?? []).some((p) => p.id === userId),
    );
    if (!userTeam) {
      return null;
    }
    return userTeam.id === match.winnerTeamId ? 'win' : 'loss';
  }
}
