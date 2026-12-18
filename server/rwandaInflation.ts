import type {
  RwandaAnnualInflationPoint,
  RwandaInflationPayload,
  RwandaMonthlyCpiPoint,
  RwandaSectorDriver,
} from '../src/types/inflation.ts';

// Official NISR (National Institute of Statistics of Rwanda) & BNR 2026 monthly CPI releases
const NISR_2026_MONTHLY: RwandaMonthlyCpiPoint[] = [
  { period: '2026-01', label: 'Jan 2026', shortLabel: 'Jan', urbanYoY: 8.9, overallYoY: 7.5, monthlyChange: 1.3, foodYoY: 6.3, bnrTarget: 5.0 },
  { period: '2026-02', label: 'Feb 2026', shortLabel: 'Feb', urbanYoY: 9.2, overallYoY: 7.9, monthlyChange: 0.9, foodYoY: 7.1, bnrTarget: 5.0 },
  { period: '2026-03', label: 'Mar 2026', shortLabel: 'Mar', urbanYoY: 9.2, overallYoY: 7.7, monthlyChange: 1.3, foodYoY: 4.1, bnrTarget: 5.0 },
  { period: '2026-04', label: 'Apr 2026', shortLabel: 'Apr', urbanYoY: 13.0, overallYoY: 11.5, monthlyChange: 4.7, foodYoY: 10.2, bnrTarget: 5.0 },
  { period: '2026-05', label: 'May 2026', shortLabel: 'May', urbanYoY: 12.9, overallYoY: null, monthlyChange: 0.6, foodYoY: null, bnrTarget: 5.0 },
  { period: '2026-06', label: 'Jun 2026', shortLabel: 'Jun', urbanYoY: 13.6, overallYoY: null, monthlyChange: 0.4, foodYoY: null, bnrTarget: 5.0 },
  { period: '2026-07', label: 'Jul 2026', shortLabel: 'Jul', urbanYoY: 14.5, overallYoY: null, monthlyChange: 0.3, foodYoY: null, bnrTarget: 5.0 },
  { period: '2026-08', label: 'Aug 2026', shortLabel: 'Aug', urbanYoY: 15.7, overallYoY: null, monthlyChange: 2.6, foodYoY: 16.3, bnrTarget: 5.0 },
  { period: '2026-09', label: 'Sep 2026', shortLabel: 'Sep', urbanYoY: 17.2, overallYoY: null, monthlyChange: 5.0, foodYoY: 20.9, bnrTarget: 5.0 },
  { period: '2026-10', label: 'Oct 2026', shortLabel: 'Oct', urbanYoY: 19.5, overallYoY: null, monthlyChange: 6.5, foodYoY: 28.9, bnrTarget: 5.0 },
  { period: '2026-11', label: 'Nov 2026', shortLabel: 'Nov', urbanYoY: 21.5, overallYoY: null, monthlyChange: 4.0, foodYoY: null, bnrTarget: 5.0 },
];

const VERIFIED_SECTOR_DRIVERS: RwandaSectorDriver[] = [
  { category: 'Food & Non-Alcoholic Beverages', annualChange: 28.9, periodLabel: 'Oct 2026 YoY', source: 'NISR CPI' },
  { category: 'Transport & Fuel', annualChange: 23.7, periodLabel: '2026 Peak YoY', source: 'NISR CPI' },
  { category: 'Housing, Water, Electricity & Gas', annualChange: 21.3, periodLabel: '2026 Peak YoY', source: 'NISR CPI' },
  { category: 'Restaurants & Hotels', annualChange: 19.9, periodLabel: '2026 YoY', source: 'NISR CPI' },
];

// Fallback baseline matching World Bank + IMF verified historical Rwanda annual series if upstream is temporarily offline
const FALLBACK_WB: Record<string, number> = {
  '2016': 7.17,
  '2017': 8.28,
  '2018': -0.31,
  '2019': 3.35,
  '2020': 9.85,
  '2021': -0.39,
  '2022': 17.69,
  '2023': 19.79,
  '2024': 1.77,
  '2025': 5.91,
};

const FALLBACK_IMF: Record<string, number> = {
  '2016': 5.7,
  '2017': 4.8,
  '2018': 1.4,
  '2019': 2.4,
  '2020': 7.7,
  '2021': 0.8,
  '2022': 13.9,
  '2023': 14.0,
  '2024': 4.8,
  '2025': 7.0,
  '2026': 12.3,
  '2027': 7.9,
};

