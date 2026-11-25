import React, { useState, useEffect, useMemo } from 'react';
import {
  Package,
  ShoppingBag,
  Plus,
  Search,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  Truck,
  Tag,
  User,
  Calendar,
  Eye,
  Edit2,
  Trash2,
  FileText,
  PieChart,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  CalendarDays,
  CreditCard,
  Receipt,
  Printer,
  Send,
  MessageCircle,
  Check,
  ChevronRight,
  Wallet,
  Percent
} from 'lucide-react';
import {
  BriqueProduct,
  BriqueSale,
  BriqueSaleInstallment,
  ClientProfile,
  CashTransaction,
  CompanySettings
} from '../types/fortecred';
import {
  calculateSingleProduct,
  calculateBriqueDashboardMetrics,
  generateBriqueSaleInstallments
} from '../lib/fortecredBrique';
import { formatDateBR, safeNumber } from '../lib/fortecredCalculations';

interface Props {
  products: BriqueProduct[];
  sales: BriqueSale[];
  clients: ClientProfile[];
  userEmail: string;
  companySettings?: CompanySettings;
  onSaveProduct: (product: BriqueProduct, isNew: boolean) => void;
  onDeleteProduct: (productId: string) => void;
  onSaveSale: (sale: BriqueSale) => void;
  onCancelSale: (saleId: string) => void;
  onPayBriqueInstallment?: (
    saleId: string,
    installmentId: string,
    paymentData: {
      amountPaid: number;
      paymentMethod: string;
      paymentDate: string;
      notes?: string;
    }
  ) => void;
  onUpdateSale?: (sale: BriqueSale) => void;
  initialOpenNewSale?: boolean;
  onResetInitialOpenNewSale?: () => void;
}

const CATEGORIES = [
  'Celulares & Smartphones',
  'Informática & Notebooks',
  'Eletrônicos & Games',
  'Veículos & Peças',
  'Ferramentas & Equipamentos',
  'Eletrodomésticos',
  'Relógios & Acessórios',
  'Móveis & Decoração',
  'Outros'
];

const PAYMENT_METHODS = [
  'PIX',
  'DINHEIRO',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'TRANSFERENCIA',
  'OUTRO'
];

