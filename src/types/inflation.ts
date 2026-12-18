export interface RwandaMonthlyCpiPoint {
  period: string; // e.g. '2026-01'
  label: string; // e.g. 'Jan 2026'
  shortLabel: string; // e.g. 'Jan'
  urbanYoY: number; // Urban CPI Year-on-Year %
  overallYoY: number | null; // Overall Rwanda CPI Year-on-Year %
  monthlyChange: number; // Month-on-Month %
  foodYoY: number | null; // Food & Non-Alcoholic Beverages YoY %
  bnrTarget: number; // BNR medium-term benchmark (5.0%)
}

export interface RwandaAnnualInflationPoint {
  year: string;
  worldBankCpi: number | null; // FP.CPI.TOTL.ZG
  imfCpi: number | null; // PCPIPCH
  isForecast: boolean;
}

export interface RwandaSectorDriver {
  category: string;
  annualChange: number;
  periodLabel: string;
  source: string;
}

export interface RwandaInflationPayload {
  country: 'Rwanda';
  currency: 'RWF';
  headlineRate: number; // Latest monthly Urban CPI YoY (%)
  headlinePeriod: string; // e.g. 'November 2026'
  previousRate: number; // Previous month Urban CPI YoY (%)
  momChange: number; // Latest MoM change (%)
  cbRate: number; // National Bank of Rwanda Central Bank Rate (%)
  reserveRatio: number; // BNR Reserve Requirement Ratio (%)
  bnr2026Forecast: number; // BNR full-year 2026 projection (%)
  imf2026Forecast: number; // IMF WEO 2026 projection (%)
  imf2027Forecast: number; // IMF WEO 2027 projection (%)
  bnrTargetMid: number; // 5.0%
  bnrTargetCeiling: number; // 8.0%
  monthlySeries: RwandaMonthlyCpiPoint[];
  annualSeries: RwandaAnnualInflationPoint[];
  sectorDrivers: RwandaSectorDriver[];
  sources: {
    worldBankUpdated: string | null;
    worldBankLive: boolean;
    imfLive: boolean;
    nisrLatestRelease: string;
  };
  fetchedAt: string;
  pulseTick: number;
}
