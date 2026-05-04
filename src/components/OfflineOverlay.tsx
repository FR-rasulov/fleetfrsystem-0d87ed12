import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function OfflineOverlay() {
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (online) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-background/80 backdrop-blur-md animate-fade-in">
      <div className="surface-1 border border-border rounded-xl shadow-xl px-8 py-10 max-w-sm w-[90%] text-center">
        <div className="mx-auto h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
          <WifiOff className="h-7 w-7 text-destructive" />
        </div>
        <h2 className="text-lg font-semibold mb-1">No internet connection</h2>
        <p className="text-sm text-muted-foreground mb-6">
          Check your connection and try again
        </p>
        <Button onClick={() => window.location.reload()} className="w-full">
          Retry
        </Button>
      </div>
    </div>
  );
}