export const FortecredBriqueView: React.FC<Props> = ({
  products,
  sales,
  clients,
  userEmail,
  companySettings,
  onSaveProduct,
  onDeleteProduct,
  onSaveSale,
  onCancelSale,
  onPayBriqueInstallment,
  onUpdateSale,
  initialOpenNewSale = false,
  onResetInitialOpenNewSale,
}) => {
  const [activeTab, setActiveTab] = useState<'ESTOQUE' | 'VENDAS' | 'CARNES' | 'RELATORIOS'>('ESTOQUE');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('TODAS');
  const [statusFilter, setStatusFilter] = useState<string>('TODOS');
  const [periodFilter, setPeriodFilter] = useState<string>('TODOS');
  const [carneFilter, setCarneFilter] = useState<'TODAS' | 'EM_ABERTO' | 'ATRASADAS' | 'PAGAS'>('TODAS');

  // Modal states
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<BriqueProduct | null>(null);

  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [preSelectedProduct, setPreSelectedProduct] = useState<BriqueProduct | null>(null);

  const [selectedProductDetails, setSelectedProductDetails] = useState<BriqueProduct | null>(null);
  const [viewingSaleInstallments, setViewingSaleInstallments] = useState<BriqueSale | null>(null);
  const [payingInstallment, setPayingInstallment] = useState<{
    sale: BriqueSale;
    installment: BriqueSaleInstallment;
  } | null>(null);

  // Form state for paying installment modal
  const [installmentPaymentAmount, setInstallmentPaymentAmount] = useState('');
  const [installmentPaymentDate, setInstallmentPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [installmentPaymentMethod, setInstallmentPaymentMethod] = useState('PIX');
  const [installmentPaymentNotes, setInstallmentPaymentNotes] = useState('');

  // Computed metrics for dashboard
  const metrics = calculateBriqueDashboardMetrics(products, sales, periodFilter);

  // Form state for Product
  const [prodCode, setProdCode] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState(CATEGORIES[0]);
  const [prodQty, setProdQty] = useState('1');
  const [prodPurchaseDate, setProdPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [prodUnitPrice, setProdUnitPrice] = useState('');
  const [prodFreight, setProdFreight] = useState('0');
  const [prodExpenses, setProdExpenses] = useState('0');
  const [prodTargetSalePrice, setProdTargetSalePrice] = useState('');
  const [prodSupplier, setProdSupplier] = useState('');
  const [prodNotes, setProdNotes] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');

  // Form state for Sale
  const [saleProductId, setSaleProductId] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [saleUnitPrice, setSaleUnitPrice] = useState('');
  const [saleDiscount, setSaleDiscount] = useState('0');
  const [saleFreight, setSaleFreight] = useState('0');
  const [saleExpenses, setSaleExpenses] = useState('0');
  const [salePaymentMethod, setSalePaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [salePaymentType, setSalePaymentType] = useState<'A_VISTA' | 'PARCELADO'>('A_VISTA');
  const [saleDownPayment, setSaleDownPayment] = useState('0');
  const [saleDownPaymentMethod, setSaleDownPaymentMethod] = useState('PIX');
  const [saleInstallmentsCount, setSaleInstallmentsCount] = useState('3');
  const [salePeriodicity, setSalePeriodicity] = useState<'MENSAL' | 'QUINZENAL' | 'SEMANAL' | 'DIARIO'>('MENSAL');
  const [saleFirstDueDate, setSaleFirstDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [saleInterestRate, setSaleInterestRate] = useState('0');
  const [saleClientId, setSaleClientId] = useState('');
  const [saleClientName, setSaleClientName] = useState('');
  const [saleClientPhone, setSaleClientPhone] = useState('');
  const [saleNotes, setSaleNotes] = useState('');

  // Open Product Modal
  const handleOpenNewProduct = () => {
    const nextNum = (products || []).length + 1;
    setEditingProduct(null);
    setProdCode(`BRQ-${String(nextNum).padStart(3, '0')}`);
    setProdName('');
    setProdCategory(CATEGORIES[0]);
    setProdQty('1');
    setProdPurchaseDate(new Date().toISOString().slice(0, 10));
    setProdUnitPrice('');
    setProdFreight('0');
    setProdExpenses('0');
    setProdTargetSalePrice('');
    setProdSupplier('');
    setProdNotes('');
    setProdImageUrl('');
    setIsProductModalOpen(true);
  };

  const handleEditProduct = (p: BriqueProduct) => {
    setEditingProduct(p);
    setProdCode(p.code);
    setProdName(p.name);
    setProdCategory(p.category || CATEGORIES[0]);
    setProdQty(String(p.quantity));
    setProdPurchaseDate(p.purchase_date);
    setProdUnitPrice(String(p.unit_purchase_price));
    setProdFreight(String(p.freight_cost || 0));
    setProdExpenses(String(p.other_expenses || 0));
    setProdTargetSalePrice(String(p.target_unit_sale_price || ''));
    setProdSupplier(p.supplier || '');
    setProdNotes(p.notes || '');
    setProdImageUrl(p.image_url || '');
    setIsProductModalOpen(true);
  };

  // Submit Product
  const handleSubmitProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || !prodUnitPrice) {
      alert('Preencha o nome e o valor de compra unitário.');
      return;
    }

    const qty = Math.max(1, parseInt(prodQty, 10) || 1);
    const uPrice = safeNumber(parseFloat(prodUnitPrice));
    const freight = safeNumber(parseFloat(prodFreight || '0'));
    const expenses = safeNumber(parseFloat(prodExpenses || '0'));
    const targetPrice = safeNumber(parseFloat(prodTargetSalePrice || '0'));

    const totalCost = (uPrice * qty) + freight + expenses;
    const unitRealCost = totalCost / qty;
    const expectedProfit = (targetPrice * qty) - totalCost;
    const margin = totalCost > 0 ? (expectedProfit / totalCost) * 100 : 0;

    const isNew = !editingProduct;
    const productToSave: BriqueProduct = {
      id: editingProduct ? editingProduct.id : `brq_prod_${Date.now()}`,
      code: prodCode || `BRQ-${Math.floor(Math.random() * 900 + 100)}`,
      name: prodName.trim(),
      category: prodCategory,
      quantity: qty,
      stock_quantity: editingProduct ? editingProduct.stock_quantity : qty,
      sold_quantity: editingProduct ? editingProduct.sold_quantity : 0,
      purchase_date: prodPurchaseDate,
      unit_purchase_price: uPrice,
      freight_cost: freight,
      other_expenses: expenses,
      total_cost: totalCost,
      unit_real_cost: unitRealCost,
      target_unit_sale_price: targetPrice,
      expected_profit: expectedProfit,
      profit_margin_percent: margin,
      supplier: prodSupplier.trim() || undefined,
      notes: prodNotes.trim() || undefined,
      image_url: prodImageUrl.trim() || undefined,
      status: editingProduct ? editingProduct.status : 'EM_ESTOQUE',
      created_at: editingProduct ? editingProduct.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    onSaveProduct(productToSave, isNew);
    setIsProductModalOpen(false);
  };

  // Computed products with stock calculation
  const productsWithCalculations = useMemo(() => {
    return (products || []).map((p) => ({
      product: p,
      details: calculateSingleProduct(p, sales),
    }));
  }, [products, sales]);

  const availableProductsWithStock = useMemo(() => {
    return productsWithCalculations.filter(
      ({ product, details }) => product.status !== 'CANCELADO' && details.stockQuantity > 0
    );
  }, [productsWithCalculations]);

  // Open Sale Modal
  const handleOpenSaleModal = (p?: BriqueProduct) => {
    const activeProducts = (products || []).filter((prod) => prod.status !== 'CANCELADO');

    if (activeProducts.length === 0) {
      if (confirm('Nenhum produto cadastrado no Brique ainda. Deseja cadastrar um novo produto agora?')) {
        handleOpenNewProduct();
      }
      return;
    }

    const withStock = activeProducts.filter((prod) => calculateSingleProduct(prod, sales).stockQuantity > 0);
    const selected = p || withStock[0] || activeProducts[0];

    const d = new Date();
    d.setDate(d.getDate() + 30);

    setPreSelectedProduct(selected || null);
    setSaleProductId(selected ? selected.id : '');
    setSaleQty('1');
    setSaleDate(new Date().toISOString().slice(0, 10));
    setSaleUnitPrice(selected ? String(selected.target_unit_sale_price || selected.unit_real_cost || '') : '');
    setSaleDiscount('0');
    setSaleFreight('0');
    setSaleExpenses('0');
    setSalePaymentMethod('PIX');
    setSalePaymentType('A_VISTA');
    setSaleDownPayment('0');
    setSaleDownPaymentMethod('PIX');
    setSaleInstallmentsCount('3');
    setSalePeriodicity('MENSAL');
    setSaleFirstDueDate(d.toISOString().slice(0, 10));
    setSaleInterestRate('0');
    setSaleClientId('');
    setSaleClientName('');
    setSaleClientPhone('');
    setSaleNotes('');
    setIsSaleModalOpen(true);
  };

  useEffect(() => {
    if (initialOpenNewSale) {
      handleOpenSaleModal();
      if (onResetInitialOpenNewSale) {
        onResetInitialOpenNewSale();
      }
    }
  }, [initialOpenNewSale]);

  // Auto-sync saleProductId if modal opens or products change
  useEffect(() => {
    if (isSaleModalOpen) {
      const currentSelected = (products || []).find((p) => p.id === saleProductId);
      if (!currentSelected || calculateSingleProduct(currentSelected, sales).stockQuantity <= 0) {
        const best = availableProductsWithStock[0]?.product || (products || [])[0];
        if (best) {
          setSaleProductId(best.id);
          if (!saleUnitPrice) {
            setSaleUnitPrice(String(best.target_unit_sale_price || best.unit_real_cost || ''));
          }
        }
      }
    }
  }, [isSaleModalOpen, products, sales, availableProductsWithStock]);

  // Submit Sale
  const handleSubmitSale = (e: React.FormEvent) => {
    e.preventDefault();
    const prod = (products || []).find((p) => p.id === saleProductId);
    if (!prod) {
      alert('Selecione um produto válido no estoque.');
      return;
    }

    const details = calculateSingleProduct(prod, sales);
    const availableStock = details.stockQuantity;

    const qtySold = parseInt(String(saleQty), 10) || 1;
    if (availableStock <= 0) {
      alert(`O produto selecionado não possui estoque disponível.`);
      return;
    }
    if (qtySold > availableStock) {
      alert(`Quantidade vendida (${qtySold}) excede o estoque disponível (${availableStock}).`);
      return;
    }

    const uSalePrice = safeNumber(parseFloat(String(saleUnitPrice) || '0'));
    const discount = safeNumber(parseFloat(String(saleDiscount) || '0'));
    const sFreight = safeNumber(parseFloat(String(saleFreight) || '0'));
    const sExpenses = safeNumber(parseFloat(String(saleExpenses) || '0'));

    const baseAmount = (qtySold * uSalePrice) - discount;
    const saleId = `brq_sale_${Date.now()}`;

    let totalRevenue = baseAmount;
    let generatedInstallments: BriqueSaleInstallment[] | undefined = undefined;
    let downPaymentNum = 0;
    const isParcelado = salePaymentType === 'PARCELADO';

    if (isParcelado) {
      downPaymentNum = Math.min(baseAmount, Math.max(0, safeNumber(parseFloat(String(saleDownPayment) || '0'))));
      const balanceToFinance = Math.max(0, baseAmount - downPaymentNum);
      const count = Math.max(1, parseInt(String(saleInstallmentsCount), 10) || 1);
      const rate = safeNumber(parseFloat(String(saleInterestRate) || '0'));

      const result = generateBriqueSaleInstallments(
        saleId,
        balanceToFinance,
        count,
        saleFirstDueDate || new Date().toISOString().slice(0, 10),
        salePeriodicity,
        rate
      );
      generatedInstallments = result.installments;
      totalRevenue = downPaymentNum + result.totalFinancedWithInterest;
    }

    const proportionalCost = qtySold * details.unitRealCost;
    const grossProfit = totalRevenue - proportionalCost;
    const netProfit = grossProfit - sFreight - sExpenses;

    const newSale: BriqueSale = {
      id: saleId,
      product_id: prod.id,
      product_name: prod.name,
      product_code: prod.code,
      quantity_sold: qtySold,
      sale_date: saleDate,
      unit_sale_price: uSalePrice,
      discount: discount,
      seller_freight: sFreight,
      other_sale_expenses: sExpenses,
      payment_type: isParcelado ? 'PARCELADO' : 'A_VISTA',
      payment_method: isParcelado ? (downPaymentNum > 0 ? saleDownPaymentMethod : 'CARNE') : salePaymentMethod,
      down_payment: isParcelado ? downPaymentNum : undefined,
      down_payment_method: isParcelado && downPaymentNum > 0 ? saleDownPaymentMethod : undefined,
      installments_count: isParcelado ? (parseInt(String(saleInstallmentsCount), 10) || 1) : undefined,
      interest_rate: isParcelado ? safeNumber(parseFloat(String(saleInterestRate) || '0')) : undefined,
      periodicity: isParcelado ? salePeriodicity : undefined,
      client_id: saleClientId.trim() || undefined,
      client_name: saleClientName.trim() || 'Cliente Balcão / Não Identificado',
      client_phone: saleClientPhone.trim() || undefined,
      installments: generatedInstallments,
      notes: saleNotes.trim() || undefined,
      total_revenue: totalRevenue,
      proportional_cost: proportionalCost,
      gross_profit: grossProfit,
      net_profit: netProfit,
      status: 'CONCLUIDA',
      created_at: new Date().toISOString(),
    };

    onSaveSale(newSale);
    setIsSaleModalOpen(false);

    if (isParcelado && newSale.client_phone) {
      if (confirm('Venda parcelada registrada com sucesso! Deseja enviar o Carnê de Pagamento para o cliente no WhatsApp agora?')) {
        handleShareCarneWhatsApp(newSale);
      }
    }
  };

  // WhatsApp carnê sharing
  const handleShareCarneWhatsApp = (sale: BriqueSale) => {
    if (!sale.installments || sale.installments.length === 0) return;
    const companyName = companySettings?.company_name || 'Alfa Juros / ForteCred';
    const pixKey = companySettings?.pix_key || '';

    const scheduleLines = sale.installments
      .map((inst) => {
        const isPaid = inst.status === 'PAGA';
        const isPartial = inst.status === 'PARCIAL';
        const icon = isPaid ? '✅ [PAGA]' : isPartial ? '⏳ [PARCIAL]' : '🔹 [EM ABERTO]';
        return `${icon} *Parcela ${inst.number}/${sale.installments_count || sale.installments?.length}:* ${formatDateBR(inst.due_date)} — R$ ${inst.amount.toFixed(2)}`;
      })
      .join('\n');

    const text = `🛒 *CARNÊ DE PARCELAS — BRIQUE*
🏢 *${companyName}*
----------------------------------------
👤 *Cliente:* ${sale.client_name}
📦 *Produto:* ${sale.product_name} (${sale.product_code})
📅 *Data da Venda:* ${formatDateBR(sale.sale_date)}
💰 *Valor Total:* R$ ${sale.total_revenue.toFixed(2)}
${(sale.down_payment || 0) > 0 ? `💵 *Entrada:* R$ ${(sale.down_payment || 0).toFixed(2)} (${sale.down_payment_method || 'PIX'})\n` : ''}📊 *Parcelamento:* ${sale.installments_count || sale.installments.length}x (${sale.periodicity || 'MENSAL'})
----------------------------------------
🗓️ *CRONOGRAMA DE VENCIMENTOS:*
${scheduleLines}
----------------------------------------
${pixKey ? `🔑 *Chave PIX:* ${pixKey}\n` : ''}Em caso de dúvidas ou envio de comprovantes, responda a esta mensagem. Obrigado pela preferência!`;

    const phone = sale.client_phone?.replace(/\D/g, '') || '';
    const url = phone
      ? `https://wa.me/55${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  // WhatsApp single installment reminder
  const handleShareInstallmentReminderWhatsApp = (sale: BriqueSale, inst: BriqueSaleInstallment) => {
    const companyName = companySettings?.company_name || 'Alfa Juros / ForteCred';
    const pixKey = companySettings?.pix_key || '';
    const remaining = inst.amount - (inst.paid_amount || 0);

    const text = `👋 Olá, *${sale.client_name}*! Tudo bem?
🏢 *${companyName}*

Lembramos do vencimento da *Parcela ${inst.number}/${sale.installments_count || sale.installments?.length || ''}* referente à compra do produto *${sale.product_name}*:

📅 *Vencimento:* ${formatDateBR(inst.due_date)}
💰 *Valor:* R$ ${remaining.toFixed(2)}
${pixKey ? `🔑 *Chave PIX:* ${pixKey}\n` : ''}
Caso já tenha efetuado o pagamento, por favor envie o comprovante por aqui. Obrigado!`;

    const phone = sale.client_phone?.replace(/\D/g, '') || '';
    const url = phone
      ? `https://wa.me/55${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  // Open Pay Installment Modal
  const handleOpenPayInstallment = (sale: BriqueSale, inst: BriqueSaleInstallment) => {
    const remaining = inst.amount - (inst.paid_amount || 0);
    setPayingInstallment({ sale, installment: inst });
    setInstallmentPaymentAmount(String(remaining > 0 ? remaining : inst.amount));
    setInstallmentPaymentDate(new Date().toISOString().slice(0, 10));
    setInstallmentPaymentMethod('PIX');
    setInstallmentPaymentNotes('');
  };

  // Submit Pay Installment
  const handleSubmitPayInstallment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInstallment) return;

    const amount = safeNumber(parseFloat(String(installmentPaymentAmount) || '0'));
    if (amount <= 0) {
      alert('Informe um valor de pagamento válido maior que zero.');
      return;
    }

    if (onPayBriqueInstallment) {
      onPayBriqueInstallment(payingInstallment.sale.id, payingInstallment.installment.id, {
        amountPaid: amount,
        paymentMethod: installmentPaymentMethod,
        paymentDate: installmentPaymentDate,
        notes: installmentPaymentNotes.trim() || undefined,
      });
    }

    const updatedSale = (sales || []).find((s) => s.id === payingInstallment.sale.id);
    if (viewingSaleInstallments && updatedSale) {
      setViewingSaleInstallments(updatedSale);
    }

    const { sale, installment } = payingInstallment;
    setPayingInstallment(null);

    if (sale.client_phone && confirm('Pagamento baixado com sucesso! Deseja enviar o comprovante de quitação para o cliente no WhatsApp?')) {
      const companyName = companySettings?.company_name || 'Alfa Juros / ForteCred';
      const receiptText = `✅ *COMPROVANTE DE PAGAMENTO DE PARCELA*
🏢 *${companyName}*
----------------------------------------
👤 *Cliente:* ${sale.client_name}
📦 *Produto:* ${sale.product_name}
🔖 *Parcela:* ${installment.number}/${sale.installments_count || sale.installments?.length || ''}
💰 *Valor Pago:* R$ ${amount.toFixed(2)} (${installmentPaymentMethod})
📅 *Data do Pagamento:* ${formatDateBR(installmentPaymentDate)}
----------------------------------------
Obrigado pelo pagamento! Seu comprovante foi registrado com sucesso.`;

      const phone = sale.client_phone.replace(/\D/g, '');
      const url = `https://wa.me/55${phone}?text=${encodeURIComponent(receiptText)}`;
      window.open(url, '_blank');
    }
  };

  // Print carnê
  const handlePrintCarne = (sale: BriqueSale) => {
    window.print();
  };

  // Filtered Products
  const filteredProducts = (products || []).filter((p) => {
    if (p.status === 'CANCELADO') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchCode = p.code.toLowerCase().includes(q);
      const matchSupplier = p.supplier?.toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchSupplier) return false;
    }

    if (categoryFilter !== 'TODAS' && p.category !== categoryFilter) return false;

    const details = calculateSingleProduct(p, sales);
    if (statusFilter !== 'TODOS' && details.computedStatus !== statusFilter) return false;

    return true;
  });

  // Filtered Sales
  const filteredSalesList = (sales || []).filter((s) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchProd = s.product_name.toLowerCase().includes(q);
      const matchCode = s.product_code.toLowerCase().includes(q);
      const matchClient = s.client_name.toLowerCase().includes(q);
      if (!matchProd && !matchCode && !matchClient) return false;
    }
    return true;
  });

  // Flat list of all installments across all sales
  const allBriqueInstallments = useMemo(() => {
    const list: Array<{
      sale: BriqueSale;
      installment: BriqueSaleInstallment;
      isOverdue: boolean;
    }> = [];

    const todayStr = new Date().toISOString().slice(0, 10);

    (sales || []).forEach((sale) => {
      if (sale.status === 'CANCELADA' || !sale.installments) return;
      sale.installments.forEach((inst) => {
        const isPaid = inst.status === 'PAGA';
        const isOverdue = !isPaid && inst.due_date < todayStr;
        list.push({
          sale,
          installment: inst,
          isOverdue,
        });
      });
    });

    return list.sort((a, b) => a.installment.due_date.localeCompare(b.installment.due_date));
  }, [sales]);

  // Filtered Carnês / Installments
  const filteredCarneInstallments = useMemo(() => {
    return allBriqueInstallments.filter(({ sale, installment, isOverdue }) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchProd = sale.product_name.toLowerCase().includes(q);
        const matchCode = sale.product_code.toLowerCase().includes(q);
        const matchClient = sale.client_name.toLowerCase().includes(q);
        if (!matchProd && !matchCode && !matchClient) return false;
      }

      if (carneFilter === 'EM_ABERTO') return installment.status === 'EM_ABERTO' || installment.status === 'PARCIAL';
      if (carneFilter === 'ATRASADAS') return isOverdue;
      if (carneFilter === 'PAGAS') return installment.status === 'PAGA';

      return true;
    });
  }, [allBriqueInstallments, searchQuery, carneFilter]);

  // Carnês summary metrics
  const carneMetrics = useMemo(() => {
    let totalScheduled = 0;
    let totalReceived = 0;
    let totalPending = 0;
    let totalOverdue = 0;
    let overdueCount = 0;
    let pendingCount = 0;
    let paidCount = 0;

    allBriqueInstallments.forEach(({ installment, isOverdue }) => {
      totalScheduled += installment.amount;
      totalReceived += (installment.paid_amount || 0);

      const pendingAmount = installment.amount - (installment.paid_amount || 0);
      if (installment.status === 'PAGA') {
        paidCount++;
      } else {
        totalPending += pendingAmount;
        pendingCount++;
        if (isOverdue) {
          totalOverdue += pendingAmount;
          overdueCount++;
        }
      }
    });

    return {
      totalScheduled,
      totalReceived,
      totalPending,
      totalOverdue,
      overdueCount,
      pendingCount,
      paidCount,
      totalCount: allBriqueInstallments.length,
    };
  }, [allBriqueInstallments]);

  // Calculation previews for modals
  const modalProdQty = Math.max(1, parseInt(prodQty, 10) || 1);
  const modalProdUnitPrice = safeNumber(parseFloat(prodUnitPrice || '0'));
  const modalProdFreight = safeNumber(parseFloat(prodFreight || '0'));
  const modalProdExpenses = safeNumber(parseFloat(prodExpenses || '0'));
  const modalProdTotalCost = (modalProdUnitPrice * modalProdQty) + modalProdFreight + modalProdExpenses;
  const modalProdUnitRealCost = modalProdTotalCost / modalProdQty;
  const modalProdTargetPrice = safeNumber(parseFloat(prodTargetSalePrice || '0'));
  const modalProdExpProfit = (modalProdTargetPrice * modalProdQty) - modalProdTotalCost;
  const modalProdMargin = modalProdTotalCost > 0 ? (modalProdExpProfit / modalProdTotalCost) * 100 : 0;

  // Selected sale product details
  const selectedSaleProd = (products || []).find((p) => p.id === saleProductId);
  const selectedSaleProdDetails = selectedSaleProd ? calculateSingleProduct(selectedSaleProd, sales) : null;
  const modalSaleQty = parseInt(saleQty, 10) || 1;
  const modalSaleUnitPrice = safeNumber(parseFloat(saleUnitPrice || '0'));
  const modalSaleDiscount = safeNumber(parseFloat(saleDiscount || '0'));
  const modalSaleFreight = safeNumber(parseFloat(saleFreight || '0'));
  const modalSaleExpenses = safeNumber(parseFloat(saleExpenses || '0'));
  const modalSaleBaseTotal = (modalSaleQty * modalSaleUnitPrice) - modalSaleDiscount;

  // Simulation for modal sale installments
  const modalSaleDownPaymentNum = Math.min(modalSaleBaseTotal, Math.max(0, safeNumber(parseFloat(String(saleDownPayment) || '0'))));
  const modalSaleBalanceToFinance = Math.max(0, modalSaleBaseTotal - modalSaleDownPaymentNum);
  const modalSaleInstallmentsCountNum = Math.max(1, parseInt(String(saleInstallmentsCount), 10) || 1);
  const modalSaleInterestRateNum = safeNumber(parseFloat(String(saleInterestRate) || '0'));

  const simulatedSaleInstallments = useMemo(() => {
    if (salePaymentType !== 'PARCELADO') return null;
    return generateBriqueSaleInstallments(
      'sim_temp',
      modalSaleBalanceToFinance,
      modalSaleInstallmentsCountNum,
      saleFirstDueDate || new Date().toISOString().slice(0, 10),
      salePeriodicity,
      modalSaleInterestRateNum
    );
  }, [
    salePaymentType,
    modalSaleBalanceToFinance,
    modalSaleInstallmentsCountNum,
    saleFirstDueDate,
    salePeriodicity,
    modalSaleInterestRateNum
  ]);

  const modalSaleRevenue = salePaymentType === 'PARCELADO' && simulatedSaleInstallments
    ? modalSaleDownPaymentNum + simulatedSaleInstallments.totalFinancedWithInterest
    : modalSaleBaseTotal;

  const modalSalePropCost = selectedSaleProdDetails ? modalSaleQty * selectedSaleProdDetails.unitRealCost : 0;
  const modalSaleGrossProfit = modalSaleRevenue - modalSalePropCost;
  const modalSaleNetProfit = modalSaleGrossProfit - modalSaleFreight - modalSaleExpenses;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. TÍTULO E AÇÕES PRINCIPAIS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-inner">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Brique</h1>
              <p className="text-xs text-slate-400 font-medium">
                Gestão de compra, revenda de produtos e lucro real integrado
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleOpenNewProduct}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Adicionar produto
          </button>
          <button
            onClick={() => handleOpenSaleModal()}
            className="px-4 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-cyan-950/40 transition-all cursor-pointer"
          >
            <DollarSign className="w-4 h-4" /> Registrar venda
          </button>
        </div>
      </div>

      {/* 2. DASHBOARD DE INDICADORES PRINCIPAIS DO BRIQUE */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Capital Investido em Estoque */}
        <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Capital Investido</span>
          <p className="text-lg sm:text-xl font-black text-white font-mono">
            R$ {metrics.totalCapitalInvestedInStock.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500 block font-medium">
            {metrics.totalStockUnits} unidade{metrics.totalStockUnits !== 1 ? 's' : ''} em estoque
          </span>
        </div>

        {/* Valor Total dos Produtos em Estoque (Estimado) */}
        <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
          <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider block">Valor Est. Estoque</span>
          <p className="text-lg sm:text-xl font-black text-cyan-400 font-mono">
            R$ {metrics.totalEstimatedStockValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500 block font-medium">Preço de venda previsto</span>
        </div>

        {/* Valor Total das Vendas (Receita) */}
        <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
          <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block">Total de Vendas</span>
          <p className="text-lg sm:text-xl font-black text-emerald-400 font-mono">
            R$ {metrics.totalSalesRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500 block font-medium">
            {metrics.totalSoldUnits} item{metrics.totalSoldUnits !== 1 ? 's' : ''} vendido{metrics.totalSoldUnits !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Lucro Total Líquido Realizado */}
        <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
          <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-wider block">Lucro Líquido Real</span>
          <p className="text-lg sm:text-xl font-black text-emerald-300 font-mono">
            R$ {metrics.totalNetProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500 block font-medium">Descontadas todas despesas</span>
        </div>

        {/* Despesas Totais */}
        <div className="col-span-2 lg:col-span-1 bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
          <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider block">Despesas Totais</span>
          <p className="text-lg sm:text-xl font-black text-rose-400 font-mono">
            R$ {metrics.totalExpenses.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-500 block font-medium">Fretes, taxas e adicionais</span>
        </div>
      </div>

      {/* 3. NAVEGAÇÃO DE ABAS INTERNAS */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800 overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveTab('ESTOQUE')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'ESTOQUE'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Package className="w-4 h-4" /> Estoque de Produtos ({metrics.totalStockUnits})
          </button>
          <button
            onClick={() => setActiveTab('VENDAS')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'VENDAS'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4" /> Vendas Realizadas ({(sales || []).filter(s => s.status !== 'CANCELADA').length})
          </button>
          <button
            onClick={() => setActiveTab('CARNES')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'CARNES'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="w-4 h-4" /> Carnês & Parcelas
            {carneMetrics.overdueCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-rose-500 text-white font-black animate-pulse">
                {carneMetrics.overdueCount} atrasada{carneMetrics.overdueCount !== 1 ? 's' : ''}
              </span>
            ) : carneMetrics.pendingCount > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-amber-500/30 text-amber-300 font-bold">
                {carneMetrics.pendingCount}
              </span>
            ) : null}
          </button>
          <button
            onClick={() => setActiveTab('RELATORIOS')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'RELATORIOS'
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <PieChart className="w-4 h-4" /> Relatório Brique
          </button>
        </div>

        {/* Barra de Busca e Filtros */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar produto ou cliente..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          {activeTab === 'ESTOQUE' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500/50"
            >
              <option value="TODOS">Todos Status</option>
              <option value="EM_ESTOQUE">Em estoque</option>
              <option value="PARCIALMENTE_VENDIDO">Parcialmente vendido</option>
              <option value="VENDIDO">Vendido</option>
              <option value="RESERVADO">Reservado</option>
            </select>
          )}

          {activeTab === 'CARNES' && (
            <select
              value={carneFilter}
              onChange={(e) => setCarneFilter(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
            >
              <option value="TODAS">Todas as Parcelas</option>
              <option value="EM_ABERTO">Em Aberto / Pendentes</option>
              <option value="ATRASADAS">Atrasadas / Vencidas</option>
              <option value="PAGAS">Quitadas / Pagas</option>
            </select>
          )}
        </div>
      </div>

      {/* ABA 1: ESTOQUE DE PRODUTOS */}
      {activeTab === 'ESTOQUE' && (
        <div className="space-y-4">
          {filteredProducts.length === 0 ? (
            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-12 text-center space-y-3">
              <Package className="w-12 h-12 text-slate-600 mx-auto" />
              <h3 className="text-base font-extrabold text-white">Nenhum produto cadastrado no Brique</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Clique no botão abaixo para registrar seu primeiro item de compra e revenda. O sistema calculará o custo total real e o lucro automaticamente.
              </p>
              <button
                onClick={handleOpenNewProduct}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Cadastrar Produto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProducts.map((product) => {
                const details = calculateSingleProduct(product, sales);
                const isSoldOut = details.computedStatus === 'VENDIDO';
                const isPartiallySold = details.computedStatus === 'PARCIALMENTE_VENDIDO';

                return (
                  <div
                    key={product.id}
                    className="bg-[#0e1320] border border-slate-800/80 hover:border-emerald-500/40 rounded-2xl p-4 space-y-3 shadow-xl transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold font-mono text-cyan-400 uppercase tracking-wider block">
                            {product.code} · {product.category}
                          </span>
                          <h3 className="font-extrabold text-white text-sm line-clamp-1">{product.name}</h3>
                        </div>

                        {/* Status Badge */}
                        {details.computedStatus === 'EM_ESTOQUE' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                            Em Estoque
                          </span>
                        )}
                        {details.computedStatus === 'PARCIALMENTE_VENDIDO' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                            Parcial ({details.stockQuantity} de {product.quantity})
                          </span>
                        )}
                        {details.computedStatus === 'VENDIDO' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700 shrink-0">
                            Vendido
                          </span>
                        )}
                        {details.computedStatus === 'RESERVADO' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 shrink-0">
                            Reservado
                          </span>
                        )}
                      </div>

                      {/* Card Info Grid */}
                      <div className="bg-slate-950/70 border border-slate-800/60 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-bold">Custo Unit. Real</span>
                          <span className="font-mono text-slate-300 font-bold">
                            R$ {details.unitRealCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-bold">Preço Venda Desejado</span>
                          <span className="font-mono text-cyan-400 font-bold">
                            R$ {safeNumber(product.target_unit_sale_price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase font-bold">Estoque / Vendido</span>
                          <span className="font-mono text-white font-bold">
                            {details.stockQuantity} un. ({details.soldQuantity} vendidas)
                          </span>
                        </div>

                        <div>
                          <span className="text-[10px] text-emerald-400 block uppercase font-bold">Lucro Realizado</span>
                          <span className="font-mono font-black text-emerald-400">
                            R$ {details.totalNetProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      {/* Observações / Fornecedor */}
                      {product.supplier && (
                        <p className="text-[11px] text-slate-400 line-clamp-1">
                          <span className="text-slate-500 font-bold">Fornecedor:</span> {product.supplier}
                        </p>
                      )}
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/60">
                      {!isSoldOut && (
                        <button
                          onClick={() => handleOpenSaleModal(product)}
                          className="flex-1 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" /> Vender
                        </button>
                      )}

                      <button
                        onClick={() => setSelectedProductDetails(product)}
                        className="p-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-400 rounded-xl border border-slate-800 transition-colors cursor-pointer"
                        title="Ver Histórico & Detalhes"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => handleEditProduct(product)}
                        className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl border border-slate-800 transition-colors cursor-pointer"
                        title="Editar Produto"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => {
                          if (confirm(`Deseja realmente remover o produto "${product.name}"?`)) {
                            onDeleteProduct(product.id);
                          }
                        }}
                        className="p-1.5 bg-slate-900 hover:bg-rose-950/50 text-rose-400 rounded-xl border border-slate-800 hover:border-rose-800 transition-colors cursor-pointer"
                        title="Excluir Produto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 2: HISTÓRICO DE VENDAS */}
      {activeTab === 'VENDAS' && (
        <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="font-extrabold text-white text-sm">Histórico de Vendas de Produtos</h3>
              <p className="text-[11px] text-slate-400">Vendas à vista e parceladas com acompanhamento financeiro</p>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              {filteredSalesList.length} registro{filteredSalesList.length !== 1 ? 's' : ''}
            </span>
          </div>

          {filteredSalesList.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">Nenhuma venda registrada até o momento.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase text-[10px]">
                    <th className="pb-3">Data</th>
                    <th className="pb-3">Produto / Código</th>
                    <th className="pb-3">Comprador</th>
                    <th className="pb-3">Forma / Pagamento</th>
                    <th className="pb-3 text-center">Qtd</th>
                    <th className="pb-3 text-right">Valor Unit.</th>
                    <th className="pb-3 text-right">Receita Total</th>
                    <th className="pb-3 text-right">Lucro Líquido</th>
                    <th className="pb-3 text-center">Carnê / Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredSalesList.map((sale) => {
                    const isParcelado = sale.payment_type === 'PARCELADO';
                    const installments = sale.installments || [];
                    const paidInstCount = installments.filter((i) => i.status === 'PAGA').length;
                    const totalInstCount = installments.length || (sale.installments_count || 1);

                    return (
                      <tr key={sale.id} className="hover:bg-slate-950/40 transition-colors">
                        <td className="py-3 font-mono text-slate-400">{formatDateBR(sale.sale_date)}</td>
                        <td className="py-3">
                          <span className="font-extrabold text-white block">{sale.product_name}</span>
                          <span className="font-mono text-[10px] text-cyan-400">{sale.product_code}</span>
                        </td>
                        <td className="py-3">
                          <span className="text-slate-200 font-bold block">{sale.client_name}</span>
                          {sale.client_phone && (
                            <span className="text-[10px] text-emerald-400/80 font-mono block">{sale.client_phone}</span>
                          )}
                        </td>
                        <td className="py-3">
                          {isParcelado ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                <CalendarDays className="w-3 h-3" />
                                {totalInstCount}x {sale.periodicity ? `(${sale.periodicity})` : ''}
                              </span>
                              {(sale.down_payment || 0) > 0 && (
                                <span className="block text-[10px] text-slate-400 font-mono">
                                  Entrada: R$ {(sale.down_payment || 0).toFixed(2)}
                                </span>
                              )}
                              <span className={`block text-[10px] font-bold ${
                                paidInstCount === totalInstCount && totalInstCount > 0
                                  ? 'text-emerald-400'
                                  : paidInstCount > 0
                                  ? 'text-cyan-400'
                                  : 'text-amber-400'
                              }`}>
                                {paidInstCount === totalInstCount && totalInstCount > 0
                                  ? 'Quitado'
                                  : `${paidInstCount}/${totalInstCount} parcelas pagas`}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                              À Vista ({sale.payment_method})
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-center font-mono font-bold text-white">{sale.quantity_sold}</td>
                        <td className="py-3 text-right font-mono text-slate-300">
                          R$ {safeNumber(sale.unit_sale_price).toFixed(2)}
                        </td>
                        <td className="py-3 text-right font-mono text-emerald-400 font-bold">
                          R$ {safeNumber(sale.total_revenue).toFixed(2)}
                        </td>
                        <td className="py-3 text-right font-mono font-black text-emerald-300">
                          R$ {safeNumber(sale.net_profit).toFixed(2)}
                        </td>
                        <td className="py-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {isParcelado && (
                              <button
                                onClick={() => setViewingSaleInstallments(sale)}
                                className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-extrabold rounded-lg text-[10px] border border-amber-500/40 transition-colors cursor-pointer flex items-center gap-1"
                                title="Ver Carnê & Receber Parcelas"
                              >
                                <Receipt className="w-3.5 h-3.5" /> Ver Carnê
                              </button>
                            )}

                            {sale.status === 'CANCELADA' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                Cancelada
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  if (confirm(`Deseja realmente CANCELAR a venda de "${sale.product_name}"? O estoque será revertido e o caixa atualizado automaticamente.`)) {
                                    onCancelSale(sale.id);
                                  }
                                }}
                                className="p-1 bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 rounded-lg border border-slate-800 hover:border-rose-800 transition-colors cursor-pointer"
                                title="Cancelar Venda"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: CARNÊS & GESTÃO DE PARCELAS DO BRIQUE */}
      {activeTab === 'CARNES' && (
        <div className="space-y-4">
          {/* Métricas do Carnê */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
              <span className="text-[10px] text-amber-400 font-bold uppercase tracking-wider block">Total Parcelado Previsto</span>
              <p className="text-lg sm:text-xl font-black text-amber-400 font-mono">
                R$ {carneMetrics.totalScheduled.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-slate-500 block font-medium">
                {carneMetrics.totalCount} parcelas geradas no total
              </span>
            </div>

            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
              <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block">Total Recebido (Pago)</span>
              <p className="text-lg sm:text-xl font-black text-emerald-400 font-mono">
                R$ {carneMetrics.totalReceived.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-slate-500 block font-medium">
                {carneMetrics.paidCount} parcelas quitadas
              </span>
            </div>

            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-1 shadow-lg">
              <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider block">A Receber (Pendente)</span>
              <p className="text-lg sm:text-xl font-black text-cyan-400 font-mono">
                R$ {carneMetrics.totalPending.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-slate-500 block font-medium">
                {carneMetrics.pendingCount} parcelas em aberto
              </span>
            </div>

            <div className="bg-[#0e1320] border border-rose-900/40 rounded-2xl p-4 space-y-1 shadow-lg bg-rose-950/10">
              <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider block flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Parcelas Atrasadas
              </span>
              <p className="text-lg sm:text-xl font-black text-rose-400 font-mono">
                R$ {carneMetrics.totalOverdue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-rose-300/80 block font-medium">
                {carneMetrics.overdueCount} parcela{carneMetrics.overdueCount !== 1 ? 's' : ''} vencida{carneMetrics.overdueCount !== 1 ? 's' : ''}
              </span>
            </div>
          </div>

          {/* Tabela de Parcelas de Carnê */}
          <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-extrabold text-white text-sm">Cronograma Geral de Parcelas do Brique</h3>
                <p className="text-[11px] text-slate-400">Controle individual de cada parcela, vencimentos, baixas e envio de cobranças</p>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {filteredCarneInstallments.length} parcela{filteredCarneInstallments.length !== 1 ? 's' : ''} encontrada{filteredCarneInstallments.length !== 1 ? 's' : ''}
              </span>
            </div>

            {filteredCarneInstallments.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <CalendarDays className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">Nenhuma parcela encontrada com os filtros selecionados.</p>
                <p className="text-[11px] text-slate-500">Ao registrar uma venda selecionando a opção <b>Parcelado (Carnê)</b>, as parcelas aparecerão aqui automaticamente.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase text-[10px]">
                      <th className="pb-3">Vencimento</th>
                      <th className="pb-3">Cliente</th>
                      <th className="pb-3">Produto</th>
                      <th className="pb-3 text-center">Parcela</th>
                      <th className="pb-3 text-right">Valor</th>
                      <th className="pb-3 text-right">Valor Pago</th>
                      <th className="pb-3 text-center">Status</th>
                      <th className="pb-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredCarneInstallments.map(({ sale, installment, isOverdue }) => {
                      const isPaid = installment.status === 'PAGA';
                      const isPartial = installment.status === 'PARCIAL';
                      const remaining = installment.amount - (installment.paid_amount || 0);

                      return (
                        <tr
                          key={installment.id}
                          className={`hover:bg-slate-950/40 transition-colors ${
                            isOverdue ? 'bg-rose-950/10' : ''
                          }`}
                        >
                          <td className="py-3 font-mono font-bold">
                            <span className={isOverdue ? 'text-rose-400 flex items-center gap-1' : isPaid ? 'text-emerald-400' : 'text-slate-300'}>
                              {isOverdue && <AlertTriangle className="w-3 h-3 inline shrink-0" />}
                              {formatDateBR(installment.due_date)}
                            </span>
                          </td>
                          <td className="py-3">
                            <span className="font-bold text-white block">{sale.client_name}</span>
                            {sale.client_phone && (
                              <span className="text-[10px] text-emerald-400/80 font-mono block">{sale.client_phone}</span>
                            )}
                          </td>
                          <td className="py-3">
                            <span className="text-slate-300 font-medium block">{sale.product_name}</span>
                            <span className="text-[10px] text-slate-500 font-mono">{sale.product_code}</span>
                          </td>
                          <td className="py-3 text-center font-mono font-bold text-white">
                            {installment.number}/{sale.installments_count || sale.installments?.length || ''}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-white">
                            R$ {installment.amount.toFixed(2)}
                          </td>
                          <td className="py-3 text-right font-mono text-emerald-400 font-bold">
                            {installment.paid_amount ? `R$ ${installment.paid_amount.toFixed(2)}` : '—'}
                          </td>
                          <td className="py-3 text-center">
                            {isPaid ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                                <Check className="w-3 h-3" /> Paga
                              </span>
                            ) : isOverdue ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1 animate-pulse">
                                <Clock className="w-3 h-3" /> Atrasada
                              </span>
                            ) : isPartial ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Parcial (R$ {remaining.toFixed(2)})
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Em Aberto
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isPaid && (
                                <button
                                  onClick={() => handleOpenPayInstallment(sale, installment)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg text-[10px] transition-colors cursor-pointer shadow flex items-center gap-1"
                                >
                                  <DollarSign className="w-3 h-3" /> Receber
                                </button>
                              )}

                              {!isPaid && (
                                <button
                                  onClick={() => handleShareInstallmentReminderWhatsApp(sale, installment)}
                                  className="p-1 bg-slate-900 hover:bg-emerald-950/60 text-emerald-400 rounded-lg border border-slate-800 hover:border-emerald-800 transition-colors cursor-pointer"
                                  title="Enviar Cobrança / Lembrete no WhatsApp"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                onClick={() => setViewingSaleInstallments(sale)}
                                className="p-1 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-800 transition-colors cursor-pointer"
                                title="Ver Carnê Completo da Venda"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 4: RELATÓRIOS DO BRIQUE */}
      {activeTab === 'RELATORIOS' && (
        <div className="space-y-5">
          {/* Filtros de Período do Relatório */}
          <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <span className="text-xs font-extrabold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-purple-400" /> Período do Relatório:
            </span>

            <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {[
                { id: 'TODOS', label: 'Todo o histórico' },
                { id: 'HOJE', label: 'Hoje' },
                { id: 'SETE_DIAS', label: 'Últimos 7 dias' },
                { id: 'TRINTA_DIAS', label: 'Últimos 30 dias' },
                { id: 'ESTE_MES', label: 'Este Mês' },
                { id: 'MES_ANTERIOR', label: 'Mês Anterior' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPeriodFilter(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    periodFilter === p.id
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Cards Detalhados do Relatório */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Lucro Bruto x Lucro Líquido</span>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Lucro Bruto:</span>
                  <span className="font-mono text-emerald-400 font-bold">R$ {metrics.totalGrossProfit.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Lucro Líquido:</span>
                  <span className="font-mono text-emerald-300 font-black">R$ {metrics.totalNetProfit.toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Receita vs Custos</span>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Receita Total:</span>
                  <span className="font-mono text-cyan-400 font-bold">R$ {metrics.totalSalesRevenue.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Despesas Totais:</span>
                  <span className="font-mono text-rose-400 font-bold">R$ {metrics.totalExpenses.toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Estoque Geral</span>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Unidades em Estoque:</span>
                  <span className="font-mono text-white font-bold">{metrics.totalStockUnits} un.</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Capital Ativo Preso:</span>
                  <span className="font-mono text-amber-400 font-bold">R$ {metrics.totalCapitalInvestedInStock.toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-4 space-y-2">
              <span className="text-[10px] text-slate-400 font-bold uppercase block">Resultado do Brique</span>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Resultado Líquido:</span>
                  <span className="font-mono text-emerald-300 font-black text-sm">
                    R$ {metrics.netResult.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Ranking: Mais Lucrativos e Menos Lucrativos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Mais Lucrativos */}
            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-5 space-y-3">
              <h4 className="font-extrabold text-emerald-400 text-xs uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="w-4 h-4" /> Produtos Mais Lucrativos
              </h4>
              {metrics.topProfitableProducts.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Nenhum dado acumulado.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.topProfitableProducts.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-950/60 rounded-xl border border-slate-800 text-xs">
                      <div>
                        <span className="font-bold text-white block">{item.product.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{item.product.code} · {item.soldQty} vendidas</span>
                      </div>
                      <span className="font-mono font-black text-emerald-400">
                        + R$ {item.netProfit.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Menos Lucrativos */}
            <div className="bg-[#0e1320] border border-slate-800/80 rounded-2xl p-5 space-y-3">
              <h4 className="font-extrabold text-rose-400 text-xs uppercase tracking-wider flex items-center gap-2">
                <TrendingDown className="w-4 h-4" /> Produtos Menos Lucrativos
              </h4>
              {metrics.leastProfitableProducts.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Nenhum dado acumulado.</p>
              ) : (
                <div className="space-y-2">
                  {metrics.leastProfitableProducts.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-950/60 rounded-xl border border-slate-800 text-xs">
                      <div>
                        <span className="font-bold text-white block">{item.product.name}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{item.product.code} · {item.soldQty} vendidas</span>
                      </div>
                      <span className={`font-mono font-bold ${item.netProfit < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                        R$ {item.netProfit.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: ADICIONAR / EDITAR PRODUTO */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl space-y-5 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-extrabold text-white text-base">
                {editingProduct ? 'Editar Produto do Brique' : 'Cadastrar Novo Produto (Compra de Estoque)'}
              </h3>
              <button onClick={() => setIsProductModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitProduct} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Código / ID</label>
                  <input
                    type="text"
                    required
                    value={prodCode}
                    onChange={(e) => setProdCode(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-bold mb-1">Nome do Produto</label>
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Ex: iPhone 13 Pro 128GB"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Categoria</label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Data da Compra</label>
                  <input
                    type="date"
                    required
                    value={prodPurchaseDate}
                    onChange={(e) => setProdPurchaseDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>
              </div>

              {/* Custos da Compra */}
              <div className="bg-slate-950/80 border border-slate-800/80 p-3.5 rounded-xl space-y-3">
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                  Custos da Compra
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Valor Unit. Compra (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={prodUnitPrice}
                      onChange={(e) => setProdUnitPrice(e.target.value)}
                      placeholder="0,00"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2 text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Frete Total (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={prodFreight}
                      onChange={(e) => setProdFreight(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2 text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Outras Despesas (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={prodExpenses}
                      onChange={(e) => setProdExpenses(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2 text-white font-mono"
                    />
                  </div>
                </div>

                {/* Resultado Automático do Custo Total e Unitário Real */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div>
                    <span className="text-slate-400 block font-bold">Custo Total da Compra:</span>
                    <span className="font-mono text-white font-black text-sm">
                      R$ {modalProdTotalCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div>
                    <span className="text-slate-400 block font-bold">Custo Unitário Real:</span>
                    <span className="font-mono text-emerald-400 font-black text-sm">
                      R$ {modalProdUnitRealCost.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>

              {/* Venda Desejada e Margem Prevista */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Valor de Venda Desejado Unit. (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={prodTargetSalePrice}
                    onChange={(e) => setProdTargetSalePrice(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Fornecedor / Origem</label>
                  <input
                    type="text"
                    value={prodSupplier}
                    onChange={(e) => setProdSupplier(e.target.value)}
                    placeholder="Ex: Distribuidora SP"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  />
                </div>
              </div>

              {/* Memória Calculada de Lucro Previsto */}
              <div className="bg-slate-950/60 border border-slate-800/60 p-3 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-400 block font-bold">Lucro Previsto Total:</span>
                  <span className="font-mono text-cyan-400 font-bold">
                    R$ {modalProdExpProfit.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-slate-400 block font-bold">Margem de Lucro (%):</span>
                  <span className="font-mono text-emerald-400 font-black text-sm">
                    {modalProdMargin.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Observações</label>
                <textarea
                  value={prodNotes}
                  onChange={(e) => setProdNotes(e.target.value)}
                  placeholder="Detalhes adicionais do produto, estado de conservação, garantia..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white h-16 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl cursor-pointer"
                >
                  {editingProduct ? 'Salvar Alterações' : 'Cadastrar e Lançar no Caixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: REGISTRAR VENDA */}
      {isSaleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl space-y-5 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-extrabold text-white text-base">Registrar Venda de Produto (Brique)</h3>
                <p className="text-[11px] text-slate-400">Escolha venda à vista ou gere um carnê de parcelas</p>
              </div>
              <button onClick={() => setIsSaleModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSale} className="space-y-4 text-xs">
              {/* TIPO DE PAGAMENTO: À VISTA OU PARCELADO */}
              <div>
                <label className="block text-slate-300 font-bold mb-1.5">Tipo de Condição de Pagamento</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSalePaymentType('A_VISTA')}
                    className={`py-2.5 px-3 rounded-xl font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                      salePaymentType === 'A_VISTA'
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500 shadow-md'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Wallet className="w-4 h-4" /> À Vista (Quitação Total)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalePaymentType('PARCELADO')}
                    className={`py-2.5 px-3 rounded-xl font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                      salePaymentType === 'PARCELADO'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500 shadow-md'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <CalendarDays className="w-4 h-4" /> Parcelado (Carnê / Prestação)
                  </button>
                </div>
              </div>

              {/* SELEÇÃO DO PRODUTO */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-300 font-bold">Selecione o Produto do Estoque</label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSaleModalOpen(false);
                      handleOpenNewProduct();
                    }}
                    className="text-cyan-400 hover:text-cyan-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> + Cadastrar Novo Produto
                  </button>
                </div>

                {availableProductsWithStock.length === 0 ? (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 space-y-2 mb-2">
                    <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Nenhum produto disponível em estoque para venda</span>
                    </div>
                    <p className="text-[11px] text-amber-200/80 leading-relaxed">
                      {(products || []).length === 0
                        ? 'Você ainda não cadastrou nenhum produto no módulo Brique. Cadastre um item no estoque para poder registrar vendas.'
                        : 'Todos os produtos cadastrados já foram totalmente vendidos ou estão com estoque zerado.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSaleModalOpen(false);
                        handleOpenNewProduct();
                      }}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow"
                    >
                      <Plus className="w-4 h-4" /> Cadastrar Produto no Estoque Agora
                    </button>
                  </div>
                ) : (
                  <select
                    value={saleProductId}
                    onChange={(e) => {
                      const newId = e.target.value;
                      setSaleProductId(newId);
                      const prod = (products || []).find((p) => p.id === newId);
                      if (prod) {
                        setSaleUnitPrice(String(prod.target_unit_sale_price || prod.unit_real_cost || ''));
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-medium focus:outline-none focus:border-cyan-500"
                  >
                    {!saleProductId && <option value="" disabled>-- Selecione um produto --</option>}
                    {availableProductsWithStock.map(({ product: p, details }) => (
                      <option key={p.id} value={p.id}>
                        [{p.code}] {p.name} — Estoque: {details.stockQuantity} un. | Sugestão: R$ {(p.target_unit_sale_price || p.unit_real_cost || 0).toFixed(2)}
                      </option>
                    ))}
                    {productsWithCalculations
                      .filter(({ details, product: p }) => p.status !== 'CANCELADO' && details.stockQuantity <= 0)
                      .map(({ product: p }) => (
                        <option key={p.id} value={p.id} disabled>
                          [{p.code}] {p.name} — [ESGOTADO / SEM ESTOQUE]
                        </option>
                      ))}
                  </select>
                )}
              </div>

              {selectedSaleProdDetails && (
                <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Estoque Disponível:</span>
                    <span className="font-mono text-white font-bold">{selectedSaleProdDetails.stockQuantity} unidades</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Custo Unitário Real:</span>
                    <span className="font-mono text-slate-300 font-bold">
                      R$ {selectedSaleProdDetails.unitRealCost.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {/* DADOS GERAIS DA VENDA */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Qtd Vendida</label>
                  <input
                    type="number"
                    min="1"
                    max={selectedSaleProdDetails ? selectedSaleProdDetails.stockQuantity : 99}
                    required
                    value={saleQty}
                    onChange={(e) => setSaleQty(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Data da Venda</label>
                  <input
                    type="date"
                    required
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Valor Unit. Venda (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={saleUnitPrice}
                    onChange={(e) => setSaleUnitPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Desconto Total (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={saleDiscount}
                    onChange={(e) => setSaleDiscount(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Frete Vendedor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={saleFreight}
                    onChange={(e) => setSaleFreight(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Outras Despesas (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={saleExpenses}
                    onChange={(e) => setSaleExpenses(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>
              </div>

              {/* SELEÇÃO DO CLIENTE / COMPRADOR */}
              <div className="bg-slate-950/60 border border-slate-800/80 p-3.5 rounded-xl space-y-3">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-cyan-400" /> Identificação do Cliente
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Selecionar Cliente Cadastrado</label>
                    <select
                      value={saleClientId}
                      onChange={(e) => {
                        const cId = e.target.value;
                        setSaleClientId(cId);
                        const c = (clients || []).find((cli) => cli.id === cId);
                        if (c) {
                          setSaleClientName(c.name);
                          if (c.phone) setSaleClientPhone(c.phone);
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white"
                    >
                      <option value="">-- Cliente Avulso / Balcão --</option>
                      {(clients || []).map((cli) => (
                        <option key={cli.id} value={cli.id}>
                          {cli.name} {cli.phone ? `(${cli.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Nome do Cliente</label>
                    <input
                      type="text"
                      value={saleClientName}
                      onChange={(e) => setSaleClientName(e.target.value)}
                      placeholder="Ex: João da Silva"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-medium"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-slate-300 font-bold mb-1">WhatsApp / Telefone do Cliente</label>
                    <input
                      type="text"
                      value={saleClientPhone}
                      onChange={(e) => setSaleClientPhone(e.target.value)}
                      placeholder="(00) 90000-0000 (para envio automático de carnês e recibos)"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* OPÇÃO 1: FORMULÁRIO À VISTA */}
              {salePaymentType === 'A_VISTA' && (
                <div className="bg-slate-950/60 border border-slate-800/80 p-3.5 rounded-xl space-y-3">
                  <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider block">
                    Pagamento à Vista
                  </span>

                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Forma de Pagamento Recebida</label>
                    <select
                      value={salePaymentMethod}
                      onChange={(e) => setSalePaymentMethod(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* OPÇÃO 2: FORMULÁRIO PARCELADO (CARNÊ) */}
              {salePaymentType === 'PARCELADO' && (
                <div className="bg-slate-950/80 border border-amber-500/30 p-4 rounded-xl space-y-4 shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CalendarDays className="w-4 h-4" /> Configuração do Carnê de Parcelas
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      Subtotal: R$ {modalSaleBaseTotal.toFixed(2)}
                    </span>
                  </div>

                  {/* Entrada */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Valor da Entrada / Sinal (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={modalSaleBaseTotal}
                        value={saleDownPayment}
                        onChange={(e) => setSaleDownPayment(e.target.value)}
                        placeholder="0,00"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Forma da Entrada</label>
                      <select
                        value={saleDownPaymentMethod}
                        onChange={(e) => setSaleDownPaymentMethod(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Parcelas e Periodicidade */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Nº de Parcelas</label>
                      <select
                        value={saleInstallmentsCount}
                        onChange={(e) => setSaleInstallmentsCount(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-bold font-mono"
                      >
                        {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>{n}x</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Periodicidade</label>
                      <select
                        value={salePeriodicity}
                        onChange={(e) => setSalePeriodicity(e.target.value as any)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white"
                      >
                        <option value="MENSAL">Mensal</option>
                        <option value="QUINZENAL">Quinzenal</option>
                        <option value="SEMANAL">Semanal</option>
                        <option value="DIARIO">Diário</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">1º Vencimento</label>
                      <input
                        type="date"
                        required
                        value={saleFirstDueDate}
                        onChange={(e) => setSaleFirstDueDate(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Juros / Acréscimo (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={saleInterestRate}
                        onChange={(e) => setSaleInterestRate(e.target.value)}
                        placeholder="0.0"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Resumo do Financiamento */}
                  <div className="bg-slate-900/90 border border-slate-800 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-400 block font-bold">Saldo a Parcelar:</span>
                      <span className="font-mono text-white font-black text-sm">
                        R$ {modalSaleBalanceToFinance.toFixed(2)}
                      </span>
                    </div>

                    {simulatedSaleInstallments && (
                      <>
                        <div>
                          <span className="text-slate-400 block font-bold">Valor de Cada Parcela:</span>
                          <span className="font-mono text-amber-400 font-black text-sm">
                            {simulatedSaleInstallments.installments?.length || simulatedSaleInstallments.installmentsCount || 1}x de R$ {(simulatedSaleInstallments.installmentAmount || simulatedSaleInstallments.installmentValue || 0).toFixed(2)}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-400 block font-bold">Total Final com Juros:</span>
                          <span className="font-mono text-emerald-400 font-black text-sm">
                            R$ {(modalSaleDownPaymentNum + (simulatedSaleInstallments.totalFinancedWithInterest || 0)).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Prévia das Parcelas Geradas */}
                  {simulatedSaleInstallments && simulatedSaleInstallments.installments && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Cronograma das {simulatedSaleInstallments.installments.length} Parcelas:
                      </span>
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-1 bg-slate-950 p-2 rounded-xl border border-slate-800">
                        {simulatedSaleInstallments.installments.map((inst) => (
                          <div key={inst.id} className="flex items-center justify-between p-1.5 bg-slate-900 rounded-lg text-[11px] font-mono">
                            <span className="text-slate-300 font-bold">
                              Parcela {inst.number}/{simulatedSaleInstallments.installments.length}
                            </span>
                            <span className="text-cyan-400">
                              {formatDateBR(inst.due_date)}
                            </span>
                            <span className="text-emerald-400 font-bold">
                              R$ {(inst.amount || 0).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-bold mb-1">Observações da Venda</label>
                <textarea
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  placeholder="Garantia estipulada, detalhes do comprador, condições especiais..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white h-14 resize-none"
                />
              </div>

              {/* Memória do Resultado da Venda */}
              <div className="bg-slate-950/80 border border-slate-800/80 p-3.5 rounded-xl space-y-2">
                <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider block">
                  Resumo Financeiro da Venda
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 block">Receita Total:</span>
                    <span className="font-mono text-emerald-400 font-bold">R$ {modalSaleRevenue.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Custo Prop.:</span>
                    <span className="font-mono text-slate-400">R$ {modalSalePropCost.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Lucro Bruto:</span>
                    <span className="font-mono text-cyan-300 font-bold">R$ {modalSaleGrossProfit.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Lucro Líquido Real:</span>
                    <span className="font-mono text-emerald-300 font-black">R$ {modalSaleNetProfit.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsSaleModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black rounded-xl cursor-pointer shadow-lg shadow-cyan-950/50 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {salePaymentType === 'PARCELADO' ? 'Finalizar Venda & Gerar Carnê' : 'Finalizar Venda e Receber no Caixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: DETALHES / HISTÓRICO DO PRODUTO */}
      {selectedProductDetails && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-2xl space-y-5 shadow-2xl my-8">
            {(() => {
              const details = calculateSingleProduct(selectedProductDetails, sales);
              return (
                <>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div>
                      <span className="text-[10px] font-bold font-mono text-cyan-400 uppercase">
                        {selectedProductDetails.code} · {selectedProductDetails.category}
                      </span>
                      <h3 className="font-extrabold text-white text-base">{selectedProductDetails.name}</h3>
                    </div>
                    <button
                      onClick={() => setSelectedProductDetails(null)}
                      className="text-slate-400 hover:text-white p-1"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <span className="text-slate-500 block uppercase text-[10px] font-bold">Compradas</span>
                      <span className="font-mono text-white font-bold">{selectedProductDetails.quantity} un.</span>
                    </div>
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <span className="text-slate-500 block uppercase text-[10px] font-bold">Vendidas</span>
                      <span className="font-mono text-cyan-400 font-bold">{details.soldQuantity} un.</span>
                    </div>
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <span className="text-slate-500 block uppercase text-[10px] font-bold">Em Estoque</span>
                      <span className="font-mono text-emerald-400 font-bold">{details.stockQuantity} un.</span>
                    </div>
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <span className="text-slate-500 block uppercase text-[10px] font-bold">Lucro Líquido</span>
                      <span className="font-mono text-emerald-300 font-black">
                        R$ {details.totalNetProfit.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Detalhamento Financeiro */}
                  <div className="bg-slate-950/80 border border-slate-800 p-4 rounded-xl space-y-2 text-xs">
                    <h4 className="font-bold text-slate-300 uppercase text-[10px] tracking-wider">
                      Memória Financeira Completa
                    </h4>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Total Investido na Compra:</span>
                        <span className="font-mono text-white">R$ {details.totalCost.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Custo Unitário Real:</span>
                        <span className="font-mono text-slate-300">R$ {details.unitRealCost.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Total Recebido de Vendas:</span>
                        <span className="font-mono text-emerald-400">R$ {details.totalSalesRevenue.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Despesas de Venda:</span>
                        <span className="font-mono text-rose-400">R$ {details.totalSalesExpenses.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Histórico de Vendas deste Produto */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-white text-xs">Histórico de Vendas do Item</h4>
                    {details.productSales.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-2">Nenhuma venda realizada para este produto ainda.</p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {details.productSales.map((s) => (
                          <div key={s.id} className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs flex items-center justify-between">
                            <div>
                              <span className="font-bold text-white block">{s.client_name}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {formatDateBR(s.sale_date)} · {s.quantity_sold} un. · {s.payment_method}
                              </span>
                            </div>

                            <div className="text-right">
                              <span className="font-mono font-bold text-emerald-400 block">
                                R$ {safeNumber(s.total_revenue).toFixed(2)}
                              </span>
                              <span className="text-[10px] text-emerald-300 font-mono">
                                Lucro: +R$ {safeNumber(s.net_profit).toFixed(2)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                    <button
                      onClick={() => setSelectedProductDetails(null)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer text-xs"
                    >
                      Fechar
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL 4: VISUALIZAR CARNÊ / PARCELAS DA VENDA */}
      {viewingSaleInstallments && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-3xl space-y-5 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-base">Carnê de Parcelas — Brique</h3>
                  <span className="text-xs text-slate-400 font-mono">
                    {viewingSaleInstallments.product_name} ({viewingSaleInstallments.product_code})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleShareCarneWhatsApp(viewingSaleInstallments)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Enviar Carnê Completo no WhatsApp"
                >
                  <MessageCircle className="w-4 h-4" /> Enviar Carnê
                </button>
                <button
                  onClick={() => handlePrintCarne(viewingSaleInstallments)}
                  className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors cursor-pointer"
                  title="Imprimir Carnê"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewingSaleInstallments(null)}
                  className="p-2 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Cabeçalho do Carnê */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-950 p-4 rounded-xl border border-slate-800">
              <div>
                <span className="text-slate-500 block font-bold uppercase text-[10px]">Cliente</span>
                <span className="text-white font-extrabold">{viewingSaleInstallments.client_name}</span>
                {viewingSaleInstallments.client_phone && (
                  <span className="text-[11px] text-emerald-400 font-mono block">{viewingSaleInstallments.client_phone}</span>
                )}
              </div>

              <div>
                <span className="text-slate-500 block font-bold uppercase text-[10px]">Valor Total</span>
                <span className="font-mono text-emerald-400 font-black text-sm">
                  R$ {viewingSaleInstallments.total_revenue.toFixed(2)}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block font-bold uppercase text-[10px]">Entrada Paga</span>
                <span className="font-mono text-slate-200 font-bold">
                  {(viewingSaleInstallments.down_payment || 0) > 0
                    ? `R$ ${(viewingSaleInstallments.down_payment || 0).toFixed(2)} (${viewingSaleInstallments.down_payment_method || 'PIX'})`
                    : 'Sem Entrada'}
                </span>
              </div>

              <div>
                <span className="text-slate-500 block font-bold uppercase text-[10px]">Parcelamento</span>
                <span className="font-mono text-amber-400 font-bold">
                  {viewingSaleInstallments.installments_count || viewingSaleInstallments.installments?.length || 0}x ({viewingSaleInstallments.periodicity || 'MENSAL'})
                </span>
              </div>
            </div>

            {/* Tabela de Parcelas */}
            <div className="space-y-2">
              <h4 className="font-extrabold text-white text-xs uppercase tracking-wider">
                Parcelas do Financiamento
              </h4>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-bold uppercase text-[10px]">
                      <th className="pb-2">Nº</th>
                      <th className="pb-2">Vencimento</th>
                      <th className="pb-2 text-right">Valor</th>
                      <th className="pb-2 text-right">Valor Pago</th>
                      <th className="pb-2">Data Pagamento</th>
                      <th className="pb-2 text-center">Status</th>
                      <th className="pb-2 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {(viewingSaleInstallments.installments || []).map((inst) => {
                      const todayStr = new Date().toISOString().slice(0, 10);
                      const isPaid = inst.status === 'PAGA';
                      const isPartial = inst.status === 'PARCIAL';
                      const isOverdue = !isPaid && inst.due_date < todayStr;
                      const remaining = inst.amount - (inst.paid_amount || 0);

                      return (
                        <tr key={inst.id} className={`hover:bg-slate-950/40 ${isOverdue ? 'bg-rose-950/10' : ''}`}>
                          <td className="py-2.5 font-bold text-white">#{inst.number}</td>
                          <td className="py-2.5">
                            <span className={isOverdue ? 'text-rose-400 font-bold flex items-center gap-1' : isPaid ? 'text-emerald-400' : 'text-slate-300'}>
                              {isOverdue && <AlertTriangle className="w-3 h-3 inline" />}
                              {formatDateBR(inst.due_date)}
                            </span>
                          </td>
                          <td className="py-2.5 text-right font-bold text-white">R$ {inst.amount.toFixed(2)}</td>
                          <td className="py-2.5 text-right text-emerald-400 font-bold">
                            {inst.paid_amount ? `R$ ${inst.paid_amount.toFixed(2)}` : '—'}
                          </td>
                          <td className="py-2.5 text-slate-400">
                            {inst.paid_at ? formatDateBR(inst.paid_at) : '—'}
                          </td>
                          <td className="py-2.5 text-center">
                            {isPaid ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                                <Check className="w-3 h-3" /> Paga
                              </span>
                            ) : isOverdue ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Atrasada
                              </span>
                            ) : isPartial ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Parcial (R$ {remaining.toFixed(2)})
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Em Aberto
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isPaid && (
                                <button
                                  onClick={() => handleOpenPayInstallment(viewingSaleInstallments, inst)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg text-[10px] transition-colors cursor-pointer shadow flex items-center gap-1"
                                >
                                  <DollarSign className="w-3 h-3" /> Receber
                                </button>
                              )}

                              {!isPaid && (
                                <button
                                  onClick={() => handleShareInstallmentReminderWhatsApp(viewingSaleInstallments, inst)}
                                  className="p-1 bg-slate-900 hover:bg-emerald-950/60 text-emerald-400 rounded-lg border border-slate-800 hover:border-emerald-800 transition-colors cursor-pointer"
                                  title="Enviar Cobrança / Lembrete no WhatsApp"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setViewingSaleInstallments(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer text-xs"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: RECEBER / BAIXAR PARCELA DO BRIQUE */}
      {payingInstallment && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-base">Receber Parcela do Brique</h3>
                  <span className="text-xs text-slate-400 font-mono">
                    Parcela #{payingInstallment.installment.number} de {payingInstallment.sale.installments_count || payingInstallment.sale.installments?.length || ''}
                  </span>
                </div>
              </div>
              <button onClick={() => setPayingInstallment(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Cliente:</span>
                <span className="text-white font-bold">{payingInstallment.sale.client_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Produto:</span>
                <span className="text-slate-200">{payingInstallment.sale.product_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Vencimento da Parcela:</span>
                <span className="font-mono text-cyan-400">{formatDateBR(payingInstallment.installment.due_date)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-800/80 pt-1.5">
                <span className="text-slate-400 font-bold">Valor Original da Parcela:</span>
                <span className="font-mono text-emerald-400 font-black">
                  R$ {payingInstallment.installment.amount.toFixed(2)}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmitPayInstallment} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Valor Pago (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={installmentPaymentAmount}
                  onChange={(e) => setInstallmentPaymentAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono font-bold text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Data do Pagamento</label>
                  <input
                    type="date"
                    required
                    value={installmentPaymentDate}
                    onChange={(e) => setInstallmentPaymentDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Forma de Pagamento</label>
                  <select
                    value={installmentPaymentMethod}
                    onChange={(e) => setInstallmentPaymentMethod(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-medium"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">Observações do Recebimento</label>
                <input
                  type="text"
                  value={installmentPaymentNotes}
                  onChange={(e) => setInstallmentPaymentNotes(e.target.value)}
                  placeholder="Ex: Recebido via PIX com comprovante anexo..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayingInstallment(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-xl cursor-pointer shadow-lg shadow-emerald-950/50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Confirmar e Lançar no Caixa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
