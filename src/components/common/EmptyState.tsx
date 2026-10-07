import type { LucideIcon } from 'lucide-react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
}

/** Warm, guiding empty state used wherever a list has nothing in it yet. */
export function EmptyState({ icon: Icon, title, description, actionLabel, onAction, compact, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'py-6 px-4' : 'py-12 px-6', className)}>
      <div className={cn('rounded-full bg-primary/10 ring-1 ring-primary/20 flex items-center justify-center mb-3', compact ? 'h-9 w-9' : 'h-12 w-12')}>
        <Icon className={cn('text-primary', compact ? 'h-4 w-4' : 'h-5 w-5')} />
      </div>
      <p className={cn('font-medium', compact ? 'text-xs' : 'text-sm')}>{title}</p>
      {description && <p className="text-xs text-muted-foreground mt-1 max-w-xs">{description}</p>}
      {actionLabel && onAction && (
        <Button size="sm" variant={compact ? 'outline' : 'default'} onClick={onAction} className="mt-4 gap-1">
          <Plus className="h-3.5 w-3.5" /> {actionLabel}
        </Button>
      )}
    </div>
  );
}
