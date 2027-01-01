import { Global, Module } from '@nestjs/common';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import {
  AcceptLanguageResolver,
  HeaderResolver,
  I18nModule,
  QueryResolver,
} from 'nestjs-i18n';

function resolveI18nPath(): string {
  const candidates = [
    path.join(__dirname, 'i18n'),
    path.join(__dirname, '../i18n'),
    path.join(process.cwd(), 'dist', 'i18n'),
    path.join(process.cwd(), 'src', 'i18n'),
  ];

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'pt-br'))) {
      return candidate;
    }
  }

  return path.join(__dirname, '../i18n');
}

@Global()
@Module({
  imports: [
    I18nModule.forRoot({
      fallbackLanguage: 'pt-br',
      fallbacks: {
        'pt-*': 'pt-br',
        'en-*': 'en',
        'es-*': 'es',
      },
      loaderOptions: {
        path: resolveI18nPath(),
        watch: process.env.NODE_ENV === 'development' && !process.env.VERCEL,
      },
      resolvers: [
        { use: QueryResolver, options: ['lang'] },
        AcceptLanguageResolver,
        new HeaderResolver(['x-lang']),
      ],
    }),
  ],
  exports: [I18nModule],
})
export class I18nConfigModule {}
