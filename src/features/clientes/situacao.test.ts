import { describe, expect, it } from 'vitest';
import { dataISO } from '@/lib/datas';
import type { ParcelaSituacao, ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import type { Cliente } from './esquema';
import { filtrarPorDivida, filtrarPorVencimento, ordenarClientes, resumoClientes, situacaoDosClientes } from './situacao';

const cliente = (id: string, nome = id, status = 'ATIVO') => ({ id, nome, status }) as Cliente;
const contrato = (id: string, clienteId: string, extra: Partial<ResumoEmprestimo> = {}) =>
  ({ id, cliente_id: clienteId, status: 'ATIVO', tipo: 'EMPRESTIMO', total_devido: 100000, dias_atraso: 0, ...extra }) as ResumoEmprestimo;
const parcela = (emp: string, vencimento: string, total: number, status = 'EM_ABERTO') => ({ id: emp + vencimento, emprestimo_id: emp, vencimento, status, total_devido: total }) as unknown as ParcelaSituacao;

describe('situação financeira dos clientes', () => {
  const hoje = dataISO('2026-03-10');
  const itens = situacaoDosClientes(
    [cliente('ana', 'Ana'), cliente('bia', 'Bia'), cliente('caio', 'Caio'), cliente('duda', 'Duda', 'INATIVO')],
    [
      contrato('a1', 'ana', { total_devido: 160000, dias_atraso: 12 }),
      contrato('b1', 'bia', { total_devido: 40000 }),
      contrato('c1', 'caio', { status: 'QUITADO', total_devido: 0 }),
      contrato('d1', 'duda', { status: 'EM_ANALISE' }),
    ],
    [parcela('a1', '2026-02-26', 160000), parcela('b1', '2026-03-10', 40000), parcela('c1', '2026-03-01', 0, 'PAGA')],
    hoje,
  );
  const de = (id: string) => itens.find((i) => i.cliente.id === id)!;

  it('classifica: atrasado, em dia, quitado e sem empréstimo (proposta não conta)', () => {
    expect(de('ana')).toMatchObject({ situacao: 'EM_ATRASO', emAberto: 160000, emAtraso: 160000, maiorAtraso: 12, diasParaVencer: -12 });
    expect(de('bia')).toMatchObject({ situacao: 'EM_DIA', emAberto: 40000, emAtraso: 0, diasParaVencer: 0 });
    expect(de('caio')).toMatchObject({ situacao: 'QUITADO', emAberto: 0, proximoVencimento: null });
    expect(de('duda').situacao).toBe('SEM_EMPRESTIMO');
  });

  it('resumo, filtros e ordem', () => {
    expect(resumoClientes(itens)).toEqual({ total: 4, ativos: 3, emAtraso: 1, cobrancaHoje: 1, totalEmAberto: 200000, totalEmAtraso: 160000 });
    expect(filtrarPorVencimento(itens, 'HOJE').map((i) => i.cliente.id)).toEqual(['bia']);
    expect(filtrarPorDivida(itens, 'ZERO').map((i) => i.cliente.id)).toEqual(['caio', 'duda']);
    expect(filtrarPorDivida(itens, 'ATE_500').map((i) => i.cliente.id)).toEqual(['bia']);
    expect(filtrarPorDivida(itens, 'ATE_5000').map((i) => i.cliente.id)).toEqual(['ana']);
    expect(ordenarClientes(itens, 'DIVIDA').map((i) => i.cliente.id)).toEqual(['ana', 'bia', 'caio', 'duda']);
    expect(ordenarClientes(itens, 'VENCIMENTO').map((i) => i.cliente.id)).toEqual(['ana', 'bia', 'caio', 'duda']);
  });
});
