// ARQUIVO GERADO por `npm run tipos` a partir de supabase/migrations. Não edite à mão.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      acordo_origens: {
        Row: {
          owner_id: string;
          acordo_id: string;
          emprestimo_id: string;
          saldo_na_data: number;
          encargos_na_data: number;
        };
        Insert: {
          owner_id: string;
          acordo_id: string;
          emprestimo_id: string;
          saldo_na_data: number;
          encargos_na_data: number;
        };
        Update: {
          owner_id?: string;
          acordo_id?: string;
          emprestimo_id?: string;
          saldo_na_data?: number;
          encargos_na_data?: number;
        };
        Relationships: [
          {
            foreignKeyName: "acordo_origens_owner_id_acordo_id_fkey";
            columns: ["owner_id","acordo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "acordo_origens_owner_id_emprestimo_id_fkey";
            columns: ["owner_id","emprestimo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      assinaturas: {
        Row: {
          owner_id: string;
          status: string;
          plano: string | null;
          teste_termina_em: string | null;
          periodo_termina_em: string | null;
          cancelar_no_fim: boolean;
          cakto_cliente_email: string | null;
          cakto_pedido_id: string | null;
          cakto_assinatura_id: string | null;
          criado_em: string;
          atualizado_em: string;
          bloqueada_em: string | null;
          bloqueio_motivo: string | null;
        };
        Insert: {
          owner_id: string;
          status?: string;
          plano?: string | null;
          teste_termina_em?: string | null;
          periodo_termina_em?: string | null;
          cancelar_no_fim?: boolean;
          cakto_cliente_email?: string | null;
          cakto_pedido_id?: string | null;
          cakto_assinatura_id?: string | null;
          criado_em?: string;
          atualizado_em?: string;
          bloqueada_em?: string | null;
          bloqueio_motivo?: string | null;
        };
        Update: {
          owner_id?: string;
          status?: string;
          plano?: string | null;
          teste_termina_em?: string | null;
          periodo_termina_em?: string | null;
          cancelar_no_fim?: boolean;
          cakto_cliente_email?: string | null;
          cakto_pedido_id?: string | null;
          cakto_assinatura_id?: string | null;
          criado_em?: string;
          atualizado_em?: string;
          bloqueada_em?: string | null;
          bloqueio_motivo?: string | null;
        };
        Relationships: [];
      };
      auditoria: {
        Row: {
          id: number;
          owner_id: string;
          tabela: string;
          registro_id: string;
          acao: string;
          operacao: string | null;
          antes: Json | null;
          depois: Json | null;
          criado_em: string;
        };
        Insert: {
          id?: number;
          owner_id: string;
          tabela: string;
          registro_id: string;
          acao: string;
          operacao?: string | null;
          antes?: Json | null;
          depois?: Json | null;
          criado_em?: string;
        };
        Update: {
          id?: number;
          owner_id?: string;
          tabela?: string;
          registro_id?: string;
          acao?: string;
          operacao?: string | null;
          antes?: Json | null;
          depois?: Json | null;
          criado_em?: string;
        };
        Relationships: [];
      };
      brique_parcelas: {
        Row: {
          id: string;
          owner_id: string;
          venda_id: string;
          numero: number;
          vencimento: string;
          valor: number;
          pago: number;
          status: string;
          quitada_em: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          venda_id: string;
          numero: number;
          vencimento: string;
          valor: number;
          pago?: number;
          status?: string;
          quitada_em?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          venda_id?: string;
          numero?: number;
          vencimento?: string;
          valor?: number;
          pago?: number;
          status?: string;
          quitada_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "brique_parcelas_owner_id_venda_id_fkey";
            columns: ["owner_id","venda_id"];
            isOneToOne: false;
            referencedRelation: "brique_vendas";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      brique_produtos: {
        Row: {
          id: string;
          owner_id: string;
          codigo: number;
          nome: string;
          categoria: string;
          quantidade: number;
          estoque: number;
          data_compra: string;
          custo_unitario: number;
          frete: number;
          outras_despesas: number;
          custo_total: number;
          preco_venda_alvo: number;
          fornecedor: string | null;
          observacoes: string | null;
          imagem_url: string | null;
          status: string;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          codigo: number;
          nome: string;
          categoria?: string;
          quantidade: number;
          estoque: number;
          data_compra: string;
          custo_unitario: number;
          frete?: number;
          outras_despesas?: number;
          custo_total: number;
          preco_venda_alvo?: number;
          fornecedor?: string | null;
          observacoes?: string | null;
          imagem_url?: string | null;
          status?: string;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          codigo?: number;
          nome?: string;
          categoria?: string;
          quantidade?: number;
          estoque?: number;
          data_compra?: string;
          custo_unitario?: number;
          frete?: number;
          outras_despesas?: number;
          custo_total?: number;
          preco_venda_alvo?: number;
          fornecedor?: string | null;
          observacoes?: string | null;
          imagem_url?: string | null;
          status?: string;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [];
      };
      brique_recebimentos: {
        Row: {
          id: string;
          owner_id: string;
          parcela_id: string;
          valor: number;
          data: string;
          forma: string;
          observacao: string | null;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          parcela_id: string;
          valor: number;
          data: string;
          forma: string;
          observacao?: string | null;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          parcela_id?: string;
          valor?: number;
          data?: string;
          forma?: string;
          observacao?: string | null;
          criado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brique_recebimentos_owner_id_parcela_id_fkey";
            columns: ["owner_id","parcela_id"];
            isOneToOne: false;
            referencedRelation: "brique_parcelas";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      brique_vendas: {
        Row: {
          id: string;
          owner_id: string;
          produto_id: string;
          cliente_id: string | null;
          cliente_nome: string;
          cliente_telefone: string | null;
          quantidade: number;
          data_venda: string;
          preco_unitario: number;
          desconto: number;
          frete_vendedor: number;
          outras_despesas: number;
          tipo_pagamento: string;
          forma: string;
          entrada: number;
          taxa_juros: number;
          quantidade_parcelas: number;
          periodicidade: string | null;
          valor_total: number;
          custo_proporcional: number;
          observacoes: string | null;
          status: string;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          produto_id: string;
          cliente_id?: string | null;
          cliente_nome: string;
          cliente_telefone?: string | null;
          quantidade: number;
          data_venda: string;
          preco_unitario: number;
          desconto?: number;
          frete_vendedor?: number;
          outras_despesas?: number;
          tipo_pagamento: string;
          forma: string;
          entrada?: number;
          taxa_juros?: number;
          quantidade_parcelas?: number;
          periodicidade?: string | null;
          valor_total: number;
          custo_proporcional: number;
          observacoes?: string | null;
          status?: string;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          produto_id?: string;
          cliente_id?: string | null;
          cliente_nome?: string;
          cliente_telefone?: string | null;
          quantidade?: number;
          data_venda?: string;
          preco_unitario?: number;
          desconto?: number;
          frete_vendedor?: number;
          outras_despesas?: number;
          tipo_pagamento?: string;
          forma?: string;
          entrada?: number;
          taxa_juros?: number;
          quantidade_parcelas?: number;
          periodicidade?: string | null;
          valor_total?: number;
          custo_proporcional?: number;
          observacoes?: string | null;
          status?: string;
          criado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brique_vendas_owner_id_cliente_id_fkey";
            columns: ["owner_id","cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "brique_vendas_owner_id_produto_id_fkey";
            columns: ["owner_id","produto_id"];
            isOneToOne: false;
            referencedRelation: "brique_produtos";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      clientes: {
        Row: {
          id: string;
          owner_id: string;
          nome: string;
          cpf: string | null;
          rg: string | null;
          data_nascimento: string | null;
          genero: string | null;
          estado_civil: string | null;
          profissao: string | null;
          renda_mensal: number;
          nome_mae: string | null;
          nome_pai: string | null;
          telefone: string | null;
          whatsapp: string | null;
          email: string | null;
          cep: string | null;
          logradouro: string | null;
          numero: string | null;
          complemento: string | null;
          bairro: string | null;
          cidade: string | null;
          uf: string | null;
          banco: string | null;
          agencia: string | null;
          conta: string | null;
          chave_pix: string | null;
          limite_credito: number;
          score: number;
          risco: string;
          status: string;
          observacoes: string | null;
          referencia_comercial: string | null;
          referencias: Json;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          nome: string;
          cpf?: string | null;
          rg?: string | null;
          data_nascimento?: string | null;
          genero?: string | null;
          estado_civil?: string | null;
          profissao?: string | null;
          renda_mensal?: number;
          nome_mae?: string | null;
          nome_pai?: string | null;
          telefone?: string | null;
          whatsapp?: string | null;
          email?: string | null;
          cep?: string | null;
          logradouro?: string | null;
          numero?: string | null;
          complemento?: string | null;
          bairro?: string | null;
          cidade?: string | null;
          uf?: string | null;
          banco?: string | null;
          agencia?: string | null;
          conta?: string | null;
          chave_pix?: string | null;
          limite_credito?: number;
          score?: number;
          risco?: string;
          status?: string;
          observacoes?: string | null;
          referencia_comercial?: string | null;
          referencias?: Json;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          nome?: string;
          cpf?: string | null;
          rg?: string | null;
          data_nascimento?: string | null;
          genero?: string | null;
          estado_civil?: string | null;
          profissao?: string | null;
          renda_mensal?: number;
          nome_mae?: string | null;
          nome_pai?: string | null;
          telefone?: string | null;
          whatsapp?: string | null;
          email?: string | null;
          cep?: string | null;
          logradouro?: string | null;
          numero?: string | null;
          complemento?: string | null;
          bairro?: string | null;
          cidade?: string | null;
          uf?: string | null;
          banco?: string | null;
          agencia?: string | null;
          conta?: string | null;
          chave_pix?: string | null;
          limite_credito?: number;
          score?: number;
          risco?: string;
          status?: string;
          observacoes?: string | null;
          referencia_comercial?: string | null;
          referencias?: Json;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [];
      };
      cobranca_modelos: {
        Row: {
          id: string;
          owner_id: string;
          nome: string;
          categoria: string;
          dias_offset: number | null;
          descricao: string;
          mensagem: string;
          canal: string;
          ativo: boolean;
          automatico: boolean;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          nome: string;
          categoria: string;
          dias_offset?: number | null;
          descricao?: string;
          mensagem: string;
          canal?: string;
          ativo?: boolean;
          automatico?: boolean;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          nome?: string;
          categoria?: string;
          dias_offset?: number | null;
          descricao?: string;
          mensagem?: string;
          canal?: string;
          ativo?: boolean;
          automatico?: boolean;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [];
      };
      cobranca_registros: {
        Row: {
          id: string;
          owner_id: string;
          cliente_id: string | null;
          emprestimo_id: string | null;
          parcela_id: string | null;
          modelo_id: string | null;
          canal: string;
          status: string;
          mensagem: string | null;
          observacao: string | null;
          resultado: string | null;
          total_devido: number | null;
          dias_atraso: number | null;
          promessa_pagamento: string | null;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          cliente_id?: string | null;
          emprestimo_id?: string | null;
          parcela_id?: string | null;
          modelo_id?: string | null;
          canal: string;
          status?: string;
          mensagem?: string | null;
          observacao?: string | null;
          resultado?: string | null;
          total_devido?: number | null;
          dias_atraso?: number | null;
          promessa_pagamento?: string | null;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          cliente_id?: string | null;
          emprestimo_id?: string | null;
          parcela_id?: string | null;
          modelo_id?: string | null;
          canal?: string;
          status?: string;
          mensagem?: string | null;
          observacao?: string | null;
          resultado?: string | null;
          total_devido?: number | null;
          dias_atraso?: number | null;
          promessa_pagamento?: string | null;
          criado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cobranca_registros_owner_id_cliente_id_fkey";
            columns: ["owner_id","cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "cobranca_registros_owner_id_emprestimo_id_fkey";
            columns: ["owner_id","emprestimo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "cobranca_registros_owner_id_modelo_id_fkey";
            columns: ["owner_id","modelo_id"];
            isOneToOne: false;
            referencedRelation: "cobranca_modelos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "cobranca_registros_owner_id_parcela_id_fkey";
            columns: ["owner_id","parcela_id"];
            isOneToOne: false;
            referencedRelation: "parcelas";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      configuracoes: {
        Row: {
          owner_id: string;
          taxa_juros_padrao: number;
          multa_tipo_padrao: string;
          multa_valor_padrao: number;
          multa_percentual_padrao: number;
          juros_atraso_padrao: number | null;
          empresa_nome: string;
          empresa_documento: string;
          empresa_endereco: string;
          empresa_telefone: string;
          empresa_email: string;
          empresa_logo_url: string | null;
          pix: Json;
          mensagens: Json;
          cobranca_automatica: Json;
          notificacoes: Json;
          criado_em: string;
          atualizado_em: string;
          usar_caixa: boolean | null;
        };
        Insert: {
          owner_id: string;
          taxa_juros_padrao?: number;
          multa_tipo_padrao?: string;
          multa_valor_padrao?: number;
          multa_percentual_padrao?: number;
          juros_atraso_padrao?: number | null;
          empresa_nome?: string;
          empresa_documento?: string;
          empresa_endereco?: string;
          empresa_telefone?: string;
          empresa_email?: string;
          empresa_logo_url?: string | null;
          pix?: Json;
          mensagens?: Json;
          cobranca_automatica?: Json;
          notificacoes?: Json;
          criado_em?: string;
          atualizado_em?: string;
          usar_caixa?: boolean | null;
        };
        Update: {
          owner_id?: string;
          taxa_juros_padrao?: number;
          multa_tipo_padrao?: string;
          multa_valor_padrao?: number;
          multa_percentual_padrao?: number;
          juros_atraso_padrao?: number | null;
          empresa_nome?: string;
          empresa_documento?: string;
          empresa_endereco?: string;
          empresa_telefone?: string;
          empresa_email?: string;
          empresa_logo_url?: string | null;
          pix?: Json;
          mensagens?: Json;
          cobranca_automatica?: Json;
          notificacoes?: Json;
          criado_em?: string;
          atualizado_em?: string;
          usar_caixa?: boolean | null;
        };
        Relationships: [];
      };
      emprestimos: {
        Row: {
          id: string;
          owner_id: string;
          numero: number;
          cliente_id: string;
          tipo: string;
          status: string;
          data_emprestimo: string;
          valor_principal: number;
          taxa_juros: number;
          valor_juros: number;
          valor_total: number;
          quantidade_parcelas: number;
          periodicidade: string;
          primeiro_vencimento: string;
          forma_liberacao: string | null;
          multa_tipo: string;
          multa_valor: number;
          multa_percentual: number;
          juros_atraso_percentual: number;
          finalidade: string | null;
          observacoes: string | null;
          divida_original: number | null;
          entrada: number;
          renegociado_em: string | null;
          renegociado_para: string | null;
          encerramento_motivo: string | null;
          encerrado_em: string | null;
          excluido_em: string | null;
          excluido_motivo: string | null;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          numero: number;
          cliente_id: string;
          tipo?: string;
          status?: string;
          data_emprestimo: string;
          valor_principal: number;
          taxa_juros: number;
          valor_juros: number;
          valor_total: number;
          quantidade_parcelas: number;
          periodicidade: string;
          primeiro_vencimento: string;
          forma_liberacao?: string | null;
          multa_tipo: string;
          multa_valor?: number;
          multa_percentual?: number;
          juros_atraso_percentual: number;
          finalidade?: string | null;
          observacoes?: string | null;
          divida_original?: number | null;
          entrada?: number;
          renegociado_em?: string | null;
          renegociado_para?: string | null;
          encerramento_motivo?: string | null;
          encerrado_em?: string | null;
          excluido_em?: string | null;
          excluido_motivo?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          numero?: number;
          cliente_id?: string;
          tipo?: string;
          status?: string;
          data_emprestimo?: string;
          valor_principal?: number;
          taxa_juros?: number;
          valor_juros?: number;
          valor_total?: number;
          quantidade_parcelas?: number;
          periodicidade?: string;
          primeiro_vencimento?: string;
          forma_liberacao?: string | null;
          multa_tipo?: string;
          multa_valor?: number;
          multa_percentual?: number;
          juros_atraso_percentual?: number;
          finalidade?: string | null;
          observacoes?: string | null;
          divida_original?: number | null;
          entrada?: number;
          renegociado_em?: string | null;
          renegociado_para?: string | null;
          encerramento_motivo?: string | null;
          encerrado_em?: string | null;
          excluido_em?: string | null;
          excluido_motivo?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "emprestimos_owner_id_cliente_id_fkey";
            columns: ["owner_id","cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "emprestimos_owner_id_renegociado_para_fkey";
            columns: ["owner_id","renegociado_para"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      lancamentos_caixa: {
        Row: {
          id: string;
          owner_id: string;
          tipo: string;
          categoria: string;
          valor: number;
          data: string;
          descricao: string;
          forma: string | null;
          automatico: boolean;
          cliente_id: string | null;
          emprestimo_id: string | null;
          pagamento_id: string | null;
          brique_produto_id: string | null;
          brique_venda_id: string | null;
          brique_recebimento_id: string | null;
          excluido_em: string | null;
          excluido_motivo: string | null;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          tipo: string;
          categoria: string;
          valor: number;
          data: string;
          descricao?: string;
          forma?: string | null;
          automatico?: boolean;
          cliente_id?: string | null;
          emprestimo_id?: string | null;
          pagamento_id?: string | null;
          brique_produto_id?: string | null;
          brique_venda_id?: string | null;
          brique_recebimento_id?: string | null;
          excluido_em?: string | null;
          excluido_motivo?: string | null;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          tipo?: string;
          categoria?: string;
          valor?: number;
          data?: string;
          descricao?: string;
          forma?: string | null;
          automatico?: boolean;
          cliente_id?: string | null;
          emprestimo_id?: string | null;
          pagamento_id?: string | null;
          brique_produto_id?: string | null;
          brique_venda_id?: string | null;
          brique_recebimento_id?: string | null;
          excluido_em?: string | null;
          excluido_motivo?: string | null;
          criado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lancamentos_caixa_owner_id_brique_produto_id_fkey";
            columns: ["owner_id","brique_produto_id"];
            isOneToOne: false;
            referencedRelation: "brique_produtos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "lancamentos_caixa_owner_id_brique_recebimento_id_fkey";
            columns: ["owner_id","brique_recebimento_id"];
            isOneToOne: false;
            referencedRelation: "brique_recebimentos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "lancamentos_caixa_owner_id_brique_venda_id_fkey";
            columns: ["owner_id","brique_venda_id"];
            isOneToOne: false;
            referencedRelation: "brique_vendas";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "lancamentos_caixa_owner_id_cliente_id_fkey";
            columns: ["owner_id","cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "lancamentos_caixa_owner_id_emprestimo_id_fkey";
            columns: ["owner_id","emprestimo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "lancamentos_caixa_owner_id_pagamento_id_fkey";
            columns: ["owner_id","pagamento_id"];
            isOneToOne: false;
            referencedRelation: "pagamentos";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      notificacoes: {
        Row: {
          id: string;
          owner_id: string;
          tipo: string;
          categoria: string;
          titulo: string;
          mensagem: string;
          entidade_tipo: string | null;
          entidade_id: string | null;
          chave_unica: string;
          lida_em: string | null;
          metadados: Json;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          tipo: string;
          categoria: string;
          titulo: string;
          mensagem: string;
          entidade_tipo?: string | null;
          entidade_id?: string | null;
          chave_unica: string;
          lida_em?: string | null;
          metadados?: Json;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          tipo?: string;
          categoria?: string;
          titulo?: string;
          mensagem?: string;
          entidade_tipo?: string | null;
          entidade_id?: string | null;
          chave_unica?: string;
          lida_em?: string | null;
          metadados?: Json;
          criado_em?: string;
        };
        Relationships: [];
      };
      pagamentos: {
        Row: {
          id: string;
          owner_id: string;
          recibo: number;
          emprestimo_id: string;
          parcela_id: string;
          modo: string;
          forma: string;
          data_pagamento: string;
          valor: number;
          multa_paga: number;
          juros_atraso_pago: number;
          juros_rolagem_pago: number;
          juros_contrato_pago: number;
          principal_pago: number;
          multa_isenta: number;
          juros_isento: number;
          desconto: number;
          dias_atraso: number;
          vencimento_anterior: string;
          vencimento_novo: string | null;
          observacao: string | null;
          estado_anterior: Json;
          estornado_em: string | null;
          estorno_motivo: string | null;
          criado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          recibo: number;
          emprestimo_id: string;
          parcela_id: string;
          modo: string;
          forma: string;
          data_pagamento: string;
          valor: number;
          multa_paga?: number;
          juros_atraso_pago?: number;
          juros_rolagem_pago?: number;
          juros_contrato_pago?: number;
          principal_pago?: number;
          multa_isenta?: number;
          juros_isento?: number;
          desconto?: number;
          dias_atraso?: number;
          vencimento_anterior: string;
          vencimento_novo?: string | null;
          observacao?: string | null;
          estado_anterior: Json;
          estornado_em?: string | null;
          estorno_motivo?: string | null;
          criado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          recibo?: number;
          emprestimo_id?: string;
          parcela_id?: string;
          modo?: string;
          forma?: string;
          data_pagamento?: string;
          valor?: number;
          multa_paga?: number;
          juros_atraso_pago?: number;
          juros_rolagem_pago?: number;
          juros_contrato_pago?: number;
          principal_pago?: number;
          multa_isenta?: number;
          juros_isento?: number;
          desconto?: number;
          dias_atraso?: number;
          vencimento_anterior?: string;
          vencimento_novo?: string | null;
          observacao?: string | null;
          estado_anterior?: Json;
          estornado_em?: string | null;
          estorno_motivo?: string | null;
          criado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pagamentos_owner_id_emprestimo_id_fkey";
            columns: ["owner_id","emprestimo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
          {
            foreignKeyName: "pagamentos_owner_id_parcela_id_fkey";
            columns: ["owner_id","parcela_id"];
            isOneToOne: false;
            referencedRelation: "parcelas";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      parcelas: {
        Row: {
          id: string;
          owner_id: string;
          emprestimo_id: string;
          numero: number;
          vencimento_original: string;
          vencimento: string;
          rolagens: number;
          valor: number;
          valor_principal: number;
          valor_juros: number;
          pago_principal: number;
          pago_juros: number;
          desconto: number;
          encargos_desde: string | null;
          encargos_abatidos: number;
          multa_paga_total: number;
          juros_atraso_pago_total: number;
          juros_rolagem_pago_total: number;
          multa_isenta_total: number;
          juros_isento_total: number;
          status: string;
          quitada_em: string | null;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          emprestimo_id: string;
          numero: number;
          vencimento_original: string;
          vencimento: string;
          rolagens?: number;
          valor: number;
          valor_principal: number;
          valor_juros: number;
          pago_principal?: number;
          pago_juros?: number;
          desconto?: number;
          encargos_desde?: string | null;
          encargos_abatidos?: number;
          multa_paga_total?: number;
          juros_atraso_pago_total?: number;
          juros_rolagem_pago_total?: number;
          multa_isenta_total?: number;
          juros_isento_total?: number;
          status?: string;
          quitada_em?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          emprestimo_id?: string;
          numero?: number;
          vencimento_original?: string;
          vencimento?: string;
          rolagens?: number;
          valor?: number;
          valor_principal?: number;
          valor_juros?: number;
          pago_principal?: number;
          pago_juros?: number;
          desconto?: number;
          encargos_desde?: string | null;
          encargos_abatidos?: number;
          multa_paga_total?: number;
          juros_atraso_pago_total?: number;
          juros_rolagem_pago_total?: number;
          multa_isenta_total?: number;
          juros_isento_total?: number;
          status?: string;
          quitada_em?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parcelas_owner_id_emprestimo_id_fkey";
            columns: ["owner_id","emprestimo_id"];
            isOneToOne: false;
            referencedRelation: "emprestimos";
            referencedColumns: ["owner_id","id"];
          },
        ];
      };
      perfis: {
        Row: {
          id: string;
          nome: string;
          email: string;
          avatar: string | null;
          criado_em: string;
          atualizado_em: string;
        };
        Insert: {
          id: string;
          nome?: string;
          email?: string;
          avatar?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Update: {
          id?: string;
          nome?: string;
          email?: string;
          avatar?: string | null;
          criado_em?: string;
          atualizado_em?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      emprestimos_resumo: {
        Row: {
          id: string;
          owner_id: string;
          numero: number;
          cliente_id: string;
          cliente_nome: string;
          cliente_telefone: string | null;
          tipo: string;
          status: string;
          data_emprestimo: string;
          valor_principal: number;
          taxa_juros: number;
          valor_juros: number;
          valor_total: number;
          entrada: number;
          quantidade_parcelas: number;
          periodicidade: string;
          primeiro_vencimento: string;
          encerrado_em: string | null;
          renegociado_para: string | null;
          criado_em: string;
          parcelas_pagas: number;
          parcelas_abertas: number;
          parcelas_atrasadas: number;
          proximo_vencimento: string | null;
          dias_atraso: number;
          saldo: number;
          saldo_principal: number;
          encargos: number;
          total_devido: number;
          total_recebido: number;
        };
        Relationships: [];
      };
      parcelas_situacao: {
        Row: {
          id: string;
          owner_id: string;
          emprestimo_id: string;
          numero: number;
          vencimento: string;
          vencimento_original: string;
          rolagens: number;
          valor: number;
          valor_principal: number;
          valor_juros: number;
          pago_principal: number;
          pago_juros: number;
          desconto: number;
          encargos_desde: string | null;
          encargos_abatidos: number;
          multa_paga_total: number;
          juros_atraso_pago_total: number;
          juros_rolagem_pago_total: number;
          multa_isenta_total: number;
          juros_isento_total: number;
          status: string;
          quitada_em: string | null;
          saldo: number;
          atrasada: boolean;
          dias_atraso: number;
          multa: number;
          juros_atraso: number;
          total_devido: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      admin_bloquear_usuario: { Args: { p_chave: string; p_id: string; p_bloquear: boolean; p_motivo?: string }; Returns: Json };
      admin_cancelar_liberacao: { Args: { p_chave: string; p_id: string }; Returns: Json };
      admin_detalhe_usuario: { Args: { p_id: string }; Returns: Json };
      admin_liberar_acesso: { Args: { p_chave: string; p_email: string; p_plano: string; p_valor?: number; p_observacao?: string }; Returns: Json };
      admin_listar_liberacoes: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_listar_usuarios: { Args: Record<PropertyKey, never>; Returns: Json };
      aplicar_taxa: { Args: { p_valor: number; p_taxa: number }; Returns: number };
      aprovar_emprestimo: { Args: { p_chave: string; p_emprestimo_id: string; p_forma_liberacao?: string }; Returns: Json };
      baixar_perda: { Args: { p_emprestimo_id: string; p_motivo: string; p_data?: string }; Returns: Json };
      calcular_encargos: { Args: { p_saldo: number; p_vencimento: string; p_encargos_desde: string; p_encargos_abatidos: number; p_multa_tipo: string; p_multa_valor: number; p_multa_percentual: number; p_juros_atraso_percentual: number; p_data: string }; Returns: { dias: number; meses: number; multa_bruta: number; juros_brutos: number; multa: number; juros: number }[] };
      criar_acordo: { Args: { p_chave: string; p_emprestimo_ids: string[]; p_valor_total: number; p_entrada: number; p_quantidade_parcelas: number; p_periodicidade: string; p_primeiro_vencimento: string; p_forma_entrada?: string; p_data?: string; p_multa_tipo?: string; p_multa_valor?: number; p_multa_percentual?: number; p_juros_atraso?: number; p_observacoes?: string }; Returns: Json };
      criar_emprestimo: { Args: { p_chave: string; p_cliente_id: string; p_valor: number; p_taxa: number; p_quantidade_parcelas: number; p_periodicidade: string; p_primeiro_vencimento: string; p_data_emprestimo?: string; p_forma_liberacao?: string; p_multa_tipo?: string; p_multa_valor?: number; p_multa_percentual?: number; p_juros_atraso?: number; p_finalidade?: string; p_observacoes?: string; p_em_analise?: boolean }; Returns: Json };
      criar_produto_brique: { Args: { p_chave: string; p_nome: string; p_quantidade: number; p_custo_unitario: number; p_forma?: string; p_categoria?: string; p_frete?: number; p_outras_despesas?: number; p_preco_venda_alvo?: number; p_data_compra?: string; p_fornecedor?: string; p_observacoes?: string }; Returns: Json };
      definir_lucro_emprestimo: { Args: { p_chave: string; p_emprestimo_id: string; p_lucro: number }; Returns: Json };
      eh_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      estornar_pagamento: { Args: { p_chave: string; p_pagamento_id: string; p_motivo: string }; Returns: Json };
      excluir_emprestimo: { Args: { p_emprestimo_id: string; p_motivo: string }; Returns: Json };
      excluir_lancamento: { Args: { p_lancamento_id: string; p_motivo: string }; Returns: Json };
      hoje_br: { Args: Record<PropertyKey, never>; Returns: string };
      lancar_caixa: { Args: { p_chave: string; p_tipo: string; p_categoria: string; p_valor: number; p_descricao: string; p_data?: string; p_forma?: string }; Returns: Json };
      quitar_contrato: { Args: { p_chave: string; p_emprestimo_id: string; p_forma: string; p_valor_esperado: number; p_desconto?: number; p_data?: string; p_isentar_multa?: boolean; p_isentar_juros?: boolean; p_observacao?: string }; Returns: Json };
      receber_brique: { Args: { p_chave: string; p_parcela_id: string; p_valor: number; p_forma: string; p_data?: string; p_observacao?: string }; Returns: Json };
      registrar_pagamento: { Args: { p_chave: string; p_parcela_id: string; p_modo: string; p_forma: string; p_valor?: number; p_data?: string; p_isentar_multa?: boolean; p_isentar_juros?: boolean; p_observacao?: string }; Returns: Json };
      rejeitar_emprestimo: { Args: { p_emprestimo_id: string; p_motivo: string }; Returns: Json };
      resetar_dados: { Args: { p_chave: string }; Returns: Json };
      restaurar_backup: { Args: { p_chave: string; p_dados: Json }; Returns: Json };
      situacao_acesso: { Args: Record<PropertyKey, never>; Returns: Json };
      vencimento_parcela: { Args: { p_primeiro: string; p_indice: number; p_periodicidade: string }; Returns: string };
      vender_brique: { Args: { p_chave: string; p_produto_id: string; p_quantidade: number; p_preco_unitario: number; p_tipo_pagamento: string; p_forma: string; p_cliente_id?: string; p_cliente_nome?: string; p_cliente_telefone?: string; p_data?: string; p_desconto?: number; p_frete_vendedor?: number; p_outras_despesas?: number; p_entrada?: number; p_taxa_juros?: number; p_quantidade_parcelas?: number; p_periodicidade?: string; p_primeiro_vencimento?: string; p_observacoes?: string }; Returns: Json };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type TabelasPublicas = Database['public']['Tables'];
export type Linha<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Row'];
export type NovaLinha<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Insert'];
export type Alteracao<T extends keyof TabelasPublicas> = TabelasPublicas[T]['Update'];
export type LinhaView<V extends keyof Database['public']['Views']> = Database['public']['Views'][V]['Row'];
export type ArgsRpc<F extends keyof Database['public']['Functions']> = Database['public']['Functions'][F]['Args'];
