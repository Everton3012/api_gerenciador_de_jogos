import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { DataSource, In } from 'typeorm';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import { TournamentMatch } from '../tournaments/entities/tournament-match.entity';
import { TournamentMatchStatus } from '../tournaments/enums';
import { User } from '../users/entities/user.entity';
import { RankingsQueryDto } from './dto/rankings-query.dto';

export interface RankingEntry {
  position: number;
  userId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePercent: number;
  points: number;
}

interface RawAccumulator {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
}

@Injectable()
export class RankingsService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async getRankings(query: RankingsQueryDto = {}): Promise<RankingEntry[]> {
    const limit = query.limit ?? 20;
    const cacheKey = CACHE_KEYS.RANKINGS(
      `${query.gameId ?? 'all'}:${query.category ?? 'all'}:${limit}`,
    );

    const cached = await this.cacheManager.get<RankingEntry[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const qb = this.dataSource
      .getRepository(TournamentMatch)
      .createQueryBuilder('match')
      .innerJoin('match.tournament', 'tournament')
      .innerJoin('tournament.game', 'game')
      .leftJoin('match.participantA', 'pA')
      .leftJoin('match.participantB', 'pB')
      .select([
        'match.id',
        'match.winnerId',
        'match.isDraw',
        'match.participantAId',
        'match.participantBId',
        'pA.id',
        'pA.userId',
        'pB.id',
        'pB.userId',
      ])
      .where('match.status = :status', {
        status: TournamentMatchStatus.FINISHED,
      })
      .andWhere('match.participantBId IS NOT NULL');

    if (query.gameId) {
      qb.andWhere('tournament.gameId = :gameId', { gameId: query.gameId });
    }
    if (query.category) {
      qb.andWhere('game.category = :category', { category: query.category });
    }

    const matches = await qb.getMany();
    const stats = new Map<string, RawAccumulator>();

    const ensure = (userId: string): RawAccumulator => {
      let row = stats.get(userId);
      if (!row) {
        row = { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, points: 0 };
        stats.set(userId, row);
      }
      return row;
    };

    for (const m of matches) {
      const userA = m.participantA?.userId ?? null;
      const userB = m.participantB?.userId ?? null;

      if (userA) {
        const row = ensure(userA);
        row.matchesPlayed += 1;
        if (m.isDraw) {
          row.draws += 1;
          row.points += 1;
        } else if (m.winnerId === m.participantAId) {
          row.wins += 1;
          row.points += 3;
        } else {
          row.losses += 1;
        }
      }

      if (userB) {
        const row = ensure(userB);
        row.matchesPlayed += 1;
        if (m.isDraw) {
          row.draws += 1;
          row.points += 1;
        } else if (m.winnerId === m.participantBId) {
          row.wins += 1;
          row.points += 3;
        } else {
          row.losses += 1;
        }
      }
    }

    if (stats.size === 0) {
      await this.cacheManager.set(cacheKey, [], CACHE_TTL_MS.RANKINGS);
      return [];
    }

    const userIds = Array.from(stats.keys());
    const users = await this.dataSource.getRepository(User).find({
      where: { id: In(userIds), isActive: true },
      select: ['id', 'name', 'username', 'avatarUrl'],
    });
    const usersById = new Map(users.map((u) => [u.id, u]));

    const entries = Array.from(stats.entries())
      .map(([userId, row]) => {
        const user = usersById.get(userId);
        if (!user) return null;
        const winRatePercent =
          row.matchesPlayed > 0
            ? Number(((row.wins / row.matchesPlayed) * 100).toFixed(1))
            : 0;
        return {
          userId,
          name: user.name,
          username: user.username,
          avatarUrl: user.avatarUrl,
          matchesPlayed: row.matchesPlayed,
          wins: row.wins,
          draws: row.draws,
          losses: row.losses,
          winRatePercent,
          points: row.points,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .sort(
        (a, b) =>
          b.points - a.points ||
          b.wins - a.wins ||
          b.winRatePercent - a.winRatePercent ||
          a.name.localeCompare(b.name),
      )
      .slice(0, limit)
      .map((entry, idx) => ({ position: idx + 1, ...entry }));

    await this.cacheManager.set(cacheKey, entries, CACHE_TTL_MS.RANKINGS);
    return entries;
  }
}