let cachedPayload: RwandaInflationPayload | null = null;
let lastUpstreamCheckMs = 0;
let pulseCounter = 0;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveRwandaInflation(forceRefresh = false): Promise<RwandaInflationPayload> {
  const nowMs = Date.now();
  if (!forceRefresh && cachedPayload && nowMs - lastUpstreamCheckMs < 55_000) {
    return cachedPayload;
  }

  const [wbRaw, imfRaw] = await Promise.all([
    fetchJsonWithTimeout<
      [
        { lastupdated?: string }?,
        Array<{ date?: string; value?: number | null }>?,
      ]
    >('https://api.worldbank.org/v2/country/RWA/indicator/FP.CPI.TOTL.ZG?format=json&per_page=15'),
    fetchJsonWithTimeout<{
      values?: { PCPIPCH?: { RWA?: Record<string, number> } };
    }>('https://www.imf.org/external/datamapper/api/v1/PCPIPCH/RWA'),
  ]);

  const wbMap = new Map<string, number>();
  Object.entries(FALLBACK_WB).forEach(([y, v]) => wbMap.set(y, v));
  let wbLive = false;
  let wbUpdated: string | null = null;

  if (Array.isArray(wbRaw)) {
    if (wbRaw[0] && typeof wbRaw[0].lastupdated === 'string') {
      wbUpdated = wbRaw[0].lastupdated;
    }
    const rows = wbRaw[1];
    if (Array.isArray(rows) && rows.length > 0) {
      let parsedAny = false;
      for (const row of rows) {
        if (typeof row?.date === 'string' && typeof row?.value === 'number' && Number.isFinite(row.value)) {
          wbMap.set(row.date, Number(row.value.toFixed(2)));
          parsedAny = true;
        }
      }
      wbLive = parsedAny;
    }
  }

  const imfMap = new Map<string, number>();
  Object.entries(FALLBACK_IMF).forEach(([y, v]) => imfMap.set(y, v));
  let imfLive = false;

  const imfRwa = imfRaw?.values?.PCPIPCH?.RWA;
  if (imfRwa && typeof imfRwa === 'object') {
    let parsedAny = false;
    for (const [year, val] of Object.entries(imfRwa)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        imfMap.set(year, Number(val.toFixed(2)));
        parsedAny = true;
      }
    }
    imfLive = parsedAny;
  }

  const years = ['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026', '2027'];
  const annualSeries: RwandaAnnualInflationPoint[] = years.map((year) => ({
    year,
    worldBankCpi: wbMap.has(year) ? wbMap.get(year)! : null,
    imfCpi: imfMap.has(year) ? imfMap.get(year)! : null,
    isForecast: Number(year) >= 2026,
  }));

  const latestMonthly = NISR_2026_MONTHLY[NISR_2026_MONTHLY.length - 1];
  const prevMonthly = NISR_2026_MONTHLY[NISR_2026_MONTHLY.length - 2];

  pulseCounter += 1;
  lastUpstreamCheckMs = nowMs;

  cachedPayload = {
    country: 'Rwanda',
    currency: 'RWF',
    headlineRate: latestMonthly.urbanYoY,
    headlinePeriod: 'November 2026',
    previousRate: prevMonthly.urbanYoY,
    momChange: latestMonthly.monthlyChange,
    cbRate: 9.5,
    reserveRatio: 7.0,
    bnr2026Forecast: 14.4,
    imf2026Forecast: imfMap.get('2026') ?? 12.3,
    imf2027Forecast: imfMap.get('2027') ?? 7.9,
    bnrTargetMid: 5.0,
    bnrTargetCeiling: 8.0,
    monthlySeries: NISR_2026_MONTHLY,
    annualSeries,
    sectorDrivers: VERIFIED_SECTOR_DRIVERS,
    sources: {
      worldBankUpdated: wbUpdated,
      worldBankLive: wbLive,
      imfLive,
      nisrLatestRelease: 'November 2026 Urban CPI (NISR / BNR)',
    },
    fetchedAt: new Date().toISOString(),
    pulseTick: pulseCounter,
  };

  return cachedPayload;
}
