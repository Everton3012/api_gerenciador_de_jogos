import * as bcrypt from 'bcrypt';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../config/typeorm.config';
import { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';

config();

async function bootstrapAdmin(): Promise<void> {
  const rawEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const rawPassword = process.env.ADMIN_PASSWORD;
  const rawName = process.env.ADMIN_NAME?.trim() || 'Administrador';

  if (!rawEmail || !rawEmail.includes('@')) {
    throw new Error(
      'ADMIN_EMAIL é obrigatório e deve ser um endereço de e-mail válido.',
    );
  }

  const ds = new DataSource(dataSourceOptions);
  await ds.initialize();

  try {
    const repo = ds.getRepository(User);
    const existing = await repo.findOne({ where: { email: rawEmail } });

    if (existing) {
      await repo.update(
        { id: existing.id },
        {
          role: UserRole.ADMIN,
          isActive: true,
          emailVerified: true,
        },
      );
      process.stdout.write(
        `Admin promovido com sucesso: ${rawEmail} (id=${existing.id})\n`,
      );
      return;
    }

    if (!rawPassword || rawPassword.length < 8) {
      throw new Error(
        'ADMIN_PASSWORD é obrigatório (mínimo 8 caracteres) para criar um novo administrador.',
      );
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    const admin = repo.create({
      name: rawName,
      email: rawEmail,
      password: hashedPassword,
      provider: UserProvider.LOCAL,
      role: UserRole.ADMIN,
      plan: UserPlan.ENTERPRISE,
      isActive: true,
      emailVerified: true,
      isProfilePublic: false,
    });

    const saved = await repo.save(admin);
    process.stdout.write(
      `Admin criado com sucesso: ${rawEmail} (id=${saved.id})\n`,
    );
  } finally {
    await ds.destroy();
  }
}

void bootstrapAdmin().catch((error: unknown) => {
  process.stderr.write(
    `Erro ao inicializar administrador: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
