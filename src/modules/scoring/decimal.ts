import DecimalBase from 'decimal.js';

/** Isolated Decimal constructor so global config changes elsewhere cannot affect scoring. */
export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
export type Decimal = InstanceType<typeof Decimal>;

const STRICT_DECIMAL = /^-?\d+(\.\d+)?$/;

export function D(value: string): Decimal {
  return new Decimal(value);
}

export function toFixedHalfUp(value: Decimal, decimalPlaces: number): string {
  return value.toFixed(decimalPlaces, Decimal.ROUND_HALF_UP);
}

/** Parses user-entered numbers. Rejects exponent notation, signs other than '-', and stray whitespace. */
export function parseDecimalStrict(value: string): Decimal | null {
  return STRICT_DECIMAL.test(value) ? new Decimal(value) : null;
}
