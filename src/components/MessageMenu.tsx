import { useEffect, useRef, useState } from 'react';
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu';
import { Reply, Pin, Pencil, Copy, Trash2, Image as ImageIcon, ExternalLink, Download } from 'lucide-react';

interface MessageMenuProps {
  children: React.ReactNode;
  onReply?: () => void;
  onPin?: () => void;
  onEdit?: () => void;
  onCopy: () => void;
  onCopyImage?: () => void;
  onOpen?: () => void;
  onDownload?: () => void;
  onDelete?: () => void;
  pinned?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

/**
 * Unified message context menu:
 * - Desktop: right-click via Radix ContextMenu
 * - Mobile: long-press (>500ms) opens the same menu via a synthetic contextmenu event
 */
export function MessageMenu({
  children, onReply, onPin, onEdit, onCopy, onCopyImage, onOpen, onDownload, onDelete, pinned, canEdit, canDelete,
}: MessageMenuProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const [pressing, setPressing] = useState(false);

  const clearLongPress = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    setPressing(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setPressing(true);
    const t = e.touches[0];
    const x = t.clientX;
    const y = t.clientY;
    longPressTimer.current = window.setTimeout(() => {
      // Dispatch a synthetic contextmenu event at the touch point
      const evt = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 2,
        clientX: x,
        clientY: y,
      });
      triggerRef.current?.dispatchEvent(evt);
      setPressing(false);
    }, 500);
  };

  useEffect(() => () => clearLongPress(), []);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={triggerRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={clearLongPress}
          onTouchMove={clearLongPress}
          onTouchCancel={clearLongPress}
          className={pressing ? 'opacity-80 transition-opacity' : ''}
          // Prevent the iOS callout / long-press text selection while still allowing scroll
          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
        >
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-44">
        {onReply && (
          <ContextMenuItem onClick={onReply}>
            <Reply className="h-3.5 w-3.5 mr-2" /> Reply
          </ContextMenuItem>
        )}
        {onPin && (
          <ContextMenuItem onClick={onPin}>
            <Pin className="h-3.5 w-3.5 mr-2" /> {pinned ? 'Unpin' : 'Pin'}
          </ContextMenuItem>
        )}
        {canEdit && onEdit && (
          <ContextMenuItem onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5 mr-2" /> Edit
          </ContextMenuItem>
        )}
        {onOpen && (
          <ContextMenuItem onClick={onOpen}>
            <ExternalLink className="h-3.5 w-3.5 mr-2" /> Open
          </ContextMenuItem>
        )}
        <ContextMenuItem onClick={onCopy}>
          <Copy className="h-3.5 w-3.5 mr-2" /> Copy text
        </ContextMenuItem>
        {onCopyImage && (
          <ContextMenuItem onClick={onCopyImage}>
            <ImageIcon className="h-3.5 w-3.5 mr-2" /> Copy image
          </ContextMenuItem>
        )}
        {onDownload && (
          <ContextMenuItem onClick={onDownload}>
            <Download className="h-3.5 w-3.5 mr-2" /> Download
          </ContextMenuItem>
        )}
        {canDelete && onDelete && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
