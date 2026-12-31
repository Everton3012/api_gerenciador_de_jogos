import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;
  let dataSourceMock: { query: jest.Mock };

  beforeEach(async () => {
    dataSourceMock = {
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    };

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: DataSource, useValue: dataSourceMock },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return API metadata on GET /', () => {
    expect(appController.getInfo()).toEqual({
      name: 'API Gerenciador de Jogos',
      status: 'ok',
      docs: '/api',
    });
  });

  it('should report database up when SELECT 1 succeeds', async () => {
    const result = await appController.checkHealth();
    expect(dataSourceMock.query).toHaveBeenCalledWith('SELECT 1');
    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
    expect(typeof result.uptime).toBe('number');
  });

  it('should throw ServiceUnavailableException when database is down', async () => {
    dataSourceMock.query.mockRejectedValueOnce(new Error('Connection refused'));
    await expect(appController.checkHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('should compute forceUpdate and updateAvailable on GET /mobile/config', () => {
    const prevMin = process.env.MOBILE_MIN_ANDROID_VERSION;
    const prevLatest = process.env.MOBILE_LATEST_ANDROID_VERSION;
    process.env.MOBILE_MIN_ANDROID_VERSION = '1.2.0';
    process.env.MOBILE_LATEST_ANDROID_VERSION = '1.5.0';

    try {
      const outdated = appController.getMobileConfig(
        'android',
        undefined,
        '1.1.9',
      );
      expect(outdated.forceUpdate).toBe(true);
      expect(outdated.updateAvailable).toBe(true);

      const softUpdate = appController.getMobileConfig(
        'android',
        undefined,
        '1.3.0',
      );
      expect(softUpdate.forceUpdate).toBe(false);
      expect(softUpdate.updateAvailable).toBe(true);

      const current = appController.getMobileConfig(
        'android',
        undefined,
        '1.5.0',
      );
      expect(current.forceUpdate).toBe(false);
      expect(current.updateAvailable).toBe(false);
    } finally {
      if (prevMin === undefined) delete process.env.MOBILE_MIN_ANDROID_VERSION;
      else process.env.MOBILE_MIN_ANDROID_VERSION = prevMin;
      if (prevLatest === undefined)
        delete process.env.MOBILE_LATEST_ANDROID_VERSION;
      else process.env.MOBILE_LATEST_ANDROID_VERSION = prevLatest;
    }
  });
});
