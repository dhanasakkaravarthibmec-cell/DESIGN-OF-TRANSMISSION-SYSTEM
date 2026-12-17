import { EXPERIMENTS } from '../data/experiments';
import {
  ExperimentId,
  ExperimentRecordState,
  LabStorageState,
  StudentProfile,
} from '../types/lab';

const STORAGE_KEY = 'dts_virtual_lab_state_v1';

export const DEFAULT_STUDENT: StudentProfile = {
  name: 'A. Karthik',
  rollNumber: '22ME104',
  department: 'Department of Mechanical Engineering',
  institution: 'Institute of Engineering & Technology',
  course: 'ME3501 — Design of Transmission Systems',
  semester: 'Semester V',
};

function createInitialExperimentState(id: ExperimentId): ExperimentRecordState {
  const spec = EXPERIMENTS.find((e) => e.id === id)!;
  return {
    params: { ...spec.defaultParams },
    observations: [],
    conclusion: spec.defaultConclusion,
    completedProcedureSteps: [],
    openedCount: 0,
    lastOpenedAt: null,
    lastUpdatedAt: null,
    completed: false,
    revealedVivaIds: [],
  };
}

export function createDefaultLabState(): LabStorageState {
  return {
    student: { ...DEFAULT_STUDENT },
    experiments: {
      'belt-drives': createInitialExperimentState('belt-drives'),
      'spur-helical-gear': createInitialExperimentState('spur-helical-gear'),
      'bevel-worm-gear': createInitialExperimentState('bevel-worm-gear'),
      'gear-box': createInitialExperimentState('gear-box'),
      'friction-clutch': createInitialExperimentState('friction-clutch'),
    },
  };
}

export function loadLabState(): LabStorageState {
  const defaults = createDefaultLabState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<LabStorageState>;
    const mergedExperiments = { ...defaults.experiments };
    for (const exp of EXPERIMENTS) {
      const savedExp = parsed.experiments?.[exp.id];
      if (savedExp) {
        mergedExperiments[exp.id] = {
          ...defaults.experiments[exp.id],
          ...savedExp,
          params: {
            ...defaults.experiments[exp.id].params,
            ...(savedExp.params ?? {}),
          },
          observations: Array.isArray(savedExp.observations) ? savedExp.observations : [],
          completedProcedureSteps: Array.isArray(savedExp.completedProcedureSteps)
            ? savedExp.completedProcedureSteps
            : [],
          revealedVivaIds: Array.isArray(savedExp.revealedVivaIds)
            ? savedExp.revealedVivaIds
            : [],
        };
      }
    }
    return {
      student: { ...DEFAULT_STUDENT, ...(parsed.student ?? {}) },
      experiments: mergedExperiments,
    };
  } catch {
    return defaults;
  }
}

export function saveLabState(state: LabStorageState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota exceptions gracefully
  }
}
