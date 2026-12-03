import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  FileSpreadsheet,
  KanbanSquare,
  LayoutDashboard,
  Menu,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import type { ConfiguracoesSistema, Demanda, Espaco } from '../shared/types';
import { api, type DashboardResponse } from './api';
import { DashboardView } from './components/DashboardView';
import { WorkflowBoardView } from './components/WorkflowBoardView';
import { AgendaView } from './components/AgendaView';
import { SettingsView } from './components/SettingsView';
import { NewOficioModal } from './components/NewOficioModal';
import { DemandaDetailModal } from './components/DemandaDetailModal';
import { FormsImportModal } from './components/FormsImportModal';

type NavSection = 'dashboard' | 'fluxo' | 'agenda' | 'configuracoes';

const NAV_ITEMS: { id: NavSection; label: string; breadcrumb: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Visão Geral', breadcrumb: 'Visão Geral', icon: LayoutDashboard },
  { id: 'fluxo', label: 'Fluxo de Demandas', breadcrumb: 'Fluxo de Demandas', icon: KanbanSquare },
  { id: 'agenda', label: 'Agenda e Conflitos', breadcrumb: 'Agenda e Conflitos', icon: CalendarDays },
  { id: 'configuracoes', label: 'Configurações', breadcrumb: 'Configurações', icon: Settings },
];

export default function App() {
  const [section, setSection] = useState<NavSection>('dashboard');
  const [fluxoEtapaSeed, setFluxoEtapaSeed] = useState<string>('todas');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [demandas, setDemandas] = useState<Demanda[]>([]);
  const [espacos, setEspacos] = useState<Espaco[]>([]);
  const [config, setConfig] = useState<ConfiguracoesSistema | null>(null);
  const [activeGestor, setActiveGestor] = useState('Ana Paula Ribeiro (Gerência)');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedDemandaId, setSelectedDemandaId] = useState<number | null>(null);
  const [newOficioOpen, setNewOficioOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshAll = useCallback(async () => {
    setLoadError('');
    try {
      const [dash, demList, espList, cfg] = await Promise.all([
        api.getDashboard(),
        api.getDemandas(),
        api.getEspacos(),
        api.getConfiguracoes(),
      ]);
      setDashboard(dash);
      setDemandas(demList);
      setEspacos(espList);
      setConfig(cfg);
      if (cfg.gestores.length > 0 && !cfg.gestores.includes(activeGestor)) {
        setActiveGestor(cfg.gestores[0]);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Erro ao conectar com o servidor local.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeGestor]);

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAssumirQuick = async (id: number) => {
    try {
      await api.assumirDemanda(id, activeGestor);
      await refreshAll();
      showToast(`Demanda assumida por ${activeGestor}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao assumir demanda.');
    }
  };

  const handleNavigateFluxo = (etapaFilter?: string) => {
    setFluxoEtapaSeed(etapaFilter || 'todas');
    setSection('fluxo');
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  const SidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Zone */}
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setSection('dashboard');
            setMobileNavOpen(false);
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          SGC Espaços
        </a>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Fechar menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Navegação principal" className="p-3 space-y-1 flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'fluxo') setFluxoEtapaSeed('todas');
                setSection(item.id);
                setMobileNavOpen(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Operator Selector (for Intranet multi-manager workflow) */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-1.5">
        <label htmlFor="active-gestor-select" className="block text-[11px] font-medium text-slate-500">
          Operador / Gestor Ativo
        </label>
        <select
          id="active-gestor-select"
          value={activeGestor}
          onChange={(e) => setActiveGestor(e.target.value)}
          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:border-blue-700"
        >
          {(config?.gestores || [activeGestor]).map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        {config?.unidade_nome && (
          <p className="text-[11px] text-slate-400 truncate pt-1" title={config.unidade_nome}>
            {config.unidade_nome}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div id="top" className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 z-50">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Header Bar: Breadcrumb + 2 Primary Actions */}
        <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-20 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Cessão de Espaços
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {currentNav.breadcrumb}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline">Importar Forms</span>
              <span className="sm:hidden">Importar</span>
            </button>
            <button
              type="button"
              onClick={() => setNewOficioOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Novo Ofício
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-md bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-4"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={refreshAll}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 rounded hover:bg-red-100"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {section === 'dashboard' && (
            <DashboardView
              dashboard={dashboard}
              demandas={demandas}
              loading={loading}
              onSelectDemanda={(id) => setSelectedDemandaId(id)}
              onNavigateFluxo={handleNavigateFluxo}
              onOpenNewOficio={() => setNewOficioOpen(true)}
            />
          )}

          {section === 'fluxo' && (
            <WorkflowBoardView
              key={fluxoEtapaSeed}
              demandas={demandas}
              espacos={espacos}
              config={config}
              activeGestor={activeGestor}
              initialEtapaFilter={fluxoEtapaSeed}
              onSelectDemanda={(id) => setSelectedDemandaId(id)}
              onAssumirDemanda={handleAssumirQuick}
              onOpenNewOficio={() => setNewOficioOpen(true)}
            />
          )}

          {section === 'agenda' && (
            <AgendaView
              demandas={demandas}
              espacos={espacos}
              onSelectDemanda={(id) => setSelectedDemandaId(id)}
            />
          )}

          {section === 'configuracoes' && (
            <SettingsView
              espacos={espacos}
              config={config}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <NewOficioModal
        open={newOficioOpen}
        espacos={espacos}
        activeGestor={activeGestor}
        onClose={() => setNewOficioOpen(false)}
        onCreated={async (newId) => {
          setNewOficioOpen(false);
          await refreshAll();
          showToast('Ofício cadastrado com sucesso.');
          setSelectedDemandaId(newId);
        }}
      />

      <DemandaDetailModal
        demandaId={selectedDemandaId}
        espacos={espacos}
        config={config}
        activeGestor={activeGestor}
        onClose={() => setSelectedDemandaId(null)}
        onUpdated={refreshAll}
        onOpenImporter={() => setImportModalOpen(true)}
        onToast={showToast}
      />

      <FormsImportModal
        open={importModalOpen}
        demandas={demandas}
        activeGestor={activeGestor}
        onClose={() => setImportModalOpen(false)}
        onImported={async (count) => {
          setImportModalOpen(false);
          await refreshAll();
          showToast(`${count} registro(s) do Microsoft Forms importado(s) com sucesso.`);
          setSection('fluxo');
        }}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 bg-slate-900 text-white text-xs font-medium rounded-md shadow-lg max-w-sm"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
