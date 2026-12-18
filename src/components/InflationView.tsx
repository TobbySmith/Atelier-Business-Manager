import React, { useMemo } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { calculateFinancialSummary, getDateRangeForPreset } from '../utils/calculations';
import { RwandaInflationPanel } from './RwandaInflationPanel';

export const InflationView: React.FC = () => {
  const { data } = useBusiness();
  const monthRange = useMemo(() => getDateRangeForPreset('month'), []);
  const monthSummary = useMemo(
    () => calculateFinancialSummary(data.sales, data.purchases, data.expenses, monthRange),
    [data.sales, data.purchases, data.expenses, monthRange]
  );

  return (
    <div className="space-y-6">
      <div className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-5">
        <p className="text-xs font-semibold tracking-wider text-[#D4AF37]">
          {data.settings.businessName}
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#090909] dark:text-[#FFFFFF]">
          Rwanda Live Inflation Monitor
        </h1>
        <p className="mt-1 text-sm text-[#090909]/65 dark:text-[#FFFFFF]/65">
          Real-time consumer price trends, National Bank of Rwanda policy rates, and purchasing-power impact on {data.settings.businessName || 'your business'} margins.
        </p>
      </div>

      <RwandaInflationPanel
        mode="full"
        businessNetMarginPct={monthSummary.netMarginPct}
        businessGrossMarginPct={monthSummary.grossMarginPct}
        businessNetProfit={monthSummary.netProfit}
        businessSalesTotal={monthSummary.totalSales}
      />
    </div>
  );
};
