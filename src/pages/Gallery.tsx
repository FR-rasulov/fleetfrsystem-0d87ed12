import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useFleet } from '@/store/FleetContext';
import { useNavigate } from 'react-router-dom';
import { Search, Image as ImageIcon, Video, FileText, Download, ExternalLink } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Lightbox } from '@/components/Lightbox';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { useDebounce } from '@/hooks/useDebounce';

type EntityType = 'case' | 'company' | 'vehicle';
type FilterTab = 'all' | 'cases' | 'companies' | 'vehicles' | 'images' | 'videos' | 'files';

interface DBAttachment {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  name: string;
  description: string | null;
  url: string;
  storage_path: string | null;
  file_type: 'image' | 'video' | 'file';
  created_at: string;
}

export default function Gallery() {
  const { state } = useFleet();
  const navigate = useNavigate();
  const [items, setItems] = useState<DBAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 200);
  const [lightbox, setLightbox] = useState<{ url: string; type: 'image' | 'video'; name?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error } = await (supabase as any)
        .from('attachments')
        .select('*')
        .order('created_at', { ascending: false });
      if (!cancelled) {
        if (error) console.error('[Gallery] load:', error);
        setItems(((data as DBAttachment[]) || []));
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Embedded attachments inside cases (jsonb), companies, vehicles — also include them.
  const embedded = useMemo(() => {
    const out: DBAttachment[] = [];
    state.cases.forEach(c => (c.attachments || []).forEach((a: any) => out.push({
      id: `case-emb-${a.id}`, entity_type: 'case', entity_id: c.id,
      name: a.name, description: a.description || null, url: a.url,
      storage_path: a.storagePath || null, file_type: a.type || 'file',
      created_at: a.createdAt || c.createdAt,
    })));
    state.companies.forEach(c => (c.attachments || []).forEach((a: any) => out.push({
      id: `co-emb-${a.id}`, entity_type: 'company', entity_id: c.id,
      name: a.name, description: a.description || null, url: a.url,
      storage_path: a.storagePath || null, file_type: a.type || 'file',
      created_at: a.createdAt || c.createdAt,
    })));
    state.vehicles.forEach(v => (v.attachments || []).forEach((a: any) => out.push({
      id: `veh-emb-${a.id}`, entity_type: 'vehicle', entity_id: v.id,
      name: a.name, description: a.description || null, url: a.url,
      storage_path: a.storagePath || null, file_type: a.type || 'file',
      created_at: a.createdAt || new Date().toISOString(),
    })));
    return out;
  }, [state.cases, state.companies, state.vehicles]);

  // Merge DB + embedded, dedupe by url.
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...items, ...embedded].filter(a => {
      if (seen.has(a.url)) return false;
      seen.add(a.url);
      return true;
    });
  }, [items, embedded]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(a => {
      if (tab === 'cases' && a.entity_type !== 'case') return false;
      if (tab === 'companies' && a.entity_type !== 'company') return false;
      if (tab === 'vehicles' && a.entity_type !== 'vehicle') return false;
      if (tab === 'images' && a.file_type !== 'image') return false;
      if (tab === 'videos' && a.file_type !== 'video') return false;
      if (tab === 'files' && a.file_type !== 'file') return false;
      if (!q) return true;
      const owner = ownerLabel(a, state);
      const hay = [a.name, a.description || '', a.entity_type, owner].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [all, tab, search, state]);

  const media = filtered.filter(a => a.file_type === 'image' || a.file_type === 'video');
  const docs = filtered.filter(a => a.file_type === 'file');

  const counts = useMemo(() => ({
    all: all.length,
    cases: all.filter(a => a.entity_type === 'case').length,
    companies: all.filter(a => a.entity_type === 'company').length,
    vehicles: all.filter(a => a.entity_type === 'vehicle').length,
    images: all.filter(a => a.file_type === 'image').length,
    videos: all.filter(a => a.file_type === 'video').length,
    files: all.filter(a => a.file_type === 'file').length,
  }), [all]);

  const tabs: { key: FilterTab; label: string; icon?: React.ReactNode }[] = [
    { key: 'all', label: 'All' },
    { key: 'cases', label: 'Cases' },
    { key: 'companies', label: 'Companies' },
    { key: 'vehicles', label: 'Vehicles' },
    { key: 'images', label: 'Images', icon: <ImageIcon className="h-3 w-3" /> },
    { key: 'videos', label: 'Videos', icon: <Video className="h-3 w-3" /> },
    { key: 'files', label: 'Files/PDFs', icon: <FileText className="h-3 w-3" /> },
  ];

  const goToOwner = (a: DBAttachment) => {
    if (a.entity_type === 'case') navigate(`/cases/${a.entity_id}`);
    else if (a.entity_type === 'company') navigate(`/companies?company=${a.entity_id}`);
    else if (a.entity_type === 'vehicle') {
      const v = state.vehicles.find(vh => vh.id === a.entity_id);
      if (v) navigate(`/companies?company=${v.companyId}`);
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto animate-fade-in">
      {lightbox && <Lightbox url={lightbox.url} type={lightbox.type} name={lightbox.name} onClose={() => setLightbox(null)} />}

      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Gallery</h1>
          <p className="text-sm text-muted-foreground mt-1">{counts.all} files across cases, companies, and vehicles</p>
        </div>
      </div>

      {/* Sticky filter/search */}
      <div className="sticky top-0 z-20 -mx-1 px-1 py-3 bg-background/85 backdrop-blur border-b border-border mb-4 space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search filenames, descriptions, owners…"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-all',
                tab === t.key
                  ? 'bg-primary/10 border-primary/40 text-primary'
                  : 'bg-card border-border text-muted-foreground hover:text-foreground hover:border-primary/20',
              )}
            >
              {t.icon}
              {t.label}
              <span className="ml-0.5 opacity-60">{counts[t.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="surface-1 rounded-lg border border-border p-12 text-center text-sm text-muted-foreground">
          Loading…
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-1 rounded-lg border border-border p-12 text-center">
          <ImageIcon className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No files match your filters.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {media.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2.5">Media · {media.length}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                {media.map(a => {
                  const owner = ownerLabel(a, state);
                  return (
                    <button
                      key={a.id}
                      onClick={() => setLightbox({ url: a.url, type: a.file_type as 'image' | 'video', name: a.name })}
                      className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-muted/30 hover:border-primary/30 transition-all hover:shadow-lg"
                    >
                      {a.file_type === 'image' ? (
                        <img src={a.url} alt={a.name} loading="lazy" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-black/40">
                          <video src={a.url} muted className="w-full h-full object-cover" />
                          <Video className="absolute h-8 w-8 text-white/80 drop-shadow" />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <p className="text-[11px] text-white truncate font-medium">{a.name}</p>
                        <p className="text-[10px] text-white/70 truncate">{owner}</p>
                      </div>
                      <span className="absolute top-1.5 left-1.5 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-background/80 backdrop-blur text-muted-foreground border border-border">
                        {a.entity_type}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {docs.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2.5">Files & Documents · {docs.length}</h2>
              <div className="surface-1 rounded-lg border border-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5">Name</th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5 hidden md:table-cell">Owner</th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5 hidden lg:table-cell">Description</th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5 hidden sm:table-cell">Date</th>
                      <th className="text-right text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {docs.map(a => (
                      <tr key={a.id} className="group hover:bg-accent/30 transition-colors">
                        <td className="px-3 py-2.5 text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <a href={a.url} target="_blank" rel="noopener noreferrer" className="truncate hover:text-primary">{a.name}</a>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs hidden md:table-cell">
                          <button onClick={() => goToOwner(a)} className="text-primary hover:underline truncate inline-block max-w-[200px] align-middle">
                            {ownerLabel(a, state)}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground hidden lg:table-cell truncate max-w-[300px]">{a.description || '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground hidden sm:table-cell whitespace-nowrap">{format(new Date(a.created_at), 'MMM d, yyyy')}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-foreground p-1" title="Open"><ExternalLink className="h-3.5 w-3.5" /></a>
                            <a href={a.url} download={a.name} className="text-muted-foreground hover:text-foreground p-1" title="Download"><Download className="h-3.5 w-3.5" /></a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ownerLabel(a: DBAttachment, state: ReturnType<typeof useFleet>['state']): string {
  if (a.entity_type === 'case') {
    const c = state.cases.find(x => x.id === a.entity_id);
    return c ? `Case ${c.caseNumber}` : 'Case';
  }
  if (a.entity_type === 'company') {
    const c = state.companies.find(x => x.id === a.entity_id);
    return c?.name || 'Company';
  }
  const v = state.vehicles.find(x => x.id === a.entity_id);
  return v ? `${v.type} ${v.unitNumber}` : 'Vehicle';
}
