import React, { useState } from 'react';
import { Users, UserPlus, Search, Phone, Mail, CreditCard, Shield, Trash2, Edit2, CheckCircle2 } from 'lucide-react';
import { ClientProfile, RoleType } from '../types/loan';

interface Props {
  clients: ClientProfile[];
  role: RoleType;
  onAddClient: (newClient: Omit<ClientProfile, 'id' | 'created_at'>) => void;
  onDeleteClient: (id: string) => void;
}

export const ClientManagement: React.FC<Props> = ({ clients, role, onAddClient, onDeleteClient }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [name, setName] = useState('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState<number>(10000);
  const [showAddForm, setShowAddForm] = useState(false);
  const [msg, setMsg] = useState('');

  const filteredClients = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.cpf.includes(searchTerm) ||
      c.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !cpf.trim()) return;

    onAddClient({
      name: name.trim(),
      cpf: cpf.trim(),
      email: email.trim() || 'cliente@exemplo.com',
      phone: phone.trim() || '(11) 99999-9999',
      credit_limit: creditLimit,
    });

    setMsg('Cliente cadastrado com sucesso!');
    setName('');
    setCpf('');
    setEmail('');
    setPhone('');
    setShowAddForm(false);
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-400" /> Carteira de Clientes e Mutuários
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Cadastre os tomadores de empréstimo e acompanhe cadastros de crédito.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar por nome, CPF ou e-mail..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs transition-colors flex items-center gap-1.5 shrink-0 shadow-md"
          >
            <UserPlus className="w-4 h-4" />
            <span>Novo Cliente</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 p-3 rounded-2xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{msg}</span>
        </div>
      )}

      {/* Formulário Retrátil de Adição */}
      {showAddForm && (
        <form onSubmit={handleSubmit} className="bg-slate-950/80 border border-slate-800 rounded-2xl p-5 space-y-4 animate-in fade-in duration-200">
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Cadastrar Novo Mutuário</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Nome Completo *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="CPF/CNPJ *"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              required
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
            />
            <input
              type="email"
              placeholder="E-mail de Contato"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="Telefone / WhatsApp"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-xl text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold"
            >
              Salvar Cliente
            </button>
          </div>
        </form>
      )}

      {/* Lista de Clientes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredClients.length === 0 ? (
          <div className="col-span-full text-center py-12 text-slate-500 text-xs italic bg-slate-950/40 rounded-2xl border border-slate-800/60">
            Nenhum cliente cadastrado ainda. Clique em "Novo Cliente" acima para registrar.
          </div>
        ) : (
          filteredClients.map((client) => (
            <div
              key={client.id}
              className="bg-slate-950/70 border border-slate-800/80 hover:border-slate-700/80 rounded-2xl p-4 flex flex-col justify-between space-y-3 transition-all"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-emerald-400 font-bold">
                    {client.name[0].toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-200">{client.name}</h3>
                    <p className="text-xs font-mono text-slate-500">CPF: {client.cpf}</p>
                  </div>
                </div>

                {role === 'ADMIN' && (
                  <button
                    onClick={() => onDeleteClient(client.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                    title="Excluir Cliente"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="bg-slate-900/80 rounded-xl p-2.5 space-y-1.5 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">{client.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>{client.phone}</span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
