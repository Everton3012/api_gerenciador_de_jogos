import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  RULE_TYPES_CATALOG,
  RuleType,
  StructuredRuleDto,
  normalizeStructuredRules,
} from './structured-rule.dto';

describe('StructuredRuleDto & normalizeStructuredRules', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it('accepts valid number, text, boolean, and list rules', async () => {
    const validCases: StructuredRuleDto[] = [
      {
        type: RuleType.NUMBER,
        name: 'Duração da partida',
        rule: 50,
        unit: 'min',
      },
      {
        type: RuleType.TEXT,
        name: 'Critério de desempate',
        rule: 'Prorrogação seguida de pênaltis',
      },
      {
        type: RuleType.BOOLEAN,
        name: 'Substituições livres',
        rule: true,
      },
      {
        type: RuleType.LIST,
        name: 'Mapas permitidos',
        rule: ['Ascent', 'Bind', 'Haven'],
      },
    ];

    for (const item of validCases) {
      const transformed = (await pipe.transform(item, {
        type: 'body',
        metatype: StructuredRuleDto,
      })) as StructuredRuleDto;
      expect(transformed.type).toBe(item.type);
      expect(transformed.name).toBe(item.name);
      expect(transformed.rule).toEqual(item.rule);
    }
  });

  it('rejects rule values that do not match the selected type', async () => {
    const invalidCases = [
      { type: RuleType.NUMBER, name: 'Tempo', rule: 'cinquenta' },
      { type: RuleType.TEXT, name: 'Descrição', rule: '   ' },
      { type: RuleType.BOOLEAN, name: 'Overtime', rule: 'sim' },
      { type: RuleType.LIST, name: 'Mapas', rule: [] },
      { type: RuleType.LIST, name: 'Mapas', rule: ['Ascent', 123] },
    ];

    for (const invalid of invalidCases) {
      await expect(
        pipe.transform(invalid, {
          type: 'body',
          metatype: StructuredRuleDto,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('normalizes structured arrays and converts legacy JSON objects cleanly', () => {
    expect(
      normalizeStructuredRules([
        {
          type: RuleType.TEXT,
          name: '  Desempate ',
          rule: '  Pênaltis  ',
          description: '  5 cobranças  ',
        },
      ]),
    ).toEqual([
      {
        type: RuleType.TEXT,
        name: 'Desempate',
        rule: 'Pênaltis',
        description: '5 cobranças',
      },
    ]);

    expect(
      normalizeStructuredRules({
        roundsToWin: 13,
        overtime: true,
        timeControl: '10+0',
        maps: ['Bind', 'Haven'],
      }),
    ).toEqual([
      { type: RuleType.NUMBER, name: 'roundsToWin', rule: 13 },
      { type: RuleType.BOOLEAN, name: 'overtime', rule: true },
      { type: RuleType.TEXT, name: 'timeControl', rule: '10+0' },
      { type: RuleType.LIST, name: 'maps', rule: ['Bind', 'Haven'] },
    ]);

    expect(RULE_TYPES_CATALOG).toHaveLength(4);
  });
});
