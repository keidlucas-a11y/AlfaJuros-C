import React, { useState } from 'react';
import {
  Bell,
  X,
  CheckCheck,
  Trash2,
  Clock,
  AlertTriangle,
  CheckCircle2,
  FileText,
  DollarSign,
  ChevronRight,
  Filter,
  User,
} from 'lucide-react';
import { AppNotification, NotificationCategory } from '../types/fortecred';

interface Props {
  isOpen: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onClearOld: () => void;
  onNavigateToEntity?: (entityType?: string, entityId?: string) => void;
}

export const FortecredNotificationCenterModal: React.FC<Props> = ({
  isOpen,
  notifications,
  onClose,
  onMarkAsRead,
  onMarkAllAsRead,
  onClearOld,
  onNavigateToEntity,
}) => {
  const [filterCategory, setFilterCategory] = useState<string>('TODAS');

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const filteredNotifications = notifications.filter((n) => {
    if (filterCategory === 'TODAS') return true;
    if (filterCategory === 'NAO_LIDAS') return !n.is_read;
    return n.category === filterCategory;
  });

  const getNotificationIcon = (type: string, category: string) => {
    switch (category) {
      case 'ATRASOS':
        return <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />;
      case 'PAGAMENTOS':
        return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'PROPOSTAS':
        return <FileText className="w-4 h-4 text-cyan-400 shrink-0" />;
      case 'PARCELAS':
        return <Clock className="w-4 h-4 text-amber-400 shrink-0" />;
      default:
        return <Bell className="w-4 h-4 text-blue-400 shrink-0" />;
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Agora mesmo';
    if (diffSec < 3600) return `Há ${Math.floor(diffSec / 60)} min`;
    if (diffSec < 86400) return `Há ${Math.floor(diffSec / 3600)} h`;
    if (diffSec < 172800) return 'Ontem';

    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
  };

  /**
   * Extrai o nome da pessoa e número de contrato para destaque visual
   */
  const extractNotificationInfo = (notification: AppNotification) => {
    let clientName = notification.metadata?.client_name || '';
    let contractNumber = notification.metadata?.contract_number || '';
    const msg = notification.message || '';

    if (!clientName) {
      // 1. Caso venha entre parênteses: (Nome Do Cliente)
      const parenMatch = msg.match(/\(([^)]+)\)/);
      if (
        parenMatch &&
        parenMatch[1] &&
        !parenMatch[1].includes('dia') &&
        !parenMatch[1].includes('x') &&
        !parenMatch[1].includes('/') &&
        !parenMatch[1].startsWith('R$')
      ) {
        clientName = parenMatch[1].trim();
      }
    }

    if (!clientName) {
      // 2. "de Nome da Silva está/continua/no valor/vence"
      const deMatch = msg.match(/\bde\s+([A-Za-zÀ-ÿ0-9\s._-]+?)(?=\s+(?:está|continua|no valor|vence|\.|,))/i);
      if (deMatch && deMatch[1]) {
        clientName = deMatch[1].trim();
      }
    }

    if (!clientName) {
      // 3. "para Nome"
      const paraMatch = msg.match(/\bpara\s+([A-Za-zÀ-ÿ0-9\s._-]+?)(?=\.|\s+Contrato|\s+no valor)/i);
      if (paraMatch && paraMatch[1]) {
        clientName = paraMatch[1].trim();
      }
    }

    if (!contractNumber) {
      const contractMatch = msg.match(/\b(FC-\d{4}-\d{4,6})\b/);
      if (contractMatch) {
        contractNumber = contractMatch[1];
      }
    }

    return { clientName, contractNumber };
  };

  /**
   * Limpa o texto da mensagem para não repetir o nome do cliente nem o contrato no corpo
   */
  const cleanMessageBody = (msg: string, clientName: string, contractNumber: string): string => {
    if (!msg) return '';
    if (!clientName && !contractNumber) return msg;

    let cleaned = msg;

    // 1. Remove menções ao contrato e parênteses de cliente associados
    if (contractNumber) {
      const escapedContract = contractNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\s*no contrato\\s+${escapedContract}\\s*\\([^)]*\\)`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\s*no contrato\\s+${escapedContract}`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\s*Contrato\\s+${escapedContract}`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\b${escapedContract}\\b`, 'gi'), '');
    }

    // 2. Remove repetições do nome do cliente
    if (clientName) {
      const escapedName = clientName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\(\\s*${escapedName}\\s*\\)`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\bde\\s+${escapedName}\\b`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\bpara\\s+${escapedName}\\b`, 'gi'), '');
      cleaned = cleaned.replace(new RegExp(`\\b${escapedName}\\b`, 'gi'), '');
    }

    // 3. Limpeza de formatação restante (parênteses vazios, espaços duplos e pontuação)
    cleaned = cleaned
      .replace(/\(\s*\)/g, '')
      .replace(/\s+:/g, ':')
      .replace(/\s+,/g, ',')
      .replace(/\s+\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim();

    // Se por acaso a limpeza remover tudo, mantém a mensagem original
    if (!cleaned || cleaned === ':' || cleaned === '.') {
      return msg;
    }

    return cleaned;
  };

  const handleNotificationClick = (notification: AppNotification) => {
    if (!notification.is_read) {
      onMarkAsRead(notification.id);
    }
    if (onNavigateToEntity && (notification.entity_type || notification.metadata?.loan_id)) {
      onNavigateToEntity(notification.entity_type, notification.entity_id || notification.metadata?.loan_id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950/80 backdrop-blur-md flex justify-end transition-all">
      <div className="w-full max-w-md bg-slate-950 border-l border-slate-800 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-300">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 relative">
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full ring-2 ring-slate-950 animate-ping" />
              )}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                Central de Notificações
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/40">
                    {unreadCount} não lida(s)
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-400">Avisos de parcelas, cobranças e propostas</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Controls */}
        <div className="p-3 border-b border-slate-800/80 bg-slate-950/90 flex items-center justify-between text-xs gap-2">
          <button
            onClick={onMarkAllAsRead}
            disabled={unreadCount === 0}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white rounded-xl font-bold flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer text-[11px]"
          >
            <CheckCheck className="w-3.5 h-3.5 text-cyan-400" />
            <span>Marcar todas como lidas</span>
          </button>

          <button
            onClick={onClearOld}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-rose-300 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer text-[11px]"
            title="Excluir notificações com mais de 30 dias"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Limpar antigas</span>
          </button>
        </div>

        {/* Filters Tabs */}
        <div className="px-4 py-2.5 border-b border-slate-800/60 bg-slate-950 overflow-x-auto no-scrollbar flex items-center gap-1.5 text-[11px]">
          {[
            { id: 'TODAS', label: 'Todas' },
            { id: 'NAO_LIDAS', label: `Não lidas (${unreadCount})` },
            { id: 'PARCELAS', label: 'Parcelas' },
            { id: 'PAGAMENTOS', label: 'Pagamentos' },
            { id: 'ATRASOS', label: 'Atrasos' },
            { id: 'PROPOSTAS', label: 'Propostas' },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setFilterCategory(cat.id)}
              className={`px-3 py-1 rounded-xl font-extrabold whitespace-nowrap transition-all cursor-pointer ${
                filterCategory === cat.id
                  ? 'bg-cyan-500 text-slate-950 font-black shadow-md shadow-cyan-500/20'
                  : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredNotifications.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600">
                <Bell className="w-8 h-8 opacity-40" />
              </div>
              <p className="text-xs font-bold text-slate-400">Nenhuma notificação encontrada nesta categoria.</p>
              <p className="text-[11px] text-slate-500 max-w-xs">
                As notificações serão geradas automaticamente pelo motor de regras conforme os vencimentos e contratos ocorrem.
              </p>
            </div>
          ) : (
            filteredNotifications.map((n) => {
              const { clientName, contractNumber } = extractNotificationInfo(n);

              return (
                <div
                  key={n.id}
                  onClick={() => handleNotificationClick(n)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer relative group space-y-2.5 ${
                    n.is_read
                      ? 'bg-slate-950/60 border-slate-800/60 hover:bg-slate-900/60 text-slate-300'
                      : 'bg-slate-900 border-cyan-500/40 hover:border-cyan-400 text-white shadow-lg shadow-cyan-950/20'
                  }`}
                >
                  {!n.is_read && (
                    <span className="absolute top-4 right-4 w-2.5 h-2.5 bg-cyan-400 rounded-full shadow-sm shadow-cyan-400" />
                  )}

                  <div className="flex items-start gap-3 pr-4">
                    <div className="mt-0.5 p-2 bg-slate-950 rounded-xl border border-slate-800 shrink-0">
                      {getNotificationIcon(n.type, n.category)}
                    </div>

                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-xs text-white group-hover:text-cyan-300 transition-colors">
                          {n.title}
                        </span>
                      </div>

                      {/* DESTAQUE DO NOME DA PESSOA / CLIENTE */}
                      {clientName && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-xs font-black shadow-sm tracking-wide">
                            <User className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span className="text-[10px] uppercase font-extrabold text-cyan-400/80">Cliente:</span>
                            <span className="text-white font-black text-xs">{clientName}</span>
                          </span>
                          {contractNumber && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-800/90 border border-slate-700/80 text-[10px] font-mono text-slate-300 font-bold">
                              {contractNumber}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Mensagem limpa (sem repetição de nome ou contrato) */}
                      <p className="text-xs text-slate-300 leading-relaxed font-normal">
                        {cleanMessageBody(n.message, clientName, contractNumber)}
                      </p>

                      <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500 font-mono">
                        <span>{formatTimeAgo(n.created_at)}</span>
                        <span className="flex items-center gap-1 text-cyan-400 font-bold group-hover:translate-x-0.5 transition-transform">
                          Ver detalhes <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
      </div>
    </div>
  );
};
