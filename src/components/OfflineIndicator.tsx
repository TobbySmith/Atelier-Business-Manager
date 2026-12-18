import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-16 left-4 lg:bottom-6 lg:left-[284px] z-50 flex items-center gap-2 rounded-xl border border-[#D4AF37] bg-[#090909] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#D4AF37]" />
      <span>Offline Mode — Working from cached app & LocalStorage</span>
    </div>
  );
};
