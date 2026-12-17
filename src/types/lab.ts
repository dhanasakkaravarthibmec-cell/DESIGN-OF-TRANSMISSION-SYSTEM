export type ExperimentId =
  | 'belt-drives'
  | 'spur-helical-gear'
  | 'bevel-worm-gear'
  | 'gear-box'
  | 'friction-clutch';

export type NavView =
  | 'dashboard'
  | ExperimentId
  | 'history'
  | 'observations'
  | 'reports'
  | 'resources'
  | 'about';

export type ExperimentWorkflowTab =
  | 'intro'
  | 'theory'
  | 'simulation'
  | 'observations'
  | 'report'
  | 'viva';

export type OperatingStatus = 'nominal' | 'marginal' | 'critical';

export interface ControlDefinition {
  key: string;
  label: string;
  symbol: string;
  unit: string;
  type: 'range' | 'select' | 'toggle';
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string | number; label: string }[];
  description: string;
  disabledWhen?: (params: Record<string, number | string | boolean>) => boolean;
}

export interface InstrumentMetric {
  key: string;
  label: string;
  symbol: string;
  value: string;
  numericValue: number;
  unit: string;
  status?: OperatingStatus;
  hint?: string;
}

export interface SubstitutedEquation {
  title: string;
  formula: string;
  substitution: string;
  result: string;
  unit: string;
  note?: string;
}

export interface SimulationOutput {
  status: OperatingStatus;
  statusMessage: string;
  metrics: InstrumentMetric[];
  equations: SubstitutedEquation[];
  derivedRow: Record<string, number | string>;
  kinematics: {
    driverRpm: number;
    drivenRpm: number;
    speedRatio: number;
    powerKw: number;
    efficiencyPct: number;
    loadStressRatio: number;
    extra?: Record<string, number | string | number[]>;
  };
  parametricSeries: {
    title: string;
    xLabel: string;
    xUnit: string;
    y1Label: string;
    y1Unit: string;
    y2Label?: string;
    y2Unit?: string;
    data: Array<Record<string, number>>;
  };
}

export interface TableColumn {
  key: string;
  label: string;
  unit: string;
  kind: 'measured' | 'calculated';
  decimals?: number;
  editable?: boolean;
}

export interface ObservationRow {
  id: string;
  trialNo: number;
  timestamp: string;
  values: Record<string, number | string>;
}

export interface TheoryVariable {
  symbol: string;
  meaning: string;
  unit: string;
}

export interface TheoryFormula {
  name: string;
  expression: string;
  interpretation: string;
}

export interface ApparatusComponent {
  id: string;
  name: string;
  material: string;
  role: string;
  measurementRange: string;
}

export interface VivaQuestion {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface GraphSpec {
  id: string;
  title: string;
  description: string;
  xKey: string;
  xLabel: string;
  xUnit: string;
  series: {
    key: string;
    name: string;
    unit: string;
    color: string;
    dashed?: boolean;
  }[];
}

export interface PsgReferenceTable {
  title: string;
  psgPage: string;
  headers: string[];
  rows: string[][];
}

export interface ExperimentSpec {
  id: ExperimentId;
  code: string;
  psgReference: string;
  title: string;
  shortTitle: string;
  category: string;
  imagePath: string;
  estimatedMinutes: number;
  aim: string;
  introduction: string;
  practicalRelevance: string;
  objectives: string[];
  scientificPrinciple: string;
  theoryOverview: string;
  variables: TheoryVariable[];
  formulas: TheoryFormula[];
  psgTables: PsgReferenceTable[];
  assumptions: string[];
  limitations: string[];
  apparatus: ApparatusComponent[];
  procedure: string[];
  controls: ControlDefinition[];
  defaultParams: Record<string, number | string | boolean>;
  tableColumns: TableColumn[];
  graphs: GraphSpec[];
  defaultConclusion: string;
  commonErrors: string[];
  applications: string[];
  safetyNotes: string[];
  vivaQuestions: VivaQuestion[];
}

export interface StudentProfile {
  name: string;
  rollNumber: string;
  department: string;
  institution: string;
  course: string;
  semester: string;
}

export interface ExperimentRecordState {
  params: Record<string, number | string | boolean>;
  observations: ObservationRow[];
  conclusion: string;
  completedProcedureSteps: number[];
  openedCount: number;
  lastOpenedAt: string | null;
  lastUpdatedAt: string | null;
  completed: boolean;
  revealedVivaIds: string[];
}

export interface LabStorageState {
  student: StudentProfile;
  experiments: Record<ExperimentId, ExperimentRecordState>;
}
