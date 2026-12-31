import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

export enum RuleType {
  NUMBER = 'number',
  TEXT = 'text',
  BOOLEAN = 'boolean',
  LIST = 'list',
}

export type StructuredRuleValue = number | string | boolean | string[];

export interface StructuredRule {
  type: RuleType;
  name: string;
  rule: StructuredRuleValue;
  unit?: string;
  description?: string;
}

export interface RuleTypeDefinition {
  type: RuleType;
  label: string;
  description: string;
  valueExample: StructuredRuleValue;
  supportsUnit: boolean;
}

export const RULE_TYPES_CATALOG: RuleTypeDefinition[] = [
  {
    type: RuleType.NUMBER,
    label: 'Número',
    description:
      'Regra numérica (duração, limite de pontos, rodadas, tolerância de tempo, etc.)',
    valueExample: 25,
    supportsUnit: true,
  },
  {
    type: RuleType.TEXT,
    label: 'Texto / Descritiva',
    description:
      'Regra descrita em texto livre (critério de desempate, formato de premiação, observação geral)',
    valueExample: 'Prorrogação de 5 minutos seguida de pênaltis',
    supportsUnit: false,
  },
  {
    type: RuleType.BOOLEAN,
    label: 'Sim / Não',
    description:
      'Regra binária de permissão ou restrição (permite prorrogação, substituição livre, etc.)',
    valueExample: true,
    supportsUnit: false,
  },
  {
    type: RuleType.LIST,
    label: 'Lista de itens',
    description:
      'Lista de opções permitidas ou proibidas (mapas, cartas banidas, personagens, equipamentos)',
    valueExample: ['Ascent', 'Bind', 'Haven'],
    supportsUnit: false,
  },
];

@ValidatorConstraint({ name: 'isValidStructuredRuleValue', async: false })
export class IsValidStructuredRuleConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const obj = args.object as { type?: RuleType };

    switch (obj.type) {
      case RuleType.NUMBER:
        return typeof value === 'number' && Number.isFinite(value);
      case RuleType.TEXT:
        return (
          typeof value === 'string' &&
          value.trim().length > 0 &&
          value.trim().length <= 500
        );
      case RuleType.BOOLEAN:
        return typeof value === 'boolean';
      case RuleType.LIST:
        return (
          Array.isArray(value) &&
          value.length >= 1 &&
          value.length <= 50 &&
          value.every(
            (item) =>
              typeof item === 'string' &&
              item.trim().length > 0 &&
              item.trim().length <= 120,
          )
        );
      default:
        return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    const obj = args.object as { type?: RuleType };
    switch (obj.type) {
      case RuleType.NUMBER:
        return 'Para regras do tipo "number", o campo "rule" deve ser um número válido';
      case RuleType.TEXT:
        return 'Para regras do tipo "text", o campo "rule" deve ser um texto não vazio (máx. 500 caracteres)';
      case RuleType.BOOLEAN:
        return 'Para regras do tipo "boolean", o campo "rule" deve ser true ou false';
      case RuleType.LIST:
        return 'Para regras do tipo "list", o campo "rule" deve ser uma lista com 1 a 50 itens de texto';
      default:
        return 'Valor da regra incompatível com o tipo informado';
    }
  }
}

export class StructuredRuleDto implements StructuredRule {
  @ApiProperty({
    enum: RuleType,
    example: RuleType.NUMBER,
    description:
      'Tipo da regra: number (numérica), text (descritiva), boolean (sim/não) ou list (lista de itens)',
  })
  @IsEnum(RuleType)
  type: RuleType;

  @ApiProperty({
    example: 'Tempo por período',
    description: 'Nome curto da regra exibido no formulário e no card do jogo',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    oneOf: [
      { type: 'number', example: 25 },
      { type: 'string', example: 'Melhor de 3 mapas' },
      { type: 'boolean', example: true },
      { type: 'array', items: { type: 'string' }, example: ['Ascent', 'Bind'] },
    ],
    description: 'Valor da regra (validado automaticamente conforme "type")',
  })
  @Validate(IsValidStructuredRuleConstraint)
  rule: StructuredRuleValue;

  @ApiPropertyOptional({
    example: 'min',
    description:
      'Unidade opcional para regras numéricas (ex.: min, pontos, rodadas, sets)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  unit?: string;

  @ApiPropertyOptional({
    example: 'Dois tempos corridos com 5 min de intervalo',
    description: 'Explicação complementar opcional da regra',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export function normalizeStructuredRules(
  raw: unknown,
): StructuredRule[] | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  if (Array.isArray(raw)) {
    const normalized: StructuredRule[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const entry = item as Partial<StructuredRule>;
      if (!entry.type || !entry.name || entry.rule === undefined) {
        continue;
      }
      const cleaned: StructuredRule = {
        type: entry.type,
        name: String(entry.name).trim(),
        rule:
          entry.type === RuleType.TEXT
            ? String(entry.rule).trim()
            : entry.type === RuleType.LIST && Array.isArray(entry.rule)
              ? entry.rule.map((v) => String(v).trim()).filter(Boolean)
              : entry.rule,
      };
      if (entry.unit?.trim()) {
        cleaned.unit = entry.unit.trim();
      }
      if (entry.description?.trim()) {
        cleaned.description = entry.description.trim();
      }
      normalized.push(cleaned);
    }
    return normalized;
  }

  // Retrocompatibilidade com registros legados gravados como objeto chave-valor
  if (typeof raw === 'object') {
    const converted: StructuredRule[] = [];
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value === null || value === undefined) continue;
      if (typeof value === 'number' && Number.isFinite(value)) {
        converted.push({ type: RuleType.NUMBER, name: key, rule: value });
      } else if (typeof value === 'boolean') {
        converted.push({ type: RuleType.BOOLEAN, name: key, rule: value });
      } else if (Array.isArray(value)) {
        const list = value.map((v) => String(v).trim()).filter(Boolean);
        if (list.length > 0) {
          converted.push({ type: RuleType.LIST, name: key, rule: list });
        }
      } else {
        const text =
          typeof value === 'string' ? value.trim() : JSON.stringify(value);
        if (text) {
          converted.push({ type: RuleType.TEXT, name: key, rule: text });
        }
      }
    }
    return converted;
  }

  return null;
}
