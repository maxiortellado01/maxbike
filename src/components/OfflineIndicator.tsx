import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface Props {
  offlineOnlyMode: boolean;
}

export const OfflineIndicator: React.FC<Props> = ({ offlineOnlyMode }) => {
  const isOnline = useOnlineStatus();

  if (isOnline && !offlineOnlyMode) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 z-40 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {!isOnline
          ? 'Sin conexión — GPS y mapas offline activos'
          : 'Modo Solo Offline activo — usando caché local'}
      </span>
    </div>
  );
};
