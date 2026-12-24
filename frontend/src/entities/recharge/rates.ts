export type RechargeCurrency = 'CNY' | 'USD' | 'JPY' | 'EUR';

type CurrencyConfig = {
  code: RechargeCurrency;
  label: string;
  symbol: string;
  starsPerUnit: number;
  note: string;
};

export const rechargeCurrencies: CurrencyConfig[] = [
  { code: 'CNY', label: '人民币 CNY', symbol: '¥', starsPerUnit: 1, note: '默认人民币充值，1 CNY = 1 星币。' },
  { code: 'USD', label: '美元 USD', symbol: '$', starsPerUnit: 7.2, note: '汇率仅供参考，以实际结算为准。' },
  { code: 'JPY', label: '日元 JPY', symbol: '¥', starsPerUnit: 0.048, note: '日元金额会折算为星币。' },
  { code: 'EUR', label: '欧元 EUR', symbol: '€', starsPerUnit: 7.8, note: '汇率仅供参考，以实际结算为准。' },
];

export function calculateRechargeStars(amount: number, currency: RechargeCurrency): number {
  const config = rechargeCurrencies.find((item) => item.code === currency) ?? rechargeCurrencies[0];
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(amount * config.starsPerUnit * 100) / 100;
}
