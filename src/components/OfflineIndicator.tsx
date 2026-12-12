import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(5rem+var(--sab))] lg:bottom-6 left-4 z-50 flex items-center gap-2.5 rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-[#070911] shadow-xl"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline Mode · Playing saved vault audio</span>
    </div>
  );
};
