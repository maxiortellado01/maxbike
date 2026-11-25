import React from 'react';
import type { User } from 'firebase/auth';
import { LogOut, RefreshCw } from 'lucide-react';
import type { AppTab } from '../types/ride';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MaxBikeLogo } from './MaxBikeLogo';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  user: User | null;
  isSyncing: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'odometer', label: 'Odómetro' },
  { id: 'map', label: 'Mapa' },
  { id: 'history', label: 'Historial' },
  { id: 'weather', label: 'Clima' },
  { id: 'settings', label: 'Ajustes' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  user,
  isSyncing,
  onSignIn,
  onSignOut,
  onSyncNow,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#090E17]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Road Bike Brand Logo + MaxBike Below */}
        <button
          type="button"
          onClick={() => onSelectTab('odometer')}
          aria-label="MaxBike - Ir al odómetro"
          className="shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg px-0.5 py-0.5"
        >
          <MaxBikeLogo compact />
        </button>

        {/* Zone 2: 4 Single-line Text Nav Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500 ${
                  isActive
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-sky-600 dark:bg-sky-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                title="Sincronizar recorridos en la nube"
                className="inline-flex items-center gap-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-600 dark:text-sky-400 ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="max-w-[110px] truncate">{user.displayName?.split(' ')[0] || 'Mi cuenta'}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <GoogleSignInButton compact label="Iniciar sesión" onClick={onSignIn} />
          )}
        </div>
      </div>
    </header>
  );
};
