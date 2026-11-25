import { BriqueProduct, BriqueSale, BriqueSaleInstallment, CashTransaction, Loan } from '../types/fortecred';
import { safeNumber } from './fortecredCalculations';

export const generateBriqueSaleInstallments = (
  saleId: string,
  totalToFinance: number,
  installmentsCount: number,
  firstDueDate: string,
  periodicity: 'DIARIO' | 'SEMANAL' | 'QUINZENAL' | 'MENSAL' = 'MENSAL',
  interestRate: number = 0
): {
  installments: BriqueSaleInstallment[];
  installmentsCount: number;
  totalFinancedWithInterest: number;
  installmentAmount: number;
  installmentValue: number;
} => {
  const count = Math.max(1, Math.min(60, installmentsCount || 1));
  const rate = Math.max(0, interestRate || 0);

  // Acréscimo / juros proporcionais ao parcelamento se aplicável
  let periodFactor = 1;
  if (periodicity === 'MENSAL') periodFactor = count;
  else if (periodicity === 'QUINZENAL') periodFactor = count / 2;
  else if (periodicity === 'SEMANAL') periodFactor = count / 4;
  else if (periodicity === 'DIARIO') periodFactor = count / 30;

  const totalInterest = rate > 0 ? (totalToFinance * (rate / 100) * periodFactor) : 0;
  const totalFinancedWithInterest = totalToFinance + totalInterest;

  const baseInstallment = Math.floor((totalFinancedWithInterest / count) * 100) / 100;
  const remainder = Math.round((totalFinancedWithInterest - (baseInstallment * count)) * 100) / 100;

  const [startYear, startMonth, startDay] = (firstDueDate || new Date().toISOString().slice(0, 10))
    .split('-')
    .map((n) => parseInt(n, 10));

  const installments: BriqueSaleInstallment[] = [];

  for (let i = 1; i <= count; i++) {
    const d = new Date(startYear, startMonth - 1, startDay, 12, 0, 0);

    if (i > 1) {
      if (periodicity === 'DIARIO') {
        d.setDate(d.getDate() + (i - 1));
      } else if (periodicity === 'SEMANAL') {
        d.setDate(d.getDate() + (i - 1) * 7);
      } else if (periodicity === 'QUINZENAL') {
        d.setDate(d.getDate() + (i - 1) * 15);
      } else {
        // MENSAL
        d.setMonth(d.getMonth() + (i - 1));
      }
    }

    const yearStr = d.getFullYear();
    const monthStr = String(d.getMonth() + 1).padStart(2, '0');
    const dayStr = String(d.getDate()).padStart(2, '0');
    const dueDateStr = `${yearStr}-${monthStr}-${dayStr}`;

    const amount = i === 1 ? Number((baseInstallment + remainder).toFixed(2)) : baseInstallment;

    installments.push({
      id: `brq_inst_${saleId}_${i}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sale_id: saleId,
      number: i,
      due_date: dueDateStr,
      amount: amount,
      paid_amount: 0,
      status: 'EM_ABERTO',
    });
  }

  return {
    installments,
    installmentsCount: count,
    totalFinancedWithInterest,
    installmentAmount: baseInstallment,
    installmentValue: baseInstallment,
  };
};

export interface ProductCalculatedDetails {
  product: BriqueProduct;
  productSales: BriqueSale[];
  unitRealCost: number;
  totalCost: number;
  soldQuantity: number;
  stockQuantity: number;
  computedStatus: BriqueProduct['status'];
  totalInvestedActiveStock: number;
  totalEstimatedStockValue: number;
  totalSalesRevenue: number;
  totalSalesCost: number;
  totalGrossProfit: number;
  totalSalesExpenses: number;
  totalNetProfit: number;
  profitMarginPercent: number;
}

export const calculateSingleProduct = (
  product: BriqueProduct,
  allSales: BriqueSale[]
): ProductCalculatedDetails => {
  const productSales = (allSales || []).filter(
    (s) => s.product_id === product.id && s.status !== 'CANCELADA'
  );

  const quantity = Math.max(1, safeNumber(product.quantity));
  const unitPurchasePrice = safeNumber(product.unit_purchase_price);
  const freightCost = safeNumber(product.freight_cost);
  const otherExpenses = safeNumber(product.other_expenses);

  const totalCost = (unitPurchasePrice * quantity) + freightCost + otherExpenses;
  const unitRealCost = totalCost / quantity;

  const soldQuantity = productSales.reduce((sum, s) => sum + safeNumber(s.quantity_sold), 0);
  const stockQuantity = Math.max(0, quantity - soldQuantity);

  let computedStatus: BriqueProduct['status'] = product.status;
  if (product.status !== 'CANCELADO' && product.status !== 'RESERVADO') {
    if (soldQuantity === 0) {
      computedStatus = 'EM_ESTOQUE';
    } else if (stockQuantity > 0) {
      computedStatus = 'PARCIALMENTE_VENDIDO';
    } else {
      computedStatus = 'VENDIDO';
    }
  }

  const totalInvestedActiveStock = stockQuantity * unitRealCost;
  const targetSalePrice = safeNumber(product.target_unit_sale_price);
  const totalEstimatedStockValue = stockQuantity * targetSalePrice;

  const totalSalesRevenue = productSales.reduce((acc, s) => {
    const rev = safeNumber(s.total_revenue) || ((safeNumber(s.quantity_sold) * safeNumber(s.unit_sale_price)) - safeNumber(s.discount));
    return acc + rev;
  }, 0);

  const totalSalesCost = soldQuantity * unitRealCost;
  const totalGrossProfit = totalSalesRevenue - totalSalesCost;

  const totalSalesExpenses = productSales.reduce((acc, s) => {
    return acc + safeNumber(s.seller_freight) + safeNumber(s.other_sale_expenses);
  }, 0);

  const totalNetProfit = totalGrossProfit - totalSalesExpenses;

  const profitMarginPercent = totalSalesCost > 0 
    ? (totalNetProfit / totalSalesCost) * 100 
    : 0;

  return {
    product: {
      ...product,
      stock_quantity: stockQuantity,
      sold_quantity: soldQuantity,
      status: computedStatus,
      total_cost: totalCost,
      unit_real_cost: unitRealCost,
    },
    productSales,
    unitRealCost,
    totalCost,
    soldQuantity,
    stockQuantity,
    computedStatus,
    totalInvestedActiveStock,
    totalEstimatedStockValue,
    totalSalesRevenue,
    totalSalesCost,
    totalGrossProfit,
    totalSalesExpenses,
    totalNetProfit,
    profitMarginPercent,
  };
};

export interface BriqueDashboardMetrics {
  totalCapitalInvestedInStock: number;
  totalEstimatedStockValue: number;
  totalSalesRevenue: number;
  totalNetProfit: number;
  totalGrossProfit: number;
  totalExpenses: number;
  totalStockUnits: number;
  totalSoldUnits: number;
  totalProductsCount: number;
  topProfitableProducts: { product: BriqueProduct; netProfit: number; soldQty: number }[];
  leastProfitableProducts: { product: BriqueProduct; netProfit: number; soldQty: number }[];
  netResult: number;
}

export const calculateBriqueDashboardMetrics = (
  products: BriqueProduct[],
  sales: BriqueSale[],
  periodFilter: string = 'TODOS',
  startDate?: string,
  endDate?: string
): BriqueDashboardMetrics => {
  const activeProducts = (products || []).filter((p) => p.status !== 'CANCELADO');

  // Filter sales by date if needed
  const filterByDate = (dateStr: string) => {
    if (!dateStr || periodFilter === 'TODOS') return true;
    const d = dateStr.slice(0, 10);
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    if (periodFilter === 'HOJE') {
      return d === todayStr;
    }
    if (periodFilter === 'SETE_DIAS') {
      const past7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      return d >= past7 && d <= todayStr;
    }
    if (periodFilter === 'TRINTA_DIAS') {
      const past30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      return d >= past30 && d <= todayStr;
    }
    if (periodFilter === 'ESTE_MES') {
      const currentMonthPrefix = todayStr.slice(0, 7);
      return d.startsWith(currentMonthPrefix);
    }
    if (periodFilter === 'MES_ANTERIOR') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prevMonthPrefix = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
      return d.startsWith(prevMonthPrefix);
    }
    if (periodFilter === 'CUSTOM' && startDate && endDate) {
      return d >= startDate && d <= endDate;
    }
    return true;
  };

  const filteredSales = (sales || []).filter(
    (s) => s.status !== 'CANCELADA' && filterByDate(s.sale_date)
  );

  let totalCapitalInvestedInStock = 0;
  let totalEstimatedStockValue = 0;
  let totalStockUnits = 0;
  let totalPurchaseExpenses = 0;

  const productDetailsList: ProductCalculatedDetails[] = activeProducts.map((p) => {
    const details = calculateSingleProduct(p, sales);
    totalCapitalInvestedInStock += details.totalInvestedActiveStock;
    totalEstimatedStockValue += details.totalEstimatedStockValue;
    totalStockUnits += details.stockQuantity;
    totalPurchaseExpenses += safeNumber(p.freight_cost) + safeNumber(p.other_expenses);
    return details;
  });

  const totalSoldUnits = filteredSales.reduce((sum, s) => sum + safeNumber(s.quantity_sold), 0);

  const totalSalesRevenue = filteredSales.reduce((sum, s) => {
    const rev = safeNumber(s.total_revenue) || ((safeNumber(s.quantity_sold) * safeNumber(s.unit_sale_price)) - safeNumber(s.discount));
    return sum + rev;
  }, 0);

  const totalSalesExpenses = filteredSales.reduce((sum, s) => {
    return sum + safeNumber(s.seller_freight) + safeNumber(s.other_sale_expenses);
  }, 0);

  const totalSalesProportionalCost = filteredSales.reduce((sum, s) => {
    return sum + safeNumber(s.proportional_cost);
  }, 0);

  const totalGrossProfit = totalSalesRevenue - totalSalesProportionalCost;
  const totalNetProfit = totalGrossProfit - totalSalesExpenses;
  const totalExpenses = totalPurchaseExpenses + totalSalesExpenses;

  // Rank products by net profit
  const productProfitMap: { [productId: string]: { product: BriqueProduct; netProfit: number; soldQty: number } } = {};

  productDetailsList.forEach((details) => {
    productProfitMap[details.product.id] = {
      product: details.product,
      netProfit: details.totalNetProfit,
      soldQty: details.soldQuantity,
    };
  });

  const sortedProducts = Object.values(productProfitMap).sort((a, b) => b.netProfit - a.netProfit);

  const topProfitableProducts = sortedProducts.slice(0, 5);
  const leastProfitableProducts = [...sortedProducts].reverse().slice(0, 5);

  return {
    totalCapitalInvestedInStock,
    totalEstimatedStockValue,
    totalSalesRevenue,
    totalNetProfit,
    totalGrossProfit,
    totalExpenses,
    totalStockUnits,
    totalSoldUnits,
    totalProductsCount: activeProducts.length,
    topProfitableProducts,
    leastProfitableProducts,
    netResult: totalNetProfit,
  };
};

export const calculateConsolidatedFinancials = (
  loans: Loan[],
  cashTransactions: CashTransaction[],
  briqueProducts: BriqueProduct[],
  briqueSales: BriqueSale[]
) => {
  const activeTransactions = (cashTransactions || []).filter((t) => t.amount > 0);

  // Lending Cash flow
  const lendingTransactions = activeTransactions.filter(
    (t) => !t.origin || t.origin === 'EMPRESTIMO'
  );
  const lendingEntradas = lendingTransactions
    .filter((t) => t.type === 'ENTRADA')
    .reduce((sum, t) => sum + safeNumber(t.amount), 0);
  const lendingSaidas = lendingTransactions
    .filter((t) => t.type === 'SAIDA')
    .reduce((sum, t) => sum + safeNumber(t.amount), 0);

  // Brique Cash flow
  const briqueTransactions = activeTransactions.filter(
    (t) => t.origin === 'BRIQUE' || t.category.includes('BRIQUE')
  );
  const briqueEntradas = briqueTransactions
    .filter((t) => t.type === 'ENTRADA')
    .reduce((sum, t) => sum + safeNumber(t.amount), 0);
  const briqueSaidas = briqueTransactions
    .filter((t) => t.type === 'SAIDA')
    .reduce((sum, t) => sum + safeNumber(t.amount), 0);

  const briqueMetrics = calculateBriqueDashboardMetrics(briqueProducts, briqueSales);

  // Consolidated
  const totalEntradas = lendingEntradas + briqueEntradas;
  const totalSaidas = lendingSaidas + briqueSaidas;
  const currentBalance = totalEntradas - totalSaidas;

  return {
    lending: {
      entradas: lendingEntradas,
      saidas: lendingSaidas,
      balance: lendingEntradas - lendingSaidas,
    },
    brique: {
      entradas: briqueEntradas,
      saidas: briqueSaidas,
      balance: briqueEntradas - briqueSaidas,
      investedInStock: briqueMetrics.totalCapitalInvestedInStock,
      totalSalesRevenue: briqueMetrics.totalSalesRevenue,
      netProfit: briqueMetrics.totalNetProfit,
      stockUnits: briqueMetrics.totalStockUnits,
    },
    consolidated: {
      totalEntradas,
      totalSaidas,
      currentBalance,
      netProfit: (lendingEntradas - lendingSaidas) + briqueMetrics.totalNetProfit,
    },
  };
};
