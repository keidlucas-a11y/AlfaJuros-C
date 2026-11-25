import React from 'react';
import { X, Check, RefreshCw } from 'lucide-react';
import { AVATARS, AvatarOption, getAvatarById } from '../lib/fortecredAvatars';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  selectedAvatarId: string;
  onSelectAvatar: (avatarId: string) => void;
}

export const FortecredAvatarSelectorModal: React.FC<Props> = ({
  isOpen,
  onClose,
  selectedAvatarId,
  onSelectAvatar,
}) => {
  if (!isOpen) return null;

  const currentAvatar = getAvatarById(selectedAvatarId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl space-y-6 relative max-h-[90vh] overflow-y-auto">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-2xl bg-gradient-to-tr ${currentAvatar.gradient} flex items-center justify-center text-2xl shadow-lg border-2 ${currentAvatar.borderColor}`}>
              {currentAvatar.emoji}
            </div>
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <span>Escolha seu Avatar Doido</span>
                <RefreshCw className="w-5 h-5 text-cyan-400" />
              </h2>
              <p className="text-xs text-slate-400">
                Selecione um dos 15 personagens exclusivos para representar sua conta.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Avatars Grid (15 Options) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5">
          {AVATARS.map((avatar: AvatarOption) => {
            const isSelected = avatar.id === selectedAvatarId;

            return (
              <button
                key={avatar.id}
                onClick={() => {
                  onSelectAvatar(avatar.id);
                  onClose();
                }}
                className={`group relative p-3 rounded-2xl border transition-all flex flex-col items-center text-center cursor-pointer ${
                  isSelected
                    ? 'bg-slate-800/90 border-cyan-400 ring-2 ring-cyan-500/50 scale-105 shadow-xl'
                    : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/50 hover:border-slate-700 hover:scale-102'
                }`}
              >
                {/* Selected Check Badge */}
                {isSelected && (
                  <div className="absolute top-2 right-2 w-5 h-5 bg-cyan-500 rounded-full flex items-center justify-center text-slate-950 font-black shadow-md z-10">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                )}

                {/* Avatar Circle Display */}
                <div
                  className={`w-14 h-14 rounded-2xl bg-gradient-to-tr ${avatar.gradient} border-2 ${avatar.borderColor} flex items-center justify-center text-3xl shadow-lg transition-transform group-hover:scale-110 mb-2`}
                >
                  {avatar.emoji}
                </div>

                {/* Name */}
                <span className="text-xs font-bold text-slate-200 group-hover:text-white line-clamp-1">
                  {avatar.name}
                </span>

                {/* Description tooltip/subtitle */}
                <span className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                  {avatar.description}
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
