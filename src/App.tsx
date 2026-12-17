import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Cog,
  Disc,
  FileText,
  Gauge,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Sliders,
  X,
} from 'lucide-react';
import { EXPERIMENT_MAP, EXPERIMENTS } from './data/experiments';
import {
  ExperimentId,
  LabStorageState,
  NavView,
  ObservationRow,
  StudentProfile,
} from './types/lab';
import { loadLabState, saveLabState } from './utils/storage';
import { ExperimentWorkspace } from './components/ExperimentWorkspace';
import {
  AboutLabView,
  DashboardView,
  HistoryView,
  LearningResourcesView,
  ObservationsHubView,
  ReportsHubView,
} from './components/SecondaryViews';

const EXPERIMENT_ICONS: Record<ExperimentId, React.ReactNode> = {
  'belt-drives': <Gauge className="w-4 h-4 shrink-0" />,
  'spur-helical-gear': <Cog className="w-4 h-4 shrink-0" />,
  'bevel-worm-gear': <Sliders className="w-4 h-4 shrink-0" />,
  'gear-box': <ClipboardList className="w-4 h-4 shrink-0" />,
  'friction-clutch': <Disc className="w-4 h-4 shrink-0" />,
};

export function App() {
  const [state, setState] = useState<LabStorageState>(() => loadLabState());
  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    saveLabState(state);
  }, [state]);

  const navigateTo = (view: NavView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    if (view in EXPERIMENT_MAP) {
      const expId = view as ExperimentId;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        experiments: {
          ...prev.experiments,
          [expId]: {
            ...prev.experiments[expId],
            openedCount: prev.experiments[expId].openedCount + 1,
            lastOpenedAt: now,
          },
        },
      }));
    }
  };

  const updateParams = (
    expId: ExperimentId,
    patch: Record<string, number | string | boolean>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          params: {
            ...prev.experiments[expId].params,
            ...patch,
          },
          lastUpdatedAt: now,
        },
      },
    }));
  };

  const resetParams = (expId: ExperimentId) => {
    const spec = EXPERIMENT_MAP[expId];
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          params: { ...spec.defaultParams },
          lastUpdatedAt: new Date().toISOString(),
        },
      },
    }));
  };

  const recordTrial = (
    expId: ExperimentId,
    derivedRow: Record<string, number | string>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const curRows = prev.experiments[expId].observations;
      const nextTrialNo =
        curRows.length > 0
          ? Math.max(...curRows.map((r) => r.trialNo)) + 1
          : 1;
      const newRow: ObservationRow = {
        id: `${expId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        trialNo: nextTrialNo,
        timestamp: new Date().toLocaleTimeString(),
        values: { ...derivedRow },
      };
      return {
        ...prev,
        experiments: {
          ...prev.experiments,
          [expId]: {
            ...prev.experiments[expId],
            observations: [...curRows, newRow],
            lastUpdatedAt: now,
          },
        },
      };
    });
  };

  const updateRow = (
    expId: ExperimentId,
    rowId: string,
    newValues: Record<string, number | string>,
  ) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          observations: prev.experiments[expId].observations.map((r) =>
            r.id === rowId ? { ...r, values: newValues } : r,
          ),
          lastUpdatedAt: now,
        },
      },
    }));
  };

  const deleteRow = (expId: ExperimentId, rowId: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          observations: prev.experiments[expId].observations.filter(
            (r) => r.id !== rowId,
          ),
          lastUpdatedAt: now,
        },
      },
    }));
  };

  const resetRows = (expId: ExperimentId) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          observations: [],
          lastUpdatedAt: now,
        },
      },
    }));
  };

  const toggleProcedureStep = (expId: ExperimentId, stepIndex: number) => {
    setState((prev) => {
      const existing = prev.experiments[expId].completedProcedureSteps;
      const next = existing.includes(stepIndex)
        ? existing.filter((i) => i !== stepIndex)
        : [...existing, stepIndex];
      return {
        ...prev,
        experiments: {
          ...prev.experiments,
          [expId]: {
            ...prev.experiments[expId],
            completedProcedureSteps: next,
          },
        },
      };
    });
  };

  const updateConclusion = (expId: ExperimentId, text: string) => {
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          conclusion: text,
        },
      },
    }));
  };

  const markCompleted = (expId: ExperimentId, done: boolean) => {
    setState((prev) => ({
      ...prev,
      experiments: {
        ...prev.experiments,
        [expId]: {
          ...prev.experiments[expId],
          completed: done,
          lastUpdatedAt: new Date().toISOString(),
        },
      },
    }));
  };

  const toggleVivaReveal = (expId: ExperimentId, qId: string) => {
    setState((prev) => {
      const existing = prev.experiments[expId].revealedVivaIds;
      const next = existing.includes(qId)
        ? existing.filter((id) => id !== qId)
        : [...existing, qId];
      return {
        ...prev,
        experiments: {
          ...prev.experiments,
          [expId]: {
            ...prev.experiments[expId],
            revealedVivaIds: next,
          },
        },
      };
    });
  };

  const updateStudent = (patch: Partial<StudentProfile>) => {
    setState((prev) => ({
      ...prev,
      student: { ...prev.student, ...patch },
    }));
  };

  const isExperimentView = activeView in EXPERIMENT_MAP;
  const activeSpec = isExperimentView
    ? EXPERIMENT_MAP[activeView as ExperimentId]
    : null;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 select-none">
      <div className="px-5 py-5 border-b border-slate-800">
        <p className="text-[11px] font-mono text-teal-400">
          Mechanical Engineering
        </p>
        <p className="text-sm font-bold text-white leading-snug mt-0.5">
          Transmission Systems Lab
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
              activeView === 'dashboard'
                ? 'bg-teal-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="truncate">Dashboard</span>
          </button>
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[11px] font-medium text-slate-400 pb-1">
            Experiments
          </p>
          {EXPERIMENTS.map((exp) => {
            const isActive = activeView === exp.id;
            const rec = state.experiments[exp.id];
            return (
              <button
                key={exp.id}
                type="button"
                onClick={() => navigateTo(exp.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {EXPERIMENT_ICONS[exp.id]}
                  <span className="truncate">{exp.shortTitle}</span>
                </span>
                {rec.completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                ) : (
                  rec.observations.length > 0 && (
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                      {rec.observations.length}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[11px] font-medium text-slate-400 pb-1">
            Records & Manual
          </p>
          {[
            { id: 'history' as NavView, label: 'Experiment History', icon: <History className="w-4 h-4 shrink-0" /> },
            { id: 'observations' as NavView, label: 'Observation Records', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
            { id: 'reports' as NavView, label: 'Student Lab Reports', icon: <FileText className="w-4 h-4 shrink-0" /> },
            { id: 'resources' as NavView, label: 'Learning Resources', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
            { id: 'about' as NavView, label: 'About Virtual Lab', icon: <Info className="w-4 h-4 shrink-0" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeView === item.id
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
        <p className="font-medium text-slate-200 truncate">{state.student.name}</p>
        <p className="font-mono text-[11px] mt-0.5">{state.student.rollNumber}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close Navigation"
              className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="no-print sticky top-0 z-30 bg-white/95 border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open Navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="text-sm sm:text-base font-bold text-slate-900 whitespace-nowrap truncate"
            >
              Design of Transmission Systems
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigateTo('observations')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Observations
            </button>
            <button
              type="button"
              onClick={() => navigateTo('resources')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Resources
            </button>
            <button
              type="button"
              onClick={() => navigateTo('history')}
              className="hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              History
            </button>
          </nav>

          <button
            type="button"
            onClick={() => navigateTo('reports')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Lab Reports
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              state={state}
              onSelectExperiment={(id) => navigateTo(id)}
              onNavigate={navigateTo}
            />
          )}

          {isExperimentView && activeSpec && (
            <ExperimentWorkspace
              spec={activeSpec}
              record={state.experiments[activeSpec.id]}
              student={state.student}
              onUpdateParams={(p) => updateParams(activeSpec.id, p)}
              onResetParams={() => resetParams(activeSpec.id)}
              onRecordTrial={(row) => recordTrial(activeSpec.id, row)}
              onUpdateRow={(rowId, vals) => updateRow(activeSpec.id, rowId, vals)}
              onDeleteRow={(rowId) => deleteRow(activeSpec.id, rowId)}
              onResetRows={() => resetRows(activeSpec.id)}
              onToggleProcedureStep={(step) => toggleProcedureStep(activeSpec.id, step)}
              onUpdateConclusion={(t) => updateConclusion(activeSpec.id, t)}
              onMarkCompleted={(d) => markCompleted(activeSpec.id, d)}
              onToggleVivaReveal={(qId) => toggleVivaReveal(activeSpec.id, qId)}
              onUpdateStudent={updateStudent}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              state={state}
              onSelectExperiment={(id) => navigateTo(id)}
            />
          )}

          {activeView === 'observations' && (
            <ObservationsHubView
              state={state}
              onSelectExperiment={(id) => navigateTo(id)}
            />
          )}

          {activeView === 'reports' && (
            <ReportsHubView
              state={state}
              onUpdateStudent={updateStudent}
              onUpdateConclusion={updateConclusion}
              onMarkCompleted={markCompleted}
            />
          )}

          {activeView === 'resources' && <LearningResourcesView />}

          {activeView === 'about' && <AboutLabView />}
        </main>
      </div>
    </div>
  );
}

export default App;
