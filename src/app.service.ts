import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface ApiMetadata {
  name: string;
  status: 'ok';
  docs: string;
}

export interface HealthCheckResponse {
  status: 'ok';
  database: 'up';
  timestamp: string;
  uptime: number;
}

@Injectable()
export class AppService {
  constructor(private readonly dataSource: DataSource) {}

  getInfo(): ApiMetadata {
    return {
      name: 'API Gerenciador de Jogos',
      status: 'ok',
      docs: '/api',
    };
  }

  async checkHealth(): Promise<HealthCheckResponse> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        message: 'Database unavailable',
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'ok',
      database: 'up',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
    };
  }
}
