import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMascara, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import {
  CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Valor,
} from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { Tabela } from '@/components/ui/Tabela';
import { centavos, type Centavos } from '@/lib/dinheiro';
import { dataISO, formatarDataBR } from '@/lib/datas';
import { mascaraCEP, mascaraCPF, mascaraTelefone, validarCPF } from '@/lib/formatacao';

interface LinhaExemplo {
  id: string;
  cliente: string;
  vencimento: string;
  valor: Centavos;
  status: 'PAGA' | 'ATRASADA' | 'EM_ABERTO';
}

const LINHAS: LinhaExemplo[] = [
  { id: '1', cliente: 'Cliente de exemplo A', vencimento: '2026-11-10', valor: centavos(36666), status: 'PAGA' },
  { id: '2', cliente: 'Cliente de exemplo B', vencimento: '2026-11-20', valor: centavos(120050), status: 'ATRASADA' },
  { id: '3', cliente: 'Cliente de exemplo C', vencimento: '2026-12-10', valor: centavos(36668), status: 'EM_ABERTO' },
];

/** Vitrine dos componentes de interface (só em desenvolvimento, rota /dev/componentes). */
export function VitrineComponentes() {
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const [modalAberto, setModalAberto] = useState(false);
  const [cpf, setCpf] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cep, setCep] = useState('');
  const [valor, setValor] = useState<Centavos | null>(centavos(150050));

  return (
    <div className="flex flex-col gap-6">
      <CabecalhoPagina
        titulo="Componentes"
        descricao="Vitrine do sistema de interface da v2"
        acoes={
          <>
            <Botao variante="secundario" onClick={() => setModalAberto(true)}>
              Abrir modal
            </Botao>
            <Botao icone={<Plus className="size-4" />} onClick={() => avisos.sucesso('Pagamento registrado com sucesso.')}>
              Novo
            </Botao>
          </>
        }
      />

      <Cartao className="flex flex-wrap items-center gap-2">
        <Botao>Primário</Botao>
        <Botao variante="secundario">Secundário</Botao>
        <Botao variante="fantasma">Fantasma</Botao>
        <Botao variante="perigo" icone={<Trash2 className="size-4" />}>
          Excluir
        </Botao>
        <Botao carregando>Salvando</Botao>
        <Etiqueta tom="sucesso">Paga</Etiqueta>
        <Etiqueta tom="perigo">Atrasada</Etiqueta>
        <Etiqueta tom="alerta">Parcial</Etiqueta>
        <Etiqueta tom="marca">Acordo</Etiqueta>
        <Etiqueta>Em aberto</Etiqueta>
      </Cartao>

      <Cartao className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Nome completo" obrigatorio placeholder="Nome do cliente" />
        <CampoMascara
          rotulo="CPF"
          valor={cpf}
          aoMudar={setCpf}
          mascara={mascaraCPF}
          placeholder="000.000.000-00"
          erro={cpf.length === 14 && !validarCPF(cpf) ? 'CPF inválido.' : undefined}
        />
        <CampoMascara rotulo="Telefone / WhatsApp" valor={telefone} aoMudar={setTelefone} mascara={mascaraTelefone} placeholder="(00) 00000-0000" />
        <CampoMascara rotulo="CEP" valor={cep} aoMudar={setCep} mascara={mascaraCEP} placeholder="00000-000" ajuda="O endereço será buscado no ViaCEP." />
        <CampoMoeda rotulo="Valor emprestado" valor={valor} aoMudar={setValor} />
        <CampoSelecao
          rotulo="Periodicidade"
          opcoes={[
            { valor: 'MENSAL', rotulo: 'Mensal' },
            { valor: 'QUINZENAL', rotulo: 'Quinzenal' },
            { valor: 'SEMANAL', rotulo: 'Semanal' },
            { valor: 'DIARIO', rotulo: 'Diária' },
          ]}
        />
        <CampoArea rotulo="Observações" className="sm:col-span-2" />
      </Cartao>

      <Tabela
        rotulo="Parcelas de exemplo"
        linhas={LINHAS}
        chaveLinha={(l) => l.id}
        aoClicarLinha={(l) => avisos.info(`Parcela de ${l.cliente}`)}
        colunas={[
          { chave: 'cliente', titulo: 'Cliente', render: (l) => l.cliente, principal: true },
          { chave: 'vencimento', titulo: 'Vencimento', render: (l) => formatarDataBR(dataISO(l.vencimento)) },
          { chave: 'valor', titulo: 'Valor', alinhamento: 'direita', render: (l) => <Valor centavos={l.valor} /> },
          {
            chave: 'status',
            titulo: 'Status',
            alinhamento: 'centro',
            render: (l) => (
              <Etiqueta tom={l.status === 'PAGA' ? 'sucesso' : l.status === 'ATRASADA' ? 'perigo' : 'neutro'}>
                {l.status === 'PAGA' ? 'Paga' : l.status === 'ATRASADA' ? 'Atrasada' : 'Em aberto'}
              </Etiqueta>
            ),
          },
        ]}
      />

      <div className="grid gap-4 md:grid-cols-3">
        <EsqueletoLista linhas={3} />
        <EstadoVazio titulo="Nenhum cliente ainda" descricao="Cadastre o primeiro cliente para começar." acao={<Botao>Novo cliente</Botao>} />
        <EstadoErro mensagem="Sem conexão com o servidor." aoTentarDeNovo={() => avisos.erro('Ainda sem conexão.')} />
      </div>

      <Modal
        aberto={modalAberto}
        aoFechar={() => setModalAberto(false)}
        titulo="Registrar pagamento"
        descricao="Exemplo de modal acessível"
        rodape={
          <>
            <Botao variante="secundario" onClick={() => setModalAberto(false)}>
              Cancelar
            </Botao>
            <Botao
              variante="perigo"
              onClick={async () => {
                const ok = await confirmar({
                  titulo: 'Excluir contrato?',
                  mensagem: 'Esta ação remove o contrato e seus lançamentos no caixa.',
                  confirmar: 'Excluir',
                  perigoso: true,
                });
                if (ok) avisos.sucesso('Contrato excluído.');
              }}
            >
              Testar confirmação
            </Botao>
          </>
        }
      >
        <CampoMoeda rotulo="Valor recebido" valor={valor} aoMudar={setValor} />
      </Modal>
    </div>
  );
}
