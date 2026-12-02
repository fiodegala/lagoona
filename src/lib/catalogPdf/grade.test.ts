import { describe, expect, it } from 'vitest';
import { colorKey, groupByColor, hasMinimumGrade, type VariationStock } from './grade';

const v = (color: string, size: string, stock: number, imageUrl: string | null = null): VariationStock => ({ color, size, stock, imageUrl });

describe('colorKey', () => {
  it('treats masculine and feminine endings as the same color', () => {
    expect(colorKey('Preto')).toBe(colorKey('Preta'));
    expect(colorKey('BRANCO')).toBe(colorKey('branca'));
    expect(colorKey('Azul Claro')).toBe(colorKey('Azul Clara'));
    expect(colorKey('Vermelho')).toBe(colorKey('Vermelha'));
  });
  it('keeps different colors apart', () => {
    expect(colorKey('Preto')).not.toBe(colorKey('Branco'));
    expect(colorKey('Cinza Claro')).not.toBe(colorKey('Cinza Escuro'));
    expect(colorKey('Azul')).not.toBe(colorKey('Azul Marinho'));
  });
});

describe('minimum grade rule', () => {
  const grade = (vars: VariationStock[]) => hasMinimumGrade(groupByColor(vars)[0]);

  it('accepts 2 in every size (2P 2M 2G 2GG)', () => {
    expect(grade([v('Preto', 'P', 2), v('Preto', 'M', 2), v('Preto', 'G', 2), v('Preto', 'GG', 2)])).toBe(true);
  });
  it('accepts 5 pieces concentrated in one size', () => {
    expect(grade([v('Preto', 'P', 0), v('Preto', 'M', 5), v('Preto', 'G', 0), v('Preto', 'GG', 0)])).toBe(true);
    expect(grade([v('Preto', 'G', 6), v('Preto', 'P', 0)])).toBe(true);
  });
  it('rejects 1 piece in every size (4 total)', () => {
    expect(grade([v('Preto', 'P', 1), v('Preto', 'M', 1), v('Preto', 'G', 1), v('Preto', 'GG', 1)])).toBe(false);
  });
  it('rejects a broken grade under 5 total (2P 2M 0G)', () => {
    expect(grade([v('Preto', 'P', 2), v('Preto', 'M', 2), v('Preto', 'G', 0)])).toBe(false);
  });
  it('accepts a broken grade with 5+ in total (3P 2M 0G)', () => {
    expect(grade([v('Preto', 'P', 3), v('Preto', 'M', 2), v('Preto', 'G', 0)])).toBe(true);
  });
  it('sums Preto + Preta before applying the rule', () => {
    const groups = groupByColor([v('Preto', 'P', 1), v('Preta', 'P', 1), v('Preto', 'M', 1), v('Preta', 'M', 1)]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe('Preto');
    expect(groups[0].sizeStock.get('P')).toBe(2);
    expect(hasMinimumGrade(groups[0])).toBe(true);
  });
  it('keeps the first photo found among merged variants', () => {
    const groups = groupByColor([v('Preta', 'P', 3, null), v('Preto', 'M', 3, 'foto.jpg')]);
    expect(groups[0].imageUrl).toBe('foto.jpg');
  });
});
