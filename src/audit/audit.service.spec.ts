import type { Repository } from 'typeorm';
import { AuditService } from './audit.service';
import type { AuditLog } from './entities/audit-log.entity';

describe('AuditService', () => {
  it('writes audit entry without throwing even if repository fails', async () => {
    const repo = {
      create: jest.fn((d) => ({ ...d })),
      save: jest.fn().mockResolvedValue({ id: 'aud-1' }),
      createQueryBuilder: jest.fn(),
    };

    const service = new AuditService(repo as unknown as Repository<AuditLog>);

    await service.log({
      actorId: 'u1',
      action: 'billing.subscription_activated',
      resourceType: 'subscription',
      resourceId: 'sub-1',
      metadata: { planId: 'pro' },
    });

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'u1',
        action: 'billing.subscription_activated',
      }),
    );

    repo.save.mockRejectedValueOnce(new Error('DB transient error'));
    await expect(
      service.log({
        action: 'billing.webhook_processed',
        resourceType: 'webhook',
      }),
    ).resolves.toBeUndefined();
  });
});
