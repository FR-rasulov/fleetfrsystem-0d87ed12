import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, FolderOpen } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CaseFormDialog } from '@/components/CaseFormDialog';

export default function Cases() {
  const { state } = useFleet();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCreate, setShowCreate] = useState(false);

  const filtered = state.cases
    .filter(c => {
      if (statusFilter !== 'all' && c.statusId !== statusFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const company = state.companies.find(co => co.id === c.companyId);
        return (
          c.caseNumber.toLowerCase().includes(q) ||
          c.issueDescription.toLowerCase().includes(q) ||
          c.driverName.toLowerCase().includes(q) ||
          (company?.name || '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cases</h1>
          <p className="text-sm text-muted-foreground mt-1">{state.cases.length} total cases</p>
        </div>
        <Button onClick={() => setShowCreate(true)} size="sm">
          <Plus className="h-4 w-4 mr-1" />
          New Case
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search cases..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {state.statuses.map(s => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="surface-1 rounded-lg border border-border overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FolderOpen className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              {state.cases.length === 0 ? 'No cases yet. Create your first case.' : 'No cases match your filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">Case #</th>
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">Company</th>
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3 hidden md:table-cell">Category</th>
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3">Status</th>
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3 hidden lg:table-cell">Agent</th>
                  <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-3 hidden sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map(c => {
                  const status = state.statuses.find(s => s.id === c.statusId);
                  const company = state.companies.find(co => co.id === c.companyId);
                  const agent = state.agents.find(a => a.id === c.agentId);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => navigate(`/cases/${c.id}`)}
                      className="hover:bg-accent/50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <span className="text-xs font-mono text-muted-foreground">{c.caseNumber}</span>
                        <p className="text-sm font-medium mt-0.5 truncate max-w-[200px]">{c.issueDescription}</p>
                      </td>
                      <td className="px-4 py-3 text-sm">{company?.name || '—'}</td>
                      <td className="px-4 py-3 text-sm hidden md:table-cell text-muted-foreground">{c.category}</td>
                      <td className="px-4 py-3">
                        {status && <StatusBadge name={status.name} color={status.color} />}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground hidden lg:table-cell">{agent?.name || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground hidden sm:table-cell whitespace-nowrap">
                        {format(new Date(c.createdAt), 'MMM d, yyyy')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CaseFormDialog open={showCreate} onOpenChange={setShowCreate} />
    </div>
  );
}
